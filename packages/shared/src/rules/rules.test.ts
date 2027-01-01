import { expect, test } from 'vitest';
import * as s from '../index.ts';
import { linkBudget } from './d-radio/index.ts';

const at = s.lonLatToTile({ lon: 4.35, lat: 50.85 });

test('relief: fixed values, continuous, wraps at the antimeridian', () => {
  // Golden values: a change here moves every mountain of the world under the players' bases.
  expect([0, 1234.5, 4_295_000].map((x) => s.heightAt(x, 2_800_000))).toMatchInlineSnapshot(`
    [
      291.94696741003224,
      289.74607651133834,
      427.709756633554,
    ]
  `);
  let steepest = 0;
  for (let i = 0; i < 2000; i++) steepest = Math.max(steepest, Math.abs(s.heightAt(at.x + i, at.y) - s.heightAt(at.x + i + 1, at.y)));
  expect(steepest).toBeLessThan(1);
  expect(Math.abs(s.heightAt(s.WORLD_TILES - 0.01, at.y) - s.heightAt(0, at.y))).toBeLessThan(0.1);
});

test('rng: same seed, same draw; the distribution is usable', () => {
  const [a, b, c] = [s.rng(1, 2), s.rng(1, 2), s.rng(2, 1)];
  const draw = Array.from({ length: 5 }, a.next);
  expect(Array.from({ length: 5 }, b.next)).toEqual(draw);
  expect(Array.from({ length: 5 }, c.next)).not.toEqual(draw);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < 8000; i++) counts[a.int(0, 3)]!++;
  for (const n of counts) expect(Math.abs(n - 2000)).toBeLessThan(200);
  expect(a.weighted({})).toBeUndefined();
  expect(s.hash(2 ** 40)).not.toBe(s.hash(0));
});

test('time: a day is two hours, shifted by longitude; seasons are opposite', () => {
  const noon = (1 - at.x / s.WORLD_TILES + 0.5) * s.DAY_MS;
  expect(s.daylight(noon, at.x)).toBe(1);
  expect(s.isNight(noon, s.wrapX(at.x + s.WORLD_TILES / 2))).toBe(true);
  expect(s.isNight(noon + s.DAY_MS / 2, at.x)).toBe(true);
  expect(s.seasonAt(0, 1)).toBe('spring');
  expect(s.seasonAt(0, s.WORLD_TILES - 1)).toBe('autumn');
  const kinds = new Set<string>();
  for (let i = 0; i < 3000; i++) kinds.add(s.weatherAt(i * 1_200_000, at.x, at.y).kind);
  expect(kinds.size).toBeGreaterThanOrEqual(5);
});

test('movement: speed is bounded, walls stop, sliding works, one can leave a wall', () => {
  const start = { x: 100.5, y: 100.5 };
  const wall = (x: number): boolean => x === 101;
  expect(s.distance(start, s.stepMovement(start, { dx: 127, dy: 127, run: true }, 4, () => false))).toBeLessThan(0.33);
  let pos = start;
  for (let i = 0; i < 40; i++) pos = s.stepMovement(pos, { dx: 127, dy: 127, run: false }, 4, wall);
  expect(pos.x).toBeLessThan(100.71);
  expect(pos.y).toBeGreaterThan(104);
  expect(s.stepMovement({ x: 101.5, y: 100.5 }, { dx: -127, dy: 0, run: false }, 4, wall).x).toBeLessThan(101.5);
  expect(s.stepMovement({ x: 0.1, y: 5 }, { dx: -127, dy: 0, run: false }, 4, () => false).x).toBeGreaterThan(s.WORLD_TILES - 1);
});

