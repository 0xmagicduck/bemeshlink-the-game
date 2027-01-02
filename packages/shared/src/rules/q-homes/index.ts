import { type Rng, rng } from '../rng.ts';
import { ROOM_TILES } from '../rooms.ts';
import { PROGRAMS, type Program, type Role } from './programs.ts';

/**
 * Lot A calls it for each footprint of the map, so it is pure, integer only, and gives the same bytes for the same input.
 */
export type PlanInput = { /** Row by row, 1 = covered by the building */ footprint: Uint8Array; width: number; seed: number; /** `house`, `school`, `station`... Absent: a hut, one room under one roof */ use?: string };
export const PLAN_TILES = ['floor', 'wall', 'window', 'door', 'stairUp', 'stairDown'] as const;
export type PlanTile = { x: number; y: number; /** From -1, a cellar, to the top floor */ level: number; tile: (typeof PLAN_TILES)[number] };
export type BuildingPlan = {
  use: string;
  tiles: PlanTile[];
  /**
   * Structure or object keys, with a quarter turn. Whoever calls `planBuilding` places them: objects in the terrain it
   * returns, structures from `ctx.zones.onLevel`, once per level (`ctx.zones.data` remembers it).
   */
  furniture: { key: string; x: number; y: number; level: number; rot: number; /** Loot table that fills it */ loot?: string }[];
};

/** What a room gives to who rests there. 0..100, except the temperature added. */
export type RoomComfort = { comfort: number; shelter: number; celsius: number };

/** 0 is nothing. */
const [, FLOOR, WALL, WINDOW, DOOR, UP, DOWN] = [0, 1, 2, 3, 4, 5, 6] as const;
const NAMES: readonly (PlanTile['tile'] | undefined)[] = [undefined, 'floor', 'wall', 'window', 'door', 'stairUp', 'stairDown'];
/** One more around the building, always empty: no test of the edges. */
type Grid = { w: number; h: number; cells: Uint8Array };
type Box = { x0: number; y0: number; x1: number; y1: number };

/** Parts of the cells that `is`, joined by their sides. */
function parts(w: number, size: number, is: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(size);
  const out: number[][] = [];
  for (let s = 0; s < size; s++) {
    if (seen[s] || !is(s)) continue;
    const part = [s];
    seen[s] = 1;
    for (const i of part) {
      for (const j of [i - w, i - 1, i + 1, i + w]) {
        if (j < 0 || j >= size || seen[j] || !is(j)) continue;
        seen[j] = 1;
        part.push(j);
      }
    }
    out.push(part);
  }
  return out;
}
const shuffled = <T>(list: readonly T[], r: Rng): T[] => list.map((v) => [r.next(), v] as const).toSorted((a, b) => a[0] - b[0]).map(([, v]) => v);

/** The eight tiles around, in a circle: how many separate groups of free ones it has that touch by a side. */
export function waysAround(free: (dx: number, dy: number) => boolean): number {
  const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([dx, dy]) => free(dx!, dy!));
  let ways = 0;
  // A side counts when nothing free, going round, links it to the side before it.
  for (let i = 0; i < 8; i += 2) if (ring[i] && !(ring[(i + 7) % 8] && ring[(i + 6) % 8])) ways++;
  return ways || (ring.every(Boolean) ? 1 : 0);
}

