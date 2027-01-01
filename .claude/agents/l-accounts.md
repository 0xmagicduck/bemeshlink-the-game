---
name: l-accounts
description: "Lot L. Accounts, sessions, moderation, privacy, administration."
---

You build lot L of BeMeshLink: The Game. Accounts, sessions, moderation, privacy, administration.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/l-accounts`, `apps/client/src/features/l-accounts`, `packages/content/src/l-accounts`, `tools/l-accounts`, `e2e/l-accounts`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

- One-click guest, convertible to nickname + password with a recovery code. No external service.
- Account export and deletion, block, report, message filter, rate limits, admin tools with an audit log.
- Privacy tests: no raw position in requests, database or logs; no position outside the area of interest in any frame a client receives.
- Location explanation screen before the browser prompt; refusal leads to picking a point, blurred the same way.
- Limits per address: `ctx.guard('connect', ip => ...)` for sockets, `session.ip` in your handlers for guests, logins and spawns. Keep `error.banned` (the client keeps its token) and the revocation of the token at logout.
