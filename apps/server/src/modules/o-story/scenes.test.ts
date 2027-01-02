import { content, tileSolid } from '@bml/content';
import { SCENES } from '@bml/content/o-story/index';
import { type Poi, ZONE_TILES, distance, emptyTerrain, lonLatToTile, zoneIdAt } from '@bml/shared';
import { factsOf } from '@bml/shared/rules/o-story/index';
import { expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { generate } from '../a-world/generate.ts';
import { MAP_FILES, WorldMap } from '../a-world/map.ts';
import { findRuins, leaveScenes } from './scenes.ts';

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

test('every kind of place a story waits for is on the real map, and a ruin is a house one can walk into', async () => {
  const map = await WorldMap.open([MAP_FILES({}).at(-1)!]);
  const at = lonLatToTile({ lon: 5.7438, lat: 50.0519 });
  const village = zoneIdAt(at.x, at.y);
  const draw = async () => {
    const t = await generate(map, village, 1);
    findRuins(village, t, 1);
    leaveScenes(village, 0, t, 1);
    return t;
  };
  const t = await draw();
  const ruins = t.pois.filter((p) => p.kind === 'ruin');
  expect(ruins.length).toBeGreaterThan(0);
  expect((await draw()).pois).toEqual(t.pois);
  const origin = { x: Math.floor(ruins[0]!.x / ZONE_TILES) * ZONE_TILES, y: Math.floor(ruins[0]!.y / ZONE_TILES) * ZONE_TILES };
  const scenes = [...t.objects.entries()].filter(([, o]) => SCENES.ruin.some((k) => content.objects.need(k).id === o)).map(([i]) => ({ x: origin.x + (i % ZONE_TILES), y: origin.y + Math.floor(i / ZONE_TILES), i }));
  for (const r of ruins) {
    const mine = scenes.filter((s) => distance(s, r) < 9);
    expect(mine).toHaveLength(1);
    expect(content.grounds.byId(t.ground[mine[0]!.i]!)?.cover).toBe(true);
  }
  const source = readdirSync(new URL('../a-world', import.meta.url)).filter((f) => f.endsWith('.ts') && !f.includes('.test.')).map((f) => readFileSync(new URL(`../a-world/${f}`, import.meta.url), 'utf8')).join();
  const kinds = new Set([...source.matchAll(/kind: '(\w+)'/g)].map((m) => m[1]).concat(ruins.map((r) => r.kind)));
  const wanted = content.stories.list.flatMap((s) => [...factsOf(s.starts.when), ...s.steps.flatMap((p) => factsOf(p.until))]).flatMap((f) => (f.fact === 'place.entered' ? [(f.where as { kind: string }).kind] : []));
  expect(wanted.filter((k) => !kinds.has(k))).toEqual([]);
}, 60_000);
