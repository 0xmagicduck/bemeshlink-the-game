import { content } from '@bml/content';
import { PLACED, SOURCES } from '@bml/content/e-content/sources';
import { type BiomeKey, ZONE_TILES, lonLatToTile, rng, zoneIdAt } from '@bml/shared';
import { beforeAll, expect, test } from 'vitest';
import { CITIES } from '../../apps/client/src/features/l-accounts/cities.ts';
import { ENOUGH, type Survey, due, outcropsOf, surveyApart, walkBetween, wrongBy } from './distances.ts';

let found: [group: string, Survey][];
beforeAll(async () => void (found = await Promise.all((['cities', 'country'] as const).map(async (g): Promise<[string, Survey]> => [g, await surveyApart(g)]))), 120_000);

/** Too little ground in the whole world of the sample to judge: nobody fishes through the ice near a starting city. */
const UNJUDGED = ['fishing-spot in snowfield'];

test('the distances the balance counts on are those of the generated world, within a factor of two, in cities and in the country', () => {
  const wrong: string[] = [];
  const unjudged: string[] = [];
  for (const s of SOURCES) {
    for (const [biome, every] of Object.entries(s.every) as [BiomeKey, number][]) {
      const places = found.filter(([, g]) => due(g, biome, s, every) >= ENOUGH);
      if (!places.length) unjudged.push(`${s.key} in ${biome}`);
      for (const [group, g] of places) {
        const real = walkBetween(g, biome, s.key);
        if (wrongBy(real, every) > 2) wrong.push(`${s.key} in ${biome}, ${group}: ${every} declared, ${real.toFixed(0)} measured`);
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(unjudged).toEqual(UNJUDGED);
});

test('no landscape left out of the list of an object of lot A holds twice as much as those of the list', () => {
  const forgotten: string[] = [];
  for (const s of SOURCES.filter((s) => !(s.key in PLACED))) {
    const best = Math.min(...Object.values(s.every));
    for (const b of content.biomes.list) for (const [group, g] of found) if (!s.every[b.key] && due(g, b.key, s, best) >= ENOUGH && walkBetween(g, b.key, s.key) < best && wrongBy(walkBetween(g, b.key, s.key), best) > 2) forgotten.push(`${s.key} in ${b.key}, ${group}: ${walkBetween(g, b.key, s.key).toFixed(0)}`);
  }
  expect(forgotten).toEqual([]);
});

test('the rock holds far more ore than the surface', () => {
  for (const [, g] of found) {
    for (const s of SOURCES.filter((s) => s.together && s.every.underground)) {
      const above = Math.min(...Object.keys(s.every).filter((b) => b !== 'underground').map((b) => walkBetween(g, b as BiomeKey, s.key)).filter((d) => d > 0));
      expect(walkBetween(g, 'underground', s.key) * 3, s.key).toBeLessThan(above);
    }
  }
});

test('galena within a few minutes of wherever one wakes up in a starting city', async () => {
  // Those of the list where it is rarest: paved, built up to the last yard, or half under water.
  for (const city of ['New York', 'Genève', 'Barcelona', 'Madrid', 'Marseille', 'Sydney']) {
    const [, lat, lon] = CITIES.find(([name]) => name === city)!;
    const at = lonLatToTile({ lat, lon });
    const away: number[] = [];
    for (const [n, blocks] of (await outcropsOf(zoneIdAt(at.x, at.y), ['ore-galena'], 10)).entries()) {
      expect(blocks.length, city).toBeGreaterThan(0);
      const r = rng(n);
      for (let k = 0; k < 20; k++) {
        const [x, y] = [r.int(0, ZONE_TILES - 1), r.int(0, ZONE_TILES - 1)];
        away.push(Math.min(...blocks.map((b) => Math.hypot(b.x - x, b.y - y))));
      }
    }
    // In tiles as the crow flies: half of them under a minute of walk, nearly all under two.
    away.sort((a, b) => a - b);
    expect([away[away.length / 2]! < 240, away[Math.floor(away.length * 0.95)]! < 480], `${city}: ${away[away.length / 2]!.toFixed(0)}, ${away[Math.floor(away.length * 0.95)]!.toFixed(0)}`).toEqual([true, true]);
  }
}, 60_000);