test('inventory: a thousand random operations neither create nor destroy anything', () => {
  const random = s.rng(7);
  const size = (item: number): number => [1, 20, 99][item % 3]!;
  const bags: s.Slots[] = [Array.from({ length: 12 }, () => undefined), Array.from({ length: 6 }, () => undefined)];
  const total = [0, 0, 0, 0, 0, 0];
  const sum = (item: number): number => bags.reduce((n, b) => n + s.countItem(b, item), 0);
  for (let i = 0; i < 5000; i++) {
    const [a, b] = [random.pick(bags), random.pick(bags)];
    const item = random.int(0, 5);
    const qty = random.int(-1, 30);
    const roll = random.int(0, 3);
    if (roll === 0) {
      const stack = { item, qty, ...(item % 3 === 0 && { wear: random.int(1, 9) }) };
      total[item]! += Math.max(qty, 0) - s.addStack(a, stack, size).left;
    } else if (roll === 1 && s.removeItem(a, item, qty)) total[item]! -= qty;
    else if (roll === 2) s.moveStack(a, random.int(-1, 13), b, random.int(-1, 13), qty, size);
    else if (roll === 3) {
      const taken = s.takeSlot(a, random.int(0, 12), qty);
      if (taken) total[taken.item]! -= s.addStack(b, taken, size).left;
    }
    for (let k = 0; k < 6; k++) expect(sum(k)).toBe(total[k]);
    for (const slot of bags.flat()) if (slot) expect(slot.qty > 0 && slot.qty <= size(slot.item)).toBe(true);
  }
});

test('inventory: a swap respects what each slot accepts', () => {
  const bag: s.Slots = [{ item: 1, qty: 1 }];
  const gear: s.Slots = [{ item: 2, qty: 1 }];
  const onlyOdd: s.Accepts = (_slot, item) => item % 2 === 1;
  expect(s.moveStack(gear, 0, bag, 0, 1, () => 1, { from: onlyOdd })).toBe(true);
  expect(s.moveStack(bag, 0, gear, 0, 1, () => 1, { to: onlyOdd })).toBe(false);
  expect(gear[0]?.item).toBe(1);
});

test('power: a battery empties on time and one long step equals many short ones', () => {
  const load = { drawW: 10, supplyW: 0, solarW: 0, windW: 0 };
  const start = { chargeWh: 5, capacityWh: 20, at: 0 };
  const hour = s.advancePower(start, load, 3_600_000, at.x, at.y);
  expect(hour).toMatchObject({ chargeWh: 0, supplied: false });
  expect(hour.on).toBeCloseTo(0.5, 5);
  expect(s.autonomy(5, 10, 0)).toBe(1800);
  let bit: s.PowerState = { chargeWh: 2, capacityWh: 50, at: 0 };
  const solar = { ...load, drawW: 3, solarW: 20 };
  for (let t = 300_000; t <= s.DAY_MS; t += 300_000) bit = s.advancePower(bit, solar, t, at.x, at.y);
  expect(s.advancePower({ chargeWh: 2, capacityWh: 50, at: 0 }, solar, s.DAY_MS, at.x, at.y).chargeWh).toBeCloseTo(bit.chargeWh, 6);
});

test('power: a generator stops when its tank is empty, and the loads with it once the battery is', () => {
  const load = { drawW: 10, supplyW: 0, fuel: [{ w: 30, until: 7_200_000 }], solarW: 0, windW: 0 };
  const start = { chargeWh: 0, capacityWh: 20, at: 0 };
  expect(s.advancePower(start, load, 7_200_000, at.x, at.y)).toMatchObject({ chargeWh: 20, supplied: true });
  // A month later: two hours of fuel, then two hours of battery.
  const month = 30 * 24 * 3_600_000;
  const late = s.advancePower(start, load, month, at.x, at.y);
  expect(late).toMatchObject({ chargeWh: 0, supplied: false });
  expect(late.on * month).toBeCloseTo(4 * 3_600_000, 0);
});

test('power: each tank ends on its own, and the water wheel goes on', () => {
  const HOUR = 3_600_000;
  const load = { drawW: 15, supplyW: 20, fuel: [{ w: 30, until: 2 * HOUR }], solarW: 0, windW: 0 };
  const start = { chargeWh: 0, capacityWh: 20, at: 0 };
  expect(s.advancePower(start, load, 10 * HOUR, at.x, at.y)).toMatchObject({ chargeWh: 20, supplied: true, on: 1 });
  // Without the wheel, two tanks: 3 h together, then the small one alone is not enough, then nothing.
  const two = { drawW: 15, supplyW: 0, fuel: [{ w: 10, until: 5 * HOUR }, { w: 10, until: 3 * HOUR }], solarW: 0, windW: 0 };
  expect(s.advancePower(start, two, 3 * HOUR, at.x, at.y).chargeWh).toBeCloseTo(15, 6);
  expect(s.advancePower(start, two, 5 * HOUR, at.x, at.y).chargeWh).toBeCloseTo(5, 6);
  expect(s.advancePower(start, two, 10 * HOUR, at.x, at.y).on).toBeCloseTo((5 + 1 / 3) / 10, 6);
});

