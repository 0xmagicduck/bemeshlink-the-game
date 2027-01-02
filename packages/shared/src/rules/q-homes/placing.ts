import type { GroundDef, ObjectDef, StructureDef } from '../../content.ts';
import { footprint } from '../../world.ts';
import { roomAround } from '../rooms.ts';

/** Highest floor people build. */
export const TOP_FLOOR = 3;
/** Tiles cut off from the rest of their room that bother nobody: the corner behind a wardrobe. */
const LOST_CORNER = 2;
/** Larger, a place without a door is a yard: one sees it being closed, and walks out in time. */
const CELL_TILES = 64;

export type Site = {
  /** Undefined: not known here. A browser only knows the level of its player. */
  tile(x: number, y: number, level: number): { ground: GroundDef | undefined; object: ObjectDef | undefined } | undefined;
  /** Without the piece that is being moved. */
  structures(x: number, y: number, level: number): readonly StructureDef[];
  /** Somebody, or something that breathes, stands there. */
  occupied(x: number, y: number): boolean;
};
/** What makes a house, and stands where `placing` says. Claims, crops, antennas, traps and machines keep the rule of lot G. */
const HOUSE = new Set<StructureDef['category']>(['wall', 'door', 'window', 'roof', 'stair', 'floor', 'furniture', 'decor', 'light', 'storage', 'bed', 'workshop']);
export const ofHouse = (def: StructureDef): boolean => HOUSE.has(def.category);
export type Layer = 'rug' | 'body' | 'wall' | 'roof';
/** Four things share a tile: what lies on it, what stands on it, what hangs on its wall, and its roof. */
export const layerOf = (def: StructureDef): Layer => (def.roof ? 'roof' : def.category === 'floor' ? 'rug' : def.category === 'decor' && def.furniture && !def.solid ? 'wall' : 'body');

const SIDES = [[0, 1], [0, -1], [1, 0], [-1, 0]] as const;
const closes = (s: Site, x: number, y: number, level: number): boolean => !!s.tile(x, y, level)?.object?.encloses || s.structures(x, y, level).some((d) => d.encloses);
const roofed = (s: Site, x: number, y: number, level: number): boolean => !!s.tile(x, y, level)?.ground?.cover || s.structures(x, y, level).some((d) => d.roof);

/**
 * Why this may not stand here, as an i18n key, or nothing. The browser colours its ghost with it, the server decides with it
 * and adds what only it knows: reach, rights, cost.
 */
export function placing(def: StructureDef, x: number, y: number, rot: number, level: number, s: Site): string | undefined {
  const tiles = footprint(x, y, def.size, rot);
  return stands(def, x, y, rot, level, s) ?? (def.solid && !def.opens && !(wayOut(tiles, level, s) && !shutsIn(tiles, level, s)) ? 'home.no.wayOut' : undefined);
}
/** The same, without the way through: what a drawing of a whole house may ask for each of its pieces. */
export function stands(def: StructureDef, x: number, y: number, rot: number, level: number, s: Site): string | undefined {
  const tiles = footprint(x, y, def.size, rot);
  const layer = layerOf(def);
  for (const t of tiles) {
    const at = s.tile(t.x, t.y, level);
    // Above the houses there is nothing, which has a name: ground 0.
    if (!at?.ground || (level > 0 && !at.ground.id)) return level > 0 ? 'home.no.floor' : 'home.no.unknown';
    const { ground, object } = at;
    const here = s.structures(t.x, t.y, level);
    if (here.some((d) => layerOf(d) === layer)) return 'home.no.taken';
    if (layer === 'roof') {
      if (ground.cover) return 'home.no.roofed';
      continue;
    }
    if (layer === 'wall') {
      if (!object?.encloses && !here.some((d) => d.encloses)) return 'home.no.wall';
      if (object?.toggles || here.some((d) => d.opens)) return 'home.no.door';
      // A curtain hides a window: on a wall it would hide nothing.
      if (def.opaque && (object?.encloses ? object.opaque : here.some((d) => d.opaque))) return 'home.no.window';
      // Its face looks south: nobody would see it above another wall.
      if (closes(s, t.x, t.y + 1, level)) return 'home.no.face';
      continue;
    }
    if (object?.solid || object?.toggles || object?.leads || object?.encloses) return 'home.no.object';
    if (ground.water) return 'home.no.water';
    if (ground.solid || (ground.unbuildable && !ground.cover)) return 'home.no.ground';
    if (layer === 'rug' ? here.some((d) => d.encloses || d.leads) : def.solid && s.occupied(t.x, t.y)) return layer === 'rug' ? 'home.no.taken' : 'home.no.somebody';
  }
  if (def.roof && !tiles.some((t) => [[0, 0], ...SIDES].some(([dx, dy]) => closes(s, t.x + dx!, t.y + dy!, level) || s.structures(t.x + dx!, t.y + dy!, level).some((d) => d.roof)))) return 'home.no.support';
  if (def.category === 'stair' && def.leads) {
    if (def.leads === 'up' && (level < 0 || level >= TOP_FLOOR)) return 'home.no.higher';
    if (def.leads === 'down' && level !== 0) return 'home.no.deeper';
    if (def.leads === 'up' && !roofed(s, x, y, level)) return 'home.no.stairRoof';
    const to = s.tile(x, y, level + (def.leads === 'up' ? 1 : -1));
    // The steps of a stair that was taken down stay where they are: it may come back.
    const own = def.leads === 'up' ? 'down' : 'up';
    if (to?.object?.solid || (to?.object?.leads && to.object.leads !== own) || (to?.ground?.solid && !to.ground.opaque) || s.structures(x, y, level + (def.leads === 'up' ? 1 : -1)).length) return 'home.no.landing';
  }
  return undefined;
}

