import { content } from '@bml/content';
import { ZONE_AREA, ZONE_TILES, hash } from '@bml/shared';
import { type BuildingPlan, type PlanInput, type PlanTile, planBuilding } from '@bml/shared/rules/q-homes/index';
import { type Point, fill } from './raster.ts';

export type Planner = (input: PlanInput) => BuildingPlan;
export type Furniture = BuildingPlan['furniture'][number];
/** Ground and object written over a level, by index in the zone. */
export type Patch = { level: number; at: number; ground: number; object: number };
export type Buildings = { patches: Patch[]; furniture: Furniture[] };

const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;
const FLOOR = ground('floorboards');
const OBJECT: Record<PlanTile['tile'], number> = { floor: 0, wall: object('house-wall'), window: object('window'), door: object('door-closed'), stairUp: object('steps-up'), stairDown: object('steps-down') };
/** Fewest covered tiles of a house: below, nobody fits inside, and it joins its neighbour. */
const SMALL = 20;
const MIN_ROOM = 2;
const LARGE = 260;

export const indexAt = (x: number, y: number): number => y * ZONE_TILES + x;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Footprints of the map as units one may enter. `free` says where a hut too small may grow. Returns the unit of each tile, 0 = none. */
export function unitsOf(footprints: Point[][][], blocked: (i: number) => boolean, free: (i: number) => boolean): Uint16Array {
  const ids = new Uint16Array(ZONE_AREA);
  const grid = { data: ids, width: ZONE_TILES, x0: 0, y0: 0, x1: ZONE_TILES, y1: ZONE_TILES };
  footprints.slice(0, 65_000).forEach((rings, i) => fill(grid, rings, i + 1));
  for (let i = 0; i < ids.length; i++) if (ids[i] && blocked(i)) ids[i] = 0;

  const parent = Uint16Array.from({ length: Math.min(footprints.length, 65_000) + 1 }, (_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]!]!;
    return a;
  };
  const size = new Uint32Array(parent.length);
  for (const id of ids) size[id]!++;
  // Each half of a house cut by the seam of two map tiles has its own number.
  const middle = ZONE_TILES / 2;
  const join = (a: number, b: number): void => {
    const [p, q] = [find(a), find(b)];
    if (!a || !b || p === q || size[p]! + size[q]! > LARGE * 4) return;
    parent[q] = p;
    size[p]! += size[q]!;
  };
  for (let k = 0; k < ZONE_TILES; k++) {
    join(ids[indexAt(middle - 1, k)]!, ids[indexAt(middle, k)]!);
    join(ids[indexAt(k, middle - 1)]!, ids[indexAt(k, middle)]!);
  }
  // Narrow terraced houses are joined two or three at a time, with the neighbour they touch most.
  for (let pass = 0; pass < 4; pass++) {
    const touch = new Map<number, number>();
    for (let y = 0; y < ZONE_TILES; y++) {
      for (let x = 0; x < ZONE_TILES; x++) {
        const a = ids[indexAt(x, y)]!;
        if (!a) continue;
        for (const b of [x + 1 < ZONE_TILES ? ids[indexAt(x + 1, y)]! : 0, y + 1 < ZONE_TILES ? ids[indexAt(x, y + 1)]! : 0]) {
          const [p, q] = [find(a), find(b)];
          if (!b || p === q) continue;
          if (size[p]! < SMALL) touch.set(p * 65_536 + q, (touch.get(p * 65_536 + q) ?? 0) + 1);
          if (size[q]! < SMALL) touch.set(q * 65_536 + p, (touch.get(q * 65_536 + p) ?? 0) + 1);
        }
      }
    }
    const best = new Map<number, [to: number, length: number]>();
    for (const [key, length] of touch) {
      const [from, to] = [Math.floor(key / 65_536), key % 65_536];
      if (length > (best.get(from)?.[1] ?? 0)) best.set(from, [to, length]);
    }
    for (const [from, [to]] of best) if (size[find(from)]! < SMALL) join(from, to);
    if (!best.size) break;
  }
  for (let i = 0; i < ids.length; i++) ids[i] = find(ids[i]!);
  // A cottage alone in its garden is two or three tiles wide: one more on each side, so that it has a room.
  const grown = ids.slice();
  for (let y = 1; y < ZONE_TILES - 1; y++) {
    for (let x = 1; x < ZONE_TILES - 1; x++) {
      const i = indexAt(x, y);
      if (ids[i] || !free(i)) continue;
      let owner = 0;
      for (let dy = -1; dy <= 1 && owner >= 0; dy++) for (let dx = -1; dx <= 1; dx++) {
        const id = ids[i + dy * ZONE_TILES + dx]!;
        if (id && owner && id !== owner) owner = -1;
        else if (id && owner >= 0) owner = id;
      }
      if (owner > 0 && size[owner]! < SMALL) grown[i] = owner;
    }
  }
  return grown;
}

