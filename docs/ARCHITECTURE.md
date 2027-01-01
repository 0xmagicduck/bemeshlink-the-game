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

Processes talk over a bus on Valkey pub/sub: one channel per process, binary, batched at the end of each turn of the event loop. A bus message is lost if the target dies: state that matters goes through PostgreSQL, or through `mail`, a durable table written in the sender's transaction and erased in the one that stores the effect. Mail is the only way to move items between two processes or to someone absent.

**Lease.** `zone:<id>` in Valkey, set with NX and a TTL, renewed while held. Taking a zone also increments `zones.epoch` in PostgreSQL; every flush checks the epochs it writes under. Players and services carry an epoch too. A process that lost its lease without noticing cannot write: its first refused flush makes it forget all its state and reload from PostgreSQL, while its sockets stay open. Occupied zones are spread over live processes by rendezvous hashing; `BML_ZONE_ASSIGNMENT=parity` makes it predictable for tests (even zone X on process 0, odd on process 1). A zone stays where it is until it empties: a new process only receives zones loaded after its start.

**Border.** A process holds in one spatial index the entities it owns and *ghosts*: read-only copies of the entities, structures and tile changes that neighbouring processes own near the border. Snapshots, mob targeting and hit tests read both. A neighbouring process subscribes like a client and receives the same snapshot bytes. An effect on a ghost (damage, knockback) is sent to its owner, which applies its own rules (`ctx.effect`, the same call for both cases). Mobs do not cross a process border. Item containers across a process border are not reachable: the player steps over first.

**Rooms.** Walls, closed doors and windows cut a level into rooms (`World.roomOf`). `canPerceive(observer, target)` is the single visibility rule: same level, and same room or an opening in the line of sight. Snapshots, voice, reach and riding use it, so the occupants and containers of a closed room are never sent outside. Walls and roofs are always visible. Tiles of generated buildings travel in chunks, hence are not secret: whatever must stay hidden is an entity or a structure.

**Riding.** Mounts and vehicles share one mechanism: a carrier, its riders and at most one towed cart form a group with one position and one speed, computed by the same function in the client and the server (`rules/riding.ts`). The group crosses a border as a whole.

**Handoff.** When a player crosses into a zone owned by another process: the source freezes the player, flushes everything dirty in one transaction with the player's new owner and epoch, then sends the state to the target, which adopts it and tells the gateway to route there. Riders, carrier and cart are in the same transaction and the same message; adopting twice has no effect, so the message is retried. The source forwards late intents. Modules hear `player.departed` before the copy is taken, and `player.arrived` in the target. If the target never answers, the player reloads from PostgreSQL. A player never exists in two processes and the socket does not move.

## Persistence

PostgreSQL holds the truth, zones are a cache of it. Each process copies synchronously everything dirty (players, containers, structures, tile changes) and writes the copy in **one transaction** every few seconds, on handoff, on unload and on shutdown. Since a transfer between two containers happens inside one tick, both sides are always in the same copy: a crash loses at most the last seconds, on both sides, and never duplicates.

An unloaded zone stores `last_simulated_at`. On load, each module gets the elapsed time and catches up by direct computation (regrowth, decay, crops, workshops), never by replaying ticks. What a module keeps in its own tables is read before the zone exists (`ctx.zones.preload`).

Two tables are generic: `entities` (everything that stands in a zone, with the private JSON state of each lot, `ctx.data`) and `containers`. A module that needs a table of its own adds it to the common transaction with `ctx.persist`. Ids come from a single sequence, taken in blocks, unique across all kinds.

## Global services

The radio graph (stations, repeaters, room servers, NPC beacons, their energy) lives in the `radio` service: in memory in the process that holds the lease, persisted in PostgreSQL, rebuilt on takeover. Energy is integrated from timestamps when needed. Modules in zones declare or remove nodes through the bus. Clans, wars and diplomacy live in the `clans` service, the world director in `director`. Each publishes what other processes must read at once (clans, wars, world events) as *replicas*: a local copy, a few milliseconds late. The link budget is a pure function, `packages/shared/src/rules/d-radio/index.ts`, used by the service to decide and by the client to preview.

