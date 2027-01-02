import { expect, test } from 'vitest';
import { AIR, FALL_MS, FULL, STALE, TILE_LITRES, airLoss, drillRun, gasLeft, oreWeight, oxygenAt, prospect, propReaches, roofStrain, signAt, soundedFrom, spans, veinContent, veinTiles, waterAt } from './index.ts';

/** A plan of a level: `.` is dug. */
const plan = (...rows: string[]) => (x: number, y: number): boolean => rows[y]?.[x] === '.';
const room = (w: number, h: number) => (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h;

test('the roof counts the width of a gallery, never its length, and a crossing is no wider', () => {
  const at = (open: (x: number, y: number) => boolean, x: number, y: number): number => spans(open, x, y, 2)(x, y);
  expect(at(room(1, 40), 0, 20)).toBe(1);
  expect(at(room(40, 3), 20, 1)).toBe(3);
  expect(at((x, y) => room(40, 3)(x, y) || room(3, 40)(x - 18, y + 18), 19, 1)).toBe(3);
  expect(at(room(5, 5), 2, 2)).toBe(5);
  expect(at(room(5, 5), 0, 2)).toBe(1);
  expect(at(room(5, 5), 9, 9)).toBe(0);
  // A pillar left in the middle carries the room.
  expect(at((x, y) => room(7, 7)(x, y) && !(x === 3 && y === 3), 2, 2)).toBe(1);
  // Deterministic, and the same from wherever it is measured.
  expect(spans(room(7, 5), 0, 0, 8)(3, 2)).toBe(spans(room(7, 5), 6, 4, 8)(3, 2));
});

test('a prop widens what the rock bears, near it only; nothing falls without the three signs', () => {
  expect(roofStrain(5, 3)).toBe(167);
  expect(roofStrain(5, 3, 3)).toBe(83);
  expect(propReaches({ x: 0, y: 0, span: 3 }, 3, -3)).toBe(true);
  expect(propReaches({ x: 0, y: 0, span: 3 }, 4, 0)).toBe(false);
  expect([0, 7999, 8000, 16_000, FALL_MS - 1, FALL_MS].map(signAt)).toEqual(['dust', 'dust', 'creak', 'cracks', 'cracks', undefined]);
});

test('air comes from the shaft, thins out on the way, goes round nothing and through no rock', () => {
  const gallery = plan('##########', '#........#', '########.#', '#......#.#', '##########');
  const shaft = (x: number, y: number): number | undefined => (x === 1 && y === 1 ? 100 : undefined);
  const loss = airLoss(-1);
  expect(loss).toBeCloseTo(0.8);
  expect(oxygenAt(gallery, shaft, { x: 1, y: 1 }, loss)).toBe(100);
  expect(oxygenAt(gallery, shaft, { x: 8, y: 3 }, loss)).toBe(Math.round(100 - 9 * loss));
  // Closed by the rock: what was there stays, and no more.
  expect(oxygenAt(gallery, shaft, { x: 3, y: 3 }, loss)).toBe(STALE);
  // A fan nearer than the shaft counts for more.
  expect(oxygenAt(gallery, (x, y) => shaft(x, y) ?? (x === 8 && y === 2 ? 95 : undefined), { x: 8, y: 3 }, 5)).toBe(90);
  // A cavern too vast to be breathed empty.
  expect(oxygenAt(() => true, () => undefined, { x: 0, y: 0 }, loss)).toBeGreaterThan(AIR.thin);
});

test('gas leaves with moving air, and stays in still air', () => {
  expect(gasLeft(100, 60_000, true)).toBe(67);
  expect(gasLeft(100, 60_000, false)).toBe(98);
  expect(gasLeft(100, 1e9, false)).toBe(0);
});

test('flooding is one formula: in one go or in a hundred steps, the same level', () => {
  const w = { percent: 0, flow: 60, pumped: 0, tiles: 20, drains: false };
  const minute = 60_000;
  expect(waterAt(w, 10 * minute)).toBeCloseTo((600 * 100) / (20 * TILE_LITRES));
  let percent = 0;
  for (let i = 0; i < 100; i++) percent = waterAt({ ...w, percent }, minute / 10);
  expect(percent).toBeCloseTo(waterAt(w, 10 * minute));
  expect(waterAt(w, 1e12)).toBe(FULL);
  expect(waterAt({ ...w, percent: 50, pumped: 120 }, 5 * minute)).toBeCloseTo(50 - 25);
  expect(waterAt({ ...w, percent: 50, pumped: 120 }, 1e12)).toBe(0);
  expect(waterAt({ ...w, percent: 50, drains: true }, 0)).toBe(0);
});

test('a vein is the same blot for everybody, larger when richer', () => {
  const v = { id: 77_123, x: 100, y: 100, richness: 1 };
  expect(veinTiles(v)).toEqual(veinTiles({ ...v }));
  expect(veinTiles({ ...v, richness: 5 }).length).toBeGreaterThan(veinTiles(v).length * 2);
  expect(veinTiles({ ...v, richness: 5 }).every((t) => Math.max(Math.abs(t.x - 100), Math.abs(t.y - 100)) <= 4)).toBe(true);
  expect(veinTiles(v)).toContainEqual({ x: 100, y: 100 });
  expect(veinContent(v)).toBe(veinTiles(v).length * 5);
});

test('ores keep to their depth, and prefer their landscape and their relief', () => {
  const coal = { weight: 5, levels: [1, 3], countries: { industrial: 3 }, height: -1 } as const;
  expect(oreWeight(coal, 4, 'industrial', 0)).toBe(0);
  expect(oreWeight(coal, 1, 'industrial', 20)).toBeGreaterThan(oreWeight(coal, 1, 'plain', 20));
  expect(oreWeight(coal, 1, 'plain', 20)).toBeGreaterThan(oreWeight(coal, 1, 'plain', 400));
});

test('an instrument gives a direction inside its spread, and never a distance', () => {
  const v = { id: 1, level: -2, x: 130, y: 100, ore: 9, richness: 3, remaining: 10 };
  const r = prospect(v, { x: 100, y: 100, level: -2 }, 10, -1);
  expect(r).toEqual({ ore: 9, dir: 247, spread: 10, depth: 'here', richness: 3 });
  expect(prospect({ ...v, x: 110 }, { x: 100, y: 100, level: -1 }, 10, -1)).toEqual({ ...r, depth: 'below' });
});

test('a few steps around one place teach nothing more: the whole square gets the same answer', () => {
  const v = { id: 1, level: -2, x: 112.5, y: 104.5, ore: 9, richness: 3, remaining: 10 };
  const from = [0, 1, 2, 3.9].flatMap((x) => [0, 1, 2, 3.9].map((y) => soundedFrom({ x: 100 + x, y: 100 + y })));
  expect(new Set(from.map((at) => JSON.stringify(at)))).toEqual(new Set([JSON.stringify({ x: 102, y: 102 })]));
  expect(prospect(v, { ...from[0]!, level: -2 }, 40, 0).dir).toBe(10);
  expect(soundedFrom({ x: 104, y: 99.9 })).toEqual({ x: 106, y: 98 });
});

test('a drill alone for a week has done what it would have done watched, and stops for its reasons', () => {
  const d = { at: 0, now: 0, on: 1, oreMs: 1000, wear: 0, wearPerOre: 1, room: 1000, remaining: 1000 };
  let watched = { at: 0, wear: 0, ores: 0 };
  for (let now = 300; now <= 30_000; now += 300) {
    const r = drillRun({ ...d, ...watched, now, room: 1000 - watched.ores, remaining: 1000 - watched.ores });
    watched = { at: r.at, wear: r.wear, ores: watched.ores + r.ores };
  }
  const alone = drillRun({ ...d, now: 30_000 });
  expect(alone).toEqual({ ores: 30, at: 30_000, wear: 30 });
  expect([watched.ores, watched.wear]).toEqual([30, 30]);
  expect(drillRun({ ...d, now: 1e9 })).toMatchObject({ ores: 100, wear: 100, stop: 'worn', at: 1e9 });
  expect(drillRun({ ...d, now: 1e9, room: 12 })).toMatchObject({ ores: 12, stop: 'full' });
  expect(drillRun({ ...d, now: 1e9, remaining: 5, room: 12 })).toMatchObject({ ores: 5, stop: 'exhausted' });
  expect(drillRun({ ...d, now: 10_500, on: 0.5 })).toMatchObject({ ores: 5, at: 10_000 });
  expect(drillRun({ ...d, now: 10_500, on: 0 })).toEqual({ ores: 0, at: 10_500, wear: 0 });
  // What does not fit is not lost: it stays in the vein.
  expect(drillRun({ ...d, now: 5000, room: 0 })).toMatchObject({ ores: 0, stop: 'full' });
});
