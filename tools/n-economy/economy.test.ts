import { content } from '@bml/content';
import { MONEY } from '@bml/shared/rules/n-economy/index';
import { expect, test } from 'vitest';
import { WHEEL_W, live, loops } from './economy.ts';

test('no way around merchants and recipes makes money, however one turns', () => {
  expect(loops()).toEqual([]);
  // Charging is where cells are born: it must always eat some of the cases.
  const { input, output } = content.recipes.need(MONEY);
  expect(output[0]!.qty).toBeLessThan(input[0]!.qty);
  // It does find them when there are some: merchants who ask half and pay double.
  expect(loops(0.45, 2.3).length).toBeGreaterThan(0);
});

test('two hundred people, thirty days: prices hold, nobody mints at a merchant, and each charge is paid in current', () => {
  // Each day counts every cell against what was made and spent, and throws for one too many.
  const days = live();
  expect(days).toHaveLength(30);
  for (const d of days) {
    expect(d.price).toBeGreaterThan(0.5);
    expect(d.price).toBeLessThan(1.5);
    expect(d.sales).toBeGreaterThan(40);
    // 25 Wh for nine cells, out of the wheels of forty makers and nowhere else.
    expect(d.energyWh).toBeCloseTo((d.minted / 9) * 25, 6);
  }
  const sum = (k: 'minted' | 'paidByMerchants' | 'energyWh'): number => days.reduce((n, d) => n + d[k], 0);
  expect(sum('energyWh')).toBeLessThan(40 * WHEEL_W * 2 * days.length);
  expect(sum('paidByMerchants')).toBeLessThan(sum('minted') / 4);
});

test('the supply of cells is stable: a world that has lived keeps its own for thirty days, and poor or rich, all come to the same', () => {
  const lived = live(200, 30, 15);
  for (const d of lived.slice(9)) expect(Math.abs(d.cells / lived[9]!.cells - 1), `day ${d.day}`).toBeLessThan(0.05);
  // An empty world fills for forty days first. Nothing is asserted of its thirtieth day: it is still growing.
  const worlds = [0, 15, 60].map((start) => live(200, 90, start));
  for (const w of worlds) for (const d of w.slice(44)) expect(Math.abs(d.cells / w[89]!.cells - 1), `day ${d.day}`).toBeLessThan(0.1);
  const last = worlds.map((w) => w[89]!.cells);
  expect(Math.max(...last) / Math.min(...last)).toBeLessThan(1.05);
});
