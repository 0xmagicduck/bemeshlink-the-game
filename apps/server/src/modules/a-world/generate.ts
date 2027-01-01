import { content, isWide, tileSolid } from '@bml/content';
import { type BiomeKey, CHUNK_TILES, type Poi, WORLD_TILES, ZONE_AREA, ZONE_CHUNKS, ZONE_TILES, type ZoneTerrain, hash, heightAt, rng, zoneOf, zoneOrigin } from '@bml/shared';
import { type Furniture, type Patch, type Planner, openUp, raise, unitsOf } from './buildings.ts';
import { COVER, type Land, MARGIN, SIDE, WAY, landOf } from './cover.ts';
import { type Tile, type WorldMap, tileSide } from './map.ts';
import { type Point, noiseField, stroke } from './raster.ts';

/** What the map and the seed say of a zone, the same in every process. What must stay hidden is in `hidden.ts`. */
export type Surface = ZoneTerrain & { /** Other levels of the buildings */ floors: Patch[]; furniture: Furniture[]; /** From the detailed map, or invented */ real: boolean };

const object = (key: string): number => content.objects.need(key).id;
const biome = (key: BiomeKey): number => content.biomes.need(key).id;
const G = Object.fromEntries(content.grounds.list.map((g) => [g.key, g.id])) as Record<string, number>;
const O = Object.fromEntries(content.objects.list.map((o) => [o.key, o.id])) as Record<string, number>;

/** Rows of the world at 66 and 38 degrees of latitude: sines are not the same on every engine, hence figures. */
const POLAR = 0.2533;
const WARM = 0.3853;
/** Share of the world over which one climate gives way to the next. */
const FROST = 0.008;
/** Invented metres above which the country is no longer that of the plains, and the slope, in metres for 8 tiles, that bares the rock. */
const HIGH = 465;
const STEEP = 2.1;

const fromTable = (table: [key: string, weight: number][]): ((draw: number) => number) => {
  const total = table.reduce((sum, [, w]) => sum + w, 0);
  const list = table.map(([key, w]) => [object(key), w / total] as const);
  return (draw) => {
    for (const [id, share] of list) if ((draw -= share) < 0) return id;
    return list[0]![0];
  };
};
const WOOD = fromTable([['tree', 14], ['birch', 3], ['pine', 2]]);
const PINES = fromTable([['pine', 14], ['dead-tree', 1]]);
const UNDERGROWTH = fromTable([['bush', 5], ['fallen-branch', 5], ['mushroom', 2], ['berry-bush', 2]]);
const GRASSES = fromTable([['bush', 4], ['nettle', 2], ['herbs', 2], ['berry-bush', 1], ['tree', 1]]);
const WASTE = fromTable([['scrap-heap', 4], ['barrel', 3], ['rubble', 2], ['nettle', 3], ['bush', 2]]);
const YARD = fromTable([['rubble', 3], ['nettle', 4], ['bush', 5], ['tree', 2], ['berry-bush', 1], ['birch', 1]]);

