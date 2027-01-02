import { content, tileSolid } from '@bml/content';
import { type LonLat, WORLD_ZONES, ZONE_AREA, ZONE_TILES, lonLatToTile, rng, zoneIdAt, zoneOf } from '@bml/shared';
import type { BuildingPlan } from '@bml/shared/rules/q-homes/index';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Planner } from './buildings.ts';
import { COVER, MARGIN, SIDE, landOf, nearestLand } from './cover.ts';
import { type Surface, generate } from './generate.ts';
import { drawHidden, levelOf } from './hidden.ts';
import { Kept, openTile, rollLoot } from './index.ts';
import { MAP_FILES, WorldMap, mapPrint } from './map.ts';
import { drawOverview, namesOf } from './overview.ts';

const EXTRACT = MAP_FILES({}).at(-1)!;
const SEED = 1;
const zoneAt = (lonLat: LonLat): number => {
  const at = lonLatToTile(lonLat);
  return zoneIdAt(at.x, at.y);
};
const beside = (zone: number, dx: number, dy: number): number => {
  const { x, y } = zoneOf(zone);
  return y * WORLD_ZONES + dy * WORLD_ZONES + ((x + dx + WORLD_ZONES) % WORLD_ZONES);
};
const BRUSSELS = zoneAt({ lon: 4.3517, lat: 50.8466 });
const LIEGE = zoneAt({ lon: 5.5797, lat: 50.6326 });
const NAMUR = zoneAt({ lon: 4.872, lat: 50.4674 });
const COAST = zoneAt({ lon: 2.9126, lat: 51.2303 });
const VILLAGE = zoneAt({ lon: 5.7438, lat: 50.0519 });
const MOUNTAIN = zoneAt({ lon: 7.6585, lat: 45.9766 });
const SAHARA = zoneAt({ lon: 10, lat: 24 });
const SUBURB = zoneAt({ lon: -95.95, lat: 41.2 });
const OCEAN = zoneAt({ lon: -30, lat: 40 });
const DATELINE = zoneAt({ lon: 179.999, lat: 66.5 });
const ID = (kind: 'grounds' | 'objects', key: string): number => content[kind].need(key).id;
const digest = (s: { ground: Uint8Array; objects: Uint16Array; biomes: Uint8Array }): string =>
  createHash('sha256').update(s.ground).update(new Uint8Array(s.objects.buffer, s.objects.byteOffset, s.objects.byteLength)).update(s.biomes).digest('hex').slice(0, 16);

/** Plans of buildings change with lot Q: the bytes of the map are checked with a plan that does not. */
const plainWalls: Planner = ({ footprint, width }): BuildingPlan => {
  const has = (x: number, y: number): boolean => x >= 0 && x < width && footprint[y * width + x] === 1;
  return {
    use: 'house', furniture: [],
    tiles: [...footprint].flatMap((on, i) => {
      const [x, y] = [i % width, Math.floor(i / width)];
      const inner = [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => has(x + dx, y + dy)));
      return on ? [{ x, y, level: 0, tile: inner ? ('floor' as const) : ('wall' as const) }] : [];
    }),
  };
};

// A zone takes a few tenths of a second, more through the test runner.
vi.setConfig({ testTimeout: 60_000 });
let map: WorldMap;
let folder: string;
const made = new Map<number, Promise<Surface>>();
const surface = (zone: number): Promise<Surface> => {
  if (!made.has(zone)) made.set(zone, generate(map, zone, SEED));
  return made.get(zone)!;
};
beforeAll(async () => {
  map = await WorldMap.open([EXTRACT]);
  folder = mkdtempSync(join(tmpdir(), 'bml-map-'));
});
afterAll(() => rmSync(folder, { recursive: true }));

test('the extract of the repository stays under 20 MB', () => {
  expect(readFileSync(EXTRACT).length).toBeLessThan(20_000_000);
});

