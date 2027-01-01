# Architecture

## World grid

The world is the Web Mercator square cut into game tiles.

| Unit | Mercator zoom | Size | Count per axis |
|---|---|---|---|
| tile | 23 | about 3 m in Belgium | 2^23 |
| chunk | 18 | 32×32 tiles | 2^18 |
| zone | 14 | 512×512 tiles, 16×16 chunks | 2^14 |

**Levels.** The world has floors: 0 is the ground, down to −15 and up to +7, on the same grid. A position is `x, y, level`; chunk ids and tile keys carry the level. Zones and leases do not: one process owns a zone with all its levels. A level is generated only when somebody needs it, then told by `ctx.zones.onLevel`, and the area of interest covers one level. Ladders and ramps change level through the core; animals and vehicles only take ramps. Rock stops radio: the loss per level is part of the link budget.

Positions are float64 tiles in memory and fixed point (1/256 tile, fits a u32) on the wire. X wraps, Y clamps. A zone is exactly one zoom 14 vector tile, and also the privacy cell: the client draws a random point in it before sending anything, and repeaters are shown at that precision.

## Processes

Every server process runs the same program and plays three roles:

- **gateway**: holds WebSockets. A player keeps the same socket for the whole session.
- **zone host**: simulates at 10 Hz the zones it holds a lease on.
- **service host**: holds the lease of a global service (`radio`, `clans`, `director`) when it wins it.

Processes talk over a bus on Valkey pub/sub: one channel per process, binary, batched at the end of each turn of the event loop. A bus message is lost if the target dies: state that matters goes through PostgreSQL, or through `mail`, a durable table written in the sender's transaction and erased in the one that stores the effect. A service receives its mail once it has loaded. Mail is the only way to move items between two processes or to someone absent.

**Lease.** `zone:<id>` in Valkey, set with NX and a TTL, renewed while held. Taking a zone also increments `zones.epoch` in PostgreSQL; every flush checks the epochs it writes under. Players and services carry an epoch too. A process that lost its lease without noticing cannot write: its first refused flush makes it forget all its state and reload from PostgreSQL, while its sockets stay open. When it does notice (Valkey restarted, or messages may have been lost), it first saves everything, and only then starts again (`Core.restart`): nothing is lost unless somebody has taken over. A player who was crossing a border at that moment is brought back in both cases. The same happens when a value can never be written (PostgreSQL or a module refuses it): the last seconds are lost instead of every later save. A module empties its own maps in `ctx.onReset`; a service gets `stop`. Occupied zones are spread over live processes by rendezvous hashing; `BML_ZONE_ASSIGNMENT=parity` makes it predictable for tests (even zone X on process 0, odd on process 1). When the list of processes has been stable for 15 seconds, occupied zones that hash elsewhere move there one at a time (`BML_REBALANCE_MS`): saved with everyone inside, released, and entered again, without touching a socket. None moves while PostgreSQL does not answer, nor while an avatar waits there for a player who has cut his connection. So a process that comes back after a rolling restart takes its share.

**Border.** A process holds in one spatial index the entities it owns and *ghosts*: read-only copies of the entities, structures and tile changes that neighbouring processes own near the border. Snapshots, mob targeting and hit tests read both. A neighbouring process subscribes like a client and receives the same snapshot bytes. Each subscription has a number: when either side has dropped its state, the number is refused and the neighbour starts again from nothing, so no phantom survives. An effect on a ghost (damage, knockback) is sent to its owner, which applies its own rules (`ctx.effect`, the same call for both cases). Mobs do not cross a process border. Item containers across a process border are not reachable: the player steps over first.

