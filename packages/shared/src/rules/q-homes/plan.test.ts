import { expect, test } from 'vitest';
import { hash, rng } from '../rng.ts';
import { type BuildingPlan, type PlanInput, planBuilding, waysAround } from './index.ts';
import { PROGRAMS } from './programs.ts';

/** Rectangles, L, U, diamonds and crumbs: what the map gives. */
function footprints(): (PlanInput & { use: string })[] {
  const uses = Object.keys(PROGRAMS);
  return Array.from({ length: 600 }, (_, n) => {
    const r = rng(n, 77);
    const [width, height] = [r.int(4, n % 9 ? 20 : 60), r.int(4, n % 9 ? 16 : 40)];
    const footprint = new Uint8Array(width * height).fill(1);
    const cut = (x0: number, y0: number, w: number, h: number): void => {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x < width && y < height) footprint[y * width + x] = 0;
    };
    if (n % 4 === 1) cut(r.int(0, width >> 1), 0, r.int(1, width >> 1), r.int(1, height >> 1));
    if (n % 4 === 2) cut(r.int(2, width - 2), r.int(0, 1), r.int(1, 3), height - 3);
    if (n % 4 === 3) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (Math.abs(x - width / 2) / width + Math.abs(y - height / 2) / height > 0.5) footprint[y * width + x] = 0;
    return { footprint, width, seed: hash(n), use: uses[n % uses.length]! };
  });
}
/** Tiles reached from the street, `x,y,level`, through doors and stairs; what `solid` holds is in the way. */
function reached({ tiles }: BuildingPlan, solid = new Set<string>()): Set<string> {
  const at = new Map(tiles.map((t) => [`${t.x},${t.y},${t.level}`, t.tile]));
  const walk = (k: string): boolean => at.has(k) && at.get(k) !== 'wall' && at.get(k) !== 'window' && !solid.has(k);
  const start = tiles.filter((t) => t.level === 0 && t.tile === 'door' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !at.has(`${t.x + dx!},${t.y + dy!},0`) && walk(`${t.x - dx!},${t.y - dy!},0`)));
  const seen = new Set(start.map((t) => `${t.x},${t.y},0`));
  for (const k of seen) {
    const [x, y, l] = k.split(',').map(Number) as [number, number, number];
    const next = [[x + 1, y, l], [x - 1, y, l], [x, y + 1, l], [x, y - 1, l]];
    if (at.get(k) === 'stairUp') next.push([x, y, l + 1]);
    if (at.get(k) === 'stairDown') next.push([x, y, l - 1]);
    for (const n of next) if (walk(n.join(','))) seen.add(n.join(','));
  }
  return seen;
}

test('in every building, a way leads from the street to each room of each floor, around what stands there', () => {
  const seen = { above: 0, under: 0, rooms: 0 };
  for (const [n, input] of footprints().entries()) {
    const plan = planBuilding(input);
    const floors = plan.tiles.filter((t) => t.tile !== 'wall' && t.tile !== 'window');
    if (!floors.length) continue;
    const solid = new Set(plan.furniture.map((f) => `${f.x},${f.y},${f.level}`));
    expect(solid.size, `${n}: two things on a tile`).toBe(plan.furniture.length);
    const ways = reached(plan, solid);
    for (const t of floors) if (!solid.has(`${t.x},${t.y},${t.level}`)) expect(ways.has(`${t.x},${t.y},${t.level}`), `${n} ${plan.use}: ${t.tile} ${t.x},${t.y},${t.level} is shut`).toBe(true);
    for (const f of plan.furniture) expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => ways.has(`${f.x + dx!},${f.y + dy!},${f.level}`)), `${n}: nobody reaches ${f.key}`).toBe(true);
    if (floors.some((t) => t.level > 0)) seen.above++;
    if (floors.some((t) => t.level < 0)) seen.under++;
    if (plan.tiles.filter((t) => t.tile === 'door').length > 3) seen.rooms++;
  }
  for (const count of Object.values(seen)) expect(count).toBeGreaterThan(100);
});

test('the same building, the same bytes; another seed, another house', () => {
  for (const input of footprints().slice(0, 60)) expect(JSON.stringify(planBuilding(input))).toBe(JSON.stringify(planBuilding({ ...input, footprint: input.footprint.slice() })));
  const house = { footprint: new Uint8Array(12 * 9).fill(1), width: 12, use: 'house' };
  expect(new Set(Array.from({ length: 20 }, (_, seed) => JSON.stringify(planBuilding({ ...house, seed }).tiles))).size).toBe(20);
});

test('a wall, a window or a door stands between every floor and the outside, on every level', () => {
  for (const input of footprints()) {
    const { tiles } = planBuilding(input);
    const at = new Map(tiles.map((t) => [`${t.x},${t.y},${t.level}`, t.tile]));
    for (const t of tiles) if (['floor', 'stairUp', 'stairDown'].includes(t.tile)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(at.has(`${t.x + dx!},${t.y + dy!},${t.level}`)).toBe(true);
    for (const t of tiles) if (t.level) expect(input.footprint[t.y * input.width + t.x]).toBe(1);
  }
});

test('a large building is recognised by what stands in it', () => {
  const of = (use: string): string[] => planBuilding({ footprint: new Uint8Array(24 * 14).fill(1), width: 24, seed: 5, use }).furniture.map((f) => f.key);
  expect(of('school').filter((k) => k === 'school-desk').length).toBeGreaterThan(8);
  expect(of('church')).toEqual(expect.arrayContaining(['stripped-altar', 'church-pew']));
  expect(of('station')).toEqual(expect.arrayContaining(['departures-board', 'waiting-bench']));
  expect(of('hospital')).toContain('ward-bed');
  expect(of('workshop')).toContain('seized-lathe');
});

test('ways around a tile: what would cut a passage is seen', () => {
  const grid = (rows: string[]) => (dx: number, dy: number): boolean => rows[dy + 1]![dx + 1] === '.';
  expect(waysAround(grid(['...', '...', '...']))).toBe(1);
  expect(waysAround(grid(['#.#', '#.#', '#.#']))).toBe(2);
  expect(waysAround(grid(['###', '..#', '..#']))).toBe(1);
  expect(waysAround(grid(['.#.', '...', '.#.']))).toBe(2);
});
