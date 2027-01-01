import { LOT_CONTENT, content, isWide } from '@bml/content';
import { EVERYWHERE, INDOORS, SOURCES, VIEW } from '@bml/content/e-content/sources';
import { ZONE_TILES, type ZoneTerrain, emptyTerrain, hash } from '@bml/shared';
import { expect, test } from 'vitest';
import { scatter } from './scatter.ts';

const ground = (key: string): number => content.grounds.need(key).id;
const object = (key: string): number => content.objects.need(key).id;
const own = LOT_CONTENT['e-content'].objects!;
const at = (x: number, y: number): number => y * ZONE_TILES + x;

const [floor, ford, meadow] = ['floorboards', 'shallows', 'meadow'].map(ground);
const AROUND = [-1, 1, -ZONE_TILES, ZONE_TILES, ZONE_TILES + 1, ZONE_TILES - 1, -ZONE_TILES - 1, 1 - ZONE_TILES];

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
const made = (biome: number, zones = 2): ZoneTerrain[] => Array.from({ length: zones }, (_, zone) => {
  const t = country(biome);
  scatter(1000 + zone, 0, t, 7);
  return t;
});

test('each landscape holds all it has to give, and each thing stands where it can', () => {
  for (const b of content.biomes.list) {
    const zones = made(b.id);
    const found = new Set(zones.flatMap((t) => [...new Set(t.objects)]));
    const due = SOURCES.filter((s) => s.every[b.key] && own.some((o) => o.key === s.key)).map((s) => s.key);
    const start = b.key === 'underground' ? [] : Object.keys(EVERYWHERE).filter((k) => content.objects.get(k) && !(k in b.objects));
    expect([...due, ...start].filter((k) => !found.has(object(k))), b.key).toEqual([]);
    const before = country(b.id);
    for (const t of zones) {
      expect(Buffer.compare(t.ground, before.ground)).toBe(0);
      const wrong: string[] = [];
      for (let i = 0; i < t.objects.length; i++) {
        if (t.objects[i] === before.objects[i]) continue;
        const def = content.objects.byId(t.objects[i]!)!;
        // A car stands on three tiles: its ends are counted with it.
        if (def.key === 'car-end') {
          if (!isWide(t.objects[i - 1]!) && !isWide(t.objects[i + 1]!)) wrong.push('an end without its car');
          continue;
        }
        const body = isWide(def.id) ? [-1, 0, 1] : [0];
        if (body.some((b) => b && t.objects[i + b] !== object('car-end'))) wrong.push(`${def.key} without its ends`);
        if (before.objects[i]) wrong.push(`${def.key} replaces something`);
        const expected = INDOORS.has(def.key) && b.key !== 'underground' ? floor : def.key === 'fishing-spot' ? ford : meadow;
        if (t.ground[i] !== expected) wrong.push(`${def.key} on ${content.grounds.byId(t.ground[i]!)!.key}`);
        if (def.solid && body.some((b) => AROUND.some((d) => !body.includes(b + d) && content.objects.byId(t.objects[i + b + d]!)?.solid))) wrong.push(`${def.key} touches something solid`);
      }
      expect(wrong, b.key).toEqual([]);
    }
  }
}, 30_000);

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

test('a crowded chunk holds its share all the same: roads, roofs, and one tile in five taken', () => {
  const town = content.biomes.need('town').id;
  const count = new Map<number, number>();
  const ZONES = 8;
  for (let zone = 0; zone < ZONES; zone++) {
    const t = emptyTerrain();
    t.biomes.fill(town);
    for (let y = 0; y < ZONE_TILES; y++) {
      for (let x = 0; x < ZONE_TILES; x++) {
        const road = x % 16 < 5 || y % 16 < 3;
        t.ground[at(x, y)] = ground(road ? 'asphalt' : x % 16 < 10 ? 'floorboards' : 'grass');
        if (!road && hash(zone, x, y) % 5 === 0) t.objects[at(x, y)] = object('tree');
      }
    }
    scatter(2000 + zone, 0, t, 7);
    for (const id of t.objects) count.set(id, (count.get(id) ?? 0) + 1);
  }
  for (const s of SOURCES.filter((s) => s.every.town && own.some((o) => o.key === s.key) && !INDOORS.has(s.key))) {
    const share = (ZONES * ZONE_TILES ** 2) / (s.every.town! * VIEW);
    const held = (count.get(object(s.key)) ?? 0) / share;
    expect(held > 0.75 && held < 1.2, `${s.key}: ${held.toFixed(2)} of its share`).toBe(true);
  }
}, 30_000);
