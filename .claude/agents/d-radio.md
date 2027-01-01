---
name: d-radio
description: "Lot D. Radio: propagation, mesh protocol, stations, HF, interception, jamming, direction finding."
---

You build lot D of BeMeshLink: The Game. Radio: propagation, mesh protocol, stations, HF, interception, jamming, direction finding.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/d-radio`, `apps/client/src/features/d-radio`, `packages/content/src/d-radio`, `tools/d-radio`, `e2e/d-radio`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

The most polished system of the game.

- Progression: crystal receiver (listen only), VHF handheld, LoRa mesh companion, repeater, room server, HF station. NPC beacons audible within the first hour anywhere.
- Link budget is a pure tested function: power, gain, height, frequency, obstacles along the relief, weather, noise. HF depends on day, night and solar storms.
- Mesh as MeshCore behaves publicly: adverts, first message flooded by repeaters, then the learned direct route; companions never relay; shared-key channels; room servers with history; duty cycle.
- The player sees the message progress hop by hop on the map, with delay, signal quality and failures.
- Transmitting exposes: clear channel listening, jamming, bearings.
- The network lives in the global `radio` service and works across zones without players. Callsigns are fictional and cannot be mistaken for real ones.

## Contracts

- You call `node.set` for structures, on `structure.built` and `structure.changed`, for the sets players carry and for your own beacons. Lots O and J call it for their characters and cities: `beacon` is then the key to give in `radio.received` and `radio.delivered`. What feeds the node comes from `ctx.ask('power')`, answered by lot G. Nodes of one `installation` share one charge. `node.power` answers what transmissions drew.
- People are named by callsign, one owner each. `person` resolves it, among what the player received, for lots I, L and N; no client ever gets the player id behind it.
- `beacon.say` lets lot O make a character speak: it reaches the listeners as a `line`, an i18n key, with `whole` true when it was a packet. Same for your own beacons: no text in one language only.
- `payload.send` carries a fragment, a clan invitation or a contract like a message, and ends in the effect `radio.payload`.
- `inv.useOn` through `ctx.use`: pairing a radio, and laying a cable from one node to another. `linked` takes nodes or structures.
- Who hears, and every strength given to a client or to another service, come from `shownSignal`; what the sender learns comes from `acknowledged`. Never from `linkBudget`, which only serves to preview a site; keep their tests. A site counts by its cell, the height of its mast, its power and its gain. Bearings draw their error with `ctx.rng` and keep it per pair of places, so that repeating a bearing does not narrow it.
