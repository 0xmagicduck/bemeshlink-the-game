---
name: i-clans
description: "Lot I. Clans, roles, alliances, wars, treasury, territory, encrypted channel, diplomatic log."
---

You build lot I of BeMeshLink: The Game. Clans, roles, alliances, wars, treasury, territory, encrypted channel, diplomatic log.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/i-clans`, `apps/client/src/features/i-clans`, `packages/content/src/i-clans`, `tools/i-clans`, `e2e/i-clans`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

- Creation, invitations, roles with fine permissions, shared chest and treasury, territory, channel whose key changes at each exclusion.
- Alliances, non-aggression pacts, wars with notice, daily slot and end conditions, diplomatic log.
- Leaving a clan does not leave the current war.
- Clan news follows the central idea: no free long-distance chat.
- e2e: clan, alliance, war, raid, exclusion with key change.

## Contracts

- Goods never teleport. A clan has one treasury structure; deposit, withdrawal, payout and `clan.collect` are refused out of its reach, and its content is only shown there. Put its entity, and whether it is empty, in the `clan` replica. Your guard `structure.remove` refuses while it is not. On `structure.removed`, whatever the cause, tell your service by mail: the content, and any deposit that arrives later, falls there by the mail `spill`. A tax waits in the `tax` container of the stall until a member carries it.
- `clan.invite` names a person: in voice range by entity, otherwise by callsign (`radio` service, `person` then `payload.send`). The invitation by radio may be lost.