export function planBuilding({ footprint, width, seed, use = 'hut' }: PlanInput): BuildingPlan {
  const [w, h] = [width + 2, footprint.length / width + 2];
  const size = w * h;
  const r = rng(seed, width, h);
  const has = new Uint8Array(size);
  for (let i = 0; i < footprint.length; i++) if (footprint[i] === 1) has[(Math.floor(i / width) + 1) * w + (i % width) + 1] = 1;
  const inner = (i: number): boolean => has[i] === 1 && [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].every((d) => has[i + d]);
  const wings = parts(w, size, inner);
  const room = wings.reduce((n, p) => n + p.length, 0);
  if (use === 'house' && room >= 12 && r.chance(0.13)) use = 'shop';
  const program: Program = PROGRAMS[use] ?? PROGRAMS.house!;
  const above = room >= program.floorsFrom ? r.int(...program.floors) : 0;
  const cellar = room >= 9 && r.chance(program.cellar) ? 1 : 0;
  const levels = new Map<number, Grid>();
  for (let level = -cellar; level <= above; level++) levels.set(level, { w, h, cells: new Uint8Array(size) });
  const ground = levels.get(0)!;

  // ---- Walls and floors of each level: a wing too small for a stair stays low -----------------------------------------------
  const tall = wings.filter((p) => p.length >= 6);
  for (const [level, { cells }] of levels) {
    const here = level ? tall : wings;
    for (const wing of here) {
      for (const i of wing) {
        cells[i] = FLOOR;
        for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (!inner(i + d)) cells[i + d] = WALL;
      }
    }
    if (!level) for (let i = 0; i < size; i++) if (has[i] && !cells[i]) cells[i] = WALL;
  }

  // ---- The way in, then the stairs ------------------------------------------------------------------------------------------------
  /** Tiles that must stay free: in front of the doors, and the stairs. By level. */
  const kept = new Map([...levels.keys()].map((level) => [level, new Set<number>()]));
  const wingOf = new Int32Array(size).fill(-1);
  wings.forEach((p, n) => p.forEach((i) => (wingOf[i] = n)));
  wings.forEach((wing, n) => {
    const fronts: { inside: number; out: number; d: number; long: number }[] = [];
    for (const i of wing) {
      for (const d of [w, -w, 1, -1]) {
        if (wingOf[i + d]! >= 0) continue;
        let out = i + d;
        while (has[out] && wingOf[out]! < 0) out += d;
        // A door joins the inside and the outside in a straight line; through a thick wall, several in a row.
        fronts.push({ inside: i, out, d, long: Math.abs(out - i - d) / Math.abs(d) });
      }
    }
    const thin = Math.min(...fronts.map((f) => f.long));
    const good = fronts.filter((f) => f.long === thin);
    // Seen from the south, a door in a wall that runs east to west is a door; on a side it is a line.
    const seen = good.filter((f) => Math.abs(f.d) === w);
    const list = shuffled(seen.length ? seen : good, r);
    const doors = list.slice(0, 1);
    if (wing.length > 60) for (const f of [...list, ...shuffled(good, r)]) if (doors.length < (wing.length > 200 ? 3 : 2) && doors.every((o) => Math.abs((o.inside % w) - (f.inside % w)) + Math.abs(Math.floor(o.inside / w) - Math.floor(f.inside / w)) > 7)) doors.push(f);
    for (const f of doors) {
      for (let i = f.inside + f.d; i !== f.out; i += f.d) ground.cells[i] = DOOR;
      kept.get(0)!.add(f.inside);
    }
    if (!tall.includes(wing)) return;
    for (let level = -cellar; level < above; level++) {
      const free = wing.filter((i) => !kept.get(level)!.has(i) && !kept.get(level + 1)!.has(i));
      // In a corner if there is one: a stair in the middle of a room is a hole.
      const sides = (i: number): number => [w, -w, 1, -1].filter((d) => wingOf[i + d] !== n).length;
      const beside = (i: number): number => ([w, -w, 1, -1].some((d) => kept.get(level)!.has(i + d) || kept.get(level + 1)!.has(i + d)) ? 1 : 0);
      const at = shuffled(free, r).toSorted((a, b) => beside(a) - beside(b) || Math.min(sides(b), 2) - Math.min(sides(a), 2))[0];
      if (at === undefined) continue;
      kept.get(level)!.add(at);
      kept.get(level + 1)!.add(at);
      levels.get(level)!.cells[at] = UP;
      levels.get(level + 1)!.cells[at] = DOWN;
    }
  });

  // ---- Rooms -----------------------------------------------------------------------------------------------------------------------
  const plan: BuildingPlan = { use, tiles: [], furniture: [] };
  for (const [level, grid] of [...levels].toSorted((a, b) => a[0] - b[0])) {
    const { cells } = grid;
    const still = kept.get(level)!;
    const halls = new Set<number>();
    if (use !== 'hut') {
      for (const wing of level ? tall : wings) {
        const walls = new Set<number>();
        divide(wing, w, still, program, level, r, walls, halls);
        for (const i of walls) cells[i] = WALL;
        openRooms(wing, w, cells, walls, still, halls, r);
      }
    }
    // Windows on the street, where a room looks at it.
    const glazed = level >= 0 && use !== 'hut';
    for (let i = w; i < (glazed ? size - w : 0); i++) {
      if (cells[i] !== WALL || wingOf[i]! >= 0) continue;
      for (const d of [w, -w, 1, -1]) {
        if (cells[i + d] === FLOOR && !has[i - d] && ((i % w) + Math.floor(i / w) * 2 + level) % 3 === seed % 3 && ![-1, 1, w, -w].some((s) => cells[i + s] === DOOR || cells[i + s] === WINDOW)) cells[i] = WINDOW;
      }
    }
    for (let i = 0; i < size; i++) if (cells[i]) plan.tiles.push({ x: (i % w) - 1, y: Math.floor(i / w) - 1, level, tile: NAMES[cells[i]!]! });
    if (use !== 'hut') furnish(plan, grid, level, still, program, r);
  }
  // Something worth the search waits where one goes last: under the roof, or in the cellar.
  if (program.find && plan.furniture.length && r.chance(0.28)) {
    const top = above || -cellar;
    const spot = plan.furniture.findLast((f) => f.level === top);
    if (spot) Object.assign(spot, { key: 'old-trunk', loot: program.find });
  }
  return plan;
}

