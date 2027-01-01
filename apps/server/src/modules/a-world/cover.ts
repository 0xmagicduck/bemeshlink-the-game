import { WORLD_TILES, ZONE_TILES, hash, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type Tile, type WorldMap, tileSide } from './map.ts';
import { type Grid, type Point, fill, noiseField, stroke } from './raster.ts';

/** What covers the land, by tile. */
export const COVER = { none: 0, sea: 1, water: 2, meadow: 3, forest: 4, field: 5, heath: 6, marsh: 7, sand: 8, bare: 9, snow: 10, town: 11, works: 12, park: 13, plaza: 14 } as const;
/** What runs over it. The strongest wins. */
export const WAY = { none: 0, stream: 1, path: 2, rail: 3, railBridge: 4, pavement: 5, street: 6, bridge: 7 } as const;

/** Tiles known around the zone: map tiles overlap by eight of ours, so both sides of a border compute the same shores. */
export const MARGIN = 4;
export const SIDE = ZONE_TILES + 2 * MARGIN;
export type Land = {
  /** Detailed map, or invented. */
  real: boolean;
  /** `SIDE` x `SIDE`, from the north west corner of the margin. */
  cover: Uint8Array;
  way: Uint8Array;
};

const LANDUSE: Record<string, number> = {
  residential: COVER.town, commercial: COVER.town, retail: COVER.town, school: COVER.town, university: COVER.town, college: COVER.town, kindergarten: COVER.town, hospital: COVER.town, zoo: COVER.park, attraction: COVER.town,
  industrial: COVER.works, railway: COVER.works, military: COVER.works, aerodrome: COVER.works, airfield: COVER.works, naval_base: COVER.works, runway: COVER.plaza, taxiway: COVER.plaza, quarry: COVER.works, landfill: COVER.works, brownfield: COVER.works, construction: COVER.works,
  farmland: COVER.field, orchard: COVER.field, vineyard: COVER.field, farmyard: COVER.field, allotments: COVER.field, greenhouse_horticulture: COVER.field, plant_nursery: COVER.field,
  meadow: COVER.meadow, grass: COVER.meadow, grassland: COVER.meadow, village_green: COVER.meadow, golf_course: COVER.meadow,
  park: COVER.park, garden: COVER.park, cemetery: COVER.park, recreation_ground: COVER.park, pitch: COVER.park, playground: COVER.park, dog_park: COVER.park,
  forest: COVER.forest, wood: COVER.forest,
  scrub: COVER.heath, heath: COVER.heath, tundra: COVER.heath,
  wetland: COVER.marsh, marsh: COVER.marsh, swamp: COVER.marsh, bog: COVER.marsh, mud: COVER.marsh,
  beach: COVER.sand, sand: COVER.sand, dune: COVER.sand, shoal: COVER.sand,
  bare_rock: COVER.bare, scree: COVER.bare, shingle: COVER.bare, cliff: COVER.bare, barren: COVER.bare,
  glacier: COVER.snow, pedestrian: COVER.plaza, platform: COVER.plaza, pier: COVER.plaza, parking: COVER.plaza, footway: COVER.plaza,
  // Land cover at low zoom.
  urban_area: COVER.town,
};
/** Large areas that others lie on, whatever the order of the map. */
const UNDER = new Set<number>([COVER.town, COVER.works]);
const SALT = new Set(['ocean', 'bay', 'strait', 'fjord', 'sea']);
const SMALL_WATER = new Set(['fountain', 'swimming_pool']);
/** Width in tiles; a street and its two gutters are three. */
const ROADS: Record<string, [way: number, width: number]> = { highway: [WAY.street, 4.2], major_road: [WAY.street, 3.2], minor_road: [WAY.street, 2.4], other: [WAY.street, 2], path: [WAY.path, 1.3], rail: [WAY.rail, 2.2] };
const NARROW = new Set(['service', 'alley', 'driveway', 'parking_aisle', 'track', 'footway', 'sidewalk', 'crossing', 'steps', 'path']);
const SKIPPED = new Set(['subway', 'light_rail_proposed', 'sidewalk', 'crossing']);

const landuse = (kind: string): number => LANDUSE[kind] ?? COVER.none;

/** Areas of a map tile with what covers them, those that lie under others first. */
export function areasOf(tile: Tile): { rings: Point[][]; value: number }[] {
  const areas = tile.features.filter((f) => f.type === 3);
  const land = areas.filter((f) => f.layer === 'landcover' || f.layer === 'landuse').map((f) => ({ f, value: landuse(f.kind) })).filter(({ value }) => value !== COVER.none);
  const rank = ({ f, value }: (typeof land)[number]): number => (f.layer === 'landcover' ? 0 : UNDER.has(value) ? 1 : 2);
  const water = areas.filter((f) => f.layer === 'water' && !SMALL_WATER.has(f.kind)).map((f) => ({ f, value: SALT.has(f.kind) ? COVER.sea : COVER.water }));
  return [...land.toSorted((a, b) => rank(a) - rank(b)), ...water].map(({ f, value }) => ({ rings: f.rings(), value }));
}

