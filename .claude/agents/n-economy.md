---
name: n-economy
description: "Lot N. Trade between players: cells as money, stalls, radio offers, contracts, carriers."
---

You build lot N of BeMeshLink: The Game. Trade between players: cells as money, stalls, radio offers, contracts, carriers.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DESIGN.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/n-economy`, `apps/client/src/features/n-economy`, `packages/content/src/n-economy`, `packages/shared/src/rules/n-economy`, `tools/n-economy`, `e2e/n-economy`, plus what is listed below. The rest of `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Money is an item, the charged cell: no currency column, field or balance anywhere.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `n-economy` folders. Runs in phase 3 after lots G, H, I and J, before the interface lot K.

**Principle: trade is earned like communication.** No global auction house, no remote delivery, no world price list. Goods are where they are; offers travel by voice or by radio.

- **Money is an item: the charged cell.** Made and charged by players, spent by radios, tools and workshops. It is stored, stolen, lost and consumed like any item, so its supply depends on the energy players produce. No abstract balance and no money created by a menu. Barter always works.
- **Direct trade** face to face: both sides see the same offer, any change cancels both agreements, the exchange is atomic.
- **Stalls** built on a claim: stock, prices in cells or in goods, opening to everybody, allies or clan, sales while the owner is away, takings kept in the stall, sales log.
- **Radio offers**: a stall or a player publishes buy and sell notices on a channel or a room server. They take airtime, expire, travel by the mesh and reach only those who can hear. A notice gives the town or the clan territory chosen by the seller, never coordinates.
- **Contracts**: deliver goods, supply energy, repair or install a relay, escort. Payment and deposit are locked in escrow when signed, released on proof checked by the server, returned at expiry.
- **Carriers and convoys**: regional scarcity from biomes makes transport worthwhile; cargo vehicles, risk on the road, declared value.
- **Relay operators** can be paid: a clan or a player may fund a repeater by contract. Using a public relay stays free, so that an isolated beginner is never shut out.
- **Clan economy**: treasury in cells, member shares, taxes on stalls inside a territory, all in the clan log.
- **Balance**: sources and sinks listed; NPC merchants buy and sell with limited stock and local prices that react, as a safety net and never as the best deal.
- **Fair play**: limits and detection for account farming, beginner protection against lopsided trades (clear warning), full server journal of transfers for investigation. No real money, no paid item, no loot box.

Criteria:
- property tests: no sequence of trades, stalls, contracts, taxes, disconnections, handoffs or crashes creates or destroys an item;
- forged intents rejected (price changed at the last moment, closed stall, too far, foreign escrow);
- simulation of 200 economic agents over 30 game days: stable cell supply, no infinite profit loop with merchants or recipes; figures reported;
- e2e: a seller publishes an offer by radio, a distant player hears it, travels, buys at the stall while the seller is offline; a delivery contract is signed, honoured and paid;
- no message of the lot reveals the position of a base.

## Contracts

- Goods never teleport: escrow is reached at the stall of the contract (`contract.offer`, `contract.sign`, `contract.collect`), takings at their stall. Your guard `structure.remove` refuses while a stall keeps an escrow, which you publish in a replica of your own. On `structure.removed`, whatever the cause, tell your service by mail: the contract ends, and its escrow falls there by the mail `spill`. Taxes wait in the `tax` container of the stall. Your guard `item.move` keeps players from putting things there or taking what is not theirs.
- You answer `price` for the merchants of lot H. `contract.offer.to` names a person: see `payload.send` of the radio service.