/** Turns units into walls, doors and floors. What is too thin to hold a room is left to the caller, as ruins. */
export function raise(units: Uint16Array, seed: number, useOf: (unit: { x: number; y: number; area: number }) => string, plan: Planner = planBuilding): Buildings & { ruins: number[] } {
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; area: number }>();
  for (let i = 0; i < units.length; i++) {
    const id = units[i]!;
    if (!id) continue;
    const [x, y] = [i % ZONE_TILES, Math.floor(i / ZONE_TILES)];
    const b = boxes.get(id);
    if (!b) boxes.set(id, { x0: x, y0: y, x1: x, y1: y, area: 1 });
    else {
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y1 = y;
      b.area++;
    }
  }
  const out: ReturnType<typeof raise> = { patches: [], furniture: [], ruins: [] };
  for (const [id, { x0, y0, x1, y1, area }] of boxes) {
    const [width, height] = [x1 - x0 + 1, y1 - y0 + 1];
    const footprint = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (units[indexAt(x0 + x, y0 + y)] === id) footprint[y * width + x] = 1;
    const at = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, area };
    const { tiles, furniture } = area >= 9 ? plan({ footprint, width, seed: hash(seed, x0, y0, area), use: useOf(at) }) : { tiles: [], furniture: [] };
    let room = 0;
    for (const t of tiles) if (t.level === 0 && t.tile === 'floor') room++;
    if (room < MIN_ROOM) {
      for (let i = 0; i < footprint.length; i++) if (footprint[i]) out.ruins.push(indexAt(x0 + (i % width), y0 + Math.floor(i / width)));
      continue;
    }
    for (const t of tiles) out.patches.push({ level: t.level, at: indexAt(x0 + t.x, y0 + t.y), ground: FLOOR, object: OBJECT[t.tile] });
    for (const f of furniture) out.furniture.push({ ...f, x: x0 + f.x, y: y0 + f.y });
  }
  return out;
}

const DOOR = object('door-closed');
const WALLS = new Set([object('house-wall'), object('window')]);
const WATERS = new Set(['water', 'sea'].map(ground));
/** An island this large is a place; a smaller one is a trap. */
const ISLAND = 400;
const WATER_COST = 6;

/** Cheapest thing to do with a solid tile so that a body goes through. */
function pierce(terrain: { ground: Uint8Array; objects: Uint16Array }, i: number, ford: { water: number; sea: number }): void {
  if (WALLS.has(terrain.objects[i]!)) terrain.objects[i] = DOOR;
  else if (WATERS.has(terrain.ground[i]!)) {
    terrain.ground[i] = terrain.ground[i] === ground('sea') ? ford.sea : ford.water;
    terrain.objects[i] = 0;
  } else terrain.objects[i] = 0;
}

/**
 * Nobody is ever shut in: from every tile where one can stand, a way leads to the largest open part of the zone. Doors count as
 * open. Where there is none, the fewest walls, trees or water tiles give way. Islets are flooded, real islands stay.
 */
