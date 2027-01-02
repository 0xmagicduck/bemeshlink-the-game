import { content, tileSolid } from '@bml/content';
import { SCENES, type Scene } from '@bml/content/o-story/index';
import { type Vec, ZONE_TILES, type ZoneTerrain, distance, hash, indexInZone, zoneOrigin } from '@bml/shared';

/** Houses somebody left as they were: so many in a zone, so far from one another, and a floor one can stand on. */
const RUINS = { most: 2, apart: 150 };
const AROUND = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].flatMap((dx) => (dx || dy ? [[dx, dy] as const] : [])));
/** The map has no ruin of its own. In some of its houses, one enters a story: the seed says which ones. */
export function findRuins(zone: number, { ground, objects, pois }: ZoneTerrain, seed: number): void {
  const origin = zoneOrigin(zone);
  const inside = (x: number, y: number): boolean => Boolean(content.grounds.byId(ground[indexInZone(x, y)]!)?.cover);
  // Furniture fills the rooms: one stands at the middle, and some of what is around is free.
  const free = (x: number, y: number): boolean => inside(x, y) && !tileSolid(ground[indexInZone(x, y)]!, objects[indexInZone(x, y)]!);
  const rooms: { x: number; y: number; h: number }[] = [];
  for (let y = 4; y < ZONE_TILES - 4; y += 3) for (let x = 4; x < ZONE_TILES - 4; x += 3) if (free(x, y) && AROUND.every(([dx, dy]) => inside(x + dx, y + dy)) && AROUND.filter(([dx, dy]) => free(x + dx, y + dy)).length >= 4) rooms.push({ x: origin.x + x + 0.5, y: origin.y + y + 0.5, h: hash(seed, zone, x, y) });
  const found: Vec[] = [];
  for (const { x, y } of rooms.toSorted((a, b) => a.h - b.h)) {
    if (found.length === RUINS.most) break;
    if (found.some((f) => distance(f, { x, y }) < RUINS.apart)) continue;
    found.push({ x, y });
    pois.push({ kind: 'ruin', x, y, level: 0, radius: 6 });
  }
}

/** Something to look at in every ruin, cave, camp and lair. It blocks nobody, and is the same for everybody: only the place decides. */
export function leaveScenes(zone: number, level: number, terrain: ZoneTerrain, seed: number): void {
  const origin = zoneOrigin(zone);
  for (const poi of terrain.pois) {
    const scenes = SCENES[poi.kind as Scene];
    if (!scenes || poi.level !== level) continue;
    const [px, py] = [Math.floor(poi.x - origin.x), Math.floor(poi.y - origin.y)];
    const h = hash(seed, zone, level, px, py);
    const covered = Boolean(content.grounds.byId(terrain.ground[indexInZone(px, py)]!)?.cover);
    const object = content.objects.need(scenes[h % scenes.length]!).id;
    for (let i = 0; i < 24; i++) {
      const g = hash(h, i);
      const reach = Math.max(Math.min(Math.floor(poi.radius), 6), 2);
      const [x, y] = [px + (g % (2 * reach + 1)) - reach, py + ((g >>> 8) % (2 * reach + 1)) - reach];
      if (x < 1 || y < 1 || x >= ZONE_TILES - 1 || y >= ZONE_TILES - 1) continue;
      const at = indexInZone(x, y);
      // What is in a house stays in the house.
      if (poi.kind === 'ruin' && covered !== Boolean(content.grounds.byId(terrain.ground[at]!)?.cover)) continue;
      if (terrain.objects[at] || tileSolid(terrain.ground[at]!, 0) || content.grounds.byId(terrain.ground[at]!)?.water) continue;
      terrain.objects[at] = object;
      break;
    }
  }
}