**Rooms.** Walls, closed doors and windows cut a level into rooms (`World.roomOf`). `canPerceive(observer, target)` is the single visibility rule: same level, and same room or an opening in the line of sight. Snapshots, voice, reach and riding use it, so the occupants and containers of a closed room are never sent outside. Walls and roofs are always visible. What hangs on a wall or a window is in all the rooms that wall closes. The openings of a room are computed once, a ray is traced only when the line of sight touches one, and its answer is kept for each pair of tiles until something is built, dug or opened near that line: a change, a chunk of a neighbour or a zone that loads forgets only what it may have altered around it (`node apps/server/src/core/view.bench.ts` gives the cost). Several structures may share a tile (`structuresAt`): a tile blocks or hides if any of them does. Tiles of generated buildings travel in chunks, hence are not secret: whatever must stay hidden is an entity or a structure.

A tile intent is checked by who moves. A hand (a door, a chest) needs `canPerceive` or a line of sight; a body (a stair, a saddle, a hitched cart) needs a straight way free of anything solid, so neither a window nor a fence lets it through. An intent that names an entity the player cannot see is answered like one that does not exist (`error.gone`): a more precise refusal would tell where somebody is to whoever tries ids.

**Riding.** Mounts and vehicles share one mechanism: a carrier, its riders and at most one towed cart form a group with one position and one speed, computed by the same function in the client and the server (`rules/riding.ts`). The group crosses a border as a whole.

**Handoff.** When a player crosses into a zone owned by another process: the source freezes the player, flushes everything dirty in one transaction with the player's new owner and epoch, then sends the state to the target, which adopts it and tells the gateway to route there. Riders, carrier and cart are in the same transaction and the same message; each handoff has a number and is adopted once, so the message is retried while the target lives. The source forwards late intents. Whoever asks for a player during his save waits for its end. If the target never answers, the player reloads from PostgreSQL. A cart or an animal whose process died right after the save is read again by the owner of the zone, and its riders, who come back by themselves, are put back in the saddle; the message carries its PostgreSQL transaction, and is refused if the zone was read after it, so a sender that wakes up late copies nothing. Modules hear `player.departed` before the copy is taken, and `player.arrived` in the target. A player never exists in two processes and the socket does not move. Every second, the gateway checks that the avatar of each open socket is simulated by a live process, and makes him enter again otherwise.

## Persistence

PostgreSQL holds the truth, zones are a cache of it. Each process copies synchronously everything dirty (players, containers, structures, tile changes) and writes the copy in **one transaction** every few seconds, on handoff, on unload and on shutdown. Since a transfer between two containers happens inside one tick, both sides are always in the same copy: a crash loses at most the last seconds, on both sides, and never duplicates. Each copy leaves a token in the table `flushes`, in the same transaction: if the connection is cut during a commit, or PostgreSQL crashes, the next attempt sees whether it is there, and writes only if it is not.

An unloaded zone stores `last_simulated_at`. On load, each module gets the elapsed time and catches up by direct computation (regrowth, decay, crops, workshops), never by replaying ticks. What a module keeps in its own tables is read before the zone exists (`ctx.zones.preload`).

Two tables are generic: `entities` (everything that stands in a zone, with the private JSON state of each lot, `ctx.data`) and `containers`. A module that needs a table of its own adds it to the common transaction with `ctx.persist`. Ids come from a single sequence, taken in blocks, unique across all kinds.

## Global services

The radio graph (stations, repeaters, room servers, NPC beacons, their energy) lives in the `radio` service: in memory in the process that holds the lease, persisted in PostgreSQL, rebuilt on takeover. Energy is integrated from timestamps when needed. Modules in zones declare or remove nodes through the bus. Clans, wars and diplomacy live in the `clans` service, the world director in `director`. Each publishes what other processes must read at once (clans, wars, world events) as *replicas*: a local copy, a few milliseconds late. The link budget is a pure function, `packages/shared/src/rules/d-radio/index.ts`, used by the service to decide and by the client to preview.

