import { expect, test } from 'vitest';
import type { AnimalDef } from '../../content.ts';
import { rng } from '../rng.ts';
import { DAY_MS } from '../time.ts';
import * as r from './index.ts';

const cow: AnimalDef = {
  id: 1, key: 'cow', name: { fr: '', en: '' }, hp: 100, speed: 2, grownDays: 10, lifeDays: 300, eats: ['fodder'], foodPerDay: 5, waterPerDay: 5, taming: { trust: 6, everyMinutes: 60 }, coats: 4, color: 0,
  breeding: { days: 9, litter: [1, 1], perClaim: 6 }, harvest: [{ item: 'milk', qty: [2, 6], everyHours: 2 }],
};
const now = 1000 * DAY_MS;
const beast = (over: Partial<r.AnimalState> = {}): r.AnimalState => ({
  keeper: 7, trust: 80, food: 100, water: 100, warmth: 100, health: 100, at: now, bornAt: now - 50 * DAY_MS, fedAt: 0, taken: {}, parents: [],
  traits: { hardiness: 50, yield: 50, temper: 50, coat: 0 }, home: { x: 0, y: 0, level: 0 }, stamina: 100, restedAt: now, ...over,
});
const plenty = { food: 1e6, water: 1e6, cold: 0 };
const nothing = { food: 0, water: 0, cold: 0 };

test('a zone that wakes up gives the same animal as one that never slept', () => {
  let small = beast({ food: 40, water: 60 });
  let eaten = 0;
  for (let t = 1; t <= 60; t++) {
    const lived = r.live(cow, small, now + (t * DAY_MS) / 10, plenty);
    small = lived.state;
    eaten += lived.eaten;
  }
  const once = r.live(cow, beast({ food: 40, water: 60 }), now + 6 * DAY_MS, plenty);
  expect(Math.abs(once.eaten - eaten)).toBeLessThanOrEqual(1);
  expect(Math.abs(once.state.food - small.food)).toBeLessThanOrEqual(r.ration(cow.foodPerDay));
  expect(once.state.health).toBe(small.health);
  // And hunger too, without a trough.
  let hungry = beast();
  for (let t = 1; t <= 50; t++) hungry = r.live(cow, hungry, now + (t * DAY_MS) / 10, nothing).state;
  const slept = r.live(cow, beast(), now + 5 * DAY_MS, nothing).state;
  expect(hungry.health).toBeCloseTo(slept.health, 5);
  expect(hungry.trust).toBeCloseTo(slept.trust, 5);
  expect(slept.health).toBeCloseTo(100 - 3 * 6, 5);
});

test('it takes from the trough what it eats, and no more than there is', () => {
  const lived = r.live(cow, beast(), now + 4 * DAY_MS, { ...plenty, food: 7 });
  expect(lived.eaten).toBe(7);
  expect(r.appetite(cow, beast(), now + 4 * DAY_MS).food).toBe(20);
  expect(r.live(cow, beast(), now + 4 * DAY_MS, plenty).eaten).toBe(20);
});

test('neglected, it weakens, trusts less, then leaves: it never just dies', () => {
  const days = r.holdsDays(beast());
  expect(days).toBeGreaterThan(12);
  expect(r.live(cow, beast(), now + (days - 1) * DAY_MS, nothing).leaves).toBe(false);
  const gone = r.live(cow, beast(), now + (days + 1) * DAY_MS, nothing);
  expect(gone.leaves).toBe(true);
  expect(gone.state.trust).toBeLessThan(80);
  expect(r.live(cow, beast({ keeper: undefined }), now + 1000 * DAY_MS, nothing).leaves).toBe(false);
});

test('a starved day gives no milk', () => {
  const milk = cow.harvest![0]!;
  const s = beast({ taken: { milk: now } });
  expect(r.readyAt(cow, s, milk)).toBe(now + 2 * 3_600_000);
  const after = r.live(cow, s, now + 5 * DAY_MS, nothing).state;
  expect(r.readyAt(cow, after, milk)).toBe(now + 2 * 3_600_000 + 3 * DAY_MS);
  expect(r.harvestQty(beast({ traits: { ...s.traits, yield: 100 } }), milk)).toBe(6);
  expect(r.harvestQty(beast({ traits: { ...s.traits, yield: 0 } }), milk)).toBe(2);
  expect(r.readyAt(cow, beast({ bornAt: now }), milk)).toBeGreaterThan(now + 10 * DAY_MS);
});

test('trust waits between two meals', () => {
  expect(r.trustGained(cow, beast({ fedAt: now - 59 * 60_000 }), now)).toBe(0);
  expect(r.trustGained(cow, beast({ fedAt: now - 60 * 60_000 }), now)).toBe(6);
});

test('it is known how many meals are missing, and what for', () => {
  const horse: AnimalDef = { ...cow, carrier: { trust: 60 } as NonNullable<AnimalDef['carrier']> };
  expect(r.nextTrust(cow, beast({ trust: 0 }))).toEqual({ opens: 'keeps', meals: 5 });
  expect(r.nextTrust(cow, beast({ trust: 30 }))).toEqual({ opens: 'mates', meals: 3 });
  expect(r.nextTrust(horse, beast({ trust: 30 }))).toEqual({ opens: 'tack', meals: 3 });
  expect(r.nextTrust(horse, beast({ trust: 50 }))).toEqual({ opens: 'rides', meals: 2 });
  // As many as it really takes, for one that is slow to trust.
  let s = beast({ trust: 30, fedAt: 0, traits: { hardiness: 50, yield: 50, temper: 0, coat: 0 } });
  const { meals } = r.nextTrust(horse, s)!;
  for (let n = 1; n <= meals; n++) {
    expect(s.trust).toBeLessThan(r.TRUSTS);
    s = { ...s, trust: s.trust + r.trustGained(horse, s, now) };
  }
  expect(s.trust).toBeGreaterThanOrEqual(r.TRUSTS);
  expect(r.nextTrust(horse, beast({ trust: 60 }))).toBeUndefined();
});