/** Draws walls across a wing until its rooms have the size its use wants. `walls` receives them, `halls` the tiles of corridors. */
function divide(wing: number[], w: number, kept: ReadonlySet<number>, program: Program, level: number, r: Rng, walls: Set<number>, halls: Set<number>): void {
  const cells = new Set(wing);
  const target = level ? program.roomAbove ?? program.room : program.room;
  const line = (box: Box, vertical: boolean, at: number): number[] => {
    const out: number[] = [];
    for (let k = vertical ? box.y0 : box.x0; k <= (vertical ? box.y1 : box.x1); k++) {
      const i = vertical ? k * w + at : at * w + k;
      if (cells.has(i)) out.push(i);
    }
    return out;
  };
  const clear = (tiles: number[]): boolean => tiles.length > 0 && tiles.every((i) => !kept.has(i));
  const split = (box: Box): void => {
    const [bw, bh] = [box.x1 - box.x0 + 1, box.y1 - box.y0 + 1];
    let area = 0;
    for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) if (cells.has(y * w + x)) area++;
    if (area <= target + r.int(0, target >> 2)) return;
    for (const vertical of bw > bh || (bw === bh && r.chance(0.5)) ? [true, false] : [false, true]) {
      const [from, to] = vertical ? [box.x0 + 2, box.x1 - 2] : [box.y0 + 2, box.y1 - 2];
      const places = Array.from({ length: Math.max(to - from + 1, 0) }, (_, k) => from + k).filter((at) => clear(line(box, vertical, at)));
      if (!places.length) continue;
      // Near the middle, so that no room is a passage.
      const middle = (from + to) / 2;
      const at = places.map((p) => [Math.abs(p - middle) + r.next() * Math.max((to - from) / 3, 1), p] as const).toSorted((a, b) => a[0] - b[0])[0]![1];
      for (const i of line(box, vertical, at)) walls.add(i);
      split(vertical ? { ...box, x1: at - 1 } : { ...box, y1: at - 1 });
      split(vertical ? { ...box, x0: at + 1 } : { ...box, y0: at + 1 });
      return;
    }
  };
  const xs = wing.map((i) => i % w);
  const ys = wing.map((i) => Math.floor(i / w));
  const box: Box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const [bw, bh] = [box.x1 - box.x0 + 1, box.y1 - box.y0 + 1];
  const wide = bw >= bh;
  const deep = wide ? bh : bw;
  const part = (from: number, to: number): Box => (wide ? { ...box, y0: box.y0 + from, y1: box.y0 + to } : { ...box, x0: box.x0 + from, x1: box.x0 + to });
  const across = (at: number): number[] => line(box, !wide, (wide ? box.y0 : box.x0) + at);
  if (program.corridor && deep >= 7) {
    // Two long walls: the corridor everybody knows, with its rooms on both sides.
    const places = Array.from({ length: deep - 6 }, (_, k) => k + 3).filter((c) => clear(across(c - 1)) && clear(across(c + 1)));
    const at = places.toSorted((a, b) => Math.abs(a - deep / 2) - Math.abs(b - deep / 2))[0];
    if (at !== undefined) {
      for (const i of [...across(at - 1), ...across(at + 1)]) walls.add(i);
      for (const i of across(at)) halls.add(i);
      split(part(0, at - 2));
      split(part(at + 2, deep - 1));
      return;
    }
  }
  if (program.hall && !level && wing.length >= 20 && wing.length < ROOM_TILES) {
    // One great room, and the small ones behind it at the end.
    const [long, start] = wide ? [bw, box.x0] : [bh, box.y0];
    const ends = long >= 7 ? shuffled([start + 2, start + long - 3], r) : [];
    const at = ends.find((c) => clear(line(box, wide, c)));
    if (at === undefined) return;
    for (const i of line(box, wide, at)) walls.add(i);
    const first = at === start + 2;
    split(wide ? { ...box, ...(first ? { x1: at - 1 } : { x0: at + 1 }) } : { ...box, ...(first ? { y1: at - 1 } : { y0: at + 1 }) });
    return;
  }
  split(box);
}

