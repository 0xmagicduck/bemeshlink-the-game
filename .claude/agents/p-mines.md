---
name: p-mines
description: "Lot P. Underground levels, digging, roof, air, water, rails, old mines."
---

You build lot P of BeMeshLink: The Game. Underground levels, digging, roof, air, water, rails, old mines.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DESIGN.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/p-mines`, `apps/client/src/features/p-mines`, `packages/content/src/p-mines`, `packages/shared/src/rules/p-mines`, `tools/p-mines`, `e2e/p-mines`, plus what is listed below. The rest of `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

The core holds the levels: `ctx.terrain.refine` shapes one when it is first needed, `ctx.entities.changeLevel` moves between two, `ctx.tiles` reads and changes its tiles. Rock loss is in `packages/shared/src/rules/d-radio/index.ts` (lot D): ask for a change, do not edit it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `p-mines` folders. Runs in phase 3 with lots N, L and O, after G, H, I and J, before the interface lot K. Surface gathering and natural cave generation stay in lots G and A; this lot builds what players dig.

**Principle: underground, the radio goes silent.** Rock stops the waves. Going down means cutting yourself off, unless you lay a cable, a relay at each level, or send someone to carry the word.

- **Levels**: at least 5 depths under the surface, each with its rock, ores, dangers and light. Deep ores are needed for tiers 4 and 5. Veins follow the relief and the biome, so a good prospector reads the contours.
- **Prospecting**: samples, hammer, then electronic detector. Gives a direction and a richness, never an exact map.
- **Digging** tile by tile, tunnels, shafts, ladders, then lift. Dug tiles persist and are visible to everybody present.
- **Holding the roof**: each rock has a span it can bear; props and beams extend it. Warning signs (dust, cracking sound, visible cracks) always come before a collapse. A collapse blocks, injures and can be dug out; it never destroys a stored item.
- **Air, water, light**: gas and lack of oxygen with depth, ventilation, flooding and pumps, lamps that burn fuel or cells.
- **Logistics**: carts on rails, hoists, sorting, power from the base. Work that several players share.
- **Automation with a cost**: drills and pumps consume power and wear out, progress by timestamps when nobody is there, and stop when the store is full.
- **Old mines**: abandoned networks from before the Silence, with their fauna, one boss lair, and a fragment of the Register.
- **Property and conflict**: a claim covers its depth; a neighbour may dig under unclaimed land. Raiding by tunnel follows the same rules as any raid: declared war, daily slot, offline shield.
- **Renewal**: veins run out; the world director of lot J opens new ones elsewhere, so that no region is emptied for good.

Criteria:
- tests: roof rule and flooding are pure, deterministic functions; no dig outside range, tool or claim; digging, collapse, handoff, disconnection and crash neither duplicate nor lose an item; a player is never walled in without a way out (dig by hand, slowly);
- an unloaded mine catches up by direct computation, drills included;
- a player underground does not receive entities or tiles of other levels;
- radio: no contact from a deep level, contact restored by a cable or relays, proved end to end;
- e2e: two players dig a shaft, prop a gallery, cause then clear a collapse, and bring up a deep ore;
- a large mine (10,000 dug tiles) keeps the tick within budget, with the measured figure.

## Contracts

- `ctx.terrain.refine` shapes a level (rock, old mines) before the changes of the players are applied, identically in the neighbouring process: a pure function of zone, level and seed. `zones.onLevel` only puts entities there. `zones.preload` reads `mine_tiles` and `mine_veins` before the zone exists.
- Your grounds are the bytes 128 to 175, in your own content folder. A collapse sends `damage`.
- `inv.useAt`, `inv.useOn` and `build.toggle` are shared: `ctx.use`. Moving a `rail` vehicle is yours, with `entities.move`. Draw rails, lifts and drills with a filter on `def`.
- Veins are drawn with `ctx.rng` and saved, never computed from the seed: a player can find it from what he sees of the terrain.