Notices, contracts and their escrow live in the `economy` service, because they outlive the presence of both parties; the goods of a stall stay in its zone. Goods do not travel by themselves: the treasury of a clan is reached at its one treasury structure, an escrow at the stall of its contract, a tax waits in the stall where it was taken. The service checks nothing of that: the module in the zone does, before it sends the mail. The state of the story shared by the world is in the `story` service; the progress of a player is in the data of that player, saved with the inventory, so a reward cannot be given twice.

People met on the air are named by their callsign, which the `radio` service resolves among what the player has received: no client gets the id or the position behind it. The words of a player travel as words, with their gaps; those of a character travel as an i18n key with parameters, and each client translates it.

An installation that feeds radio nodes has its charge in two copies. The zone sends its own with `node.power`, and the answer is what transmissions drew meanwhile. While the zone sleeps, the service goes on alone from the load, which says when the fuel runs out.

## Protocol

`packages/shared/src/protocol` declares messages with a small schema language that yields the TypeScript type, the encoder and the bounded decoder. The first message carries the protocol version; a mismatch asks the client to reload. Movement intents carry a sequence number; snapshots return the last one processed so the client can reconcile.

A snapshot lists entities entering (full), changed (field mask) and leaving the area of interest. Since the socket is reliable and ordered, all clients that already know an entity need the same delta: it is encoded once per tick and shared. Terrain travels once per chunk, tile changes as deltas.

## Terrain

1. The vector tile of a zone gives land cover, water, roads and buildings, rasterised to 512×512 (deterministic, integer).
2. Without data, a procedural generator gives the same kind of raster.
3. The seed adds ores, plants, wildlife, caves and dungeons.
4. Player changes come from PostgreSQL.

Relief is a pure function in `packages/shared`, used by rendering (contours), generation and radio. OpenStreetMap data holds no altitude, so it is invented and continuous everywhere.

Map files, in order: `data/belgium.pmtiles` or `BML_MAP_FILE` if present, then the small extract versioned in the repository, then the procedural generator.

Modules shape the result with `ctx.terrain.refine` between steps 3 and 4: interiors, old mines. It runs on a copy, in every process that needs the place, neighbours included, so it must be a pure function of zone, level and seed.

A module replaces the generator with `ctx.terrain.provide`. `ctx.terrain.read` gives steps 1 to 3 for any place, loaded or not: to look for a cave three zones away, or the rock under a shaft. Weather is a pure function of time and place, so every process gives the same answer without talking.

## Client

PixiJS draws the world, relative to the camera. The interface is DOM, with Preact and signals. Features register themselves: `apps/client/src/features/*/index.ts`. The player moves at once with the same step function as the server (`stepMovement`, 50 ms) and replays the steps the server has not confirmed; others are drawn 150 ms late, interpolated. The service worker (lot C) keeps the shell available offline.

Sounds go through `core/sound.ts`: features emit cues and describe the situation, lot M provides the engine. It is silent until then.

## Modules

A server module exports a `ServerModule` from `modules/<lot>/index.ts`. It registers intent handlers, tick systems, zone load and unload hooks, bus handlers and services through the context it receives. Each event, effect, question and intent has one owner, named beside it; an intent that several lots answer (`ctx.use`) goes to each in order until one takes it. Damage is the model: whoever hurts sends the effect `damage`, lot H alone applies it to every kind of entity and announces the death, the owner of the entity clears up. A module talks to another only through the context's typed events and the interfaces of `packages/shared`, never through a direct import.

## Test mode

`BML_TEST_MODE=1` enables an accelerated clock, prepared accounts and inventories, teleport and weather control. The server refuses to start with it when `NODE_ENV=production`.
