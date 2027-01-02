import { content, tileSolid } from '@bml/content';
import { CHUNK_TILES, type Poi, type Rng, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, emptyTerrain, heightAt, roomAround, zoneOrigin } from '@bml/shared';
import type { Surface } from './generate.ts';

/**
 * What nobody can guess from the map or from the seed: ores, caves, old shelters, lairs, forgotten crates. Drawn once with
 * `ctx.rng`, saved, and read by every process. Places are in tiles from the corner of the zone.
 */
export type Hidden = {
  objects: [level: number, x: number, y: number, key: string][];
  /** Discs dug in the rock. */
  caves: [level: number, x: number, y: number, r: number][];
  /** Rooms and corridors of a shelter, walls not included. */
  rooms: [level: number, x0: number, y0: number, x1: number, y1: number][];
  crates: [level: number, x: number, y: number, loot: string][];
  pois: (Omit<Poi, 'x' | 'y'> & { x: number; y: number })[];
};

const ground = (key: string): number => content.grounds.need(key).id;
const [BEDROCK, GALLERY, SHELTER, FLOORBOARDS] = ['bedrock', 'gallery', 'bunker-floor', 'floorboards'].map(ground) as [number, number, number, number];
const BUILT = new Set(['asphalt', 'pavement', 'deck', 'rails', 'ballast', 'floorboards', 'track', 'concrete'].map(ground));
const WET = new Set(content.grounds.list.filter((g) => g.water).map((g) => g.id));
const at = (x: number, y: number): number => y * ZONE_TILES + x;

/**
 * Outcrops of each ore in a zone that would be all of one landscape. Each ore has its country, two to four minutes apart there.
 * Galena is everywhere, because the first receiver needs it. Most starting cities have neither hill nor moor nor coast within a
 * quarter of an hour: some tin in town, some quartz in plains and woods, twice as rare as in their country, lead to the first
 * radio from any of them. A prospector reads the ground. Lot E counts on these
 * figures (`every` in `packages/content/src/e-content/sources.ts`): `tools/e-content/distances.test.ts` compares.
 */
const OUTCROPS: Record<string, Record<string, number>> = {
  plain: { 'ore-flint': 16, 'ore-clay': 16, 'ore-galena': 10, 'ore-quartz': 8 },
  forest: { 'ore-coal': 18, 'ore-iron': 14, 'ore-galena': 10, 'ore-quartz': 8 },
  upland: { 'ore-copper': 18, 'ore-galena': 18, 'ore-tin': 14, 'ore-quartz': 14, 'ore-iron': 14, 'ore-silver': 8 },
  farmland: { 'ore-flint': 16, 'ore-clay': 16, 'ore-galena': 10 },
  heath: { 'ore-iron': 18, 'ore-tin': 14, 'ore-galena': 10 },
  wetland: { 'ore-clay': 36, 'ore-iron': 26, 'ore-galena': 18 },
  coast: { 'ore-flint': 16, 'ore-quartz': 14, 'ore-clay': 12 },
  town: { 'ore-galena': 18, 'ore-clay': 10, 'ore-tin': 8 },
  industrial: { 'ore-coal': 18, 'ore-copper': 14, 'ore-galena': 10 },
  desert: { 'ore-copper': 18, 'ore-quartz': 18, 'ore-silver': 10, 'ore-galena': 10 },
  snowfield: { 'ore-iron': 18, 'ore-quartz': 18, 'ore-silver': 10, 'ore-galena': 10 },
};
const totalOf = (of: Record<string, number>): number => Object.values(of).reduce((a, b) => a + b, 0);
const RICHEST = Math.max(...Object.values(OUTCROPS).map(totalOf));
const DEEP: Record<string, number> = { 'ore-coal': 4, 'ore-iron': 4, 'ore-copper': 3, 'ore-galena': 3, 'ore-tin': 2, 'ore-quartz': 2, 'ore-silver': 1, stalagmite: 6 };

