import { LOT_CONTENT, content } from '@bml/content';
import { EVERYWHERE, INDOORS, SOURCES, type Source } from '@bml/content/e-content/sources';
import { CHUNK_TILES, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, hash, zoneOrigin } from '@bml/shared';

/** Tiles seen on both sides of the way: with `every`, the distance walked between two, it gives how many a chunk holds. */
const VIEW = 24;
/** One tile out of so many along the walls of a house holds a piece of furniture. */
const FURNISHED = 30;

const mine = new Set(LOT_CONTENT['e-content'].objects?.map((o) => o.key));
type Thing = { id: number; solid: boolean; /** In the water rather than on land */ wet: boolean; rank: number; share: number };
const thing = (s: Source, share: number): Thing => ({ id: content.objects.need(s.key).id, solid: !!content.objects.need(s.key).solid, wet: s.key === 'fishing-spot', rank: SOURCES.indexOf(s), share });
/** By id of biome: what stands outside, and what stands in the houses. */
const outside = new Map<number, Thing[]>();
const inside = new Map<number, Thing[]>();
for (const b of content.biomes.list) {
  const here = SOURCES.filter((s) => s.biomes.includes(b.key) && (mine.has(s.key) || (EVERYWHERE.includes(s.key) && content.objects.get(s.key) && !(s.key in b.objects))));
  // Underground there are no houses: what stains a cellar stains a gallery.
  const housed = (s: Source): boolean => INDOORS.has(s.key) && b.key !== 'underground';
  outside.set(b.id, here.filter((s) => !housed(s)).map((s) => thing(s, CHUNK_TILES ** 2 / (s.every * VIEW))));
  inside.set(b.id, here.filter(housed).map((s) => thing(s, 1 / s.every)));
}

const table = (is: (g: (typeof content.grounds.list)[number]) => boolean): Uint8Array => {
  const out = new Uint8Array(256);
  for (const g of content.grounds.list) out[g.id] = Number(is(g));
  return out;
};
const roofed = table((g) => !!g.cover);
const land = table((g) => !g.solid && !g.water && !g.cover && !g.unbuildable && g.step !== 'road' && g.id !== 0);
const wade = table((g) => !g.solid && !!g.water);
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
    for (const t of outside.get(biomes[chunk]!) ?? []) {
      const ok = t.wet ? wade : land;
      for (let n = Math.floor(t.share + draw(cx, cy, t.rank)); n > 0; n--) {
        const [x, y] = [cx + Math.floor(draw(cx, cy, t.rank, n, 1) * CHUNK_TILES), cy + Math.floor(draw(cx, cy, t.rank, n, 2) * CHUNK_TILES)];
        const i = y * ZONE_TILES + x;
        if (!ok[ground[i]!] || objects[i]) continue;
        // A neighbouring zone may hold something just across the edge.
        if (t.solid && (x < 1 || y < 1 || x > ZONE_TILES - 2 || y > ZONE_TILES - 2 || AROUND.some((d) => objects[i + d] || !(land[ground[i + d]!] || wade[ground[i + d]!])))) continue;
        objects[i] = t.id;
      }
    }
  }
}
