---
name: g-survival
description: "Lot G. Survival, gathering, crafting, skills, land claims, building, power."
---

You build lot G of BeMeshLink: The Game. Survival, gathering, crafting, skills, land claims, building, power.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/g-survival`, `apps/client/src/features/g-survival`, `packages/content/src/g-survival`, `tools/g-survival`, `e2e/g-survival`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

- Health, hunger, thirst, temperature, fatigue, injuries. Death drops part of the inventory, recoverable on the spot; respawn at base.
- Gathering, mining, caves, ruins, workshops with queues that progress by timestamps, skills that grow by use.
- Land claim (with the warning about real addresses), walls, doors, chests, traps, dynamo, solar, wind, batteries, masts and antennas, crafted vehicles.
- Fast travel between own and allied bases, out of combat, when the radio network links them.
- Power reaches radio nodes through the shared contract.

## Contracts

- Health: you raise `hp` (`heal`, respawn), lot H alone lowers it. Hunger, cold and falls send `damage`. You handle `player.died` (flag, bag on the ground), the intent `respawn`, and `structure.destroyed` and `vehicle.destroyed`: drop what they held, remove them, emit `structure.removed` with the place. `build.remove` asks the guard `structure.remove`: lots I and N refuse while goods are kept there.
- `inv.use`, `inv.useAt`, `inv.useOn` and `build.toggle` are shared: `ctx.use`, and answer true only for your own objects.
- You answer `power` and `claim`, and send `node.power` at each change, when the zone loads and every minute while it is there; take the `spentWh` it answers off your battery. Each generator is an entry of `fuel`, with the end of its tank. Never call `node.set`.
- Rights: you guard `container.open`, `item.move`, `structure.use`, `tile.change`. Owner first, then the bit of `ctx.ask('homeRights')` (lot Q), then `structureAccess` and `claim.share`. `chestTake` is for `item.move`: one may look and deposit without taking.
- The core does not move boats, and a `rail` vehicle belongs to lot P.
