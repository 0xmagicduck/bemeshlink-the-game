import { content } from '@bml/content';
import { MONEY } from '@bml/shared/rules/n-economy/index';
import { expect, test } from 'vitest';
import { live, loops } from './economy.ts';

test('no way around merchants and recipes makes money, however one turns', () => {
  expect(loops()).toEqual([]);
  // Charging is where cells are born: it must always eat some of the cases.
  const { input, output } = content.recipes.need(MONEY);
  expect(output[0]!.qty).toBeLessThan(input[0]!.qty);
  // It does find them when there are some: merchants who ask half and pay double.
  expect(loops(0.45, 2.3).length).toBeGreaterThan(0);
});

test('two hundred people, thirty days: cells settle, prices hold, nobody mints at a merchant', () => {
  // Each day counts every cell against what was made and spent, and throws for one too many.
  const days = live();
  expect(days).toHaveLength(30);
  const [first, tenth, twentieth, last] = [0, 9, 19, 29].map((i) => days[i]!) as [typeof days[0], typeof days[0], typeof days[0], typeof days[0]];
  const growth = [tenth.cells - first.cells, twentieth.cells - tenth.cells, last.cells - twentieth.cells] as const;
  expect(growth[0]).toBeGreaterThan(growth[1]);
  expect(growth[1]).toBeGreaterThan(growth[2]);
  expect(growth[2] / twentieth.cells).toBeLessThan(0.2);
  for (const d of days) {
    expect(d.price).toBeGreaterThan(0.5);
    expect(d.price).toBeLessThan(1.5);
    expect(d.sales).toBeGreaterThan(40);
  }
  expect(days.reduce((n, d) => n + d.paidByMerchants, 0)).toBeLessThan(days.reduce((n, d) => n + d.minted, 0) / 4);
});
