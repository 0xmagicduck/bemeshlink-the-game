import { LOT_CONTENT, content } from '@bml/content';
import { EVERYWHERE, INDOORS, SOURCES } from '@bml/content/e-content/sources';
import { ZONE_TILES, type ZoneTerrain, emptyTerrain } from '@bml/shared';
import { expect, test } from 'vitest';
import { scatter } from './scatter.ts';

const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;
const own = LOT_CONTENT['e-content'].objects!;
const at = (x: number, y: number): number => y * ZONE_TILES + x;

/** A meadow with a ford, a lake, a road... and a block of small houses. */
function country(biome: number): ZoneTerrain {
  const t = emptyTerrain();
  t.biomes.fill(biome);
  t.ground.fill(ground('meadow'));
  for (let y = 0; y < ZONE_TILES; y++) {
    for (let x = 0; x < 20; x++) t.ground[at(x, y)] = ground(x < 10 ? 'water' : 'shallows');
    if (y < 256) for (let x = 300; x < ZONE_TILES; x++) [t.ground[at(x, y)], t.objects[at(x, y)]] = [ground('floorboards'), x % 8 && y % 8 ? 0 : object('house-wall')];
  }
  return t;
}
const made = (biome: number, zones = 6): ZoneTerrain[] => Array.from({ length: zones }, (_, zone) => {
  const t = country(biome);
  scatter(1000 + zone, 0, t, 7);
  return t;
});

test('each landscape holds all it has to give, and each thing stands where it can', () => {
  for (const b of content.biomes.list) {
    const zones = made(b.id);
    const found = new Set(zones.flatMap((t) => [...new Set(t.objects)]));
    const due = SOURCES.filter((s) => s.biomes.includes(b.key) && own.some((o) => o.key === s.key)).map((s) => s.key);
    const start = b.key === 'underground' ? [] : EVERYWHERE.filter((k) => content.objects.get(k) && !(k in b.objects));
    expect([...due, ...start].filter((k) => !found.has(object(k))), b.key).toEqual([]);
    for (const t of zones) {
      const before = country(b.id);
      expect(Buffer.compare(t.ground, before.ground)).toBe(0);
      for (let i = 0; i < t.objects.length; i++) {
        if (t.objects[i] === before.objects[i]) continue;
        const def = content.objects.byId(t.objects[i]!)!;
        if (before.objects[i]) expect.fail(`${def.key} replaces something`);
        const expected = INDOORS.has(def.key) && b.key !== 'underground' ? 'floorboards' : def.key === 'fishing-spot' ? 'shallows' : 'meadow';
        if (t.ground[i] !== ground(expected)) expect.fail(`${def.key} on ${content.grounds.byId(t.ground[i]!)!.key}`);
        if (def.solid) for (const d of [-1, 1, -ZONE_TILES, ZONE_TILES, ZONE_TILES + 1, ZONE_TILES - 1, -ZONE_TILES - 1, 1 - ZONE_TILES]) if (content.objects.byId(t.objects[i + d]!)?.solid) expect.fail(`${def.key} touches something solid`);
      }
    }
  }
});

test('the same place twice is the same, another seed is another world, and nothing floats above the roofs', () => {
  const [a] = made(1, 1);
  const [b] = made(1, 1);
  expect(a).toEqual(b);
  const c = country(1);
  scatter(1000, 0, c, 8);
  expect(c.objects).not.toEqual(a!.objects);
  const above = country(1);
  scatter(1000, 1, above, 7);
  const houseless = above.objects.filter((id, i) => id && above.ground[i] !== ground('floorboards'));
  expect(houseless.length).toBe(0);
});
