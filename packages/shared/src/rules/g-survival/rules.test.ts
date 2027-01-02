import { expect, test } from 'vitest';
import type { GroundDef, ObjectDef, StructureDef } from '../../content.ts';
import { advancePower } from '../power.ts';
import { type Job, type Site, advanceQueue, cropStage, decayPercent, delayQueue, drawnAt, feltOf, healPerMinute, joined, loadOf, mendCost, placement, restored, salvage, schedule, settle, tiredSpeed, warmthOf, woundOf } from './index.ts';

const job = (recipe: string, times: number, startedAt = 0): Job => ({ recipe, times, unitMs: 10, startedAt, by: 1 });

test('a queue left alone goes on, one job after the other', () => {
  const jobs = [job('a', 2, 100), job('b', 1)];
  expect(schedule(jobs)).toEqual([{ startedAt: 100, endsAt: 120 }, { startedAt: 120, endsAt: 130 }]);
  const done: [string, number][] = [];
  const put = (j: Job, at: number): boolean => (done.push([j.recipe, at]), true);
  expect(advanceQueue(jobs, 109, put)).toBe(false);
  expect(advanceQueue(jobs, 1000, put)).toBe(true);
  expect(done).toEqual([['a', 110], ['a', 120], ['b', 130]]);
  expect(jobs).toEqual([]);
});
test('without room or without current, the work waits and nothing is lost', () => {
  const jobs = [job('a', 2, 0)];
  advanceQueue(jobs, 500, () => false);
  expect(jobs[0]).toMatchObject({ times: 2, startedAt: 490 });
  let n = 0;
  advanceQueue(jobs, 500, () => (n++, true));
  // One piece was ready, not fifty.
  expect([n, jobs[0]!.times]).toEqual([1, 1]);
  delayQueue(jobs, 30);
  expect(advanceQueue(jobs, 515, () => true)).toBe(false);
});

test('the body follows the air slowly', () => {
  expect(warmthOf(18.5)).toBe(50);
  expect(feltOf(warmthOf(5))).toBeCloseTo(5);
  expect(settle(50, -30, 120_000)).toBe(25);
  expect(settle(50, -30, 0)).toBe(50);
  expect(woundOf('blade', 30)?.key).toBe('bleeding');
  expect(woundOf('blade', 3)).toBeUndefined();
  expect([healPerMinute({ hunger: 80, thirst: 80 }, true), healPerMinute({ hunger: 20, thirst: 80 }, true), healPerMinute({ hunger: 80, thirst: 20 }, false)]).toEqual([6, 0, 0]);
  expect([tiredSpeed(0), tiredSpeed(10), tiredSpeed(50)]).toEqual([0.6, 0.85, 1]);
});

const grounds: Record<string, Partial<GroundDef>> = { g: { step: 'grass' }, w: { solid: true, water: 'fresh', unbuildable: true }, f: { step: 'wood', cover: true, unbuildable: true }, s: { step: 'stone' }, c: { step: 'grass', covering: 'carpet' }, r: { solid: true, unbuildable: true }, p: { step: 'stone', unbuildable: true } };
const site = (rows: string[], more: Partial<Site> = {}): Site => ({
  tile: (x, y) => (rows[y]?.[x] ? { ground: grounds[rows[y]![x]!] as GroundDef ?? (grounds.g as GroundDef), object: rows[y]![x] === 't' ? ({ solid: true } as ObjectDef) : undefined } : undefined),
  structures: () => [], occupied: () => false, level: 0, season: 'spring', ...more,
});
const thing = (more: Partial<StructureDef> = {}): StructureDef => ({ category: 'wall', size: { w: 2, h: 1 }, solid: true, ...more }) as StructureDef;
const why = (def: StructureDef, rows: string[], x = 0, y = 0, more: Partial<Site> = {}, rot = 0): string | undefined => placement(def, x, y, rot, site(rows, more))?.key;