test('same map, same seed: same bytes, those of yesterday', async () => {
  const none = new WorldMap();
  const got: Record<string, string> = {};
  for (const [name, zone, source] of [['city', BRUSSELS, map], ['coast', COAST, map], ['village', VILLAGE, map], ['mountain', MOUNTAIN, map], ['suburb', SUBURB, map], ['desert', SAHARA, map], ['nowhere', VILLAGE, none]] as const) got[name] = digest(await generate(source, zone, SEED, plainWalls));
  // Changing one of these moves the ground under the constructions of every world: only before v1.0.
  expect(got).toMatchInlineSnapshot(`
    {
      "city": "52e4b75f243d517d",
      "coast": "f4ff15745db298a0",
      "desert": "b789638dbea5bff4",
      "mountain": "78bb82bcd3c633c1",
      "nowhere": "3e38e37ee1609f90",
      "suburb": "f504eb5122dc5d3a",
      "village": "30f7c932a85d3ef2",
    }
  `);
  expect(digest(await generate(map, BRUSSELS, SEED))).toBe(digest(await generate(await WorldMap.open([EXTRACT]), BRUSSELS, SEED)));
  expect(digest(await generate(map, SAHARA, SEED + 1))).not.toBe(digest(await surface(SAHARA)));
});

test('a car blocks its whole length, and one walks all around it', async () => {
  let cars = 0;
  for (const zone of [BRUSSELS, LIEGE, VILLAGE]) {
    const { ground, objects } = await surface(zone);
    const [car, end] = [ID('objects', 'car-wreck'), ID('objects', 'car-end')];
    const at = [...objects.keys()].filter((i) => objects[i] === car);
    cars += at.length;
    expect(objects.filter((o) => o === end).length).toBe(at.length * 2);
    for (const i of at) {
      expect([objects[i - 1], objects[i + 1]]).toEqual([end, end]);
      const around = [-1, 1].flatMap((dy) => [-2, -1, 0, 1, 2].map((dx) => i + dy * ZONE_TILES + dx)).concat(i - 2, i + 2);
      expect(around.filter((j) => tileSolid(ground[j]!, objects[j]!) || content.grounds.byId(ground[j]!)!.cover || content.objects.byId(objects[j]!)?.encloses)).toEqual([]);
    }
  }
  expect(cars).toBeGreaterThan(20);
});

test('real places are recognised: city, coast, village, mountain, desert, ocean', async () => {
  const share = async (zone: number, ...keys: string[]): Promise<number> => {
    const ids = new Set(keys.map((k) => ID('grounds', k)));
    return (await surface(zone)).ground.reduce((n, g) => n + (ids.has(g) ? 1 : 0), 0) / ZONE_AREA;
  };
  expect(await share(BRUSSELS, 'floorboards')).toBeGreaterThan(0.15);
  expect(await share(BRUSSELS, 'asphalt', 'pavement', 'deck')).toBeGreaterThan(0.15);
  expect(await share(COAST, 'sea', 'surf')).toBeGreaterThan(0.1);
  expect(await share(COAST, 'sand', 'dune')).toBeGreaterThan(0.05);
  expect(await share(VILLAGE, 'asphalt', 'track')).toBeGreaterThan(0.01);
  expect(await share(MOUNTAIN, 'rock', 'scree', 'snow', 'ice')).toBeGreaterThan(0.8);
  expect(await share(SAHARA, 'dune', 'sand')).toBeGreaterThan(0.6);
  expect(await share(OCEAN, 'sea')).toBe(1);
  expect((await surface(BRUSSELS)).pois).toContainEqual(expect.objectContaining({ kind: 'city' }));
  const seen = new Set<number>();
  for (const z of [BRUSSELS, COAST, VILLAGE, MOUNTAIN, SAHARA, SUBURB, beside(VILLAGE, -3, 0), zoneAt({ lon: 5.5797, lat: 50.6326 }), zoneAt({ lon: -4, lat: 57.1 }), zoneAt({ lon: 4.8952, lat: 52.3702 })]) for (const b of (await surface(z)).biomes) seen.add(b);
  const keys = [...seen].map((b) => content.biomes.byId(b)!.key).toSorted();
  // With the underground, all those of `BIOME_KEYS`.
  expect(keys).toEqual(['coast', 'desert', 'farmland', 'forest', 'heath', 'industrial', 'plain', 'snowfield', 'town', 'upland', 'wetland']);
});

