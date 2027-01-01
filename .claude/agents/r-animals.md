---
name: r-animals
description: "Lot R. Taming, livestock, breeding, mounts, dogs, carrier pigeons."
---

You build lot R of BeMeshLink: The Game. Taming, livestock, breeding, mounts, dogs, carrier pigeons.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DESIGN.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/r-animals`, `apps/client/src/features/r-animals`, `packages/content/src/r-animals`, `packages/shared/src/rules/r-animals`, `tools/r-animals`, `e2e/r-animals`, plus what is listed below. The rest of `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

The core holds riding, for mounts and vehicles alike: `ctx.riding`, `CarrierDef`, guard `ride.mount`. The live state of an animal is in its entity (`ctx.data`); the table `animals` is only the register of births. Led animals cross a process border by `ctx.entities.move`.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `r-animals` folders. Runs in phase 3 alongside lot Q, after N, L, O and P, before the interface lot K. Wild fauna and its behaviours come from lot H, vehicles and crops from lot G.

**Principle: an animal is a companion with needs, not a machine.** It knows its keeper, it gets hungry, and it goes where wheels cannot.

- **Taming**: approach, feed, gain trust, by species. Never instant, never a random draw alone. Trust is kept, and lost by neglect.
- **Livestock**: at least 8 species (hens, sheep, goats, cows, pigs, rabbits, bees, and one invented by the world after the Silence), giving eggs, wool, milk, honey, manure, leather, tallow. Pens, troughs, shelters, pasture that wears out and grows back.
- **Breeding**: inherited traits (hardiness, yield, coat, temper) with a simple readable rule, age, limits per claim. Improvement takes generations and has a ceiling.
- **Mounts**: at least 5 (horse, donkey, large deer, ox, and a rare one tied to a region), with saddle, harness and bags visible on the sprite. Faster than walking, 8 to 13 tiles/s: slower than a good vehicle on a road, better in forest, slope, mud and snow. Stamina, fear of fire and gunshots, whistle that only works in voice range.
- **Draught and pack**: carts and pack trains for the convoys of lot N.
- **Dogs and cats**: a dog warns of an approach, follows a track, guards a pen; a cat keeps rodents out of the stores.
- **Carrier pigeons**: a slow letter, carried to the one loft where the bird was raised. It works without energy and cannot be jammed or located by radio, but it can be lost to weather or a predator. Reaches only a place the sender has really visited.
- **Care**: hunger, water, cold, illness, wounds. An animal whose player is away lives from its trough and pasture by direct computation, becomes weak, then leaves; it does not die silently because its owner was offline.
- **PvP and theft**: protected like the rest of a base (claim, offline shield, declared war). A mount killed or stolen on the road follows the combat rules.
- **Tone**: slaughter is possible, brief and never gory; every recipe that needs it has another way.

Criteria:
- tests: inheritance, hunger and production are pure, deterministic functions; an unloaded zone catches up without replaying ticks; no animal or product duplicated or lost by breeding, mounting, handoff at full speed between two processes, disconnection or crash;
- speed and terrain checked by the server, prediction stays smooth while riding;
- levels: an animal follows by a ramp, not by a ladder; a closed stable hides its content like any room;
- e2e: tame, feed, breed, then ride across a process border; send a pigeon and receive the letter;
- a farm of 100 animals and a herd of 50 in the wild keep the tick within budget, with the figure;
- every species has its sprite in 4 directions and its voice (lot M).

## Contracts

- You handle `animal.killed`, emitted by lot H: drop what it carried, remove it, emit `animal.lost`. Neglect sends `damage`.
- `inv.useOn` is shared: `ctx.use`. Troughs and lofts are drawn with a filter on `def`.
- A `letter` may be delivered before `dueAt`: keep it in the data of the zone until then.
