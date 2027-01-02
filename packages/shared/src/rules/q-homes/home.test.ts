import { expect, test } from 'vitest';
import type { GroundDef, ObjectDef, StructureDef } from '../../content.ts';
import { type Piece, comfortOf, parts, pieceOf } from './comfort.ts';
import { type Site, layerOf, movable, placing } from './placing.ts';

const name = { fr: '', en: '' };
const thing = (key: string, more: Partial<StructureDef>): StructureDef => ({ id: 1, key, name, category: 'furniture', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 1, color: 0, ...more });
const WALL = thing('wall', { category: 'wall', encloses: true, opaque: true });
const DOOR = thing('door', { category: 'door', encloses: true, opens: true });
const ROOF = thing('roof', { category: 'roof', roof: true, solid: false });
const CHEST = thing('chest', { category: 'storage' });
const TABLE = thing('table', { size: { w: 2, h: 1 } });
const RUG = thing('rug', { category: 'floor', solid: false });
const FRAME = thing('frame', { category: 'decor', solid: false, furniture: { style: 'farm', use: 'display', comfort: 4 } });
const WINDOW = thing('window', { category: 'window', encloses: true });
const CURTAIN = thing('curtain', { category: 'decor', solid: false, opaque: true, furniture: { style: 'parlour', comfort: 2 } });
const STAIR = thing('stair', { category: 'stair', solid: false, leads: 'up' });
const HATCH = thing('hatch', { category: 'stair', solid: false, leads: 'down' });

/** `#` wall, `D` door, `.` roofed floor, `c` chest on it, `@` somebody, ` ` the open, `~` water. Level 0. */
const site = (rows: string[], more: Partial<Record<string, StructureDef[]>> = {}): Site => {
  const at = (x: number, y: number): string => rows[y]?.[x] ?? ' ';
  return {
    tile: (x, y, level) => (level ? undefined : { ground: { id: 1, key: '', name, ...(at(x, y) === '~' && { water: 'fresh' as const }) } as GroundDef, object: undefined as ObjectDef | undefined }),
    structures: (x, y, level) => (level ? [] : [...({ '#': [WALL, ROOF], D: [DOOR, ROOF], '.': [ROOF], '@': [ROOF], c: [CHEST, ROOF] }[at(x, y)] ?? []), ...(more[`${x},${y}`] ?? [])]),
    occupied: (x, y) => at(x, y) === '@',
  };
};
const HOUSE = ['#######', '#.....#', '#.....#', '###D###'];

test('a rug, a table on it, a frame on the wall and a roof share the same place; two of a kind do not', () => {
  const s = site(HOUSE, { '2,1': [RUG] });
  expect([RUG, CHEST, FRAME, ROOF].map(layerOf)).toEqual(['rug', 'body', 'wall', 'roof']);
  expect(placing(CHEST, 2, 1, 0, 0, s)).toBeUndefined();
  expect(placing(RUG, 2, 1, 0, 0, s)).toBe('home.no.taken');
  expect(placing(FRAME, 2, 0, 0, 0, s)).toBeUndefined();
  expect(placing(ROOF, 2, 1, 0, 0, s)).toBe('home.no.taken');
});

test('a frame wants a wall whose face is seen, and not a door', () => {
  const s = site(HOUSE);
  expect(placing(FRAME, 2, 1, 0, 0, s)).toBe('home.no.wall');
  expect(placing(FRAME, 3, 3, 0, 0, s)).toBe('home.no.door');
  // The side wall goes on towards the viewer: one sees its top.
  expect(placing(FRAME, 0, 1, 0, 0, s)).toBe('home.no.face');
});

test('a curtain hides a window, and nothing else', () => {
  const s = site(['## ####', '#.....#', '###D###'], { '2,0': [WINDOW, ROOF] });
  expect(placing(CURTAIN, 2, 0, 0, 0, s)).toBeUndefined();
  expect(placing(CURTAIN, 4, 0, 0, 0, s)).toBe('home.no.window');
});