export async function generate(map: WorldMap, zone: number, seed: number, plan?: Planner): Promise<Surface> {
  const origin = zoneOrigin(zone);
  const { land, tiles } = await landOf(map, zone, seed);
  const invented = tiles ? undefined : inventTowns(land, zone, seed);

  const buildings = tiles ? tiles.flatMap((t) => placed(t, origin, 'buildings')) : invented!.houses;
  const way = (i: number): number => land.way[windowAt(i)]!;
  const cover = (i: number): number => land.cover[windowAt(i)]!;
  const wet = (i: number): boolean => cover(i) === COVER.sea || cover(i) === COVER.water;
  const units = unitsOf(buildings, (i) => way(i) >= WAY.rail || wet(i), (i) => way(i) === WAY.none && !wet(i) && cover(i) !== COVER.plaza);

  const out: Surface = { ...paint(land, units, origin, seed), pois: [], floors: [], furniture: [], real: land.real };
  const raised = raise(units, hash(seed, zone), uses(tiles, origin, cover), plan);
  for (const p of raised.patches) {
    if (p.level !== 0) out.floors.push(p);
    else [out.ground[p.at], out.objects[p.at]] = [p.ground, p.object];
  }
  out.furniture = raised.furniture;
  for (const i of raised.ruins) {
    const draw = hash(seed, origin.x + (i % ZONE_TILES), origin.y + Math.floor(i / ZONE_TILES), 21) % 100;
    out.ground[i] = G['rubble-floor']!;
    out.objects[i] = draw < 45 ? O.rubble! : 0;
  }
  // Pieces of furniture that are objects of the map stand in it; structures wait for the zone to be loaded.
  for (const f of out.furniture) {
    const def = content.objects.get(f.key);
    if (def && f.level === 0) out.objects[f.y * ZONE_TILES + f.x] = def.id;
  }
  park(out);
  openUp(out, tileSolid);
  out.pois = tiles ? placesOf(tiles, origin) : invented!.pois;
  return out;
}

/** A car takes three tiles. It stays only where one walks all around it, away from walls and doors: it never shuts a passage. */
function park({ ground, objects }: ZoneTerrain): void {
  const free = (i: number): boolean => !tileSolid(ground[i]!, objects[i]!) && !content.grounds.byId(ground[i]!)!.cover && !content.objects.byId(objects[i]!)?.encloses;
  for (let i = 0; i < ZONE_AREA; i++) {
    if (!isWide(objects[i]!)) continue;
    const [x, y] = [i % ZONE_TILES, Math.floor(i / ZONE_TILES)];
    let room = x > 1 && y > 0 && x < ZONE_TILES - 2 && y < ZONE_TILES - 1;
    for (let dy = -1; dy < 2 && room; dy++) for (let dx = -2; dx < 3 && room; dx++) room = (!dx && !dy) || free(i + dy * ZONE_TILES + dx);
    if (room) objects[i - 1] = objects[i + 1] = O['car-end']!;
    else objects[i] = 0;
  }
}

const windowAt = (i: number): number => (Math.floor(i / ZONE_TILES) + MARGIN) * SIDE + (i % ZONE_TILES) + MARGIN;
/** Shapes of one layer of a map tile, in tiles from the corner of the zone. */
function placed(tile: Tile, origin: Point, layer: string): Point[][][] {
  const side = tileSide(tile.z);
  const [ox, oy] = [tile.x * side - origin.x, tile.y * side - origin.y];
  return tile.features.filter((f) => f.layer === layer && f.type === 3).map((f) => f.rings().map((r) => r.map((p) => ({ x: p.x * side + ox, y: p.y * side + oy }))));
}
const pointsOf = (tiles: Tile[], origin: Point, layer: string) =>
  tiles.flatMap((t) => {
    const side = tileSide(t.z);
    return t.features.filter((f) => f.layer === layer && f.type === 1).flatMap((f) => {
      const p = f.rings()[0]![0]!;
      // Each tile repeats the points of its neighbours near its edges.
      if (p.x < 0 || p.y < 0 || p.x >= 1 || p.y >= 1) return [];
      return [{ kind: f.kind, detail: f.detail, name: f.name, x: Math.floor((t.x + p.x) * side - origin.x), y: Math.floor((t.y + p.y) * side - origin.y) }];
    });
  });

const USES: Record<string, string> = { place_of_worship: 'church', station: 'station', school: 'school', hospital: 'hospital', townhall: 'townhall', fire_station: 'firestation', police: 'police', library: 'library' };
/** What a building was, for its plan: from the points of the map, then from the ground around it. */
function uses(tiles: Tile[] | undefined, origin: Point, cover: (i: number) => number): (unit: { x: number; y: number; area: number }) => string {
  const points = tiles ? pointsOf(tiles, origin, 'pois').filter((p) => USES[p.kind]) : [];
  return ({ x, y, area }) => {
    const reach = Math.sqrt(area);
    const known = area >= SMALLEST_PUBLIC ? points.find((p) => Math.abs(p.x - x) < reach / 2 + 2 && Math.abs(p.y - y) < reach / 2 + 2) : undefined;
    if (known) return USES[known.kind]!;
    if (cover(Math.floor(y) * ZONE_TILES + Math.floor(x)) === COVER.works) return 'workshop';
    return area > 120 ? 'flats' : 'house';
  };
}
const SMALLEST_PUBLIC = 30;

