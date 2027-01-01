---
name: o-story
description: "Lot O. Story, quests, notebook, characters, factions and written texts."
---

You build lot O of BeMeshLink: The Game. Story, quests, notebook, characters, factions and written texts.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DESIGN.md`, `docs/STORY.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/o-story`, `apps/client/src/features/o-story`, `packages/content/src/o-story`, `packages/shared/src/rules/o-story`, `tools/o-story`, `e2e/o-story`, plus what is listed below. The rest of `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `o-story` folders. Runs in phase 3 with lots N and L, after G, H, I and J, before the interface lot K. Binding: `docs/STORY.md` and `docs/DESIGN.md`.

**Principle: a quest is something heard, found or asked, never a marker.** It starts from a voice on the radio, a place, an object or a person. The player keeps notes in a **notebook** written in the character's words: what was heard, who said it, roughly where. No arrow, no exclamation mark over a head, no daily quest.

- **First hour**: the story is the tutorial. Survive a night, build the crystal receiver, hear the Carrier, then a voice, then answer. Each step teaches by need.
- **Main story**: six chapters shared by the whole world, driven by the network players build (see the director and city reconnection of lot J). A player who arrives late can live earlier chapters as local stories and knows where the world stands from the chronicle.
- **Fragments of the Register**: scattered by region, some only readable when combined with one held by somebody else, passed on by radio or hand to hand.
- **People**: at least 12 recurring characters with a voice, a routine, needs, and a memory of what the player did for them; 4 factions with a standing that changes prices, access, danger and dialogue.
- **Side stories**: at least 40 written ones, each with a real choice or a consequence visible in the world, using gathering, crafting, radio, combat, trade or travel. At least 10 cannot be done alone.
- **Regional requests** generated from the real state of the world (a dead relay, a shortage, a threatened village): always true, always useful, never filler. Kept distinct from written stories.
- **Places that tell**: ruins, caves and bosses each carry a short story through objects and layout.
- **Ending**: the collective choice, resistant to account farming, with a durable effect on the world and the chronicle.

Criteria:
- test: every story can be started and finished, no dead end, every reference (item, place, character, faction) exists, every reward is obtainable once only;
- a written place resolves everywhere on the world map, including at sea, in a desert and without map data;
- server authority: progress, choices and rewards cannot be forged or replayed; death, handoff, disconnection and crash keep the progress;
- e2e: first hour from nothing to the first answer; a two-player fragment; a chapter that opens after cities are linked; a choice whose effect is seen by another player;
- all text written in French and English, read aloud once for tone; no text longer than three sentences outside a found document;
- a story text never contains the position of a player.

## Contracts

- A character speaks on the air with `beacon.say`: a key and its parameters, read by each in his language. You declare the radio node of each character (`node.set` of the radio service, `beacon` = its key), at its resolved `home`, with an id from `ctx.newId()` that you keep. `radio.delivered` says with `beacon` that he was answered. A fragment travels by `payload.send` and arrives as the effect `radio.payload`.
- `ctx.terrain.read` answers for any place, loaded or not: resolve a `StoryPlace` with it. A character has a `home`, the same for everybody.
- `inv.use` is shared (`ctx.use`): reading is yours.