test('nothing stands in front of a door, nor shuts somebody in a corner', () => {
  const s = site(HOUSE);
  expect(placing(CHEST, 3, 2, 0, 0, s)).toBe('home.no.wayOut');
  expect(placing(CHEST, 1, 2, 0, 0, s)).toBeUndefined();
  // Two chests across a narrow room: the second one would wall in whoever is at the end.
  const narrow = (last: string): Site => site(['######', `#..c${last}#`, '#....#', '#D####']);
  expect(placing(CHEST, 3, 2, 0, 0, narrow('@'))).toBe('home.no.wayOut');
  expect(placing(CHEST, 3, 2, 0, 0, narrow('.'))).toBeUndefined();
  expect(placing(CHEST, 3, 2, 0, 0, site(['########', '#..c...#', '#......#', '#D######']))).toBe('home.no.wayOut');
  // Out of doors one walks around.
  expect(placing(CHEST, 1, 5, 0, 0, s)).toBeUndefined();
});

test('out of doors too, nobody is walled in without a door', () => {
  const ring = (gap: string, more: Parameters<typeof site>[1] = {}): Site => site(['     ', ` ${'#'.repeat(3)} `, ' #@# ', ` #${gap}# `, '     '], more);
  expect(placing(WALL, 2, 3, 0, 0, ring(' '))).toBe('home.no.wayOut');
  expect(placing(CHEST, 2, 3, 0, 0, ring(' '))).toBe('home.no.wayOut');
  expect(placing(DOOR, 2, 3, 0, 0, ring(' '))).toBeUndefined();
  expect(placing(WALL, 1, 2, 0, 0, site(['    ', ' ###', '  @#', ' #D#']))).toBeUndefined();
  // Empty, it is a cupboard.
  expect(placing(WALL, 2, 3, 0, 0, site(['     ', ' ### ', ' # # ', ' # # ']))).toBeUndefined();
});

test('a partition rises on both sides of its door, and closes only when it has one', () => {
  const s = site(['#########', '#...#...#', '#...D...#', '#.......#', '###D#####']);
  expect(placing(WALL, 4, 3, 0, 0, s)).toBeUndefined();
  // That door is for something: nothing stands against it.
  expect(placing(CHEST, 5, 2, 0, 0, s)).toBe('home.no.wayOut');
  expect(placing(CHEST, 5, 1, 0, 0, s)).toBeUndefined();
  expect(placing(WALL, 4, 3, 0, 0, site(['#########', '#...#...#', '#...#...#', '#.......#', '###D#####']))).toBe('home.no.wayOut');
});

test('a turned piece takes the tiles it covers then', () => {
  const s = site(HOUSE);
  expect(placing(TABLE, 1, 1, 0, 0, s)).toBeUndefined();
  expect(placing(TABLE, 5, 1, 0, 0, s)).toBe('home.no.taken');
  expect(placing(TABLE, 5, 1, 1, 0, s)).toBeUndefined();
  expect(placing(TABLE, 1, 1, 0, 0, site(['####', '#.@#', '####']))).toBe('home.no.somebody');
});

test('a stair wants a roof to come out above, a cellar starts from the ground, a floor wants a house under it', () => {
  const s = site(HOUSE);
  expect(placing(STAIR, 1, 1, 0, 0, s)).toBeUndefined();
  expect(placing(STAIR, 9, 1, 0, 0, s)).toBe('home.no.stairRoof');
  expect(placing(HATCH, 9, 1, 0, 0, s)).toBeUndefined();
  expect(placing(CHEST, 1, 1, 0, 1, s)).toBe('home.no.floor');
  expect(placing(CHEST, 1, 0, 0, 0, site(['~~~']))).toBe('home.no.water');
  expect(placing(ROOF, 9, 9, 0, 0, s)).toBe('home.no.support');
  expect(placing(ROOF, 7, 1, 0, 0, s)).toBeUndefined();
});

