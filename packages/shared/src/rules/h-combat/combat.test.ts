import { expect, test } from 'vitest';
import type { ItemDef } from '../../content.ts';
import { WORLD_TILES } from '../../coords.ts';
import { TELLS, armourShares, blast, dirOf, inCone, loadedIn, nextBlow, offLane, phaseAt, raidProtection, resisted, restock, struck, turnBetween, woundOf } from './index.ts';

const HOUR = 3_600_000;

test('a blow reaches what is in front, across the antimeridian too', () => {
  const me = { x: 100, y: 100 };
  expect(dirOf(me, { x: 101, y: 100 })).toBe(0);
  expect(dirOf(me, { x: 100, y: 101 })).toBe(64);
  expect(turnBetween(250, 6)).toBe(12);
  expect(inCone(me, 0, { x: 101.5, y: 100 }, 1.5, 20)).toBe(true);
  expect(inCone(me, 128, { x: 101.5, y: 100 }, 1.5, 20)).toBe(false);
  expect(inCone(me, 0, { x: 103, y: 100 }, 1.5, 20)).toBe(false);
  expect(inCone({ x: WORLD_TILES - 0.5, y: 100 }, 0, { x: 0.5, y: 100 }, 1.5, 20)).toBe(true);
  // A large body is hit by its side.
  expect(inCone(me, 30, { x: 102.5, y: 100 }, 2.5, 10, 0.3)).toBe(false);
  expect(inCone(me, 30, { x: 102.5, y: 100 }, 2.5, 10, 1.2)).toBe(true);
});

test('the lane of a charge ends where it is drawn', () => {
  expect(offLane({ x: 0, y: 0 }, 0, 10, { x: 5, y: 2 })).toBeCloseTo(2);
  expect(offLane({ x: 0, y: 0 }, 0, 10, { x: 13, y: 0 })).toBeCloseTo(3);
  expect(struck(TELLS.charge!, { x: 0, y: 0 }, 0, 14, { x: 7, y: 1.5 })).toBe(true);
  expect(struck(TELLS.charge!, { x: 0, y: 0 }, 0, 14, { x: 7, y: 1.7 })).toBe(false);
  // Close to the one that howls in the set, one hears nothing.
  expect(struck(TELLS.feedback!, { x: 0, y: 0 }, 0, 12, { x: 3, y: 0 })).toBe(false);
  expect(struck(TELLS.feedback!, { x: 0, y: 0 }, 0, 12, { x: 9, y: 0 })).toBe(true);
});

test('blows may come a little early, and never faster than the weapon', () => {
  let ready = 0;
  let hits = 0;
  for (let now = 1000; now < 11_000; now += 10) {
    const next = nextBlow(ready, now, 1000);
    if (next !== undefined) [ready, hits] = [next, hits + 1];
  }
  expect(hits).toBeLessThanOrEqual(11);
  expect(nextBlow(2000, 1900, 1000)).toBe(3000);
  expect(nextBlow(2000, 1800, 1000)).toBeUndefined();
});

test('armour adds up by piece, and a whole set brings its bonus', () => {
  const piece = (key: string): ItemDef => ({ id: 1, key, name: { fr: '', en: '' }, stack: 1, armor: { slot: 'head', durability: 1, resist: { blade: 0.1 } } });
  const sets = [{ key: 's', pieces: ['a', 'b'], bonus: { resist: { blade: 0.05 } } }];
  expect(armourShares([piece('a'), undefined], sets, 'blade')).toEqual([0.1, 0]);
  expect(armourShares([piece('a'), piece('b')], sets, 'blade')).toEqual([0.1, 0.1, 0.05]);
  expect(resisted(20, { shock: -0.5 }, 'shock')).toBe(30);
  expect(resisted(20, { poison: 1 }, 'poison')).toBe(0);
  expect(resisted(1, { blade: 0.9 }, 'blade')).toBe(1);
});

test('only what goes through the armour wounds', () => {
  expect(woundOf('blade', 20)).toBe('bleeding');
  expect(woundOf('blade', 5)).toBeUndefined();
  expect(woundOf('fire', 1)).toBe('burn');
  expect(woundOf('crush', 40)).toBe('fracture');
  expect(woundOf('hunger', 90)).toBeUndefined();
  expect([blast(60, 3, 0), blast(60, 3, 3), blast(60, 3, 3.1)]).toEqual([60, 20, 0].map((n) => expect.closeTo(n, 5)));
});

test('a building is only damaged in a war between the two sides, during its slot', () => {
  const war = { a: 1, b: 2, startsAt: 0, endsAt: 100 * HOUR, slot: { startMinute: 20 * 60, minutes: 120 } };
  const at = 44 * HOUR;
  expect(raidProtection([war], [1], [2], at + HOUR)).toBeUndefined();
  expect(raidProtection([war], [2], [1], at + HOUR)).toBeUndefined();
  expect(raidProtection([war], [1], [2], at - HOUR)).toBe('protection.outsideSlot');
  expect(raidProtection([war], [1], [3], at + HOUR)).toBe('protection.noWar');
  expect(raidProtection([war], [], [2], at + HOUR)).toBe('protection.noWar');
  expect(raidProtection([war], [1], [2], 101 * HOUR)).toBe('protection.noWar');
  expect(raidProtection([war], [1], [1], at + HOUR)).toBe('protection.noWar');
});

test('phases follow the health; a stock comes back one by one, even while nobody looks', () => {
  const phases = [{ below: 1 }, { below: 0.6 }, { below: 0.25 }];
  expect([1, 0.7, 0.6, 0.3, 0.2].map((s) => phaseAt(phases, s))).toEqual([0, 0, 1, 1, 2]);
  expect(restock({ left: 0, at: 10 }, 5, 10, 9)).toEqual({ left: 0, at: 10 });
  expect(restock({ left: 0, at: 10 }, 5, 10, 35)).toEqual({ left: 3, at: 40 });
  expect(restock({ left: 4, at: 10 }, 5, 10, 999).left).toBe(5);
});

test('a battery counts its shots, a magazine its rounds', () => {
  const coil = { key: 'coil-gun', battery: { capacityWh: 120 } } as ItemDef;
  expect(loadedIn(coil, {})).toBe(80);
  expect(loadedIn(coil, { load: 14 })).toBe(0);
  expect(loadedIn({ key: 'air-rifle' } as ItemDef, {})).toBe(0);
});