test('breeding improves over generations, under a ceiling, and never with close kin', () => {
  const draw = rng(3, 1);
  const start = { hardiness: 40, yield: 40, temper: 40, coat: 1 };
  /** Keeps the two best of six at each generation. */
  const line = (kin: boolean, generations: number): number => {
    let pair = [start, start];
    for (let g = 0; g < generations; g++) pair = Array.from({ length: 6 }, () => r.inherit(pair[0]!, pair[1]!, kin, 4, draw)).toSorted((a, b) => b.yield - a.yield).slice(0, 2);
    return pair[0]!.yield;
  };
  expect(line(false, 1)).toBeLessThan(50);
  expect(line(false, 12)).toBeGreaterThan(65);
  expect(line(false, 200)).toBeLessThanOrEqual(r.TRAIT_CEILING);
  expect(line(true, 12)).toBeLessThan(40);
  const a = { id: 1, parents: [8, 9] };
  expect([r.akin(a, { id: 2, parents: [9] }), r.akin(a, { id: 8, parents: [] }), r.akin(a, { id: 3, parents: [4, 5] })]).toEqual([true, true, false]);
});

test('who may breed', () => {
  expect(r.matchRefusal(cow, beast(), beast(), now, 2)).toBeUndefined();
  expect(r.matchRefusal(cow, beast(), beast({ bornAt: now }), now, 2)).toBe('animals.tooYoung');
  expect(r.matchRefusal(cow, beast(), beast({ trust: 20 }), now, 2)).toBe('animals.noTrust');
  expect(r.matchRefusal(cow, beast({ dueAt: now }), beast(), now, 2)).toBe('animals.expecting');
  expect(r.matchRefusal(cow, beast({ food: 10 }), beast(), now, 2)).toBe('animals.tooWeak');
  expect(r.matchRefusal(cow, beast(), beast(), now, 6)).toBe('animals.crowded');
});

test('pasture wears out and grows back, slowly in winter', () => {
  const bare = { left: 0, at: now };
  expect(r.grassAt(undefined, 0, now)).toBe(r.CELL_GRASS);
  expect(r.grassAt(bare, 0, now + 2 * DAY_MS)).toBe(10);
  expect(r.grassAt(bare, 3, now + 2 * DAY_MS)).toBe(2);
  expect(r.grassAt(bare, 0, now + 50 * DAY_MS)).toBe(r.CELL_GRASS);
  // Two cows come back to a field after ten days: what grew is shared, not counted twice.
  const first = r.grazed(undefined, 0, now, now + 10 * DAY_MS);
  expect(first).toBe(r.CELL_GRASS + 50);
  expect(r.grazed({ left: first - 40, at: now + 10 * DAY_MS }, 0, now, now + 10 * DAY_MS)).toBe(34);
  // What stood at its full height before he looked has not grown since.
  expect(r.grazed({ left: 20, at: now - 90 * DAY_MS }, 0, now, now + DAY_MS)).toBe(r.CELL_GRASS + 5);
});

test('a mount tires, rests, and needs its gear', () => {
  const s = beast();
  expect(r.tired(cow, s, r.STAMINA_TILES, now)).toBe(0);
  expect(r.tired(cow, beast({ stamina: 0 }), 0, now + 10 * 60_000)).toBe(100);
  expect(r.tired(cow, beast({ stamina: 0 }), 1, now + 10 * 60_000)).toBe(0);
  expect(r.mountFactor(s, ['saddle'], true, false)).toBe(1);
  expect(r.mountFactor(s, [], true, false)).toBeLessThan(1);
  expect(r.mountFactor(s, ['saddle'], true, true)).toBeLessThan(r.mountFactor(s, ['saddle', 'harness'], true, true));
  expect(r.mountFactor(beast({ stamina: 0 }), ['saddle'], true, false)).toBeLessThan(0.5);
});

test('a fright is a matter of character', () => {
  expect(r.startle(beast({ trust: 100, traits: { hardiness: 50, yield: 50, temper: 90, coat: 0 } }), 60)).toBe('calm');
  expect(r.startle(beast({ trust: 60 }), 60)).toBe('balks');
  expect(r.startle(beast({ trust: 20, traits: { hardiness: 50, yield: 50, temper: 10, coat: 0 } }), 60)).toBe('throws');
});

test('a pigeon is slow, and a storm is a risk', () => {
  expect(r.flightMs(30_000, beast(), 0)).toBe(1_000_000);
  expect(r.flightMs(100, beast(), 0)).toBe(60_000);
  expect(r.lossRisk(5000, beast(), 0, false)).toBeLessThan(0.03);
  expect(r.lossRisk(5000, beast(), 1, true)).toBeGreaterThan(0.2);
  expect(r.lossRisk(1e9, beast(), 1, true)).toBe(0.6);
});

test('a dog points at one of eight winds', () => {
  const here = { x: 0, y: 0 };
  expect([[0, -9], [9, -9], [9, 1], [-5, 9], [-9, 0]].map(([x, y]) => r.windOf(here, { x: x!, y: y! }))).toEqual(['n', 'ne', 'e', 'sw', 'w']);
});