export function openUp(terrain: { ground: Uint8Array; objects: Uint16Array }, solid: (ground: number, object: number) => boolean): void {
  const ford = { water: ground('shallows'), sea: ground('surf') };
  const n = ZONE_TILES;
  const walk = new Uint8Array(ZONE_AREA);
  for (let i = 0; i < ZONE_AREA; i++) walk[i] = terrain.objects[i] === DOOR || !solid(terrain.ground[i]!, terrain.objects[i]!) ? 1 : 0;
  // A door that opens on a wall: closed up, a better one is found below.
  for (let i = n; i < ZONE_AREA - n; i++) {
    if (terrain.objects[i] !== DOOR || i % n === 0 || i % n === n - 1) continue;
    if (!(walk[i - n] && walk[i + n]) && !(walk[i - 1] && walk[i + 1])) {
      terrain.objects[i] = object('house-wall');
      walk[i] = 0;
    }
  }
  const part = new Int32Array(ZONE_AREA);
  const sizes = [0];
  /** Goes on in the next zone: nobody here can tell whether it is an islet. */
  const open = new Set<number>();
  const stack = new Int32Array(ZONE_AREA);
  for (let s = 0; s < ZONE_AREA; s++) {
    if (!walk[s] || part[s]) continue;
    const label = sizes.length;
    let count = 0;
    let top = 0;
    stack[top++] = s;
    part[s] = label;
    while (top) {
      const i = stack[--top]!;
      count++;
      const x = i % n;
      if (x === 0 || x === n - 1 || i < n || i >= ZONE_AREA - n) open.add(label);
      for (const j of [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) {
        if (j < 0 || j >= ZONE_AREA || !walk[j] || part[j]) continue;
        part[j] = label;
        stack[top++] = j;
      }
    }
    sizes.push(count);
  }
  if (sizes.length <= 2) return;
  const main = sizes.indexOf(Math.max(...sizes.slice(1)));

  // Distances from the main part, where only what blocks costs: buckets, as costs are small integers.
  const cost = new Int32Array(ZONE_AREA).fill(2 ** 30);
  const from = new Int32Array(ZONE_AREA).fill(-1);
  const buckets: number[][] = [[]];
  for (let i = 0; i < ZONE_AREA; i++) {
    if (part[i] !== main) continue;
    cost[i] = 0;
    buckets[0]!.push(i);
  }
  for (let c = 0; c < buckets.length; c++) {
    const list = buckets[c] ?? [];
    for (let k = 0; k < list.length; k++) {
      const i = list[k]!;
      if (cost[i] !== c) continue;
      const x = i % n;
      for (const [dx, dy] of STEPS) {
        const j = i + dx + dy * n;
        if (x + dx < 0 || x + dx >= n || j < 0 || j >= ZONE_AREA) continue;
        const next = c + (walk[j] ? 0 : WATERS.has(terrain.ground[j]!) ? WATER_COST : 1);
        if (next >= cost[j]!) continue;
        cost[j] = next;
        from[j] = i;
        (buckets[next] ??= []).push(j);
      }
    }
  }
  const nearest = new Int32Array(sizes.length).fill(-1);
  for (let i = 0; i < ZONE_AREA; i++) if (part[i] && (nearest[part[i]!] === -1 || cost[i]! < cost[nearest[part[i]!]!]!)) nearest[part[i]!] = i;
  const flooded = new Set<number>();
  for (let p = 1; p < sizes.length; p++) {
    if (p === main) continue;
    const path: number[] = [];
    let wet = 0;
    for (let i = nearest[p]!; i >= 0 && part[i] !== main; i = from[i]!) {
      path.push(i);
      if (WATERS.has(terrain.ground[i]!)) wet++;
    }
    if (wet > 5) {
      if (sizes[p]! < ISLAND && !open.has(p) && path.every((i) => !WALLS.has(terrain.objects[i]!))) flooded.add(p);
      continue;
    }
    for (const i of path) {
      if (walk[i]) continue;
      pierce(terrain, i, ford);
      // The next way through here takes the same door, and leaves it in its frame.
      walk[i] = 1;
    }
  }
  if (!flooded.size) return;
  for (let i = 0; i < ZONE_AREA; i++) {
    if (!flooded.has(part[i]!)) continue;
    // With the water around it.
    const around = STEPS.map(([dx, dy]) => terrain.ground[i + dx + dy * n]).find((g) => g !== undefined && WATERS.has(g));
    terrain.ground[i] = around ?? ground('water');
    terrain.objects[i] = 0;
  }
}
