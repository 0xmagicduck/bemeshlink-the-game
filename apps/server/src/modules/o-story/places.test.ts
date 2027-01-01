import { content } from '@bml/content';
import { type Pos, type ZoneTerrain, distance, emptyTerrain, heightAt, lonLatToTile, rng, zoneIdAt, zoneOrigin } from '@bml/shared';
import { expect, test } from 'vitest';
import { proceduralTerrain } from '../a-world/procedural.ts';
import { choosePlace } from './places.ts';

const at = (lon: number, lat: number): Pos => ({ ...lonLatToTile({ lon, lat }), level: 0 });
const all = (ground: string): ZoneTerrain => {
  const t = emptyTerrain();
  t.ground.fill(content.grounds.need(ground).id);
  return t;
};
const drawn = new Map<number, ZoneTerrain>();
/** What the game draws where there is no map. */
const bare = async (zone: number): Promise<ZoneTerrain> => drawn.get(zone) ?? drawn.set(zone, await proceduralTerrain(zone, 1, 0)).get(zone)!;
const places = content.stories.list.flatMap((s) => s.steps.flatMap((p) => (p.place ? [{ story: s.key, place: p.place }] : [])));

test.each([
  ['the open sea', at(-30, 45), () => all('sea')],
  ['a desert', at(20, 25), () => all('sand')],
  ['rock without an opening', at(4.35, 50.85), () => all('rock')],
  ['a country without a map', at(4.35, 50.85), bare],
  ['the antimeridian', at(179.9999, -16), () => all('grass')],
  ['the last row of the world', at(10, -85.05), () => all('ice')],
])('every place of every story resolves in %s, at the distance that was written', async (_name, from, terrain) => {
  for (const [i, { story, place }] of places.entries()) {
    const p = await choosePlace(from, place, rng(7, i), async (zone) => terrain(zone));
    expect(Number.isFinite(p.x) && Number.isFinite(p.y), story).toBe(true);
    // The pole stops the ring: nearer is all one can do there.
    expect(distance(from, p), story).toBeLessThanOrEqual(place.distance[1] + 20);
    if (from.y < 8_000_000) expect(distance(from, p), story).toBeGreaterThanOrEqual(Math.max(place.distance[0] - 20, 0));
  }
  // Some thirty landscapes are drawn: slow on a busy machine.
}, 60_000);

test('a village is taken when there is one, then the second wish, then anywhere', async () => {
  const from = at(4.35, 50.85);
  const wish = { distance: [100, 900] as const, prefer: [{ poi: 'village' as const }, { poi: 'ruin' as const }] };
  const town = (kind: 'village' | 'ruin'): ((z: number) => Promise<ZoneTerrain>) => async (zone) => ({ ...all('grass'), pois: [{ kind, x: from.x + 300, y: from.y, level: 0, radius: 9 }].filter(() => zone > 0) });
  for (const kind of ['village', 'ruin'] as const) expect(distance(await choosePlace(from, { ...wish, distance: [...wish.distance] }, rng(3), town(kind)), { x: from.x + 300, y: from.y })).toBeLessThan(3);
  const both = async (): Promise<ZoneTerrain> => ({ ...all('grass'), pois: [{ kind: 'ruin', x: from.x - 300, y: from.y, level: 0, radius: 9 }, { kind: 'village', x: from.x + 300, y: from.y, level: 0, radius: 9 }] });
  expect((await choosePlace(from, { ...wish, distance: [...wish.distance] }, rng(3), both)).x).toBeGreaterThan(from.x);
});
test('a hill is above what surrounds it, and nobody is sent into the water when there is a bank', async () => {
  const from = at(4.35, 50.85);
  const p = await choosePlace(from, { distance: [100, 900], prefer: [{ height: 'hill' }] }, rng(5), async () => all('grass'));
  const mean = (heightAt(p.x + 120, p.y) + heightAt(p.x - 120, p.y) + heightAt(p.x, p.y + 120) + heightAt(p.x, p.y - 120)) / 4;
  expect(heightAt(p.x, p.y)).toBeGreaterThan(mean);
  const bank = all('water');
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) if ((x >> 3) % 2) bank.ground[y * 512 + x] = content.grounds.need('grass').id;
  const dry = await choosePlace(from, { distance: [100, 900], prefer: [] }, rng(5), async () => bank);
  expect((Math.floor(dry.x) >> 3) % 2).toBe(1);
});
test('open ground is better than a yard nobody can get into', async () => {
  const here = zoneOrigin(zoneIdAt(at(4.35, 50.85).x, at(4.35, 50.85).y));
  const from = { x: here.x + 256.5, y: here.y + 256.5, level: 0 };
  const yards = all('bedrock');
  // One free tile in eight, each behind its walls, and a strip of fields.
  const field = (x: number): boolean => x % 128 < 32;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) if (field(x) || (x % 8 === 4 && y % 8 === 4)) yards.ground[y * 512 + x] = content.grounds.need('grass').id;
  for (let seed = 0; seed < 8; seed++) expect(field(Math.floor((await choosePlace(from, { distance: [40, 180], prefer: [] }, rng(seed), async () => yards)).x) % 512), `seed ${seed}`).toBe(true);
});
