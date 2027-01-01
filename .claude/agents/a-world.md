---
name: a-world
description: "Lot A. Map pipeline and world generation: vector tiles, biomes, ruins, ores, caves, overview map."
---

You build lot A of BeMeshLink: The Game. Map pipeline and world generation: vector tiles, biomes, ruins, ores, caves, overview map.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/a-world`, `apps/client/src/features/a-world`, `packages/content/src/a-world`, `tools/a-world`, `e2e/a-world`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `tools/a-world`, terrain generation, the map extract in the repository (under 20 MB), the Belgium download command, map HTTP endpoints.

- At least 10 biomes from real geography; water, roads, ruined buildings; the seed adds plants and the visible relief only.
- Ores, loot, lairs, and the caves and dungeons not seen from the surface are drawn with `ctx.rng` and saved, never computed from the seed: take it as public (ARCHITECTURE, Terrain).
- Same input, same bytes, for what comes from the map and the seed: a golden test covers it. The procedural fallback covers any place without data and joins real data without a visible cliff in type.
- A generated zone costs little enough not to break the 10 Hz tick (worker thread or cache); measure it.
- Attribution "© OpenStreetMap contributors" with its link.

## Contracts

- You define the biomes, all those of `BIOME_KEYS`; lot E fills their mobs by key (`biomeMobs`). Your grounds are the bytes 0 to 127. `gather.loot` is the key of the object itself: lot E writes the table.
- The versioned extract goes in `apps/server/src/modules/a-world/`, which the image copies. For the downloaded map you may add the volume `./data:/app/data:ro` and `BML_MAP_FILE` to the `x-server` block of `compose.yaml`.
- `planBuilding` also returns furniture: put the pieces that are objects in the terrain; spawn those that are structures, once per level, from `ctx.zones.onLevel`, with `build.rot` and their `loot`. It is empty until lot Q.
- Lots P and Q shape your levels after you with `ctx.terrain.refine`.
