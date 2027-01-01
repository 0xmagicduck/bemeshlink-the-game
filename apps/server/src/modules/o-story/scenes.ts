import { content, tileSolid } from '@bml/content';
import { SCENES, type Scene } from '@bml/content/o-story/index';
import { ZONE_TILES, type ZoneTerrain, hash, indexInZone, zoneOrigin } from '@bml/shared';

/** Something to look at in every ruin, cave, camp and lair. It blocks nobody, and is the same for everybody: only the place decides. */
export function leaveScenes(zone: number, level: number, terrain: ZoneTerrain, seed: number): void {
  const origin = zoneOrigin(zone);
  for (const poi of terrain.pois) {
    const scenes = SCENES[poi.kind as Scene];
    if (!scenes || poi.level !== level) continue;
    const [px, py] = [Math.floor(poi.x - origin.x), Math.floor(poi.y - origin.y)];
    const h = hash(seed, zone, level, px, py);
    const object = content.objects.need(scenes[h % scenes.length]!).id;
    for (let i = 0; i < 24; i++) {
      const g = hash(h, i);
      const reach = Math.max(Math.min(Math.floor(poi.radius), 6), 2);
      const [x, y] = [px + (g % (2 * reach + 1)) - reach, py + ((g >>> 8) % (2 * reach + 1)) - reach];
      if (x < 1 || y < 1 || x >= ZONE_TILES - 1 || y >= ZONE_TILES - 1) continue;
      const at = indexInZone(x, y);
      if (terrain.objects[at] || tileSolid(terrain.ground[at]!, 0) || content.grounds.byId(terrain.ground[at]!)?.water) continue;
      terrain.objects[at] = object;
      break;
    }
  }
}