const MARGIN = 24;
/** Blocks of an outcrop lie up to five tiles from its middle, and keep a free tile around them. */
const EDGE = 6;
/** Attempts are cheap, and a zone of sea has no place to offer. */
const TRIES = 60;

/** Draws what a zone hides. Runs once in the life of the world. */
export function drawHidden(rng: Rng, zone: number, surface: Surface): Hidden {
  const out: Hidden = { objects: [], caves: [], rooms: [], crates: [], pois: [] };
  const origin = zoneOrigin(zone);
  const biomeAt = (x: number, y: number): string => content.biomes.byId(surface.biomes[(y >> 5) * ZONE_CHUNKS + (x >> 5)]!)!.key;
  const taken = new Set<number>();
  /** Bare ground all around: what is put there neither blocks a way nor stands on a road. */
  const free = (x: number, y: number, r: number): boolean => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const i = at(x + dx, y + dy);
      if (tileSolid(surface.ground[i]!, surface.objects[i]!) || BUILT.has(surface.ground[i]!) || WET.has(surface.ground[i]!) || taken.has(i)) return false;
    }
    return true;
  };
  const find = (r: number, fits = (_x: number, _y: number): boolean => true): { x: number; y: number } | undefined => {
    for (let n = 0; n < TRIES; n++) {
      const [x, y] = [rng.int(MARGIN, ZONE_TILES - MARGIN), rng.int(MARGIN, ZONE_TILES - MARGIN)];
      if (free(x, y, r) && fits(x, y)) return { x, y };
    }
    return undefined;
  };
  const put = (x: number, y: number, key: string, level = 0): void => {
    out.objects.push([level, x, y, key]);
    if (level === 0) taken.add(at(x, y));
  };

  // Outcrops: a few blocks of the same ore, never touching, so that they shut nobody in. The place decides of the ore, then
  // the blocks look for bare ground around it: a street or a wood does not send them all to the next meadow. Returns how many
  // found none.
  const outcrop = (cx: number, cy: number, key: string, blocks: number): number => {
    for (let tries = 40; blocks > 0 && tries > 0; tries--) {
      const [x, y] = [cx + rng.int(-5, 5), cy + rng.int(-5, 5)];
      if (!free(x, y, 1)) continue;
      put(x, y, key);
      blocks--;
    }
    return blocks;
  };
  const anywhere = (): [number, number] => [rng.int(EDGE, ZONE_TILES - 1 - EDGE), rng.int(EDGE, ZONE_TILES - 1 - EDGE)];
  const chunksOf = new Map<string, number[]>();
  for (let chunk = 0; chunk < surface.biomes.length; chunk++) {
    const key = biomeAt((chunk % ZONE_CHUNKS) * CHUNK_TILES, Math.floor(chunk / ZONE_CHUNKS) * CHUNK_TILES);
    chunksOf.set(key, [...(chunksOf.get(key) ?? []), chunk]);
  }
  for (let n = 0; n < RICHEST; n++) {
    let [cx, cy] = anywhere();
    // Ores go by the ground one can stand on: an islet does not hold those of the sea around it.
    if (content.grounds.byId(surface.ground[at(cx, cy)]!)!.solid) continue;
    const biome = biomeAt(cx, cy);
    const ores = OUTCROPS[biome];
    if (!ores || !rng.chance(totalOf(ores) / RICHEST)) continue;
    const key = rng.weighted(ores)!;
    // Under a paved or built up place there is as much ore as elsewhere: what finds no room comes out further in the same landscape.
    for (let left = rng.int(2, 4), moves = 12; (left = outcrop(cx, cy, key, left)) > 0 && moves > 0; moves--) {
      const chunk = rng.pick(chunksOf.get(biome)!);
      const inside = (from: number): number => Math.min(Math.max(from * CHUNK_TILES + rng.int(0, CHUNK_TILES - 1), EDGE), ZONE_TILES - 1 - EDGE);
      [cx, cy] = [inside(chunk % ZONE_CHUNKS), inside(Math.floor(chunk / ZONE_CHUNKS))];
    }
  }
  // Wherever one wakes up, there is what makes the first receiver: on the last dry yards of an islet, if need be.
  const spot = out.objects.some(([, , , key]) => key === 'ore-galena') ? undefined : find(1) ?? firstFree(rng.int(0, ZONE_TILES ** 2 - 1), (x, y) => free(x, y, 1));
  if (spot) {
    put(spot.x, spot.y, 'ore-galena');
    outcrop(spot.x, spot.y, 'ore-galena', rng.int(1, 3));
  }

  // Caves open in the sides of hills: the chance follows the slope.
  for (let n = 0; n < 2; n++) {
    const mouth = find(2, (x, y) => {
      const h = heightAt(origin.x + x, origin.y + y);
      return biomeAt(x, y) !== 'town' && rng.chance(0.15 + Math.abs(h - heightAt(origin.x + x + 8, origin.y + y)) / 4);
    });
    if (!mouth || rng.chance(0.35)) continue;
    const end = digCave(out, rng, mouth, -1);
    // A gallery may wind back: a way down dug on a way up would shut in whoever went down.
    const clear = !out.objects.some(([l, x, y, key]) => l === -1 && key === 'stair-up' && Math.abs(x - end.x) < 6 && Math.abs(y - end.y) < 6);
    if (rng.chance(0.4) && clear && end.x > 60 && end.y > 60 && end.x < ZONE_TILES - 60 && end.y < ZONE_TILES - 60) {
      const bottom = digCave(out, rng, end, -2);
      out.pois.push({ kind: 'boss', level: -2, x: bottom.x, y: bottom.y, radius: 9 });
      out.crates.push([-2, bottom.x + 1, bottom.y, 'crate-cave']);
    } else out.crates.push([-1, end.x + 1, end.y, 'crate-cave']);
  }

  // A shelter from before the Silence, under one zone out of six.
  if (rng.chance(0.17)) {
    const door = find(2, (x, y) => x > 90 && y > 90 && x < ZONE_TILES - 90 && y < ZONE_TILES - 90 && !out.caves.some(([, cx, cy, r]) => Math.abs(cx - x) < r + 50 && Math.abs(cy - y) < r + 50));
    if (door) digShelter(out, rng, door);
  }

  const camp = rng.chance(0.3) ? find(4, (x, y) => biomeAt(x, y) !== 'town') : undefined;
  if (camp) {
    out.pois.push({ kind: 'camp', level: 0, x: camp.x, y: camp.y, radius: 10 });
    out.crates.push([0, camp.x, camp.y, 'crate-house']);
    taken.add(at(camp.x, camp.y));
  }

  // Crates left in the houses: against nothing that leads anywhere, out of sight of the street.
  const houses = new Set<number>();
  // Furniture that blocks is built with the zone, and is not in the objects.
  const filled = new Set(surface.furniture.filter((f) => f.level === 0).map((f) => at(f.x, f.y)));
  for (let n = 0; n < 900 && houses.size < 36; n++) {
    const [x, y] = [rng.int(2, ZONE_TILES - 3), rng.int(2, ZONE_TILES - 3)];
    const i = at(x, y);
    if (surface.ground[i] !== FLOORBOARDS || surface.objects[i]) continue;
    const beside = [i - 1, i + 1, i - ZONE_TILES, i + ZONE_TILES];
    if (beside.some((j) => content.objects.byId(surface.objects[j]!)?.toggles) || beside.filter((j) => surface.objects[j]).length < 2 || rng.chance(0.3)) continue;
    if (!canBlock(i, (j) => !tileSolid(surface.ground[j]!, surface.objects[j]!) && !filled.has(j))) continue;
    const room = roomAround(x, y, { covered: (a, b) => surface.ground[at(a, b)] === FLOORBOARDS, encloses: (a, b) => !!content.objects.byId(surface.objects[at(a, b)]!)?.encloses });
    const key = room?.length ? Math.min(...room.map((t) => at(t.x, t.y))) : i;
    if (houses.has(key)) continue;
    houses.add(key);
    filled.add(i);
    out.crates.push([0, x, y, 'crate-house']);
  }
  return out;
}

