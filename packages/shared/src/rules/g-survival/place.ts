import type { GroundDef, ObjectDef, StructureDef } from '../../content.ts';
import { footprint } from '../../world.ts';
import { type Season, SEASONS } from '../time.ts';

/** Tiles between someone and what he builds. */
export const BUILD_REACH = 5;
/** Claims of one player. */
export const MAX_CLAIMS = 3;
export const WEEK_MS = 7 * 120 * 60_000;
/** Weeks of upkeep a claim accepts in advance: seven real days. */
export const MAX_UPKEEP_WEEKS = 12;
/** One game minute, 1440 a day: the unit of regrowth and of crops. */
export const GAME_MINUTE_MS = 5000;

export type Refusal = { key: string; params?: Record<string, string> };
export type Site = {
  tile(x: number, y: number): { ground: GroundDef | undefined; object: ObjectDef | undefined } | undefined;
  structures(x: number, y: number): readonly StructureDef[];
  /** Somebody, or something that breathes, stands on this tile. */
  occupied(x: number, y: number): boolean;
  level: number;
  season: Season;
};
type What = Pick<StructureDef, 'category' | 'size' | 'solid' | 'roof' | 'crop' | 'power' | 'encloses' | 'claim'>;
const SOIL = new Set(['grass', 'dirt', 'mud']);
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * May this stand here, as far as the ground tells? The same answer colours the ghost in the browser and decides on the server,
 * which adds what only it knows: rights, cost, claims around.
 */
export function placement(def: What, x: number, y: number, rot: number, site: Site): Refusal | undefined {
  // Upper floors belong to lot Q: a stair would lead to nothing.
  if (def.category === 'stair') return { key: 'build.no.floor' };
  if (def.claim && site.level !== 0) return { key: 'build.no.underground' };
  const sky = def.crop ?? (def.power?.source === 'solar' || def.power?.source === 'wind' ? def.power : undefined);
  if (sky && site.level < 0) return { key: 'build.no.sky' };
  const tiles = footprint(x, y, def.size, rot);
  for (const t of tiles) {
    const at = site.tile(t.x, t.y);
    if (!at?.ground) return { key: 'build.no.unknown' };
    const { ground, object } = at;
    if (object?.solid || object?.toggles || object?.leads || object?.encloses) return { key: 'build.no.object' };
    if (ground.water ? def.power?.source !== 'water' : ground.solid) return { key: ground.water ? 'build.no.water' : 'build.no.ground' };
    if (ground.unbuildable && !ground.water && !ground.cover) return { key: 'build.no.ground' };
    const here = site.structures(t.x, t.y);
    if (ground.cover && (def.roof || sky || def.claim)) return { key: def.roof ? 'build.no.roofed' : 'build.no.sky' };
    if (def.roof ? here.some((s) => s.roof) : here.some((s) => !s.roof)) return { key: 'build.no.taken' };
    if (sky && here.some((s) => s.roof)) return { key: 'build.no.sky' };
    if (def.crop && (ground.covering || !SOIL.has(ground.step ?? ''))) return { key: 'build.no.soil' };
    if (def.solid && site.occupied(t.x, t.y)) return { key: 'build.no.somebody' };
  }
  const beside = (ok: (x: number, y: number) => boolean | undefined): boolean => tiles.some((t) => ok(t.x, t.y) || AROUND.some(([dx, dy]) => ok(t.x + dx, t.y + dy)));
  if (def.roof && !beside((bx, by) => site.tile(bx, by)?.object?.encloses || site.structures(bx, by).some((s) => s.roof || s.encloses))) return { key: 'build.no.support' };
  if (def.power?.source === 'water' && !beside((bx, by) => site.tile(bx, by)?.ground?.water === 'fresh')) return { key: 'build.no.river' };
  if (def.crop?.seasons && !def.crop.seasons.includes(SEASONS.indexOf(site.season))) return { key: 'build.no.season' };
  return undefined;
}

/** Percent worn, after so long without upkeep. */
export const decayPercent = (sinceMs: number, decayDays: number, dayMs: number): number => Math.min(Math.max(Math.floor((sinceMs / (decayDays * dayMs)) * 100), 0), 100);
/** What mending costs: half of what it was made of, for the share that is gone. */
export const mendCost = (cost: readonly { item: string; qty: number }[], missing: number): { item: string; qty: number }[] =>
  missing <= 0 ? [] : cost.map(({ item, qty }) => ({ item, qty: Math.ceil((qty * Math.min(missing, 1)) / 2 - 1e-9) })).filter((c) => c.qty > 0);
/** What one gets back when taking it down: all of it in good state. */
export const salvage = (cost: readonly { item: string; qty: number }[], health: number): { item: string; qty: number }[] => cost.map(({ item, qty }) => ({ item, qty: Math.floor(qty * Math.min(health, 1) + 1e-9) })).filter((c) => c.qty > 0);
/** Growth of a crop, 0 to `stages`: ripe. */
export const cropStage = (crop: { stages: number; minutesPerStage: number }, ageMs: number): number => Math.min(Math.floor(Math.max(ageMs, 0) / (crop.minutesPerStage * GAME_MINUTE_MS)), crop.stages);