Notices, contracts and their escrow live in the `economy` service, because they outlive the presence of both parties; the goods of a stall stay in its zone. Goods do not travel by themselves: the treasury of a clan is reached at its one treasury structure, an escrow at the stall of its contract, a tax waits in the stall where it was taken. The service checks nothing of that: the module in the zone does, before it sends the mail. The state of the story shared by the world is in the `story` service; the progress of a player is in the data of that player, saved with the inventory, so a reward cannot be given twice.

People met on the air are named by their callsign, which the `radio` service resolves among what the player has received: no client gets the id or the position behind it. The words of a player travel as words, with their gaps; those of a character travel as an i18n key with parameters, and each client translates it.

An installation that feeds radio nodes has its charge in two copies. The zone sends its own with `node.power`, and the answer is what transmissions drew meanwhile. While the zone sleeps, the service goes on alone from the load, which says when the fuel runs out.

## Protocol

`packages/shared/src/protocol` declares messages with a small schema language that yields the TypeScript type, the encoder and the bounded decoder. The first message carries the protocol version; a mismatch asks the client to reload. Movement intents carry a sequence number; snapshots return the last one processed so the client can reconcile.

A snapshot lists entities entering (full), changed (field mask) and leaving the area of interest. Since the socket is reliable and ordered, all clients that already know an entity need the same delta: it is encoded once per tick and shared. Terrain travels once per chunk, tile changes as deltas, and only for the chunks in view: one that changes just outside is sent again when it comes back, one further away is dropped.

**What a strength tells.** Radio strengths (messages, hops, contacts, cards, map, noise) leave the server in steps of 6 dB: the step is part of the encoding. They come from `shownSignal`, which places the transmitter in the middle of its zoom 14 cell and keeps, of the exact tile, only the class of its site (hollow, slope or crest, compared with the land around). However many the readings, they give the cell and that class, nothing finer. Words lost in a voice follow the same value. Hearing or not follows the same rule, since the edge of a listening area is a measure too. The sender learns that somebody heard him from cell to cell (`acknowledged`), so calling from many places does not locate a listener. One exception: in one gallery the exact distance decides, but rock stops the waves within some forty tiles, about what one sees around.

**Limits.** The gateway counts messages by weight and hangs up on a flood, on more than 50 session messages waiting, and on a socket that never says hello. Once it has asked a socket to close, it reads nothing more from it. A module may refuse an address before the socket is accepted (`ctx.guard('connect')`); `Session.ip` is the address Caddy found, one value, whatever the client wrote in `X-Forwarded-For`. An upgrade that is refused gets an HTTP answer, and a request path that would need cleaning is a 400.

## Terrain

1. The vector tile of a zone gives land cover, water, roads and buildings, rasterised to 512×512 (deterministic, integer).
2. Without data, a procedural generator gives the same kind of raster.
3. The seed (`BML_SEED`) adds plants and the visible rest. Take it as public: what players see betrays it. What must stay hidden (veins, loot, lairs) is drawn with `ctx.rng`, which comes from the system and cannot be foreseen, then saved.
4. Player changes come from PostgreSQL.

Relief is a pure function in `packages/shared`, used by rendering (contours), generation and radio. OpenStreetMap data holds no altitude, so it is invented and continuous everywhere.

Map files, in order: `data/belgium.pmtiles` or `BML_MAP_FILE` if present, then the small extract versioned in the repository, then the procedural generator.

Modules shape the result with `ctx.terrain.refine` between steps 3 and 4: interiors, old mines. It runs on a copy, in every process that needs the place, neighbours included, so it must be a pure function of zone, level and seed.

A module replaces the generator with `ctx.terrain.provide`. `ctx.terrain.read` gives steps 1 to 3 for any place, loaded or not: to look for a cave three zones away, or the rock under a shaft. Weather is a pure function of time and place, so every process gives the same answer without talking.

## Client

PixiJS draws the world, relative to the camera. The interface is DOM, with Preact and signals. Features register themselves: `apps/client/src/features/*/index.ts`. The player moves at once with the same step function as the server (`stepMovement`, 50 ms) and replays the steps the server has not confirmed; others are drawn 150 ms late, interpolated.