/** Draws one map tile in the window of a zone. Each quarter fills its own square, and the margin it is next to. */
export function drawTile(tile: Tile, origin: Point, land: Land): void {
  const side = tileSide(tile.z);
  const [ox, oy] = [tile.x * side - origin.x, tile.y * side - origin.y];
  const edge = (from: number): [number, number] => [from === 0 ? -MARGIN : from, from + side === ZONE_TILES ? ZONE_TILES + MARGIN : from + side];
  const [[x0, x1], [y0, y1]] = [edge(ox), edge(oy)];
  const grid = (data: Uint8Array): Grid => ({ data: data.subarray((y0 + MARGIN) * SIDE + x0 + MARGIN), width: SIDE, x0, y0, x1, y1 });
  const cover = grid(land.cover);
  const way = grid(land.way);
  const place = (rings: Point[][]): Point[][] => rings.map((r) => r.map((p) => ({ x: p.x * side + ox, y: p.y * side + oy })));

  for (const { rings, value } of areasOf(tile)) fill(cover, place(rings), value);
  for (const f of tile.features) {
    if (f.type !== 2 || f.tunnel || SKIPPED.has(f.detail)) continue;
    // A stream is waded; a river without banks on the map is a wide one.
    if (f.layer === 'water') for (const line of place(f.rings())) stroke(way, line, f.kind === 'river' || f.kind === 'canal' ? 2.6 : 1.3, WAY.stream, (old) => old === WAY.none);
    const road = f.layer === 'roads' ? ROADS[f.kind] : undefined;
    if (!road) continue;
    const narrow = NARROW.has(f.detail);
    const value = f.bridge ? (road[0] === WAY.rail ? WAY.railBridge : WAY.bridge) : narrow && f.detail === 'track' ? WAY.path : road[0];
    for (const line of place(f.rings())) stroke(way, line, f.bridge ? Math.max(road[1], 2) : narrow ? Math.min(road[1], 1.6) : road[1], value, (old) => value > old);
  }
}

/** Width of the band where invented land takes after the real land next to it. */
const BLEND = 72;
const CELL = 4;
const AROUND = 160;
/** How far the noise moves an edge, and how far from the sea bare land is still a beach. */
const STRAY = 60;
const DUNES = 90;

/** Land of a zone from the map, or invented from what is known of the country around. */
export async function landOf(map: WorldMap, zone: number, seed: number): Promise<{ land: Land; tiles: Tile[] | undefined }> {
  const origin = zoneOrigin(zone);
  const land: Land = { real: false, cover: new Uint8Array(SIDE * SIDE), way: new Uint8Array(SIDE * SIDE) };
  const tiles = await map.zone(zone);
  const far = farCover(await map.cover(zone), origin, seed);
  if (tiles) {
    land.real = true;
    for (const tile of tiles) drawTile(tile, origin, land);
    for (let i = 0; i < land.cover.length; i++) if (land.cover[i] === COVER.none) land.cover[i] = dry(far(i));
    return { land, tiles };
  }
  for (let i = 0; i < land.cover.length; i++) land.cover[i] = far(i);
  await takeAfter(map, zone, seed, land);
  return { land, tiles };
}
/** The far view is not precise enough to contradict a detailed map that shows no water here. */
const dry = (cover: number): number => (cover === COVER.sea || cover === COVER.water || cover === COVER.town ? COVER.meadow : cover);

