import { expect, test } from 'vitest';
import type { Goods, ItemStack } from '../../protocol/common.ts';
import { type Slots, addStack, takeSlot } from '../inventory.ts';
import { rng } from '../rng.ts';
import { ASKS, CONTRACT, DAY_REAL_MS, HOUR_MS, PAYS, PURSE, type Pick, type Till, exchange, faded, holds, isSound, lopsided, merged, minus, missing, noticeBytes, owed, pick, priceFactor, taxOf, times, worthOf } from './index.ts';
import { TOWNS, inTown, nearestTown, placeOfTown, samePlace, townsAround } from './places.ts';

type Box = { slots: Slots };
const size = (item: number): number => (item > 5 ? 1 : 20);
const hands = { takeSlot: (b: Box, slot: number, qty: number) => takeSlot(b.slots, slot, qty), add: (b: Box, s: ItemStack) => addStack(b.slots, s, size).left };
const box = (...slots: Slots): Box => ({ slots });
const sum = (boxes: Box[]): Record<number, number> => {
  const out: Record<number, number> = {};
  for (const b of boxes) for (const s of b.slots) if (s) out[s.item] = (out[s.item] ?? 0) + s.qty;
  return out;
};

test('three thousand exchanges at random: nothing is created, nothing is lost, and a refusal changes nothing', () => {
  const r = rng(23, 1, 0, 0);
  const int = (n: number): number => r.int(0, n - 1);
  const boxes = Array.from({ length: 6 }, () => box(...Array.from({ length: 6 }, () => (int(3) ? { item: 1 + int(6), qty: 1, ...(int(4) === 0 && { wear: int(50) }) } : undefined))));
  for (const b of boxes) for (const s of b.slots) if (s && s.item <= 5) s.qty = 1 + int(20);
  const before = sum(boxes);
  let [done, refused] = [0, 0];
  for (let i = 0; i < 3000; i++) {
    const [a, b, c] = [boxes[int(6)]!, boxes[int(6)]!, boxes[int(6)]!];
    const goods = (): Goods[] => Array.from({ length: 1 + int(2) }, () => ({ item: 1 + int(6), qty: 1 + int(6) }));
    const used: Pick<Box>[] = [];
    const [x, y] = [pick([a], goods(), undefined, used), pick([b], goods(), undefined, used)];
    const was = JSON.stringify(boxes);
    const moved = x && y && exchange(hands, [{ picks: x, to: [b, c] }, { picks: y, to: [a] }], size);
    if (moved) done++;
    else {
      refused++;
      expect(JSON.stringify(boxes)).toBe(was);
    }
    expect(sum(boxes)).toEqual(before);
  }
  expect(Math.min(done, refused)).toBeGreaterThan(50);
});

test('two full bags exchange, and wear follows the thing', () => {
  const [a, b] = [box({ item: 7, qty: 1, wear: 12 }), box({ item: 8, qty: 1, load: 3 })];
  expect(exchange(hands, [{ picks: pick([a], [{ item: 7, qty: 1 }])!, to: [b] }, { picks: pick([b], [{ item: 8, qty: 1 }])!, to: [a] }], size)).toBeDefined();
  expect([a.slots, b.slots]).toEqual([[{ item: 8, qty: 1, load: 3 }], [{ item: 7, qty: 1, wear: 12 }]]);
});

test('a choice takes across boxes, keeps what an earlier one reserved, and leaves what is not good', () => {
  const [a, b] = [box({ item: 1, qty: 5 }), box(undefined, { item: 1, qty: 4 }, { item: 7, qty: 1, wear: 1 })];
  const used: Pick<Box>[] = [];
  expect(pick([a, b], [{ item: 1, qty: 3 }, { item: 1, qty: 3 }], undefined, used)).toEqual([{ box: a, slot: 0, qty: 5 }, { box: b, slot: 1, qty: 1 }]);
  expect(pick([a, b], [{ item: 1, qty: 4 }], undefined, used)).toBeUndefined();
  expect(pick([a, b], [{ item: 1, qty: 3 }], undefined, used)).toEqual([{ box: b, slot: 1, qty: 3 }]);
  expect(pick([b], [{ item: 7, qty: 1 }], (s) => (s.wear ?? 9) > 5)).toBeUndefined();
  expect([holds([a, b], 1), holds([b], 7, (s) => (s.wear ?? 9) > 5)]).toEqual([9, 0]);
});