const RADIUS: Record<string, [Poi['kind'], number]> = { city: ['city', 220], town: ['city', 150], village: ['village', 90], hamlet: ['village', 50], isolated_dwelling: ['village', 30] };
function placesOf(tiles: Tile[], origin: Point): Poi[] {
  const out: Poi[] = [];
  for (const p of pointsOf(tiles, origin, 'places')) {
    const [kind, radius] = RADIUS[p.detail] ?? [];
    if (kind) out.push({ kind, radius: radius!, x: origin.x + p.x, y: origin.y + p.y, level: 0, name: p.name.slice(0, 60) });
  }
  for (const p of pointsOf(tiles, origin, 'pois')) if (p.kind === 'communications_tower') out.push({ kind: 'mast', radius: 8, x: origin.x + p.x, y: origin.y + p.y, level: 0 });
  return out;
}

/** Grounds, plants and wrecks, tile by tile. */
function paint(land: Land, units: Uint16Array, origin: Point, seed: number): Pick<ZoneTerrain, 'ground' | 'objects' | 'biomes'> {
  const out = { ground: new Uint8Array(ZONE_AREA), objects: new Uint16Array(ZONE_AREA), biomes: new Uint8Array(ZONE_CHUNKS * ZONE_CHUNKS) };
  const noise = (cell: number, n: number) => noiseField(origin.x, origin.y, ZONE_TILES, cell, seed + n);
  const [broad, patch, fine] = [noise(64, 1), noise(16, 2), noise(8, 3)];
  const [shore, bank, basin] = [distances(land, (c) => c !== COVER.sea && c !== COVER.water), distances(land, (c) => c === COVER.sea), distances(land, (c) => c === COVER.water)];
  const row = origin.y / WORLD_TILES;
  // Distance to the nearer pole, and how cold it is: the snow thickens over some hundred zones.
  const north = Math.min(row, 1 - row);
  const cold = Math.min(Math.max((POLAR - north) / FROST, 0), 1);
  const hot = Math.min(Math.max((north - WARM) / FROST, 0), 1);
  // Every four tiles: the relief is smooth, and costs five octaves.
  const n = ZONE_TILES / 4 + 3;
  const heights = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) heights[y * n + x] = heightAt(origin.x + (x - 1) * 4, origin.y + (y - 1) * 4);
  const tally = Array.from({ length: ZONE_CHUNKS * ZONE_CHUNKS }, () => new Uint16Array(16));

  for (let y = 0; y < ZONE_TILES; y++) {
    for (let x = 0; x < ZONE_TILES; x++) {
      const i = y * ZONE_TILES + x;
      const w = (y + MARGIN) * SIDE + x + MARGIN;
      const mapped = land.cover[w]!;
      const way = land.way[w]!;
      const draw = hash(seed, origin.x + x, origin.y + y) / 2 ** 32;
      const pick = hash(seed, origin.x + x, origin.y + y, 7) / 2 ** 32;
      // The map keeps the basins of a harbour apart from the sea, along a straight line: the two waters mix there.
      const salt = (basin[w]! - bank[w]! + MARGIN + 1) / (2 * MARGIN + 2);
      const mixed = (mapped === COVER.sea || mapped === COVER.water) && basin[w]! <= MARGIN && bank[w]! <= MARGIN;
      const c = mixed ? (fine(x, y) * 0.5 + draw * 0.5 < salt ? COVER.sea : COVER.water) : mapped;
      const h = ((y >> 2) + 1) * n + (x >> 2) + 1;
      const [ex, ey] = [heights[h + 1]! - heights[h - 1]!, heights[h + n]! - heights[h - n]!];
      const steep = Math.sqrt(ex * ex + ey * ey) + (fine(x, y) - 0.5) * 0.9;
      const high = heights[h]! > HIGH + (patch(x, y) - 0.5) * 40;
      tally[(y >> 5) * ZONE_CHUNKS + (x >> 5)]![c === COVER.meadow && high ? 15 : c]!++;
      const put = (g: number, o = 0): void => {
        out.ground[i] = g;
        if (!units[i]) out.objects[i] = o;
      };

      if (way !== WAY.none && way !== WAY.stream && !(way === WAY.path && (units[i] || c === COVER.plaza))) {
        const water = c === COVER.sea || c === COVER.water;
        const worn = patch(x, y) * 0.6 + fine(x, y) * 0.4 + (draw - 0.5) * 0.3;
        if (water || way === WAY.bridge) put(way === WAY.railBridge || way === WAY.rail ? G.rails! : G.deck!);
        else if (way === WAY.railBridge || way === WAY.rail) put(worn > 0.72 ? G.grass! : centred(land, w) ? G.rails! : G.ballast!, draw < 0.01 ? O.nettle : 0);
        else if (way === WAY.path) put(worn > 0.76 ? G.grass! : G.track!);
        // Grass has taken the cracks of the streets back.
        else put(worn > 0.74 ? G.grass! : G.asphalt!, pick < 0.0035 ? O['car-wreck'] : pick > 0.997 ? O.nettle : 0);
        continue;
      }
      if (c === COVER.sea) {
        put(shore[w]! <= (fine(x, y) > 0.5 ? 3 : 2) ? G.surf! : G.sea!);
        continue;
      }
      if (c === COVER.water) {
        put(shore[w]! <= (fine(x, y) > 0.55 ? 2 : 1) ? G.shallows! : G.water!, shore[w] === 1 && draw < 0.06 ? O.reeds : 0);
        continue;
      }
      if (way === WAY.stream) {
        put(G.shallows!);
        continue;
      }
      const near = bank[w]!;
      const climate = broad(x, y) * 0.5 + patch(x, y) * 0.5;
      const polar = climate < cold;
      const warm = climate < hot;
      const built = c === COVER.town || c === COVER.works || c === COVER.plaza;
      if (near <= 3 && !built && c !== COVER.bare && c !== COVER.snow) {
        put(polar ? G.snow! : G.sand!, draw < 0.02 ? O.driftwood : draw > 0.985 ? O.shells : 0);
        continue;
      }
      if (polar && !built) {
        put(c === COVER.forest ? G.snow! : fine(x, y) > 0.8 ? G.ice! : G.snow!, c === COVER.forest && draw < 0.12 ? O.pine : draw > 0.997 ? O.boulder : 0);
        continue;
      }
      // Slopes bare the rock wherever nobody has built or ploughed.
      if (!built && c !== COVER.field && c !== COVER.park && c !== COVER.snow && c !== COVER.sand && steep > STEEP) {
        put(steep > STEEP * 1.25 ? G.rock! : G.scree!, draw < 0.05 ? O.boulder : draw > 0.985 ? O.pine : 0);
        continue;
      }
      switch (c) {
        case COVER.forest: {
          const thick = broad(x, y) * 0.6 + patch(x, y) * 0.4;
          if (thick < 0.3) put(G.grass!, draw < 0.03 ? UNDERGROWTH(pick) : draw > 0.985 ? WOOD(pick) : 0);
          else put(G.litter!, draw < 0.07 + thick * 0.2 ? (high || polar ? PINES : WOOD)(pick) : draw > 0.95 ? UNDERGROWTH(pick) : 0);
          break;
        }
        case COVER.field: {
          // Long parcels on a slanted grid of the world; the real edges of the fields cut them.
          const [u, v] = [(origin.x + x) * 0.9 + (origin.y + y) * 0.35, (origin.y + y) * 0.9 - (origin.x + x) * 0.35];
          const [pu, pv] = [Math.floor(u / 46), Math.floor(v / 88)];
          const use = hash(seed, pu, pv, 8) % 7;
          if (u - pu * 46 < 1.1 || v - pv * 88 < 1.1) put(G.meadow!, draw < 0.45 ? O.hedge : draw > 0.9 ? O.nettle : 0);
          else if (use < 2) put(G.meadow!, draw < 0.02 ? GRASSES(pick) : 0);
          else if (use < 5) put(Math.floor(u) % 3 === 0 ? G.dirt! : G.furrows!, draw < 0.01 ? O.nettle : 0);
          else put(G.stubble!, draw < 0.12 ? O['wild-wheat'] : 0);
          break;
        }
        case COVER.heath:
          put(fine(x, y) > 0.7 ? G.grass! : G.heath!, draw < 0.1 ? O.heather : draw > 0.985 ? (pick < 0.5 ? O.birch : O.bush) : 0);
          break;
        case COVER.marsh: {
          const pool = patch(x, y) * 0.7 + fine(x, y) * 0.3;
          if (pool > 0.58) put(G.shallows!, draw < 0.25 ? O.reeds : 0);
          else put(pool > 0.4 ? G.mud! : G.grass!, draw < 0.12 ? O.reeds : draw > 0.992 ? O['dead-tree'] : 0);
          break;
        }
        case COVER.sand:
          put(patch(x, y) > 0.6 ? G.dune! : G.sand!, draw < 0.008 ? O.driftwood : draw > 0.992 ? O['dry-scrub'] : 0);
          break;
        case COVER.bare:
          if (warm) put(patch(x, y) > 0.62 ? G.sand! : broad(x, y) > 0.75 ? G.rock! : G.dune!, draw < 0.012 ? O['dry-scrub'] : draw > 0.996 ? O.boulder : 0);
          else put(patch(x, y) > 0.6 ? G.scree! : fine(x, y) > 0.75 ? G.heath! : G.rock!, draw < 0.04 ? O.boulder : 0);
          break;
        case COVER.snow:
          put(fine(x, y) > 0.72 ? G.ice! : G.snow!, draw < 0.006 ? O.boulder : 0);
          break;
        case COVER.town:
          if (beside(land, w)) put(G.pavement!, pick < 0.012 ? O['lamp-post'] : pick > 0.99 ? O.nettle : 0);
          else {
            const g = patch(x, y);
            put(g > 0.72 ? G['rubble-floor']! : g > 0.6 ? G.dirt! : g < 0.35 ? G.meadow! : G.grass!, draw < 0.05 ? YARD(pick) : 0);
          }
          break;
        case COVER.works: {
          const g = patch(x, y) * 0.6 + broad(x, y) * 0.4;
          put(g > 0.55 ? G.concrete! : g > 0.35 ? G.gravel! : G.dirt!, draw < 0.035 ? WASTE(pick) : 0);
          break;
        }
        case COVER.park:
          put(patch(x, y) > 0.5 ? G.meadow! : G.grass!, draw < 0.035 ? WOOD(pick) : draw > 0.975 ? GRASSES(pick) : 0);
          break;
        case COVER.plaza:
          put(fine(x, y) * 0.7 + draw * 0.3 > 0.74 ? G.grass! : G.pavement!, pick < 0.004 ? O['lamp-post'] : pick > 0.995 ? O.rubble : 0);
          break;
        default:
          if (high) put(patch(x, y) > 0.8 ? G.scree! : patch(x, y) + (fine(x, y) - 0.5) * 0.4 < 0.5 ? G.heath! : G.grass!, draw < 0.012 ? O.boulder : draw > 0.985 ? (pick < 0.4 ? O.pine : O.heather) : 0);
          else put(broad(x, y) + (fine(x, y) - 0.5) * 0.3 < 0.5 ? G.meadow! : G.grass!, draw < 0.022 ? GRASSES(pick) : draw > 0.9985 ? O.boulder : 0);
      }
    }
  }
  tally.forEach((t, k) => (out.biomes[k] = biome(biomeOf(t, hot > 0.5, cold > 0.5))));
  return out;
}