test('the ground says where one can build, the same on both sides', () => {
  expect(why(thing(), ['gg'])).toBeUndefined();
  expect(why(thing(), ['gg'], 0, 0, {}, 1)).toBe('build.no.unknown');
  expect(why(thing(), ['gt'])).toBe('build.no.object');
  expect(why(thing(), ['gw'])).toBe('build.no.water');
  expect(why(thing(), ['gr'])).toBe('build.no.ground');
  expect(why(thing(), ['gp'])).toBe('build.no.ground');
  // One moves in to a house of the map.
  expect(why(thing({ category: 'workshop' }), ['ff'])).toBeUndefined();
  expect(why(thing({ category: 'roof', roof: true }), ['ff'])).toBe('build.no.roofed');
  expect(why(thing(), ['gg'], 0, 0, { occupied: (x) => x === 1 })).toBe('build.no.somebody');
  expect(why(thing({ solid: false }), ['gg'], 0, 0, { occupied: () => true })).toBeUndefined();
  const wall = thing({ encloses: true });
  expect(why(thing(), ['gg'], 0, 0, { structures: () => [wall] })).toBe('build.no.taken');
  const roof = thing({ category: 'roof', roof: true, size: { w: 1, h: 1 } });
  expect(why(roof, ['gg'])).toBe('build.no.support');
  expect(why(roof, ['gg'], 0, 0, { structures: (x) => (x === 1 ? [wall] : []) })).toBeUndefined();
  expect(why(thing(), ['gg'], 0, 0, { structures: () => [roof] })).toBeUndefined();
  const wheat = thing({ category: 'farm', size: { w: 1, h: 1 }, crop: { stages: 2, minutesPerStage: 1, loot: '', seasons: [0] } });
  expect([why(wheat, ['g']), why(wheat, ['s']), why(wheat, ['g'], 0, 0, { season: 'winter' }), why(wheat, ['g'], 0, 0, { level: -1 })]).toEqual([undefined, 'build.no.soil', 'build.no.season', 'build.no.sky']);
  expect(why(wheat, ['g'], 0, 0, { structures: () => [roof] })).toBe('build.no.sky');
  // A carpet is as soft as grass, and grows nothing.
  expect(why(wheat, ['c'])).toBe('build.no.soil');
  const wheel = thing({ category: 'power', power: { supplyW: 1, source: 'water' } });
  expect([why(wheel, ['ggw'], 0), why(wheel, ['ggg'], 0)]).toEqual([undefined, 'build.no.river']);
  expect(why(thing({ category: 'claim', claim: { radius: 1, upkeep: [] } }), ['gg'], 0, 0, { level: -2 })).toBe('build.no.underground');
  expect(why(thing({ category: 'stair', leads: 'up' }), ['gg'])).toBe('build.no.floor');
});

test('wear, mending, salvage, growth', () => {
  expect(decayPercent(50, 1, 100)).toBe(50);
  expect(mendCost([{ item: 'a', qty: 8 }, { item: 'b', qty: 1 }], 0.5)).toEqual([{ item: 'a', qty: 2 }, { item: 'b', qty: 1 }]);
  expect(mendCost([{ item: 'a', qty: 8 }], 0)).toEqual([]);
  expect(salvage([{ item: 'a', qty: 8 }, { item: 'b', qty: 1 }], 0.5)).toEqual([{ item: 'a', qty: 4 }]);
  expect(cropStage({ stages: 3, minutesPerStage: 2 }, 25_000)).toBe(2);
  expect(cropStage({ stages: 3, minutesPerStage: 2 }, 1e9)).toBe(3);
});

test('an installation is what lines join', () => {
  const links: Record<number, number[]> = { 1: [2], 2: [1, 3, 9], 3: [2], 4: [] };
  expect(joined(3, (id) => links[id])).toEqual([3, 2, 1]);
  expect(joined(4, (id) => links[id])).toEqual([4]);
  expect(loadOf([
    { on: true, drawW: 40 }, { on: false, drawW: 400 }, { on: true, supplyW: 20, source: 'solar', capacityWh: 300 }, { on: false, capacityWh: 1800 }, { on: true, supplyW: 800, source: 'fuel', until: 9 }, { on: true, supplyW: 60, source: 'crank' }, { on: true, supplyW: 150, source: 'water' },
  ])).toEqual({ drawW: 40, supplyW: 150, solarW: 20, windW: 0, fuel: [{ w: 800, until: 9 }], capacityWh: 2100 });
});

test('a machine draws until its queue is done', () => {
  const load = loadOf([{ on: true, drawW: 20 }, { on: true, work: { w: 40, until: 5000 } }, { on: false, work: { w: 90, until: 9000 } }]);
  expect([drawnAt(load, 0), drawnAt(load, 5000)]).toEqual([60, 20]);
  const after = advancePower({ chargeWh: 100, capacityWh: 100, at: 0 }, loadOf([{ on: true, work: { w: 40, until: 3_600_000 } }]), 100 * 3_600_000, 0, 0);
  expect(after.chargeWh).toBeCloseTo(60);
});

test('what was put in comes back as it was, and the rest like new', () => {
  const set = { item: 7, qty: 1, ref: 42, load: 3 };
  expect(restored([{ item: 7, qty: 3 }, { item: 8, qty: 2 }], [set])).toEqual([set, { item: 7, qty: 2 }, { item: 8, qty: 2 }]);
  expect(restored([{ item: 8, qty: 1 }], [set])).toEqual([{ item: 8, qty: 1 }]);
  // Half of a stack is half of it.
  expect(restored([{ item: 7, qty: 1 }], [{ ...set, qty: 2 }])).toEqual([set]);
});