test('sums of goods', () => {
  const g = [{ item: 1, qty: 3 }, { item: 2, qty: 1 }, { item: 1, qty: 4 }];
  expect(merged(g)).toEqual([{ item: 1, qty: 7 }, { item: 2, qty: 1 }]);
  expect(times(merged(g), 2)[0]).toEqual({ item: 1, qty: 14 });
  expect(minus(g, [{ item: 1, qty: 7 }])).toEqual([{ item: 2, qty: 1 }]);
  expect(missing(g, [{ item: 2, qty: 9 }, { item: 1, qty: 2 }])).toEqual([{ item: 1, qty: 5 }]);
  // Whole things, rounded down: a clan never takes more than its share, and one item alone is never cut in two.
  expect(taxOf([{ item: 1, qty: 19 }, { item: 2, qty: 1 }], 10)).toEqual([{ item: 1, qty: 1 }]);
  expect(taxOf([{ item: 1, qty: 19 }], 0)).toEqual([]);
});

test('a bad bargain is a big one, not a gift of two apples', () => {
  expect([lopsided(100, 20), lopsided(100, 40), lopsided(21, 0), lopsided(15, 0)]).toEqual([true, false, true, false]);
});

test('a worn thing is worth what is left of it, and stops counting as goods past half', () => {
  const axe = (item: number) => (item === 9 ? { value: 50, tool: { durability: 500 } } : { value: 2 });
  expect([worthOf([{ item: 9, qty: 1 }], axe), worthOf([{ item: 9, qty: 1, wear: 5 }, { item: 1, qty: 3 }], axe), worthOf([{ item: 9, qty: 1, wear: 900 }], axe), worthOf([{ item: 1, qty: 9 }], () => undefined)]).toEqual([50, 6.5, 50, 0]);
  expect([250, 249].map((wear) => isSound({ item: 9, qty: 1, wear }, axe(9)))).toEqual([true, false]);
  expect([isSound({ item: 1, qty: 1, ref: 4 }, axe(1)), isSound({ item: 1, qty: 1 }, undefined)]).toEqual([false, true]);
});

test('a merchant pays less and less, asks more and more, forgets in a day, and is never worth a journey between two of them', () => {
  const rested: Till = { at: 0, paid: 0, taken: {} };
  expect(priceFactor({ ...rested, paid: PURSE }, 1, 'sell', 'scarce')).toBe(0);
  expect(priceFactor({ ...rested, taken: { 1: PURSE * 9 } }, 1, 'buy', 'plenty')).toBe(ASKS[1]);
  expect(priceFactor(rested, 1, 'buy', 'plenty')).toBeLessThan(priceFactor(rested, 1, 'buy'));
  expect(priceFactor(rested, 1, 'sell', 'plenty')).toBeLessThan(priceFactor(rested, 1, 'sell', 'scarce'));
  const tired = faded({ at: 0, paid: PURSE, taken: { 1: PURSE / 2, 2: 200 } }, DAY_REAL_MS / 2);
  expect(tired).toEqual({ at: DAY_REAL_MS / 2, paid: PURSE / 2, taken: { 2: 200 - PURSE / 2 } });
  expect(faded(tired, 0).paid).toBe(PURSE / 2);
  // What is bought then worked (1.8 at most, rates of lot E) loses, wherever it goes.
  expect(PAYS[1] * 0.5 * 1.8).toBeLessThan(ASKS[0] * 1.25);
});

test('what a stall owes once a contract is over', () => {
  const c = { author: 1, signer: 2 };
  const all = (['open', 'signed', 'kept', 'broken', 'expired', 'cancelled'] as const).map((state) => [1, 2, 3].map((who) => owed({ ...c, state }, who).join('+')));
  expect(all).toEqual([['goods', '', ''], ['goods', '', ''], ['goods', 'pay+deposit', ''], ['goods+pay+deposit', '', ''], ['goods+pay', 'deposit', ''], ['goods+pay', 'deposit', '']]);
  expect(owed({ state: 'expired', author: 1 }, 2)).toEqual([]);
  expect(CONTRACT.hours * HOUR_MS).toBe(30 * DAY_REAL_MS);
});

test('places are names, never positions', () => {
  expect(new Set(TOWNS.map((t) => t.name)).size).toBe(TOWNS.length);
  const namur = TOWNS.find((t) => t.name === 'Namur')!;
  expect(nearestTown({ x: namur.x + 500, y: namur.y })).toBe(namur);
  expect(townsAround(namur)[0]).toBe(namur);
  expect([inTown({ x: namur.x + 2000, y: namur.y }, namur.id), inTown({ x: namur.x + 2100, y: namur.y }, namur.id), inTown(namur, 9999)]).toEqual([true, false, false]);
  expect(placeOfTown(namur)).toEqual({ t: 'city', city: namur.id, name: 'Namur' });
  expect([samePlace(placeOfTown(namur), { t: 'city', city: namur.id, name: '' }), samePlace(placeOfTown(namur), { t: 'territory', clan: namur.id, name: '' })]).toEqual([true, false]);
  expect(noticeBytes([{ item: 1, qty: 1 }])).toBe(22);
});