const TILES = CHUNK_TILES * CHUNK_TILES;
/** `t[15]` counts the meadows above the plains. */
function biomeOf(t: Uint16Array, warm: boolean, polar: boolean): BiomeKey {
  const wet = t[COVER.sea]! + t[COVER.sand]!;
  const built = t[COVER.town]! + t[COVER.plaza]! + t[COVER.park]!;
  if (t[COVER.sea]! > 0 && built < TILES / 2) return 'coast';
  if (polar && built < TILES / 2) return 'snowfield';
  const scores: [BiomeKey, number][] = [
    ['town', built], ['industrial', t[COVER.works]!], ['forest', t[COVER.forest]!], ['farmland', t[COVER.field]!], ['heath', t[COVER.heath]!], ['wetland', t[COVER.marsh]! + t[COVER.water]! * 0.3],
    [warm ? 'desert' : 'upland', t[COVER.bare]! + (warm ? t[COVER.sand]! : 0)], ['coast', warm ? 0 : wet], ['snowfield', t[COVER.snow]!], ['upland', t[15]!], ['plain', t[COVER.meadow]! + 1],
  ];
  return scores.reduce((best, s) => (s[1] > best[1] ? s : best))[0];
}

/** Steps to the nearest tile that answers, 5 when further: the margin is known four tiles out. */
function distances(land: Land, is: (cover: number) => boolean): Uint8Array {
  const d = new Uint8Array(SIDE * SIDE).fill(MARGIN + 1);
  for (let i = 0; i < d.length; i++) if (is(land.cover[i]!)) d[i] = 0;
  const relax = (i: number, j: number): void => void (d[j]! + 1 < d[i]! && (d[i] = d[j]! + 1));
  for (let i = 0; i < d.length; i++) {
    if (i % SIDE) relax(i, i - 1);
    if (i >= SIDE) relax(i, i - SIDE);
  }
  for (let i = d.length - 1; i >= 0; i--) {
    if (i % SIDE < SIDE - 1) relax(i, i + 1);
    if (i < d.length - SIDE) relax(i, i + SIDE);
  }
  return d;
}
/** Next to a street: where its pavement was. */
const beside = ({ way }: Land, w: number): boolean => [1, -1, SIDE, -SIDE, 1 + SIDE, 1 - SIDE, SIDE - 1, -SIDE - 1].some((d) => way[w + d] === WAY.street || way[w + d] === WAY.bridge);
/** The rails are in the middle of their ballast. */
const centred = ({ way }: Land, w: number): boolean => {
  const rail = (d: number): boolean => way[w + d] === WAY.rail || way[w + d] === WAY.railBridge;
  return (rail(1) && rail(-1)) || (rail(SIDE) && rail(-SIDE));
};

