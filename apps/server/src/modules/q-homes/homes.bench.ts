import { content } from '@bml/content';
import { type Vec, ZONE_TILES, chunkIdAt, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { TICK_MS } from '../../core/clock.ts';
import { TestClient, startGame } from '../../core/testing.ts';
import type { PlayerEnt } from '../../core/world.ts';

/**
 * A house of 500 pieces, then a street of twenty houses, with 40 players who walk through them, in a real process with every
 * module. Needs `npm run infra:up`. `node --env-file-if-exists=.env apps/server/src/modules/q-homes/homes.bench.ts`. A tick has 100 ms.
 */
const game = await startGame('homes_bench', 1);
const core = game.cores[0]!;
const { world } = core;
const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const zone = zoneOf(zoneIdAt(liege.x, liege.y));
const middle = { x: Math.floor((zone.x + 0.5) * ZONE_TILES), y: Math.floor((zone.y + 0.5) * ZONE_TILES) };
const clients = await Promise.all(Array.from({ length: 40 }, (_, i) => TestClient.guest(game.ports[0]!, { x: middle.x + (i % 10), y: middle.y + Math.floor(i / 10) })));
const owner = clients[0]!.id;
const furniture = content.structures.list.filter((s) => s.furniture && s.size.w === 1 && s.solid);
let pieces = 0;
const build = (key: string, x: number, y: number): void => {
  const def = content.structures.need(key);
  const e = core.spawn({ kind: 'structure', def: def.id, pos: { x: x + 0.5, y: y + 0.5, level: 0 }, ...(def.slots && { containers: [{ kind: 'chest' as const, slots: def.slots }] }), comps: { hp: { now: def.hp, max: def.hp }, build: { rot: 0, tier: 1, decay: 0, owner, access: 'everyone' }, ...(def.opens && { open: true }), ...(def.light && { power: { on: true, supplied: true } }) } }, 'q-homes')!;
  core.emit('structure.built', { entity: e.id, structure: key, by: owner });
  pieces++;
};
/** Walls, a roof, and a piece on every other tile until there are `n`. */
function house(x: number, y: number, w: number, h: number, n: number): void {
  const before = pieces;
  for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) world.setTile({ x: x + dx, y: y + dy, level: 0, ground: content.grounds.need('meadow').id, object: 0 });
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
    const edge = !dx || !dy || dx === w - 1 || dy === h - 1;
    build('thatch-roof', x + dx, y + dy);
    if (edge) build(dy === h - 1 && dx === 2 ? 'plank-door' : (dx + dy) % 4 ? 'plank-wall' : 'shutter-window', x + dx, y + dy);
  }
  for (let dy = 1; dy < h - 1; dy++) for (let dx = 1; dx < w - 1; dx++) if (pieces - before < n && (dx + dy) % 2) build(furniture[(dx * 7 + dy) % furniture.length]!.key, x + dx, y + dy);
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const quantile = (list: number[], q: number): string => `${list.toSorted((a, b) => a - b)[Math.floor(list.length * q)]!.toFixed(2)} ms`;
async function measure(what: string, from: Vec, w: number, h: number): Promise<void> {
  const bodies = clients.map((c) => world.players.get(c.id) as PlayerEnt);
  core.ticks.ms.length = 0;
  for (let t = 0; t < 120; t++) {
    for (const [i, p] of bodies.entries()) world.place(p, { x: from.x + 0.5 + ((t * 0.64 + i * 3.7) % w), y: from.y + 1.5 + (i % (h - 2)), level: 0 });
    await wait(TICK_MS);
  }
  const ticks = core.ticks.ms.slice(5);
  console.log(`${what}: ${pieces} pieces, ${clients.length} players, ${new Set(bodies.map((p) => chunkIdAt(p.pos.x, p.pos.y, 0))).size} chunks; tick p50 ${quantile(ticks, 0.5)}, p95 ${quantile(ticks, 0.95)}, worst ${quantile(ticks, 0.999)}`);
}
await wait(1500);
await measure('nothing built', middle, 24, 12);
house(middle.x - 10, middle.y - 8, 20, 16, 500);
await wait(1500);
await measure('one house', { x: middle.x - 10, y: middle.y - 8 }, 20, 16);
pieces = 0;
for (let i = 0; i < 20; i++) house(middle.x - 60 + (i % 10) * 12, middle.y + 20 + Math.floor(i / 10) * 12, 9, 7, 9 * 7 + 28 + 16);
await wait(1500);
await measure('street of twenty', { x: middle.x - 60, y: middle.y + 20 }, 120, 20);
await Promise.all(clients.map((c) => c.close()));
await game.stop();
process.exit(0);