test('the steps a stair left behind are its own: it goes back there, another way does not', () => {
  const left = (leads: 'up' | 'down'): Site => {
    const s = site(HOUSE);
    return { ...s, tile: (x, y, level) => (level ? { ground: { id: 1, key: '', name } as GroundDef, object: { id: 2, key: '', name, leads } as ObjectDef } : s.tile(x, y, level)) };
  };
  expect([placing(STAIR, 1, 1, 0, 0, left('down')), placing(HATCH, 9, 1, 0, 0, left('up'))]).toEqual([undefined, undefined]);
  expect([placing(STAIR, 1, 1, 0, 0, left('up')), placing(HATCH, 9, 1, 0, 0, left('down'))]).toEqual(['home.no.landing', 'home.no.landing']);
});

test('furniture is carried, walls are not', () => {
  expect([CHEST, RUG, FRAME, TABLE].every(movable)).toBe(true);
  expect([WALL, DOOR, ROOF, STAIR].some(movable)).toBe(false);
});

const piece = (use: NonNullable<Piece['furniture']>['use'], comfort: number, more: Partial<Piece> = {}): Piece => ({ furniture: { style: 'farm', use: use!, comfort, ...(use === 'heat' && { celsius: 14 }) }, on: true, ...more });
const MODEST: Piece[] = [piece('sleep', 10), piece('heat', 9), piece('light', 4, { light: 6 }), piece('store', 3, { table: true }), piece('sit', 5), piece('play', 6), piece('grow', 4), piece('display', 4), piece('write', 4)];

test('a small room where nothing is missing is worth a palace', () => {
  const small = comfortOf({ tiles: 12, pieces: MODEST, people: 3, outside: -5, open: false });
  const rich = MODEST.map((p) => ({ ...p, furniture: { ...p.furniture!, comfort: p.furniture!.comfort + 3 } }));
  const palace = comfortOf({ tiles: 60, pieces: [...rich, ...rich, ...rich], people: 9, outside: -5, open: false });
  expect(palace.comfort).toBe(100);
  expect(small.comfort).toBeGreaterThanOrEqual(85);
  // Ten beds are worth one.
  expect(parts({ tiles: 20, pieces: Array.from({ length: 10 }, () => piece('sleep', 10)), people: 1, outside: 0, open: false }).sleep).toBe(parts({ tiles: 20, pieces: [piece('sleep', 10)], people: 1, outside: 0, open: false }).sleep);
});

test('a bare frame and a rug are no memory; what hangs there, or stands there to be seen, is', () => {
  const display = (category: StructureDef['category'], solid: boolean, shown?: boolean): number =>
    parts({ tiles: 12, pieces: [pieceOf(thing('x', { category, solid, furniture: { style: 'farm', use: 'display', comfort: 6 } }), shown ? { display: { t: 'text', v: 'Ici' } } : {}, false)!], people: 1, outside: 0, open: false }).display;
  expect([display('floor', false), display('decor', false), display('decor', false, true), display('furniture', true)]).toEqual([0, 0, 6, 6]);
});

test('a stove warms only while it burns, and never too much', () => {
  const room = (on: boolean, n = 1, open = false) => comfortOf({ tiles: 16, pieces: Array.from({ length: n }, () => piece('heat', 9, { on })), people: 1, outside: -10, open }).celsius;
  expect(room(false)).toBe(3);
  expect(room(true)).toBe(17);
  expect(room(true, 6)).toBe(22);
  expect(room(false, 1, true)).toBeLessThan(room(false));
  expect(comfortOf({ tiles: 16, pieces: [], people: 1, outside: 34, open: false }).celsius).toBe(25);
  expect(parts({ tiles: 16, pieces: [piece('heat', 9, { on: false })], people: 1, outside: 0, open: false }).heat).toBe(0);
});
