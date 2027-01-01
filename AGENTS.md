# BeMeshLink: The Game — rules for agents

Single source of truth for anyone (human or agent) changing this repository. Read `docs/ARCHITECTURE.md` before touching the server, the protocol or the radio.

## The idea that settles every design argument

**Long-distance communication is earned.** There is no global chat, no global presence list, no free notification about a far-away player. In voice range you talk; beyond it you need a radio, an antenna, energy and relays. When a detail is unspecified, pick the simplest option that respects this and add a line to `docs/DECISIONS.md`.

## Layout and ownership

| Path | Content | Owner |
|---|---|---|
| `packages/shared` | protocol, types, coordinates, relief, pure rules, names shared between modules | orchestrator only after phase 1 |
| `packages/shared/src/rules/<lot>` | pure rules of a lot, used by server and client; the radio link budget is `rules/d-radio/index.ts` | the lot |
| `packages/content/src/<lot>` | game data | the lot |
| `apps/server/src/core` | processes, bus, zones, persistence, module loader | lot B |
| `apps/server/src/modules/<lot>` | server systems, loaded automatically | the lot |
| `apps/client/src/core` | network, prediction, scene, UI kit, i18n runtime | lot C |
| `apps/client/src/features/<lot>` | client features, loaded automatically | the lot |
| `tools/<lot>` | map pipeline, atlas, bots | the lot |
| `infra/`, `compose.yaml` | Docker images, Compose, Caddy, backup | orchestrator |
| `e2e/<lot>` | Playwright specs | the lot |

Lots: `a-world`, `b-zones`, `c-render`, `d-radio`, `e-content`, `f-art`, `g-survival`, `h-combat`, `i-clans`, `j-director`, `k-interface`, `l-accounts`, `n-economy`, `o-story`, `p-mines`, `q-homes`, `r-animals`, and `m-audio` (sound and music, last). A lot writes only in its folders (plus its migrations, inside its server module). If you need a change elsewhere, make the smallest one that unblocks you, only if it cannot wait, and report it as a deviation. For `packages/shared`, do not edit: report the exact change you need, `rules/<lot>` excepted.

## Extending without editing the core

- **Server**: `apps/server/src/modules/<lot>/index.ts` exports `module: ServerModule`. Everything a module can do is in `apps/server/src/core/api.ts`.
- **Client**: `apps/client/src/features/<lot>/index.ts(x)` exports `feature: ClientFeature`. Everything is in `apps/client/src/core/api.ts`. Buttons that act on a nearby tile come from `tileActions`; a reading that an object must give (clock, compass, receiver) declares `needs`. Sounds: only emit cues (`ctx.sound.cue('step.grass', { at })`); lot M makes them heard.
- **Content**: `packages/content/src/<lot>/index.ts` exports its definitions. Ids come from `lotIds('<lot>')(n)`, 3072 per lot, and never change once on `main`. An id is used once whatever the collection (a message may say "item or structure"). Grounds and biomes are bytes: each lot that adds some has its range in `BYTE_RANGES` (`packages/content/src/ids.ts`). Biome and skill keys are fixed in `packages/shared/src/content.ts`.
- **Names between modules** (events, effects, service methods, replicas, mail, bus messages): add yours by merging from your own folder, `declare module '@bml/shared/registry' { interface ServerEvents { 'lot.thing': { id: number } } }`. Same for `Guards` in `core/api.ts`. `emit` announces, `guard`/`allowed` may refuse, `answer`/`ask` returns a value from another module.
- **One owner per thing**: `registry.ts` and `protocol/client.ts` name, beside each event, effect, question and intent, the only lot that emits or handles it. `inv.use`, `inv.useAt`, `inv.useOn` and `build.toggle` are shared: `ctx.use`, and answer true only when the use is yours. On the client, `scene.draw` is shared by kind: give `when`.
- **Tables**: the first migration already holds those planned for every lot; add columns or tables in `apps/server/src/modules/<lot>/migrations`.
- Code marked `provisional` belongs to the lot of its folder, which replaces it.

## Commands

Node 26, npm workspaces. Node runs the TypeScript sources directly: there is no server build and no `tsx`.

```
npm ci                 install
npm run infra:up       start PostgreSQL and Valkey (waits until healthy)
npm run infra:down     stop them (add `-- -v` to drop the data)
npm run dev            two server processes + the client (needs infra:up)
npm run lint           oxlint
npm run typecheck      tsc
npm test               unit tests (no service needed)
npm run test:int       integration tests (needs infra:up)
npm run build          client bundle
npm run test:e2e       Playwright (needs infra:up; starts the game itself)
npm run check          lint + typecheck + unit + build
docker compose up      the whole game on http://localhost:8080 (add `--build` after a change)
```

