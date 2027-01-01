import { content } from '@bml/content';
import { type Pos, type StructureDef, ZONE_TILES, type ZoneTerrain, zoneIdAt } from '@bml/shared';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Ent, type OwnedZone, World } from './world.ts';

const base = { name: { fr: '', en: '' }, size: { w: 1, h: 1 }, cost: [], hp: 1, color: 0 };
const defs: StructureDef[] = [
  { ...base, id: 1, key: 'wall', category: 'wall', solid: true, opaque: true, encloses: true },
  { ...base, id: 2, key: 'rug', category: 'floor', solid: false },
  { ...base, id: 3, key: 'door', category: 'door', solid: true, opaque: true, encloses: true, opens: true },
  { ...base, id: 4, key: 'roof', category: 'roof', solid: false, roof: true },
  { ...base, id: 5, key: 'window', category: 'wall', solid: true, encloses: true },
  { ...base, id: 6, key: 'curtain', category: 'decor', solid: false, opaque: true, opens: true },
];
const [WALL, RUG, DOOR, ROOF, WINDOW, CURTAIN] = [1, 2, 3, 4, 5, 6];
let world: World;
let id: number;
const at = (x: number, y: number): Pos => ({ x: x + 0.5, y: y + 0.5, level: 0 });
const build = (def: number, x: number, y: number): Ent => {
  const e = new Ent(id++, 'structure', def, at(x, y), {});
  world.add(e);
  return e;
};
/** A house of 5 by 5 tiles with its roof, and a door at (2, 4). */
const house = (): Ent => {
  let door: Ent | undefined;
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      build(ROOF, x, y);
      if (x % 4 && y % 4) continue;
      const e = build(x === 2 && y === 4 ? DOOR : WALL, x, y);
      if (x === 2 && y === 4) door = e;
    }
  }
  return door!;
};

beforeEach(() => {
  vi.spyOn(content.structures, 'byId').mockImplementation((n) => defs.find((d) => d.id === n));
  world = new World();
  id = 1;
  const area = ZONE_TILES * ZONE_TILES;
  const terrain: ZoneTerrain = { ground: new Uint8Array(area).fill(content.grounds.need('grass').id), objects: new Uint16Array(area), biomes: new Uint8Array(256), pois: [] };
  const zone: OwnedZone = { id: zoneIdAt(0, 0), epoch: 1, levels: new Map(), pois: [], data: {}, dataDirty: false, changes: new Map(), wantedAt: 0, read: '' };
  world.zones.set(zone.id, zone);
  world.addLevel(zone, 0, terrain);
});
afterEach(() => vi.restoreAllMocks());

test('a rug laid on a wall does not open it, and taking it away does not remove the wall', () => {
  const wall = build(WALL, 10, 10);
  const rug = build(RUG, 10, 10);
  const roof = build(ROOF, 10, 10);
  expect([world.blocked(10, 10, 0), world.opaque(10, 10, 0)]).toEqual([true, true]);
  expect(world.structureAt(10, 10, 0)).toBe(wall);
  expect(world.structuresAt(10, 10, 0)).toEqual([wall, rug, roof]);
  world.remove(rug);
  expect(world.blocked(10, 10, 0)).toBe(true);
  world.remove(wall);
  expect([world.blocked(10, 10, 0), world.structureAt(10, 10, 0)]).toEqual([false, undefined]);
});

test('a closed house hides its content without tracing a ray, until its door opens', () => {
  const door = house();
  const rug = build(RUG, 2, 2);
  const [front, side] = [at(2, 8), at(8, 2)];
  const sight = vi.spyOn(world, 'sight');
  expect([world.canPerceive(front, rug), world.canPerceive(side, rug)]).toEqual([false, false]);
  expect(sight).not.toHaveBeenCalled();
  world.set(door, { open: true });
  expect([world.canPerceive(front, rug), world.canPerceive(side, rug), world.canPerceive(rug, front)]).toEqual([true, false, true]);
  world.set(door, { open: false });
  expect(world.canPerceive(front, rug)).toBe(false);
});

test('the openings of a room give the same answer as the ray alone', () => {
  world.set(house(), { open: true });
  for (let y = -6; y < 12; y++) {
    for (let x = -6; x < 12; x++) {
      if (x < 0 || y < 0 || world.roomOf(at(x, y)) || world.blocked(x, y, 0)) continue;
      for (const target of [at(1, 1), at(2, 2), at(3, 3)]) expect(world.canPerceive(at(x, y), target)).toBe(world.sight(at(x, y), target));
    }
  }
});

test('from inside, one sees what hangs on a wall or a window', () => {
  house();
  world.remove(world.structureAt(4, 2, 0)!);
  build(WINDOW, 4, 2);
  const curtain = build(CURTAIN, 4, 2);
  const frame = build(RUG, 0, 1);
  const floor = build(RUG, 3, 2);
  for (const open of [false, true, false]) {
    world.set(curtain, { open });
    for (const inside of [at(1, 1), at(2, 2), at(3, 3)]) {
      for (const hung of [curtain, frame]) expect(world.canPerceive(inside, hung)).toBe(true);
    }
    // And the curtain does its work.
    expect(world.canPerceive(at(8, 2), floor)).toBe(open);
  }
});

test('the same pair of tiles is traced once, until something opens', () => {
  const door = house();
  world.set(door, { open: true });
  const [rug, walker] = [build(RUG, 2, 2), new Ent(id++, 'animal', 1, at(2, 8), {})];
  world.add(walker);
  const sight = vi.spyOn(world, 'sight');
  const look = (): boolean => world.canPerceive(walker, rug);
  expect([look(), look(), sight.mock.calls.length]).toEqual([true, true, 1]);
  world.place(walker, { ...at(2, 8), x: 2.9 });
  expect([look(), sight.mock.calls.length]).toEqual([true, 1]);
  world.place(walker, at(8, 8));
  expect(look()).toBe(false);
  world.place(walker, at(2, 8));
  world.set(door, { open: false });
  expect(look()).toBe(false);
});

test('an entity the protocol cannot carry never enters the world, and one that has left is not written again', () => {
  expect(() => world.add(new Ent(1, 'item', 1, at(1, 1), { stack: { item: 1, qty: 70_000 } }))).toThrow();
  expect(world.entities.size).toBe(0);
  const e = build(WALL, 3, 3);
  e.persistent = true;
  world.remove(e);
  world.set(e, { stage: 2 });
  world.place(e, at(4, 4));
  expect([world.dirtyEntities.size, world.blocked(4, 4, 0), [...world.removedEntities]]).toEqual([0, false, [e.id]]);
});
