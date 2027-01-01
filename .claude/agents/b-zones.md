---
name: b-zones
description: "Lot B. Server core: processes, bus, zone leases, borders, handoff, persistence, item integrity."
---

You build lot B of BeMeshLink: The Game. Server core: processes, bus, zone leases, borders, handoff, persistence, item integrity.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/b-zones`, `apps/client/src/features/b-zones`, `packages/content/src/b-zones`, `tools/b-zones`, `e2e/b-zones`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `apps/server/src/core`, `tools/b-zones` (load bots).

- Item conservation under trade, death, disconnection, handoff and kill -9: property tests and an integration test that kills a process.
- Players see and hit each other across a process border.
- 500 bots of which 100 in one zone: tick p95 under 50 ms, measured by a command.
- Lease loss fences writes. A zone reloads and catches up from its timestamps.

## Contracts

- `ctx.use` shares an intent between lots, `terrain.refine` shapes a level in every process that needs it, `zones.preload` reads tables before a zone exists, `player.departed` and `player.arrived` frame a handoff. `contracts.int.test.ts` keeps them true.
