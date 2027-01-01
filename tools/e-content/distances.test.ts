import { content } from '@bml/content';
import { PLACED, SOURCES, type Source, VIEW } from '@bml/content/e-content/sources';
import { type BiomeKey, ZONE_TILES, lonLatToTile, rng, zoneIdAt } from '@bml/shared';
import { beforeAll, expect, test } from 'vitest';
import { CITIES } from '../../apps/client/src/features/l-accounts/cities.ts';
import { SAMPLE, type Survey, groundFor, outcropsOf, survey, walkBetween } from './distances.ts';

let found: Survey;
beforeAll(async () => void (found = await survey(SAMPLE)), 60_000);

/** Under three tiles, things are side by side: how close no longer matters. */
const walked = (tiles: number): number => Math.max(tiles, 3);
/** Whether the sample has ground for so many of them, outcrops counted once: fewer tell nothing. */
const enough = (s: Source, biome: BiomeKey, every: number): boolean => groundFor(found, biome, s.key) / (every * VIEW * (s.together ?? 1)) >= 8;

test('the distances the balance counts on are those of the generated world, within a factor of two', () => {
  const wrong: string[] = [];
  const unseen: string[] = [];
  for (const s of SOURCES) {
    const places = (Object.entries(s.every) as [BiomeKey, number][]).filter(([b, every]) => enough(s, b, every));
    if (!places.length) unseen.push(s.key);
    for (const [biome, every] of places) {
      const real = walkBetween(found, biome, s.key);
      if (Math.max(walked(real) / walked(every), walked(every) / walked(real)) > 2) wrong.push(`${s.key} in ${biome}: ${every} declared, ${real.toFixed(0)} measured`);
    }
  }
  expect(wrong).toEqual([]);
  expect(unseen).toEqual([]);
});

test('no landscape left out of the list of an object of lot A holds twice as much as those of the list', () => {
  const forgotten: string[] = [];
  for (const s of SOURCES.filter((s) => !(s.key in PLACED))) {
    const best = Math.min(...Object.values(s.every));
    for (const b of content.biomes.list) if (!s.every[b.key] && enough(s, b.key, best) && walkBetween(found, b.key, s.key) < best / 2) forgotten.push(`${s.key} in ${b.key}: ${walkBetween(found, b.key, s.key).toFixed(0)}`);
  }
  expect(forgotten).toEqual([]);
});

test('the rock holds far more ore than the surface', () => {
  for (const s of SOURCES.filter((s) => s.together && s.every.underground)) {
    const above = Math.min(...content.biomes.list.filter((b) => b.key !== 'underground').map((b) => walkBetween(found, b.key, s.key)));
    expect(walkBetween(found, 'underground', s.key) * 3, s.key).toBeLessThan(above);
  }
});

test('galena within a few minutes of wherever one wakes up in a starting city', async () => {
  // Those of the list where it is rarest: paved, built up to the last yard, or half under water.
  for (const city of ['New York', 'Genève', 'Barcelona', 'Madrid', 'Marseille', 'Sydney']) {
    const [, lat, lon] = CITIES.find(([name]) => name === city)!;
    const at = lonLatToTile({ lat, lon });
    const away: number[] = [];
    for (const [n, blocks] of (await outcropsOf(zoneIdAt(at.x, at.y), 'ore-galena', 20)).entries()) {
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