/** Whether these tiles, once taken, leave somebody in a small place without a door, under a roof or not. */
function shutsIn(taken: readonly { x: number; y: number }[], level: number, s: Site): boolean {
  const key = (x: number, y: number): string => `${x},${y}`;
  const full = new Set(taken.map((t) => key(t.x, t.y)));
  const seen = new Set(full);
  const shut = (from: { x: number; y: number }): boolean => {
    const cell = new Map<string, { x: number; y: number }>();
    const todo = [from];
    for (const { x, y } of todo) {
      if (seen.has(key(x, y))) {
        // Joined to a place from which one gets out.
        if (!full.has(key(x, y)) && !cell.has(key(x, y))) return false;
        continue;
      }
      const [at, here] = [s.tile(x, y, level), s.structures(x, y, level)];
      if (!at || at.object?.toggles || at.object?.leads || here.some((d) => d.opens || d.leads)) return false;
      if (at.object?.solid || at.object?.encloses || at.ground?.solid || here.some((d) => d.solid || d.encloses)) continue;
      seen.add(key(x, y));
      cell.set(key(x, y), { x, y });
      if (cell.size > CELL_TILES) return false;
      for (const [dx, dy] of SIDES) todo.push({ x: x + dx, y: y + dy });
    }
    return [...cell.values()].some((c) => s.occupied(c.x, c.y));
  };
  return taken.some((t) => SIDES.some(([dx, dy]) => shut({ x: t.x + dx, y: t.y + dy })));
}

/** A room keeps its doors, its stairs and its people joined once these tiles are taken. Outside, one always walks around. */
export function wayOut(taken: readonly { x: number; y: number }[], level: number, s: Site): boolean {
  const probe = { covered: (x: number, y: number) => roofed(s, x, y, level), encloses: (x: number, y: number) => closes(s, x, y, level) };
  const room = roomAround(taken[0]!.x, taken[0]!.y, probe);
  if (!room) return true;
  const key = (x: number, y: number): string => `${x},${y}`;
  const full = new Set(taken.map((t) => key(t.x, t.y)));
  const blocked = (x: number, y: number): boolean => !!s.tile(x, y, level)?.object?.solid || s.structures(x, y, level).some((d) => d.solid);
  const inside = new Set(room.map((t) => key(t.x, t.y)));
  const free = new Set(room.filter((t) => !full.has(key(t.x, t.y)) && !blocked(t.x, t.y)).map((t) => key(t.x, t.y)));
  const door = (x: number, y: number): boolean => !!s.tile(x, y, level)?.object?.toggles || s.structures(x, y, level).some((d) => d.opens);
  const matters = (x: number, y: number): boolean => s.occupied(x, y) || !!s.tile(x, y, level)?.object?.leads || s.structures(x, y, level).some((d) => d.leads) || SIDES.some(([dx, dy]) => !inside.has(key(x + dx, y + dy)) && door(x + dx, y + dy));
  // One walks straight through a door: what stands on either side of it shuts it for good. A wall beside it does not.
  const walkable = (x: number, y: number, held: ReadonlySet<string>): boolean => !held.has(key(x, y)) && !blocked(x, y) && !closes(s, x, y, level);
  const through = (x: number, y: number, held: ReadonlySet<string>): boolean => [[0, 1], [1, 0]].some(([dx, dy]) => walkable(x + dx!, y + dy!, held) && walkable(x - dx!, y - dy!, held));
  for (const t of taken) if (SIDES.some(([dx, dy]) => door(t.x + dx, t.y + dy) && through(t.x + dx, t.y + dy, new Set()) && !through(t.x + dx, t.y + dy, full))) return false;
  const parts: { tiles: number; matters: boolean }[] = [];
  const seen = new Set<string>();
  // A partition cuts a room in two; its door joins them again.
  const beyond = (x: number, y: number, dx: number, dy: number): { x: number; y: number } => (free.has(key(x + 2 * dx, y + 2 * dy)) && door(x + dx, y + dy) ? { x: x + 2 * dx, y: y + 2 * dy } : { x: x + dx, y: y + dy });
  for (const t of room) {
    if (seen.has(key(t.x, t.y)) || !free.has(key(t.x, t.y))) continue;
    const part = [t];
    seen.add(key(t.x, t.y));
    for (const p of part) for (const [dx, dy] of SIDES) {
      const n = beyond(p.x, p.y, dx, dy);
      const k = key(n.x, n.y);
      if (seen.has(k) || !free.has(k)) continue;
      seen.add(k);
      part.push(n);
    }
    parts.push({ tiles: part.length, matters: part.some((p) => matters(p.x, p.y)) });
  }
  if (parts.length < 2) return true;
  if (parts.filter((p) => p.matters).length > 1) return false;
  // Only what this piece cuts counts: a room badly furnished already may still be furnished.
  const touching = taken.flatMap((t) => SIDES.map(([dx, dy]) => key(t.x + dx, t.y + dy))).filter((k) => free.has(k));
  return touching.length < 2 || parts.filter((p) => !p.matters && p.tiles > LOST_CORNER).length <= (parts.some((p) => p.matters) ? 0 : 1);
}

/** What may be carried to another place with what it holds. Walls, wires, masts and claims are taken down instead. */
const MOVABLE = new Set<StructureDef['category']>(['furniture', 'decor', 'floor', 'light', 'storage', 'bed', 'workshop']);
export const movable = (def: StructureDef): boolean => MOVABLE.has(def.category);
