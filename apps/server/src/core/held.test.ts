import { expect, test } from 'vitest';
import { Held } from './held.ts';

test('effects wait in order, what comes back from the former process first, for half a minute and 200 at most', () => {
  const held = new Held();
  const add = (amount: number, returned = false, at = 0): boolean => held.add(['heal', { amount }], returned, at);
  const take = (now: number): number[] => held.take(now).map(([, payload]) => (payload as { amount: number }).amount);
  for (const [n, returned] of [[3, false], [1, true], [4, false], [2, true]] as const) add(n, returned);
  expect(take(1000)).toEqual([1, 2, 3, 4]);
  expect(take(1000)).toEqual([]);

  add(5);
  add(6, true, 20_000);
  add(7, false, 20_000);
  expect(take(31_000)).toEqual([6, 7]);

  expect(Array.from({ length: 201 }, (_, n) => add(n)).filter(Boolean)).toHaveLength(200);
  expect(take(1000).at(-1)).toBe(199);
});
