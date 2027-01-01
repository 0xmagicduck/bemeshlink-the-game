---
name: q-homes
description: "Lot Q. Enterable buildings, homes, furniture, comfort, visits."
---

You build lot Q of BeMeshLink: The Game. Enterable buildings, homes, furniture, comfort, visits.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DESIGN.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/q-homes`, `apps/client/src/features/q-homes`, `packages/content/src/q-homes`, `packages/shared/src/rules/q-homes`, `tools/q-homes`, `e2e/q-homes`, plus what is listed below. The rest of `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

The core holds the rooms: `ctx.canPerceive` decides what leaves one, and snapshots obey it. `planBuilding` in `packages/shared/src/rules/q-homes` is provisional and yours. The client does not draw the roof of a structure built by a player yet: that is yours too.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `q-homes` folders. Runs in phase 3 after lots N, L, O and P, before the interface lot K. Walls, doors, claims and power come from lot G; ruin footprints from lot A.

**Principle: no loading screen and no separate world.** A building is a place on the map. Step through the door and the roof lifts; step out and it closes. Upper floors and cellars are levels of the same map.

### Going inside
- Every building can be entered: real OpenStreetMap footprints become ruins with rooms, doors, stairs, sometimes floors and a cellar; player houses, merchants, city buildings.
- The plan of a ruin is deterministic from its footprint and seed, always crossable, with an exit. Large buildings have a recognisable use (school, station, workshop, flats, church, shop), their own furniture, loot and small story.
- **What is inside a closed room stays there**: the server does not send its occupants or content to someone outside. Windows and open doors let see and be seen; light, sound and voices leak out.
- Shelter is real: roof and walls protect from rain, wind and cold; a lit, closed home is warm.

### A home of one's own
- Free placement on the grid: walls, partitions, doors, windows, stairs, several floors, cellar. Materials by tier, each with its look.
- Floors, wallpaper, paint and dyes, rugs, curtains, lamps with a warm colour, signs and framed texts (moderated).
- At least 120 furnishings in 8 coherent styles, crafted, found in ruins or bought from players; each rotates, and sits, lights, stores, heats, grows, plays or displays something. No renamed filler.
- **Memory on the walls**: contact cards, boss trophies, map sheets walked, fragments, letters received by radio.
- **The radio desk** is the heart of the house: station, antenna lead, logbook, arranged by the player.
- Comfort comes from a lived-in room (bed, warmth, light, table, company), improves rest and recovery, and has a ceiling: a nice small house is as good as a palace.
- Editing mode: ghost preview, clear reason for a refusal, undo, move without destroying, copy a plan; comfortable with a thumb and with the keyboard. Nothing is lost when removing.
- Rights by person or group: enter, use, store, decorate. Guests can leave a note. Visits only by going there.

Criteria:
- test: every generated building has a path from a door to each room and each floor; same bytes for the same input;
- test: no frame sent to a player outside reveals an occupant or a container of a closed room;
- placement checked by the server (claim, rights, materials, blocked way out); no item duplicated or lost by placing, moving, undoing, raid, decay, crash;
- a house of 500 pieces and a street of 20 houses keep tick and display within budget, with figures;
- e2e: enter a ruin, climb a floor, search it; build and furnish a two-floor house, invite someone, refuse somebody else;
- captures at both sizes of a ruin, a modest home and a rich one, passing the quality gate of `docs/DESIGN.md`.

## Contracts

- `ctx.terrain.refine` shapes an interior before the changes of the players are applied, identically in the neighbouring process. `zones.preload` reads `home_rights` before the zone exists.
- You answer `homeRights`: lot G grants what the bits allow. `ctx.roomOf` gives the room for the question `room`.
- Your grounds are the bytes 176 to 239. Draw your furniture with a filter on `def`: `structure` is shared.