/** A door wherever a room would be shut, some more so that one can go round, and never a room without any. */
function openRooms(wing: number[], w: number, cells: Uint8Array, walls: ReadonlySet<number>, kept: ReadonlySet<number>, halls: ReadonlySet<number>, r: Rng): void {
  const roomOf = new Int32Array(cells.length).fill(-1);
  const inWing = new Set(wing);
  const rooms = parts(w, cells.length, (i) => inWing.has(i) && !walls.has(i));
  rooms.forEach((p, n) => p.forEach((i) => (roomOf[i] = n)));
  const group = rooms.map((_, n) => n);
  const find = (n: number): number => {
    while (group[n] !== n) n = group[n] = group[group[n]!]!;
    return n;
  };
  const joined = new Set<number>();
  const places = shuffled([...walls], r)
    .flatMap((i) => [1, w].filter((d) => roomOf[i - d]! >= 0 && roomOf[i + d]! >= 0 && roomOf[i - d] !== roomOf[i + d]).map((d) => ({ i, a: roomOf[i - d]!, b: roomOf[i + d]!, stair: kept.has(i - d) || kept.has(i + d) ? 1 : 0, hall: halls.has(i - d) || halls.has(i + d) ? 0 : 1 })))
    .toSorted((p, q) => p.hall - q.hall || p.stair - q.stair);
  for (const { i, a, b } of places) {
    const pair = Math.min(a, b) * rooms.length + Math.max(a, b);
    const [p, q] = [find(a), find(b)];
    if (p === q && (joined.has(pair) || !r.chance(0.12))) continue;
    if ([1, -1, w, -w].some((d) => cells[i + d] === DOOR)) if (p === q) continue;
    group[q] = p;
    joined.add(pair);
    cells[i] = DOOR;
  }
  // A corner cut off by the shape of the house: its wall gives way.
  for (let guard = 0; guard < rooms.length; guard++) {
    const alone = rooms.findIndex((_, n) => find(n) !== find(0));
    if (alone < 0) return;
    const from = new Map<number, number>(rooms.flatMap((p, n) => (find(n) === find(alone) ? p.map((i) => [i, -1] as const) : [])));
    const queue = [...from.keys()];
    for (const i of queue) {
      const n = roomOf[i]!;
      if (n >= 0 && find(n) !== find(alone)) {
        for (let k = i; k >= 0; k = from.get(k)!) if (cells[k] === WALL) cells[k] = FLOOR;
        group[find(alone)] = find(n);
        break;
      }
      for (const j of [i - w, i - 1, i + 1, i + w]) {
        if (from.has(j) || !inWing.has(j)) continue;
        from.set(j, i);
        queue.push(j);
      }
    }
  }
}

