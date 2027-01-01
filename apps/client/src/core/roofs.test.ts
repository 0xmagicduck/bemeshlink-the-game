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

test('a courtyard or a crooked wall leaves no stain on a wide roof', () => {
  const hole = box(40, 30).map((row, y) => (y === 15 ? `${row.slice(0, 20)} ${row.slice(21)}` : row));
  // A wall in steps of two and three tiles, as the map draws those of an old town.
  const crooked = box(40, 30).map((row, y) => ' '.repeat([0, 2, 5, 3][(y >> 1) % 4]!) + row.slice(5));
  for (const rows of [hole, crooked]) {
    const { light, ridge } = plan(rows);
    const roof = (x: number, y: number): boolean => rows[y]?.[x] === '#' && rows[y + 1]?.[x] === '#' && !ridge(x, y);
    let jump = 0;
    for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) for (const [dx, dy] of [[1, 0], [0, 1]] as const) if (roof(x, y) && roof(x + dx, y + dy)) jump = Math.max(jump, Math.abs(light(x, y) - light(x + dx, y + dy)));
    expect(jump).toBeLessThan(0.08);
    // Around the courtyard it stays as flat as elsewhere.
    if (rows === hole) expect([light(18, 15), light(22, 15), light(20, 12), light(20, 17)].map((v) => Math.round(v * 100))).toEqual([80, 80, 80, 80]);
  }
});
