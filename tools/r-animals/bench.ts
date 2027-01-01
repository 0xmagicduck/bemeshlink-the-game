import { content } from '@bml/content';
import { ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { TestClient, clearRow, startGame } from '../../apps/server/src/core/testing.ts';

/**
 * What a farm costs: one process, a farm of 100 animals with its troughs, a herd of 50 loose ones beside it, and somebody who looks.
 * Needs `npm run infra:up`.
 *
 *   node --env-file-if-exists=.env tools/r-animals/bench.ts [seconds]
 */
const SECONDS = Number(process.argv[2] ?? 30);
const FARM = { cow: 20, sheep: 20, hen: 25, goat: 10, pig: 10, horse: 5, dog: 5, pigeon: 5 };
const WILD = { horse: 20, cow: 15, sheep: 15 };
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const place = lonLatToTile({ lon: 5.57, lat: 50.63 });
const zone = zoneOf(zoneIdAt(place.x, place.y));

const game = await startGame('bench_animals', 1);
const core = game.cores[0]!;
const measure = async (): Promise<{ middle: number; p95: number; p99: number }> => {
  await pause(3000);
  const from = core.tick;
  await pause(SECONDS * 1000);
  const ms = core.ticks.ms.slice(-(core.tick - from)).toSorted((a, b) => a - b);
  const at = (q: number): number => ms[Math.floor(ms.length * q)]!;
  return { middle: at(0.5), p95: at(0.95), p99: at(0.99) };
};
const told = (name: string, m: Awaited<ReturnType<typeof measure>>): void => console.log(`${name}: tick median ${m.middle.toFixed(2)} ms, p95 ${m.p95.toFixed(2)} ms, p99 ${m.p99.toFixed(2)} ms; animals alone, mean ${core.hooks.gauges.get('animals_tick_ms')!().toFixed(2)} ms`);

const at = { x: (zone.x + 0.5) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES };
const c = await TestClient.guest(game.ports[0]!, at);
await c.command('tp', at.x, at.y);
await pause(3000);
const y = clearRow((tx, ty) => core.world.blocked(tx, ty, 0), Math.floor(at.x), Math.floor(at.y), 14) + 0.5;
await c.command('tp', at.x, y);
await pause(1000);
const loose = [...core.world.entities.values()].filter((e) => e.kind === 'animal').length;
told(`before, with the ${loose} strays of the land`, await measure());
await c.command('give', content.items.need('hay').id, 50);
for (const dx of [-8, 0, 8]) {
  await c.command('animal', 'water-trough', dx, -4);
  await c.command('animal', 'hay-rack', dx, 4);
}
for (const [key, n] of Object.entries(FARM)) await c.command('animal', key, n, 'tame');
for (const [key, n] of Object.entries(WILD)) await c.command('animal', key, n, 'wild');
const all = [...core.world.entities.values()].filter((e) => e.kind === 'animal');
console.log(`${all.filter((e) => e.comps.animal?.keeper).length} on the farm, ${all.filter((e) => !e.comps.animal?.keeper).length} loose`);
told('with them', await measure());
await c.close();
await game.stop();
process.exit(0);
