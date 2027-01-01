---
name: h-combat
description: "Lot H. Mobs, bosses, NPC merchants, melee and ranged combat, PvP protections, raids."
---

You build lot H of BeMeshLink: The Game. Mobs, bosses, NPC merchants, melee and ranged combat, PvP protections, raids.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/h-combat`, `apps/client/src/features/h-combat`, `packages/content/src/h-combat`, `tools/h-combat`, `e2e/h-combat`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

- 30 mob types and 5 bosses with distinct behaviours; merchants.
- Combat resolved by the server, across process borders too.
- Beginner protection lost at the first attack on a player. Raids only in declared wars, in the daily slot fixed at notice, during which the offline shield does not apply. The avatar stays 60 s after a combat disconnection. 60 s of invulnerability after respawn, lost when attacking.
- Forged intents (range, cooldown, ammunition, through walls) are rejected and tested.

## Contracts

- You alone handle `damage`, for every kind of entity: guard `attack`, armour and resistances, `hp`, then `player.died`, `mob.killed`, `structure.destroyed`, `vehicle.destroyed` or `animal.killed`. Lot G handles death and respawn of players, and the wreck of structures and vehicles; lot R the animals. You remove your mobs and drop their loot.
- Merchants: multiply a price by `ctx.ask('price')` (lot N), to show it and again to sell; a stale `revision` is refused.
- Spawns follow `ctx.replica('region').get(regionOf(zone))`, by lot J.
- Draw `structure` and `npc` with a filter: other lots draw them too.
