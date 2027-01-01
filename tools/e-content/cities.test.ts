import { climb } from '@bml/content/e-content/progression';
import { ZONE_TILES, lonLatToTile, zoneIdAt, zoneOrigin } from '@bml/shared';
import { expect, test } from 'vitest';
import { CITIES } from '../../apps/client/src/features/l-accounts/cities.ts';
import { GROUNDS, awayFrom, measure, measured } from './cities.ts';
import { outcropsOf } from './distances.ts';

test('from every starting city: a receiver in the first hour, a voice in about 4 h, a companion 7, a repeater 10, a continent 20', () => {
  const cities = measured();
  expect(Object.keys(cities)).toEqual(CITIES.map(([name]) => name));
  for (const [name, city] of Object.entries(cities)) {
    const steps = climb(city.start, awayFrom(city));
    for (const [n, least, most] of [[0, 0, 0.75], [1, 3, 5], [2, 6, 8.5], [3, 8, 11.5], [5, 18, 24]] as const) {
      expect(steps[n]!.hours, `${steps[n]!.key} from ${name}`).toBeGreaterThan(least);
      expect(steps[n]!.hours, `${steps[n]!.key} from ${name}`).toBeLessThan(most);
    }
    expect(steps.slice(0, 4).map((s) => s.boss), name).toEqual([undefined, undefined, undefined, undefined]);
  }
}, 60_000);

test('the distances written for the cities are those of the map', async () => {
  const now = await measure('Liège', 1);
  const { start, within } = measured()['Liège']!;
  expect(now.start).toBe(start);
  // What is nearer than the edge of the zones read again.
  for (const [biome, list] of Object.entries(within)) for (const [n, far] of list.entries()) if (far < ZONE_TILES) expect(now.within[biome as 'town']?.[n], `${GROUNDS[n]} tiles of ${biome}`).toBe(far);
}, 60_000);

test('the ores of the first radio are where the simulation goes for them, in a city without a hill or a moor', async () => {
  const [, lat, lon] = CITIES.find(([name]) => name === 'London')!;
  const centre = lonLatToTile({ lat, lon });
  const ores = ['ore-galena', 'ore-tin', 'ore-quartz'];
  const DRAWS = 9;
  const nearest = ores.map(() => Array.from({ length: DRAWS }, () => Infinity));
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const zone = zoneIdAt(centre.x + dx * ZONE_TILES, centre.y + dy * ZONE_TILES);
      const origin = zoneOrigin(zone);
      for (const [n, found] of (await outcropsOf(zone, ores, DRAWS)).entries()) {
        for (const { x, y, key } of found) nearest[ores.indexOf(key)]![n] = Math.min(nearest[ores.indexOf(key)]![n]!, Math.hypot(origin.x + x - centre.x, origin.y + y - centre.y));
      }
    }
  }
  const middle = nearest.map((d) => d.toSorted((a, b) => a - b)[Math.floor(DRAWS / 2)]!);
  // Tiles as the crow flies: one, two and three minutes of walk.
  for (const [n, most] of [240, 480, 720].entries()) expect(middle[n], ores[n]).toBeLessThan(most);
}, 60_000);