/**
 * Where there is no detailed map: streets and houses where a town is known to be, one hamlet out of a few zones elsewhere,
 * and a lane that goes on in the next zone.
 */
function inventTowns(land: Land, zone: number, seed: number): { houses: Point[][][]; pois: Poi[] } {
  const origin = zoneOrigin(zone);
  const { x: column, y: line } = zoneOf(zone);
  const r = rng(seed, zone, 31);
  const houses: Point[][][] = [];
  const pois: Poi[] = [];
  const at = (x: number, y: number): number => (Math.floor(y) + MARGIN) * SIDE + Math.floor(x) + MARGIN;
  const grid = { data: land.way, width: SIDE, x0: 0, y0: 0, x1: SIDE, y1: SIDE };
  const shifted = (p: Point): Point => ({ x: p.x + MARGIN, y: p.y + MARGIN });
  // Each only on its own ground: no street in a field, no lane on the sea.
  const road = (points: Point[], width: number, value: number, on: (cover: number) => boolean): void => stroke(grid, points.map(shifted), width, value, (old, i) => value > old && on(land.cover[i]!));
  const firm = (c: number): boolean => c !== COVER.sea && c !== COVER.water;
  const town = (c: number): boolean => c === COVER.town;
  const dryLand = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < ZONE_TILES && y < ZONE_TILES && ![COVER.sea, COVER.water, COVER.marsh].includes(land.cover[at(x, y)] as 1);

  const centre = { x: r.int(150, 360), y: r.int(150, 360) };
  const hamlet = r.chance(0.45) && dryLand(centre.x, centre.y) && ![COVER.town, COVER.snow, COVER.bare].includes(land.cover[at(centre.x, centre.y)] as 11);
  const radius = r.int(26, 46);
  // The lane crosses each border where the next zone expects it.
  const gate = (a: number, b: number, n: number): number => 60 + (hash(seed, a, b, n) % 392);
  const bend = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2 + r.int(-40, 40), y: (a.y + b.y) / 2 + r.int(-40, 40) });
  const [west, east] = [{ x: -MARGIN, y: gate(column, line, 41) }, { x: ZONE_TILES + MARGIN, y: gate((column + 1) % 2 ** 14, line, 41) }];
  const [north, south] = [{ x: gate(column, line, 42), y: -MARGIN }, { x: gate(column, line + 1, 42), y: ZONE_TILES + MARGIN }];
  for (const [a, b] of [[west, east], [north, south]] as const) road([a, bend(a, centre), centre, bend(centre, b), b], 1.6, WAY.path, firm);
  if (hamlet) {
    const edge = noiseField(origin.x, origin.y, ZONE_TILES, 16, seed + 15);
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
      const reach = radius * (0.75 + edge(centre.x + x, centre.y + y) * 0.5);
      if (x * x + y * y < reach * reach && dryLand(centre.x + x, centre.y + y)) land.cover[at(centre.x + x, centre.y + y)] = COVER.town;
    }
    pois.push({ kind: 'village', x: origin.x + centre.x, y: origin.y + centre.y, level: 0, radius });
  }
  // Blocks on a grid of the world, so that the streets of a town go on across a border.
  const BLOCK = 32;
  let towns = 0;
  for (let by = 0; by < ZONE_TILES; by += BLOCK) {
    for (let bx = 0; bx < ZONE_TILES; bx += BLOCK) {
      const inTown = [[4, 4], [28, 4], [4, 28], [28, 28], [16, 16]].filter(([dx, dy]) => land.cover[at(bx + dx!, by + dy!)] === COVER.town).length;
      if (inTown < 3) continue;
      towns++;
      const closed = hash(seed, zone, bx, by, 1) % 12;
      if (closed > 1) road([{ x: bx + 1, y: by }, { x: bx + 1, y: by + BLOCK }], 2.6, WAY.street, town);
      if (closed !== 1 && closed !== 2) road([{ x: bx, y: by + 1 }, { x: bx + BLOCK, y: by + 1 }], 2.6, WAY.street, town);
      if (hash(seed, zone, bx, by) % 8 === 0) continue;
      for (const [hx, hy] of [[5, 5], [19, 5], [5, 19], [19, 19]] as const) {
        const [w, h] = [r.int(5, 10), r.int(5, 10)];
        const [x, y] = [bx + hx + r.int(0, 10 - w), by + hy + r.int(0, 10 - h)];
        if (r.chance(0.25) || ![[x, y], [x + w, y], [x, y + h], [x + w, y + h]].every(([cx, cy]) => dryLand(cx!, cy!) && land.cover[at(cx!, cy!)] === COVER.town)) continue;
        houses.push([[{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]]);
      }
    }
  }
  if (towns > 40) pois.push({ kind: 'city', x: origin.x + 256, y: origin.y + 256, level: 0, radius: 220 });
  return { houses, pois };
}
