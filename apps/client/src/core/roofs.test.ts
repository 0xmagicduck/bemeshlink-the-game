import { expect, test } from 'vitest';
import { roofSlope } from './roofs.ts';

/** `#` is under a roof; the last row of each column is a front wall. */
const plan = (rows: string[]) => roofSlope((x, y) => rows[y]?.[x] === '#');
const box = (w: number, h: number): string[] => Array.from({ length: h }, () => '#'.repeat(w));

test('a house has one ridge, and a slope lighter towards the front than towards the back', () => {
  const { light, ridge } = plan(box(8, 6));
  const ridges = [...Array(8 * 6).keys()].filter((i) => ridge(i % 8, Math.floor(i / 8)));
  expect(ridges).toEqual([...Array(8).keys()].map((x) => 2 * 8 + x));
  expect(light(4, 4)).toBeGreaterThan(light(4, 0) + 0.1);
  expect(light(0, 2)).toBeGreaterThan(light(7, 2) + 0.1);
});

test('a building across the grid has no ridge in pieces, and no tile is lighter than its drawing', () => {
  const stairs = Array.from({ length: 24 }, (_, y) => ' '.repeat(y) + '#'.repeat(9));
  for (const rows of [stairs, box(30, 30), box(3, 3)]) {
    const { light, ridge, deep } = plan(rows);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 34; x++) {
      if (rows !== stairs) expect(light(x, y)).toBeLessThanOrEqual(1);
      else expect([ridge(x, y), light(x, y) <= 1]).toEqual([false, true]);
      if (rows.length === 3) expect(deep(x, y)).toBe(false);
    }
  }
  // Wide, it is flat: something may stand there.
  expect(plan(box(30, 30)).deep(15, 15)).toBe(true);
});