/** The first place that fits, reading the zone from a tile on. Far from the edges, where an outcrop would leave it. */
function firstFree(from: number, fits: (x: number, y: number) => boolean): { x: number; y: number } | undefined {
  for (let n = 0; n < ZONE_TILES ** 2; n++) {
    const i = (from + n) % ZONE_TILES ** 2;
    const [x, y] = [i % ZONE_TILES, Math.floor(i / ZONE_TILES)];
    if (Math.min(x, y) >= EDGE && Math.max(x, y) < ZONE_TILES - EDGE && fits(x, y)) return { x, y };
  }
  return undefined;
}

/** The eight tiles around one, in order: every other one is beside it, the rest are its corners. */
const RING = [-ZONE_TILES, 1 - ZONE_TILES, 1, 1 + ZONE_TILES, ZONE_TILES, ZONE_TILES - 1, -1, -1 - ZONE_TILES];
/** Whether those who stand beside a tile can still reach each other without it, by the tiles around. */
function canBlock(i: number, open: (i: number) => boolean): boolean {
  const ring = RING.map((d) => open(i + d));
  const beside = [0, 2, 4, 6].filter((k) => ring[k]);
  // Going round, each passage that is cut separates; one cut leaves the other way round.
  return beside.length > 0 && beside.filter((k, n) => {
    const next = beside[(n + 1) % beside.length]!;
    for (let m = (k + 1) % 8; m !== next; m = (m + 1) % 8) if (!ring[m]) return true;
    return false;
  }).length <= 1;
}

