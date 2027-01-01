import { DAY_MS, WORLD_TILES, dayFraction, rng, zoneIdAt, zoneOrigin } from '@bml/shared';
import { expect, test } from 'vitest';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { covers, nights } from '@bml/shared/rules/j-director/index';
import { CROWDED, simulate } from '../../../../../tools/j-director/simulate.ts';
import { CITIES, closest, nearby, neighbours } from './service.ts';
import { FLOOR, FORCES, type Region, STEP_MS, around, regionAt, settle, shown, step } from './world.ts';

test('in sixty days nobody takes the world, nobody disappears, and no region is emptied for good', () => {
  for (const seed of [1, 2, 3, 4]) {
    const { held, low, world, changes, longest } = simulate(60, seed);
    for (const f of FORCES) {
      const share = held.map((h) => h[f] / world.size);
      expect(Math.max(...share), `${f}, seed ${seed}`).toBeLessThan(0.5);
      // Past the first days, when nothing is settled yet.
      expect(Math.min(...share.slice(10)), `${f}, seed ${seed}`).toBeGreaterThan(0.05);
    }
    expect(changes).toBeGreaterThan(world.size);
    expect(longest).toBeLessThan(40);
    expect(Math.min(...low.values())).toBeGreaterThan(FLOOR);
  }
});
test('a crowd empties a region by half at least, and it comes back once people leave', () => {
  const { world } = simulate(20, 5, 120);
  expect(world.get(CROWDED)!.resources).toBeLessThan(0.5);
  const draw = rng(1);
  for (let n = 0; n < 4 * 25; n++) step(world, draw);
  expect(world.get(CROWDED)!.resources).toBeGreaterThan(0.9);
});
test('a march brings a faction in, people push it back', () => {
  const draw = rng(3);
  const id = regionAt(500, 500);
  const calm = (): Map<number, Region> => new Map([[id, { ...settle(draw, 0), force: { drifters: 0.1, mutes: 0.1, machine: 0.1 } }]]);
  const march = calm();
  const facts = Array.from({ length: 8 }, () => step(march, draw, () => ({ march: 'mutes' }))).flat();
  expect(facts).toContainEqual({ region: id, kind: 'taken', force: 'mutes' });
  expect(shown(march.get(id)!, true).danger).toBeGreaterThan(shown(march.get(id)!).danger);
  const fought = calm();
  for (let n = 0; n < 8; n++) {
    fought.get(id)!.got.mutes = 60;
    step(fought, draw, () => ({ march: 'mutes' }));
  }
  expect(fought.get(id)!.held).toBeUndefined();
});
test('beasts come from next door, and the world closes on itself', () => {
  const [a, b] = [regionAt(0, 400), regionAt(-1, 400)];
  expect(around(a)).toContain(b);
  const draw = rng(2);
  const alone = (wildlife: number): Region => ({ ...settle(draw, 0), wildlife });
  const together = new Map([[a, alone(0.3)], [b, alone(1.2)]]);
  const single = new Map([[a, alone(0.3)]]);
  for (let n = 0; n < 8; n++) for (const w of [together, single]) step(w, draw);
  expect(together.get(a)!.wildlife).toBeGreaterThan(single.get(a)!.wildlife);
  expect(nearby(a)).toHaveLength(9);
});
test('every town has its own zone, and another town within sixty kilometres', () => {
  expect(new Set(CITIES.map((c) => c.zone)).size).toBe(CITIES.length);
  for (const c of CITIES) expect(metresBetween(c.pos, closest(c)[0]!.pos), c.name).toBeLessThan(60_000);
});
test('two towns look for each other or not at all: the one never says the other is lost', () => {
  for (const c of CITIES) for (const o of neighbours(c)) expect(neighbours(o), `${c.name}, ${o.name}`).toContain(c);
});
test('an event is felt in its region, between its two dates', () => {
  const zone = zoneIdAt(4_000_000, 3_000_000);
  const at = zoneOrigin(zone);
  const e = { startsAt: 1000, endsAt: 1000 + STEP_MS, zone, radius: 6000 };
  expect(covers(e, at, 1000)).toBe(true);
  expect(covers(e, at, 999)).toBe(false);
  expect(covers(e, at, 1000 + STEP_MS)).toBe(false);
  expect(covers(e, { x: at.x + 7000, y: at.y }, 1000)).toBe(false);
  expect(covers({ startsAt: 0, endsAt: 10, radius: 0 }, at, 5)).toBe(true);
});
test('yesterday ends at the midnight of the place, not at its noon', () => {
  for (const x of [0, 0.25, 0.51, 0.9].map((v) => v * WORLD_TILES)) {
    const midnight = (20 - x / WORLD_TILES) * DAY_MS;
    expect(dayFraction(midnight + 1, x)).toBeCloseTo(0);
    expect(nights(midnight + 1, midnight + 0.9 * DAY_MS, x)).toBe(0);
    expect(nights(midnight - 1, midnight + 1, x)).toBe(1);
  }
});