/** Land cover seen from very far, its straight edges broken by noise. */
function farCover(tile: Tile | undefined, origin: Point, seed: number): (i: number) => number {
  const width = (SIDE + 2 * AROUND) / CELL;
  const shift = MARGIN + AROUND;
  const [wx, wy] = [noiseField(origin.x - MARGIN, origin.y - MARGIN, SIDE, 32, seed + 11), noiseField(origin.x - MARGIN, origin.y - MARGIN, SIDE, 32, seed + 12)];
  if (!tile) return inventedCover(origin, seed);
  const coarse: Grid = { data: new Uint8Array(width * width), width, x0: 0, y0: 0, x1: width, y1: width };
  const side = tileSide(tile.z);
  const place = (rings: Point[][]): Point[][] => rings.map((r) => r.map((p) => ({ x: (tile.x * side + p.x * side - origin.x + shift) / CELL, y: (tile.y * side + p.y * side - origin.y + shift) / CELL })));
  for (const { rings, value } of areasOf({ ...tile, features: tile.features.filter((f) => f.layer !== 'landuse') })) fill(coarse, place(rings), value);
  return (i) => {
    const [x, y] = [i % SIDE, Math.floor(i / SIDE)];
    const [sx, sy] = [x + AROUND + (wx(x, y) - 0.5) * 2 * STRAY, y + AROUND + (wy(x, y) - 0.5) * 2 * STRAY];
    const at = (dx: number, dy: number): number => coarse.data[Math.floor((sy + dy) / CELL) * width + Math.floor((sx + dx) / CELL)]!;
    const cover = at(0, 0) || COVER.meadow;
    if (cover === COVER.bare && [-DUNES, -DUNES / 2, 0, DUNES / 2, DUNES].some((d) => at(d, 0) === COVER.sea || at(0, d) === COVER.sea)) return COVER.sand;
    return cover;
  };
}
/** No map at all: woods, fields, moors and lakes by noise. */
function inventedCover(origin: Point, seed: number): (i: number) => number {
  const at = (cell: number, n: number) => noiseField(origin.x - MARGIN, origin.y - MARGIN, SIDE, cell, seed + n);
  const [wet, wet2, wood, use] = [at(256, 0), at(32, 1), at(128, 2), at(128, 3)];
  return (i) => {
    const [x, y] = [i % SIDE, Math.floor(i / SIDE)];
    const w = wet(x, y) * 0.85 + wet2(x, y) * 0.15;
    if (w > 0.82) return COVER.water;
    if (w > 0.74) return COVER.marsh;
    if (wood(x, y) > 0.56) return COVER.forest;
    return use(x, y) > 0.62 ? COVER.field : use(x, y) < 0.22 ? COVER.heath : COVER.meadow;
  };
}

/** Next to a zone of the map, the invented land mirrors it over a few dozen tiles, then lets go: no river or town ends on a straight line. */
async function takeAfter(map: WorldMap, zone: number, seed: number, land: Land): Promise<void> {
  const origin = zoneOrigin(zone);
  const sides = await Promise.all(
    [[-1, 0], [1, 0], [0, -1], [0, 1]].map(async ([dx, dy]) => {
      const y = origin.y + dy! * ZONE_TILES;
      if (y < 0 || y >= WORLD_TILES) return undefined;
      const x = (origin.x + dx! * ZONE_TILES + WORLD_TILES) % WORLD_TILES;
      const tiles = await map.zone(zoneIdAt(x, y));
      if (!tiles) return undefined;
      const near: Land = { real: true, cover: new Uint8Array(SIDE * SIDE), way: new Uint8Array(SIDE * SIDE) };
      for (const tile of tiles) drawTile(tile, { x, y }, near);
      return { dx: dx!, dy: dy!, near };
    }),
  );
  const known = sides.filter((s) => s !== undefined);
  if (!known.length) return;
  const ragged = noiseField(origin.x - MARGIN, origin.y - MARGIN, SIDE, 16, seed + 13);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      let best: (typeof known)[number] | undefined;
      let gap = BLEND;
      for (const s of known) {
        // Tiles from the border, negative in the margin, which is the neighbour itself.
        const d = s.dx < 0 ? x - MARGIN : s.dx > 0 ? ZONE_TILES + MARGIN - 1 - x : s.dy < 0 ? y - MARGIN : ZONE_TILES + MARGIN - 1 - y;
        if (d < gap) [best, gap] = [s, d];
      }
      if (!best || gap > (ragged(x, y) * 0.8 + 0.2) * BLEND) continue;
      // Mirror on the border: the tile just outside answers to the tile just inside.
      const m = (v: number, d: number): number => (d < 0 ? 2 * MARGIN - 1 - v + ZONE_TILES : d > 0 ? 2 * (ZONE_TILES + MARGIN) - 1 - v - ZONE_TILES : v);
      // In the margin the neighbour is known as it is.
      const inside = (v: number, d: number): number => (d < 0 ? v + ZONE_TILES : v - ZONE_TILES);
      const [nx, ny] = gap < 0 ? [best.dx ? inside(x, best.dx) : x, best.dy ? inside(y, best.dy) : y] : [m(x, best.dx), m(y, best.dy)];
      const from = ny * SIDE + nx;
      const to = y * SIDE + x;
      if (best.near.cover[from] !== COVER.none) land.cover[to] = best.near.cover[from]!;
      const way = best.near.way[from]!;
      // The road crumbles as it leaves the map.
      if (way !== WAY.none && hash(seed, origin.x + x, origin.y + y, 14) / 2 ** 32 > gap / BLEND) land.way[to] = way;
    }
  }
}
