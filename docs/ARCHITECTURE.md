# Architecture

## World grid

The world is the Web Mercator square cut into game tiles.

| Unit | Mercator zoom | Size | Count per axis |
|---|---|---|---|
| tile | 23 | about 3 m in Belgium | 2^23 |
| chunk | 18 | 32×32 tiles | 2^18 |
| zone | 14 | 512×512 tiles, 16×16 chunks | 2^14 |

Positions are float64 tiles in memory and fixed point (1/256 tile, fits a u32) on the wire. X wraps, Y clamps. A zone is exactly one zoom 14 vector tile, and also the privacy cell: the client draws a random point in it before sending anything, and repeaters are shown at that precision.

## Processes

Every server process runs the same program and plays three roles:

- **gateway**: holds WebSockets. A player keeps the same socket for the whole session.
- **zone host**: simulates at 10 Hz the zones it holds a lease on.
- **service host**: holds the lease of a global service (`radio`, `clans`, `director`) when it wins it.

Processes talk over a bus on Valkey pub/sub: one channel per process, binary, batched at the end of each turn of the event loop. A bus message is lost if the target dies: state that matters goes through PostgreSQL, or through `mail`, a durable table written in the sender's transaction and erased in the one that stores the effect. Mail is the only way to move items between two processes or to someone absent.

**Lease.** `zone:<id>` in Valkey, set with NX and a TTL, renewed while held. Taking a zone also increments `zones.epoch` in PostgreSQL; every flush checks the epochs it writes under. Players and services carry an epoch too. A process that lost its lease without noticing cannot write: its first refused flush makes it forget all its state and reload from PostgreSQL, while its sockets stay open. Occupied zones are spread over live processes by rendezvous hashing; `BML_ZONE_ASSIGNMENT=parity` makes it predictable for tests (even zone X on process 0, odd on process 1). A zone stays where it is until it empties: a new process only receives zones loaded after its start.

**Border.** A process holds in one spatial index the entities it owns and *ghosts*: read-only copies of the entities, structures and tile changes that neighbouring processes own near the border. Snapshots, mob targeting and hit tests read both. A neighbouring process subscribes like a client and receives the same snapshot bytes. An effect on a ghost (damage, knockback) is sent to its owner, which applies its own rules (`ctx.effect`, the same call for both cases). Mobs do not cross a process border. Item containers across a process border are not reachable: the player steps over first.

**Handoff.** When a player crosses into a zone owned by another process: the source freezes the player, flushes everything dirty in one transaction with the player's new owner and epoch, then sends the state to the target, which adopts it and tells the gateway to route there. The source forwards late intents. If the target never answers, the player reloads from PostgreSQL. A player never exists in two processes and the socket does not move.

## Persistence

PostgreSQL holds the truth, zones are a cache of it. Each process copies synchronously everything dirty (players, containers, structures, tile changes) and writes the copy in **one transaction** every few seconds, on handoff, on unload and on shutdown. Since a transfer between two containers happens inside one tick, both sides are always in the same copy: a crash loses at most the last seconds, on both sides, and never duplicates.

An unloaded zone stores `last_simulated_at`. On load, each module gets the elapsed time and catches up by direct computation (regrowth, decay, crops, workshops), never by replaying ticks.

Two tables are generic: `entities` (everything that stands in a zone, with the private JSON state of each lot, `ctx.data`) and `containers`. A module that needs a table of its own adds it to the common transaction with `ctx.persist`. Ids come from a single sequence, taken in blocks, unique across all kinds.

## Global services

The radio graph (stations, repeaters, room servers, NPC beacons, their energy) lives in the `radio` service: in memory in the process that holds the lease, persisted in PostgreSQL, rebuilt on takeover. Energy is integrated from timestamps when needed. Modules in zones declare or remove nodes through the bus. Clans, wars and diplomacy live in the `clans` service, the world director in `director`. Each publishes what other processes must read at once (clans, wars, world events) as *replicas*: a local copy, a few milliseconds late. The link budget is a pure function, `packages/shared/src/rules/d-radio/index.ts`, used by the service to decide and by the client to preview.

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

A module replaces the generator with `ctx.terrain.provide`. Weather is a pure function of time and place, so every process gives the same answer without talking. Caves and dungeons have no second level in the grid: they are areas of the same map.

## Client

PixiJS draws the world, relative to the camera. The interface is DOM, with Preact and signals. Features register themselves: `apps/client/src/features/*/index.ts`. The player moves at once with the same step function as the server (`stepMovement`, 50 ms) and replays the steps the server has not confirmed; others are drawn 150 ms late, interpolated. The service worker (lot C) keeps the shell available offline.

Sounds go through `core/sound.ts`: features emit cues and describe the situation, lot M provides the engine. It is silent until then.

## Modules

A server module exports a `ServerModule` from `modules/<lot>/index.ts`. It registers intent handlers, tick systems, zone load and unload hooks, bus handlers and services through the context it receives. A module talks to another only through the context's typed events and the interfaces of `packages/shared`, never through a direct import.

## Test mode

`BML_TEST_MODE=1` enables an accelerated clock, prepared accounts and inventories, teleport and weather control. The server refuses to start with it when `NODE_ENV=production`.