Ports all derive from `BML_PORT_BASE` (default 7400): PostgreSQL +0, Valkey +1, server processes +10 and +11, client +20. When several checkouts run at once, each sets its own `BML_PORT_BASE` and `COMPOSE_PROJECT_NAME` in `.env`. Never hard-code a port.

`BML_E2E_URL=http://localhost:8080 npm run test:e2e` plays against a game that already runs; specs that need the test mode or one server per browser skip themselves. Integration tests and bots use `apps/server/src/core/testing.ts` (several processes in one, and a client without a screen), browser specs use `e2e/game.ts`. `chaos.int.test.ts` kills and freezes real processes under ten players and counts the items; it prints its seed (`BML_CHAOS_SEED`, `BML_CHAOS_MS`).

## Code conventions

- TypeScript strict, ES modules, relative imports with the `.ts` extension. Only erasable syntax: no `enum`, no parameter properties, no namespaces (Node strips types, it does not compile).
- Code, comments and commits in English. Player-facing text only through i18n, always in French **and** English.
- Smallest complete change. Reuse what exists, then the standard library, then an installed dependency. A new dependency needs a reason in the PR.
- Comment only the why. A shortcut with a known limit reads `shortcut: <limit>, <when to upgrade>`.
- Every non-trivial rule has a test next to it (`foo.ts` / `foo.test.ts`). Integration tests are `*.int.test.ts`.
- Conventional commits (`feat(radio): ...`). One lot = one branch `lot/<name>` = one PR into `main`.

## Hard rules

1. **The server decides.** The client sends intentions, never results. Check range, cooldown, ownership and inventory on the server for every intent.
2. **Never leak a position.** No raw GPS position leaves the browser: not in a request, a log or the database. No client receives the position of a player or base outside its area of interest. The only exceptions on the map: repeaters whose advert the player received or that relayed their message (zoom 14 cell), clan territories, approximate direction finding.
3. **Items are conserved, and never teleport.** Treasury, escrow and takings are reached at one place: no intent moves goods between two places. Move items only through the inventory functions of the core. Everything dirty in a process is flushed in one transaction from one synchronous copy; never write an inventory on its own.
4. **Determinism.** World generation and relief use integer hashes and `+ - * /`, `Math.sqrt`, `Math.floor`. `Math.sin`, `Math.exp`, `Math.pow` and friends may differ between engines: never use them to generate terrain. Same for `Math.random` and `Date.now`: use the seeded generator and `ctx.clock`.
5. **Everything about time goes through the clock**, so that test mode can accelerate it. Test mode must refuse to start when `NODE_ENV=production`.
6. Validate everything that enters: the codec enforces bounds, the handler enforces the rules. Parameterised SQL only. Render player text with `textContent`, never as HTML.
7. Never log a token, a password, a recovery code, a message body or coordinates of a player.

## Pitfalls

- World coordinates exceed float32: keep the Pixi scene relative to the camera; never hand world coordinates to the GPU.
- Metres per tile depend on latitude. Correct only for radio. Movement, combat and weapon ranges are in tiles, the same everywhere.
- A position has a level (`Pos`: 0 is the ground, negative is below). Comparing only `x` and `y` is a bug: use the spatial queries of the core, which stay on one level.
- `near` also returns what stands behind a wall. Before telling a player about something, ask `ctx.canPerceive`; snapshots already do.
- Riders, mount and towed cart share one position and cross a border together in one transaction. Move the carrier, never a rider.
- The world wraps in X at the antimeridian and stops in Y at the poles: use the helpers in `shared/coords`.
- A neighbour entity may be a ghost owned by another process: read it, never write it. Effects on a ghost go through the bus.
- The zone owner and the process that holds the player's socket are often different.
- A player who changes process emits `player.departed` then `player.arrived`, never `player.entered`: reload there what you keep in memory about him.
- The radio network lives in one global service, not in zones: it must work where there is no player.
- PostgreSQL returns `bigint` as a string.
- Headless Chromium renders with a software GPU: never assert a frame rate in CI.
- Red `#e11d48` is reserved for radio: waves, links, messages. Errors and damage use other colours.
- Migrations are append-only and named `YYYYMMDDHHMMSS_<lot>_<what>.sql`. Never edit one that is on `main`.

## Design

`docs/DESIGN.md` is binding for everything visible or playable: a staff map read at night, the interface is earned, the dial is the one bold element, generic interface kits are refused. Look at the captures in `docs/design/` before drawing a screen. Its quality gate blocks the merge.

## Definition of done

A lot is done when:
- every criterion of its issue is proven by a command output or a screenshot, not a claim;
- `npm run check`, `npm run test:int` and `npm run test:e2e` pass on top of the latest `main`;
- its player-facing text exists in French and English;
- you launched the game and used the feature yourself;
- `docs/DECISIONS.md` holds its decisions and `docs/PROGRESS.md` is up to date;
- the report lists the files changed, the test output and every deviation, including what is missing.

`main` stays playable after every merge.