/** A winding gallery from a ramp, wider in places. Returns its far end. */
function digCave(out: Hidden, rng: Rng, mouth: { x: number; y: number }, level: number): { x: number; y: number } {
  out.objects.push([level + 1, mouth.x, mouth.y, 'stair-down'], [level, mouth.x, mouth.y, 'stair-up']);
  out.pois.push({ kind: 'cave', level, x: mouth.x, y: mouth.y, radius: 20 });
  const turns = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
  let heading = rng.int(0, 7);
  let [x, y] = [mouth.x, mouth.y];
  const dug: [number, number, number][] = [[x, y, 3]];
  for (let n = rng.int(14, 34); n > 0; n--) {
    heading = (heading + rng.int(-1, 1) + 8) % 8;
    const [dx, dy] = turns[heading]!;
    const [nx, ny] = [x + dx * 3, y + dy * 3];
    if (nx < 12 || ny < 12 || nx > ZONE_TILES - 12 || ny > ZONE_TILES - 12) {
      heading = (heading + 4) % 8;
      continue;
    }
    [x, y] = [nx, ny];
    dug.push([x, y, rng.chance(0.15) ? rng.int(5, 7) : rng.int(2, 3)]);
  }
  for (const [cx, cy, r] of dug) {
    out.caves.push([level, cx, cy, r]);
    // In the walls, in reach of whoever walks along.
    if (rng.chance(0.55)) {
      const [wx, wy] = [cx + rng.pick([-r, r]), cy + rng.int(-1, 1)];
      const key = rng.weighted(DEEP)!;
      if (Math.abs(wx - mouth.x) > 2 || Math.abs(wy - mouth.y) > 2) out.objects.push([level, wx, wy, key]);
    }
  }
  return { x, y };
}

