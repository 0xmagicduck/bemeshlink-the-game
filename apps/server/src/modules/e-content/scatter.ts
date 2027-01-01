import { LOT_CONTENT, content, isWide } from '@bml/content';
import { EVERYWHERE, INDOORS, SOURCES, SURFACE, type Source, VIEW } from '@bml/content/e-content/sources';
import { CHUNK_TILES, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, hash, zoneOrigin } from '@bml/shared';

/** Places tried for each object: roads, roofs and trees leave few in a town or a wood. */
const TRIES = 64;
/** One tile out of so many along the walls of a house holds a piece of furniture. */
const FURNISHED = 30;

const mine = new Set(LOT_CONTENT['e-content'].objects?.map((o) => o.key));
type Thing = { id: number; solid: boolean; /** In the water rather than on land */ wet: boolean; rank: number; /** The tiles it blocks, from its own */ body: readonly number[]; /** How many for each tile outside, and its weight among the others inside */ share: number };
const thing = (s: Source, share: number): Thing => ({ id: content.objects.need(s.key).id, solid: !!content.objects.need(s.key).solid, wet: s.key === 'fishing-spot', rank: SOURCES.indexOf(s), body: isWide(content.objects.need(s.key).id) ? [-1, 0, 1] : [0], share });
const CAR_END = content.objects.need('car-end').id;
/** By id of biome: what stands outside, and what stands in the houses. */
const outside = new Map<number, Thing[]>();
const inside = new Map<number, Thing[]>();
for (const b of content.biomes.list) {
  // Underground there are no houses: what stains a cellar stains a gallery.
  const housed = (s: Source): boolean => INDOORS.has(s.key) && b.key !== 'underground';
  const added = (s: Source): number | undefined => (mine.has(s.key) ? s.every[b.key] : s.key in b.objects ? undefined : SURFACE.includes(b.key) ? EVERYWHERE[s.key] : undefined);
  outside.set(b.id, SOURCES.flatMap((s) => (added(s) && !housed(s) ? [thing(s, 1 / (added(s)! * VIEW))] : [])));
  if (b.key === 'underground') continue;
  // A house alone in the fields is furnished like those of a town.
  const home = SOURCES.some((s) => INDOORS.has(s.key) && s.every[b.key]) ? b.key : 'town';
  inside.set(b.id, SOURCES.flatMap((s) => (INDOORS.has(s.key) && s.every[home] ? [thing(s, 1 / s.every[home])] : [])));
}

const table = (is: (g: (typeof content.grounds.list)[number]) => boolean): Uint8Array => {
  const out = new Uint8Array(256);
  for (const g of content.grounds.list) out[g.id] = Number(is(g));
  return out;
};
const firm = table((g) => !g.solid);
const roofed = table((g) => !!g.cover);
const land = table((g) => !g.solid && !g.water && !g.cover && !g.unbuildable && g.step !== 'road' && g.id !== 0);
const wade = table((g) => !g.solid && !!g.water);
/** Where one goes round what blocks the way; not under a roof, where a door may be. */
const open = table((g) => !g.solid && !g.cover);
const walls = new Set(content.objects.list.filter((o) => o.encloses && !o.toggles).map((o) => o.id));
const SIDES = [-1, 1, -ZONE_TILES, ZONE_TILES];
const AROUND = [...SIDES, -ZONE_TILES - 1, -ZONE_TILES + 1, ZONE_TILES - 1, ZONE_TILES + 1];

/**
 * Adds to a level what this lot has to gather and no other lot places. Only on tiles where nothing stands; what blocks the
 * way keeps all its neighbours free, so that it never shuts a passage. Same place, same seed, same result.
 */
export function scatter(zone: number, level: number, { ground, objects, biomes }: ZoneTerrain, seed: number): void {
  const o = zoneOrigin(zone);
  const draw = (x: number, y: number, ...n: number[]): number => hash(seed, o.x + x, o.y + y, level, 2026, ...n) / 2 ** 32;
  for (let y = 1; y < ZONE_TILES - 1; y++) {
    for (let x = 1; x < ZONE_TILES - 1; x++) {
      const i = y * ZONE_TILES + x;
      if (!roofed[ground[i]!] || objects[i] || !SIDES.some((d) => walls.has(objects[i + d]!))) continue;
      const list = inside.get(biomes[Math.floor(y / CHUNK_TILES) * ZONE_CHUNKS + Math.floor(x / CHUNK_TILES)]!);
      if (!list?.length || draw(x, y) * FURNISHED >= 1) continue;
      let pick = draw(x, y, 1) * list.reduce((sum, t) => sum + t.share, 0);
      objects[i] = (list.find((t) => (pick -= t.share) < 0) ?? list[0]!).id;
    }
  }
  if (level > 0) return;
  for (let chunk = 0; chunk < biomes.length; chunk++) {
    const [cx, cy] = [(chunk % ZONE_CHUNKS) * CHUNK_TILES, Math.floor(chunk / ZONE_CHUNKS) * CHUNK_TILES];
    // The sea and the rock are not walked: what a chunk holds goes by the rest.
    let [area, water] = [0, 0];
    for (let y = cy; y < cy + CHUNK_TILES; y++) for (let x = cx; x < cx + CHUNK_TILES; x++) {
      area += firm[ground[y * ZONE_TILES + x]!]!;
      water += wade[ground[y * ZONE_TILES + x]!]!;
    }
    const chunkSeed = hash(seed, o.x + cx, o.y + cy, level, 2026);
    for (const t of area ? outside.get(biomes[chunk]!) ?? [] : []) {
      if (t.wet && !water) continue;
      const ok = t.wet ? wade : land;
      for (let n = Math.floor(t.share * area + hash(chunkSeed, t.rank) / 2 ** 32); n > 0; n--) {
        for (let k = 0; k < TRIES * t.body.length; k++) {
          const spot = hash(chunkSeed, t.rank, n, k) % CHUNK_TILES ** 2;
          const [x, y] = [cx + (spot % CHUNK_TILES), cy + Math.floor(spot / CHUNK_TILES)];
          const i = y * ZONE_TILES + x;
          if (!ok[ground[i]!] || objects[i]) continue;
          // A neighbouring zone may hold something just across the edge.
          if (t.solid && (x < t.body.length - 1 || y < 1 || x > ZONE_TILES - t.body.length || y > ZONE_TILES - 2 || t.body.some((b) => AROUND.some((d) => objects[i + b + d] || !open[ground[i + b + d]!])))) continue;
          for (const b of t.body) objects[i + b] = b ? CAR_END : t.id;
          break;
        }
      }
    }
  }
}