/** Parts where one can walk, doors open. `solid` adds what stands on the ground. */
function partsOf({ ground, objects }: Surface, solid = new Set<number>()): { size: number; edge: boolean }[] {
  const door = ID('objects', 'door-closed');
  const walk = (i: number): boolean => !solid.has(i) && (objects[i] === door || !tileSolid(ground[i]!, objects[i]!));
  const seen = new Uint8Array(ZONE_AREA);
  const parts: { size: number; edge: boolean }[] = [];
  for (let s = 0; s < ZONE_AREA; s++) {
    if (seen[s] || !walk(s)) continue;
    const stack = [s];
    seen[s] = 1;
    const part = { size: 0, edge: false };
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % ZONE_TILES;
      part.size++;
      if (x === 0 || x === ZONE_TILES - 1 || i < ZONE_TILES || i >= ZONE_AREA - ZONE_TILES) part.edge = true;
      for (const j of [x > 0 ? i - 1 : -1, x < ZONE_TILES - 1 ? i + 1 : -1, i - ZONE_TILES, i + ZONE_TILES]) {
        if (j < 0 || j >= ZONE_AREA || seen[j] || !walk(j)) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    parts.push(part);
  }
  return parts;
}

test('nobody is shut in: every open tile leads to the rest of the zone, or to its edge, or is a real island', async () => {
  for (const zone of [BRUSSELS, COAST, VILLAGE, MOUNTAIN, SUBURB, SAHARA]) {
    const parts = partsOf(await surface(zone));
    const main = parts.toSorted((a, b) => b.size - a.size)[0]!;
    expect(main.size).toBeGreaterThan(ZONE_AREA * 0.25);
    for (const p of parts) expect(p === main || p.edge || p.size >= 400, `${zone}: a pocket of ${p.size} tiles`).toBe(true);
    expect(openTile(await surface(zone))).toBeDefined();
  }
  expect(openTile(await surface(OCEAN))).toBeUndefined();
});

test('crates close no passage, whatever the draw', async () => {
  for (const zone of [BRUSSELS, LIEGE, VILLAGE]) {
    const ground = await surface(zone);
    const before = partsOf(ground).length;
    let seen = 0;
    for (let n = 0; n < 4; n++) {
      const crates = drawHidden(rng(zone, n), zone, ground).crates.filter(([level]) => level === 0);
      seen += crates.length;
      expect(partsOf(ground, new Set(crates.map(([, x, y]) => y * ZONE_TILES + x)))).toHaveLength(before);
    }
    // One draw may leave none in the few houses of a village.
    expect(seen).toBeGreaterThan(0);
  }
});

test('a gallery that winds back to its mouth never loses the way up', async () => {
  const ground = await surface(VILLAGE);
  let deep = 0;
  // The draw 1047 came back to its mouth: one deep gallery in a thousand does.
  for (let n = 1000; n < 1100; n++) {
    const { objects } = drawHidden(rng(VILLAGE, n), VILLAGE, ground);
    const shown = new Map(objects.map(([level, x, y, key]) => [`${level} ${x} ${y}`, key]));
    for (const [level, x, y, key] of objects) if (key.startsWith('stair-')) expect(shown.get(`${level} ${x} ${y}`), `draw ${n}`).toBe(key);
    if (objects.some(([level]) => level === -2)) deep++;
  }
  expect(deep).toBeGreaterThan(10);
});

test('houses have no hole: a wall, a window or a door stands between every floor and the outside', async () => {
  for (const zone of [BRUSSELS, LIEGE, VILLAGE, COAST, SUBURB]) {
    const { ground, objects } = await surface(zone);
    const inside = (i: number): boolean => content.grounds.byId(ground[i]!)!.cover === true;
    let floors = 0;
    let holes = 0;
    for (let i = ZONE_TILES; i < ZONE_AREA - ZONE_TILES; i++) {
      if (!inside(i) || content.objects.byId(objects[i]!)?.encloses || i % ZONE_TILES === 0 || i % ZONE_TILES === ZONE_TILES - 1) continue;
      floors++;
      if ([1, -1, ZONE_TILES, -ZONE_TILES].some((d) => !inside(i + d))) holes++;
    }
    expect(floors).toBeGreaterThan(100);
    expect(holes, `${zone}`).toBe(0);
  }
});

test('a town is listed once, even on the seam of its four map tiles', async () => {
  const pois = (await surface(NAMUR)).pois;
  expect(pois.filter((p) => p.name === 'Namur')).toHaveLength(1);
  for (const zone of [BRUSSELS, LIEGE, VILLAGE]) pois.push(...(await surface(zone)).pois);
  expect(new Set(pois.map((p) => `${p.kind} ${p.x} ${p.y}`)).size).toBe(pois.length);
});

test('from the sea, the nearest zones of land, without drawing one; none in the middle of an ocean', async () => {
  const sea = zoneAt({ lon: 2.75, lat: 51.35 });
  const found = await nearestLand(map, sea);
  expect(found.length).toBeGreaterThan(0);
  const far = (z: number): number => Math.max(Math.abs(zoneOf(z).x - zoneOf(sea).x), Math.abs(zoneOf(z).y - zoneOf(sea).y));
  expect(far(found[0]!)).toBeLessThan(20);
  expect(openTile(await surface(found[0]!)) ?? openTile(await surface(found[1]!))).toBeDefined();
  expect(await nearestLand(map, zoneAt({ lon: -40, lat: 40 }))).toEqual([]);
  // Fiji, on both sides of the antimeridian, and no map at all.
  expect((await nearestLand(map, zoneAt({ lon: 179.99, lat: -16.2 }))).length).toBeGreaterThan(0);
  expect((await nearestLand(new WorldMap(), OCEAN)).length).toBeGreaterThan(0);
});

test('two neighbours agree on what is at their border, on the map, off the map and across the antimeridian', async () => {
  const polar = beside(DATELINE, 0, 0);
  const pairs: [number, number, number][] = [
    [BRUSSELS, 1, 0], [BRUSSELS, 0, 1], [beside(COAST, 0, -1), 0, 1], [SAHARA, 1, 0], [SUBURB, 1, 0], [SUBURB, 0, 1], [polar, 1, 0],
  ];
  // Around the corners of the detailed ground, one invented zone touches it by a side and the next by a corner only.
  for (const city of [BRUSSELS, LIEGE, COAST]) {
    const real = async (z: number): Promise<boolean> => (await map.zone(z)) !== undefined;
    let corner = city;
    while (await real(beside(corner, 1, 0))) corner = beside(corner, 1, 0);
    while (await real(beside(corner, 0, -1))) corner = beside(corner, 0, -1);
    pairs.push([beside(corner, 1, -1), 0, 1], [beside(corner, 0, -1), 1, 0]);
  }
  expect(zoneOf(polar).x).toBe(WORLD_ZONES - 1);
  for (const [zone, dx, dy] of pairs) {
    const [a, b] = [(await landOf(map, zone, SEED)).land, (await landOf(map, beside(zone, dx, dy), SEED)).land];
    expect(a.real).toBe(b.real);
    // The margin of one is the first rows of the other.
    let same = 0;
    let all = 0;
    for (let k = MARGIN; k < SIDE - MARGIN; k++) for (let m = 0; m < MARGIN; m++) {
      const [out, inside] = [ZONE_TILES + MARGIN + m, MARGIN + m];
      const i = dx ? k * SIDE + out : out * SIDE + k;
      const j = dx ? k * SIDE + inside : inside * SIDE + k;
      all++;
      if (a.cover[i] === b.cover[j]) same++;
    }
    expect(same / all, `${zone} ${dx},${dy}`).toBeGreaterThan(a.real ? 0.97 : 0.999);
  }
});

test('the invented land takes after the map at its edge: no straight cliff', async () => {
  // North of the village the extract ends.
  let zone = VILLAGE;
  while ((await map.zone(zone)) !== undefined) zone = beside(zone, 0, -1);
  const [north, south] = [(await landOf(map, zone, SEED)).land, (await landOf(map, beside(zone, 0, 1), SEED)).land];
  expect([north.real, south.real]).toEqual([false, true]);
  let same = 0;
  for (let x = MARGIN; x < SIDE - MARGIN; x++) if (north.cover[(ZONE_TILES + MARGIN - 1) * SIDE + x] === south.cover[MARGIN * SIDE + x]) same++;
  expect(same / ZONE_TILES).toBeGreaterThan(0.95);
  // Further on it follows the country: the mirror has let go.
  let mirrored = 0;
  for (let x = MARGIN; x < SIDE - MARGIN; x++) if (north.cover[(ZONE_TILES + MARGIN - 80) * SIDE + x] === south.cover[(MARGIN + 79) * SIDE + x]) mirrored++;
  expect(mirrored / ZONE_TILES).toBeLessThan(0.9);
});

test('the first and last rows of the world exist, and both sides of the antimeridian', async () => {
  for (const zone of [0, WORLD_ZONES - 1, WORLD_ZONES * (WORLD_ZONES - 1), WORLD_ZONES * WORLD_ZONES - 1, DATELINE, beside(DATELINE, 1, 0)]) {
    const s = await surface(zone);
    expect(s.ground.every((g) => g !== 0)).toBe(true);
    expect(s.biomes.every((b) => content.biomes.byId(b))).toBe(true);
  }
});

test('a missing, truncated or scrambled map is as if there was none, said once', async () => {
  const bytes = readFileSync(EXTRACT);
  const said: string[] = [];
  const write = (name: string, data: Uint8Array): string => {
    writeFileSync(join(folder, name), data);
    return join(folder, name);
  };
  const scrambled = Buffer.from(bytes.subarray(0, 3 * 1024 * 1024));
  for (let i = 60_000; i < scrambled.length; i += 7) scrambled[i] = scrambled[i]! ^ 0x5a;
  const invented = digest(await generate(new WorldMap(), BRUSSELS, SEED));
  for (const path of [join(folder, 'absent'), write('empty', new Uint8Array()), write('noise', Buffer.from('not a map at all'.repeat(99))), write('cut', bytes.subarray(0, 6000)), write('scrambled', scrambled)]) {
    said.length = 0;
    const broken = await WorldMap.open([path], (m) => void said.push(m));
    const got = await generate(broken, BRUSSELS, SEED);
    expect(got.real).toBe(false);
    // The first tiles of the scrambled one, the whole world from very far, are still good.
    if (!path.endsWith('scrambled')) expect(digest(got), path).toBe(invented);
    expect(said.length).toBe(path.endsWith('absent') ? 0 : 1);
    await drawOverview(broken, 14, 8390, 5496);
  }
  // The next file of the list takes over.
  const second = await WorldMap.open([join(folder, 'noise'), EXTRACT]);
  expect((await generate(second, BRUSSELS, SEED)).real).toBe(true);
});

test('what is hidden is drawn by chance, stands on free ground, and its caves can be walked from the ramp', async () => {
  const ramp = ID('objects', 'stair-up');
  const down = ID('objects', 'stair-down');
  const seen = { ores: 0, caves: 0, shelters: 0, crates: 0 };
  for (const zone of [BRUSSELS, COAST, VILLAGE, MOUNTAIN, SAHARA]) {
    const ground = await surface(zone);
    for (let n = 0; n < 8; n++) {
      const r = rng(zone, n);
      // Saved as JSON: what is read back is what was drawn.
      const hidden = JSON.parse(JSON.stringify(drawHidden(r, zone, ground))) as ReturnType<typeof drawHidden>;
      const top = levelOf(zone, 0, ground, hidden);
      seen.ores += hidden.objects.filter(([l, , , key]) => l === 0 && key.startsWith('ore-')).length;
      seen.crates += hidden.crates.length;
      if (hidden.rooms.length) seen.shelters++;
      for (const [l, x, y] of hidden.objects) if (l === 0) expect(tileSolid(ground.ground[y * ZONE_TILES + x]!, ground.objects[y * ZONE_TILES + x]!)).toBe(false);
      expect(digest(levelOf(zone, 0, ground, hidden))).toBe(digest(top));
      for (const level of [-1, -2]) {
        const below = levelOf(zone, level, ground, hidden);
        const open = (i: number): boolean => !tileSolid(below.ground[i]!, below.objects[i]!);
        const reached = new Set<number>();
        for (let i = 0; i < ZONE_AREA; i++) if (below.objects[i] === ramp) {
          seen.caves++;
          const above = level === -1 ? top : levelOf(zone, level + 1, ground, hidden);
          expect(above.objects[i]).toBe(down);
          const stack = [i];
          while (stack.length) {
            const at = stack.pop()!;
            if (reached.has(at) || !open(at)) continue;
            reached.add(at);
            stack.push(at - 1, at + 1, at - ZONE_TILES, at + ZONE_TILES);
          }
        }
        for (const [l, x, y] of hidden.crates) if (l === level) expect([0, 1, -1].some((d) => reached.has(y * ZONE_TILES + x + d))).toBe(true);
        for (const p of hidden.pois) if (p.level === level) expect(reached.has(p.y * ZONE_TILES + p.x), `${p.kind} ${level}`).toBe(true);
      }
    }
  }
  expect(Object.values(seen).every((n) => n > 0), JSON.stringify(seen)).toBe(true);
});

test('galena wherever there is a dry yard to put it on, islets in the sea included', async () => {
  // Less than one tile in ten can be stood on.
  for (const zone of [85434769, 78111206, 87564502, 94638934]) {
    const ground = await surface(zone);
    for (let n = 0; n < 12; n++) expect(drawHidden(rng(zone, n), zone, ground).objects.some(([level, , , key]) => level === 0 && key === 'ore-galena'), `${zone}, draw ${n}`).toBe(true);
  }
});

test('crates are filled from their table, whatever it lacks', () => {
  const r = rng(5);
  for (const key of ['crate-house', 'crate-cave', 'crate-shelter', 'no-such-table', undefined]) {
    const slots = rollLoot(key, 8, r);
    expect(slots).toHaveLength(8);
    for (const s of slots) if (s) expect(content.items.byId(s.item) && s.qty > 0).toBeTruthy();
  }
  expect(rollLoot('crate-shelter', 8, r).filter(Boolean).length).toBeGreaterThan(1);
});

test('the overview map shows land, sea and streets, and knows nothing but the map files', async () => {
  const png = await drawOverview(map, 14, zoneOf(BRUSSELS).x, zoneOf(BRUSSELS).y);
  expect(Buffer.from(png.subarray(1, 4)).toString()).toBe('PNG');
  expect(png.length).toBeGreaterThan(10_000);
  expect(Buffer.compare(png, await drawOverview(await WorldMap.open([EXTRACT]), 14, zoneOf(BRUSSELS).x, zoneOf(BRUSSELS).y))).toBe(0);
  for (const z of [0, 3, 7, 11, 13]) expect((await drawOverview(map, z, 0, 0)).length).toBeGreaterThan(200);
  expect(COVER.none).toBe(0);
});

test('the overview has no straight edge around a city, and names its towns in both languages', async () => {
  const at = zoneOf(LIEGE);
  // The country is there at every zoom the atlas opens at: a tile of the world enlarged would be a few hundred bytes.
  for (const z of [8, 9, 10, 11]) {
    const [x, y] = [at.x >> (14 - z), at.y >> (14 - z)];
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) expect((await drawOverview(map, z, x + dx, y + dy)).length, `${z} ${dx},${dy}`).toBeGreaterThan(4000);
  }
  expect(await namesOf(map, 11, at.x >> 3, at.y >> 3)).toContainEqual(expect.objectContaining({ fr: 'Liège', kind: 'city' }));
  const world = [...(await namesOf(map, 2, 2, 1)), ...(await namesOf(map, 3, 4, 2))];
  expect(world).toContainEqual(expect.objectContaining({ fr: 'Allemagne', en: 'Germany', kind: 'country' }));
  for (const n of world) expect(n.x >= 0 && n.x < 1 && n.y >= 0 && n.y < 1).toBe(true);
  expect(await namesOf(new WorldMap(), 11, 0, 0)).toEqual([]);
});

test('what is being made is shared, the last ones are kept, a failure is not', async () => {
  const kept = new Kept<number, number>(2);
  let made = 0;
  const make = async (): Promise<number> => ++made;
  expect(await Promise.all([1, 1, 2, 3, 4].map((k) => kept.get(k, make)))).toEqual([1, 1, 2, 3, 4]);
  expect(await kept.get(4, make)).toBe(4);
  expect(await kept.get(1, make)).toBe(5);
  await expect(kept.get(9, () => Promise.reject(new Error('busy')))).rejects.toThrow('busy');
  expect(await kept.get(9, make)).toBe(6);
});

test('a world knows its map and its seed', () => {
  const print = mapPrint([EXTRACT], 1);
  expect(mapPrint([join(folder, 'absent'), EXTRACT], 1)).toBe(print);
  expect(new Set([print, mapPrint([EXTRACT], 2), mapPrint([], 1)]).size).toBe(3);
});