/** Rooms off one corridor, and somebody, or something, at the end of it. */
function digShelter(out: Hidden, rng: Rng, door: { x: number; y: number }): void {
  const east = rng.chance(0.5) ? 1 : -1;
  const length = rng.int(34, 60);
  out.objects.push([0, door.x, door.y, 'stair-down'], [-1, door.x, door.y, 'stair-up']);
  const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
  const [x0, x1] = span(door.x - east * 2, door.x + east * length);
  out.rooms.push([-1, x0, door.y - 1, x1, door.y + 1]);
  for (let d = 6; d + 9 < length; d += 11) {
    for (const side of [-1, 1]) {
      if (rng.chance(0.25)) continue;
      const [a, b] = span(door.x + east * d, door.x + east * (d + rng.int(5, 8)));
      const [t, u] = span(door.y + side * 3, door.y + side * (3 + rng.int(4, 7)));
      out.rooms.push([-1, a, t, b, u]);
      const gap = Math.floor((a + b) / 2);
      out.rooms.push([-1, gap, door.y + side * 2, gap, door.y + side * 2]);
      if (rng.chance(0.6)) out.crates.push([-1, rng.pick([a, b]), side < 0 ? t : u, 'crate-shelter']);
    }
  }
  const end = door.x + east * (length + 7);
  const [ex0, ex1] = span(end - 7, end + 7);
  out.rooms.push([-1, ex0, door.y - 6, ex1, door.y + 6]);
  out.pois.push({ kind: 'dungeon', level: -1, x: door.x, y: door.y, radius: 12 }, { kind: 'boss', level: -1, x: end, y: door.y, radius: 8 });
}

/** Terrain of one level: the surface with what it hides, or the rock with what is dug in it. */
export function levelOf(zone: number, level: number, surface: Surface, hidden: Hidden): ZoneTerrain {
  const origin = zoneOrigin(zone);
  const pois = [...(level === 0 ? surface.pois : []), ...hidden.pois.filter((p) => p.level === level).map((p) => ({ ...p, x: origin.x + p.x, y: origin.y + p.y }))];
  const out: ZoneTerrain = level === 0 ? { ground: surface.ground.slice(), objects: surface.objects.slice(), biomes: surface.biomes, pois } : { ...emptyTerrain(), pois };
  if (level > 0) out.biomes = surface.biomes;
  if (level < 0) {
    out.ground.fill(BEDROCK);
    out.biomes.fill(content.biomes.need('underground').id);
  }
  for (const p of surface.floors) if (p.level === level) [out.ground[p.at], out.objects[p.at]] = [p.ground, p.object];
  for (const f of surface.furniture) {
    const def = content.objects.get(f.key);
    if (def && f.level === level && level !== 0) out.objects[at(f.x, f.y)] = def.id;
  }
  if (level < 0) {
    // A cave under a house breaks into its cellar: the way stays open, and so do the stairs.
    const dig = (i: number, ground: number): void => {
      out.ground[i] = ground;
      if (!content.objects.byId(out.objects[i]!)?.leads) out.objects[i] = 0;
    };
    for (const [l, cx, cy, r] of hidden.caves) {
      if (l !== level) continue;
      for (let y = Math.max(cy - r, 1); y <= Math.min(cy + r, ZONE_TILES - 2); y++) for (let x = Math.max(cx - r, 1); x <= Math.min(cx + r, ZONE_TILES - 2); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1) dig(at(x, y), GALLERY);
    }
    for (const [l, x0, y0, x1, y1] of hidden.rooms) if (l === level) for (let y = Math.max(y0, 1); y <= Math.min(y1, ZONE_TILES - 2); y++) for (let x = Math.max(x0, 1); x <= Math.min(x1, ZONE_TILES - 2); x++) dig(at(x, y), SHELTER);
  }
  for (const [l, x, y, key] of hidden.objects) {
    const def = content.objects.get(key);
    const i = at(x, y);
    // The map may have changed since the draw: what would stand in water, in a house or on a road stays out.
    if (l !== level || !def || (level === 0 && (BUILT.has(out.ground[i]!) || WET.has(out.ground[i]!)))) continue;
    out.objects[i] = def.id;
  }
  return out;
}