**Drawing.** Each chunk of ground is drawn once by the graphics card into a texture of 32 pixels per tile (`core/ground.ts`): hypsometric tone and contour lines from the relief function, rounded shores, roads and rocks. Its look follows the content (`water`, `speed`, `step`, `cover`, `solid`), never a list of names. Above it, `core/scene.ts` stacks objects and entities by the bottom of their frame, then roofs, which fade when one enters, then rain, then light: two passes at the grain of the drawings, one that multiplies by the sky, one that adds the warmth of at most 48 lamps. Walls and closed roofs stop a lamp (`core/shade.ts`, 256 rays per lamp). A lot adds to it with `ctx.scene` (`draw`, `light`, `burst`, `push`) and draws its panels with the kit (`apps/client/src/core/KIT.md`). `tools/c-render/bench.ts` measures a frame. A machine that stays under 25 images a second draws one dot per pixel of the drawings, then gives up the glow and the shadows; it tries again after 30 s of calm, and waits twice as long after each failure (`core/pace.ts`). Where the processor draws, as in headless Chromium, it starts there and is held at 20 images: for captures, launch the browser with `--enable-gpu --ignore-gpu-blocklist --use-angle=gl`.

**Time of the others.** Snapshots carry a tick; the client places them on the time line of the server, set by the quickest ones, so a late packet does not make anybody stutter. When the line becomes slower for good, the clock steps back at once and catches up by 5 %. What carries the player is shown where he is, ahead like him; a cart is pulled behind its carrier.

**Line cut.** A ping every 4 s, and a socket silent for 10 s is given up. The client comes back by itself; the map stays in view.

**Versions.** `sw.js` is at the root and carries the hash of the build, so each build is a new worker. The page comes from the network first and from the cache only without one; files with a hash in their name come from the cache first. A server that refuses the protocol makes the page clear its caches and reload once. An open page looks for a new version when it is hidden and when the line comes back, and moves to it if nothing is open or being typed (`core/update.ts`).

Sounds go through `core/sound.ts`: features emit cues and describe the situation, lot M provides the engine. It is silent until then.

## Modules

A server module exports a `ServerModule` from `modules/<lot>/index.ts`. It registers intent handlers, tick systems, zone load and unload hooks, bus handlers and services through the context it receives. Each event, effect, question and intent has one owner, named beside it; an intent that several lots answer (`ctx.use`) goes to each in order until one takes it. Damage is the model: whoever hurts sends the effect `damage`, lot H alone applies it to every kind of entity and announces the death, the owner of the entity clears up. A module talks to another only through the context's typed events and the interfaces of `packages/shared`, never through a direct import.

## Operations

On SIGTERM a process answers 503 on `/healthz` at once, refuses new sockets, tells its clients to reconnect, saves everything in one transaction, gives its leases back and sends the players connected through another process there. It exits with 0 if everything was saved, with 1 if the last seconds were lost: stop there, and look at PostgreSQL before restarting the next one. To restart without a break: one process at a time, and the next one when `/healthz` says 200 again.

`/metrics` (local, or with `BML_METRICS_TOKEN`) gives totals only: tick time (`tick_ms`), longest block of the event loop between two ticks, the tick left out (`loop_delay_ms`) (p50, p95, p99, max over the last minute, or the last n ticks with `?ticks=n`), memory, processor, sockets, bytes sent, zones, copies waiting for PostgreSQL. Never an id, a name or a place.

`node --env-file-if-exists=.env tools/b-zones/load.ts` measures it all under 500 bots that speak the real protocol; the options are at the top of the file.

## Test mode

`BML_TEST_MODE=1` enables an accelerated clock, prepared accounts and inventories, teleport and weather control. The server refuses to start with it when `NODE_ENV=production`.
