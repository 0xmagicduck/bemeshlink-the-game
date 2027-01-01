import { expect, test } from 'vitest';
import { Held } from './held.ts';

test('effects wait in order, the longest way first, for half a minute and 200 at most', () => {
  const held = new Held();
  const add = (amount: number, hops = 1, at = 0): boolean => held.add(['heal', { amount }, hops], at);
  const take = (now: number): number[] => held.take(now).map(([, payload]) => (payload as { amount: number }).amount);
  for (const [n, hops] of [[4, 1], [2, 2], [5, 1], [3, 2], [1, 3]] as const) add(n, hops);
  expect(take(1000)).toEqual([1, 2, 3, 4, 5]);
  expect(take(1000)).toEqual([]);

  add(5);
  add(6, 2, 20_000);
  add(7, 1, 20_000);
  expect(take(31_000)).toEqual([6, 7]);

  expect(Array.from({ length: 201 }, (_, n) => add(n)).filter(Boolean)).toHaveLength(200);
  expect(take(1000).at(-1)).toBe(199);
});