test('permissions: nobody manages an equal nor grants what he lacks', () => {
  const officer = { permissions: s.CLAN_PERMISSION.roles | s.CLAN_PERMISSION.kick, rank: 1 };
  expect(s.canManage(officer, { permissions: 0, rank: 1 }, 'kick')).toBe(false);
  expect(s.canManage(officer, { permissions: 0, rank: 2 }, 'kick')).toBe(true);
  expect(s.canGrant(officer, { permissions: s.CLAN_PERMISSION.war, rank: 2 })).toBe(false);
  expect(s.canUse('allies', { owner: false, sameClan: true, allied: false })).toBe(true);
  expect(s.canUse('clan', { owner: false, sameClan: false, allied: true })).toBe(false);
});

test('protection: shields, war and daily slot', () => {
  const shield = { beginnerUntil: 1000, invulnerableUntil: 0 };
  expect(s.playerProtection(shield, 10, false, false)).toBe('protection.beginner');
  expect(s.playerProtection(s.afterAttack(shield, 10), 10, false, false)).toBeUndefined();
  const hour = 3_600_000;
  const war = { a: 1, b: 2, startsAt: 0, endsAt: 10 * 24 * hour, slot: { startMinute: 23 * 60, minutes: 120 } };
  expect(s.warBetween([war], 2, 1, 5)).toBe(war);
  expect(s.warBetween([war], 2, undefined, 5)).toBeUndefined();
  expect(s.buildingProtection(undefined, 0)).toBe('protection.noWar');
  expect(s.buildingProtection(war, 24 * hour + hour / 2)).toBeUndefined();
  expect(s.buildingProtection(war, 12 * hour)).toBe('protection.outsideSlot');
  expect(s.validSlot({ startMinute: 1440, minutes: 60 })).toBe(false);
  expect(s.offlineShield(0, false, s.OFFLINE_SHIELD_DELAY_MS)).toBe(true);
});

test('link budget: weakens with distance, height helps', () => {
  const link = (tiles: number, height: number) => linkBudget({ from: { pos: { ...at, level: 0 }, height, gain: 2, txPower: 30 }, to: { pos: { x: at.x + tiles, y: at.y, level: 0 }, height, gain: 2, sensitivity: -110 }, freq: 145_000, now: 0 });
  expect(link(100, 2).ok).toBe(true);
  expect(link(300_000, 2).ok).toBe(false);
  expect(link(20_000, 60).rssi).toBeGreaterThanOrEqual(link(20_000, 2).rssi);
});

test('a region is a block of zones, and the last one is at the other corner of the map', () => {
  const zone = (x: number, y: number): number => s.regionOf(s.zoneIdAt(x * s.ZONE_TILES, y * s.ZONE_TILES));
  expect(zone(15, 15)).toBe(zone(0, 0));
  expect(new Set([zone(0, 0), zone(16, 0), zone(0, 16), zone(16, 16)]).size).toBe(4);
  expect(zone(s.WORLD_ZONES - 1, s.WORLD_ZONES - 1)).toBe((s.WORLD_ZONES / s.REGION_ZONES) ** 2 - 1);
});

test('a footprint turns with its rotation', () => {
  expect(s.footprint(10, 10, { w: 2, h: 1 }, 1)).toEqual([{ x: 10, y: 10 }, { x: 10, y: 11 }]);
  expect(s.tileOf(s.tileKey(s.WORLD_TILES - 1, 77, -3))).toEqual({ x: s.WORLD_TILES - 1, y: 77, level: -3 });
});
