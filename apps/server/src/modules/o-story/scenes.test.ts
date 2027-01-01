import { content, tileSolid } from '@bml/content';
import { SCENES } from '@bml/content/o-story/index';
import { type Poi, ZONE_TILES, emptyTerrain, indexInZone, zoneIdAt } from '@bml/shared';
import { expect, test } from 'vitest';
import { leaveScenes } from './scenes.ts';

const zone = zoneIdAt(8000 * ZONE_TILES, 5000 * ZONE_TILES);
const poi = (kind: Poi['kind'], x: number, y: number, level = 0): Poi => ({ id: x, kind, name: '', x: 8000 * ZONE_TILES + x, y: 5000 * ZONE_TILES + y, level, radius: 10 }) as Poi;
const ids = new Set(Object.values(SCENES).flat().map((k) => content.objects.need(k).id));

test('each place that tells has its scene, the same for everybody, where nothing stood and one can walk', () => {
  const grass = content.grounds.need('meadow').id;
  const draw = (seed: number) => {
    const t = emptyTerrain();
    t.ground.fill(grass);
    t.pois.push(poi('ruin', 100, 100), poi('cave', 300, 300), poi('ruin', 400, 400, -1), poi('city', 200, 200));
    leaveScenes(zone, 0, t, seed);
    return t;
  };
  const a = draw(1);
  const put = [...a.objects.entries()].filter(([, o]) => ids.has(o));
  expect(put).toHaveLength(2);
  for (const [i, o] of put) expect(tileSolid(a.ground[i]!, o)).toBe(false);
  expect(draw(1).objects).toEqual(a.objects);
  const full = emptyTerrain();
  full.ground.fill(grass);
  full.objects.fill(content.objects.list[0]!.id);
  full.pois.push(poi('ruin', 100, 100));
  leaveScenes(zone, 0, full, 1);
  expect(full.objects.some((o) => ids.has(o))).toBe(false);
  const sea = emptyTerrain();
  sea.ground.fill(content.grounds.list.find((g) => g.water)!.id);
  sea.pois.push(poi('ruin', 100, 100));
  leaveScenes(zone, 0, sea, 1);
  expect(sea.objects.some((o) => o)).toBe(false);
});
