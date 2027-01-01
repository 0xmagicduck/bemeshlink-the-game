import { SEASON_MS, WORLD_TILES } from '@bml/shared';
import { expect, test } from 'vitest';
import { groundIn, lookOfYear } from './seasons.ts';

test('grounds follow the year, not under the tropics, and roads never do', () => {
  const north = WORLD_TILES * 0.33;
  const year = [0, 1, 2, 3].map((i) => lookOfYear(i * SEASON_MS + 1, north));
  expect(new Set(year).size).toBe(4);
  expect([0, 1, 2, 3].map((i) => lookOfYear(i * SEASON_MS + 1, WORLD_TILES / 2))).toEqual(Array(4).fill('summer'));
  expect(new Set(year.map((s) => groundIn(s, 'meadow', 0x2a6852))).size).toBe(4);
  expect(groundIn('summer', 'meadow', 0x2a6852)).toBe(0x2a6852);
  expect(groundIn('winter', 'asphalt', 0x5b6a70)).toBe(0x5b6a70);
});