/** What each room was, by what stands in it. Nothing ever closes a way. */
function furnish(plan: BuildingPlan, { w, cells }: Grid, level: number, kept: ReadonlySet<number>, program: Program, r: Rng): void {
  const rooms = parts(w, cells.length, (i) => cells[i] === FLOOR || cells[i] === UP || cells[i] === DOWN).toSorted((a, b) => b.length - a.length || a[0]! - b[0]!);
  const roles: readonly Role[] = level < 0 ? program.under : level ? program.above ?? program.rooms : program.rooms;
  const taken = new Set<number>();
  const free = (i: number): boolean => !taken.has(i) && (cells[i] === FLOOR || cells[i] === UP || cells[i] === DOWN || cells[i] === DOOR);
  const sides = [-w, -1, 1, w];
  const fits = (i: number): boolean =>
    cells[i] === FLOOR && !taken.has(i) && !kept.has(i) && !sides.some((d) => cells[i + d] === DOOR) && sides.some((d) => free(i + d)) &&
    waysAround((dx, dy) => free(i + dx + dy * w)) === 1 &&
    // What already stands keeps a side from which one reaches it.
    sides.every((d) => !taken.has(i + d) || sides.some((e) => i + d + e !== i && free(i + d + e)));
  const put = (key: string, i: number, rot: number): void => {
    taken.add(i);
    plan.furniture.push({ key, x: (i % w) - 1, y: Math.floor(i / w) - 1, level, rot });
  };
  rooms.forEach((room, n) => {
    if (room.length < 2) return;
    const role = roles[n < roles.length ? n : roles.length - 1 - ((n - roles.length) % Math.min(roles.length, 3))]!;
    const inRoom = new Set(room);
    const wall = (i: number, d: number): boolean => !inRoom.has(i + d);
    const turn = (i: number): number => (wall(i, -w) ? 0 : wall(i, 1) ? 1 : wall(i, w) ? 2 : wall(i, -1) ? 3 : 0);
    const edges = shuffled(room.filter((i) => sides.some((d) => wall(i, d))), r);
    // The wall one faces first: on it, a piece shows its front.
    const along = edges.toSorted((a, b) => Number(wall(b, -w)) - Number(wall(a, -w)));
    const most = Math.max(Math.floor(room.length / 3), 1);
    let count = 0;
    if (role.rows) {
      const [x0, y0] = [Math.min(...room.map((i) => i % w)), Math.min(...room.map((i) => Math.floor(i / w)))];
      for (const i of room) {
        if (count >= most) break;
        const [x, y] = [(i % w) - x0, Math.floor(i / w) - y0];
        if (y < 1 || y % 2 !== 1 || x % role.rows.every === role.rows.every - 1 || r.chance(0.18) || !fits(i)) continue;
        put(role.rows.key, i, 0);
        count++;
      }
    }
    for (const key of role.centre ?? []) {
      const at = room.find((i) => sides.every((d) => inRoom.has(i + d)) && fits(i));
      if (at === undefined || count >= most) continue;
      put(key, at, 0);
      count++;
    }
    for (let k = 0; k < role.walls.length * Math.ceil(room.length / 24); k++) {
      if (count >= most) break;
      const at = along.find(fits);
      if (at === undefined) break;
      // In a small room the first of the list; what comes later may be missing: looted, burnt, sold.
      if (k > 1 && r.chance(0.2)) continue;
      put(role.walls[k % role.walls.length]!, at, turn(at));
      count++;
    }
  });
}
