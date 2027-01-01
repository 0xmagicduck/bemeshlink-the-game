/** World grid: 1 tile = 1 Web Mercator cell at zoom 23. X wraps at the antimeridian, Y stops at the poles. */
export const TILE_ZOOM = 23;
export const CHUNK_ZOOM = 18;
export const ZONE_ZOOM = 14;
export const WORLD_TILES = 2 ** TILE_ZOOM;
export const CHUNK_TILES = 2 ** (TILE_ZOOM - CHUNK_ZOOM);
export const ZONE_TILES = 2 ** (TILE_ZOOM - ZONE_ZOOM);
export const ZONE_CHUNKS = ZONE_TILES / CHUNK_TILES;
export const WORLD_CHUNKS = WORLD_TILES / CHUNK_TILES;
export const WORLD_ZONES = WORLD_TILES / ZONE_TILES;

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const MAX_LAT = 85.0511287798066;

/** A point of the map, seen from above. Distances, zones, borders and ownership only know this. */
export type Vec = { x: number; y: number };
/**
 * A place in the world: level 0 is the ground, -1 to -15 is underground, 1 to 7 are upper floors. Caves, mines, cellars
 * and floors are all levels of the same map. Two things on different levels never see, touch or hear each other.
 * Compare levels before measuring a distance, or use `reaches`.
 */
export type Pos = Vec & { level: number };
export const MIN_LEVEL = -15;
export const MAX_LEVEL = 7;
export const isLevel = (level: number): boolean => Number.isInteger(level) && level >= MIN_LEVEL && level <= MAX_LEVEL;
export type LonLat = { lon: number; lat: number };

export const wrapX = (x: number): number => (x >= 0 && x < WORLD_TILES ? x : ((x % WORLD_TILES) + WORLD_TILES) % WORLD_TILES);
export const clampY = (y: number): number => Math.min(Math.max(y, 0), WORLD_TILES - 1 / 256);

/** Shortest signed X offset from a to b, across the antimeridian if that is closer. */
export function deltaX(a: number, b: number): number {
  // Almost always, and without a division: this runs for every pair of tiles in view.
  if (Math.abs(b - a) < WORLD_TILES / 2) return b - a;
  const d = wrapX(b - a);
  return d > WORLD_TILES / 2 ? d - WORLD_TILES : d;
}

export const distance = (a: Vec, b: Vec): number => Math.hypot(deltaX(a.x, b.x), b.y - a.y);
/** Same level, and within so many tiles. */
export const reaches = (a: Pos, b: Pos, tiles: number): boolean => a.level === b.level && distance(a, b) <= tiles;

export function lonLatToTile({ lon, lat }: LonLat): Vec {
  const phi = (Math.min(Math.max(lat, -MAX_LAT), MAX_LAT) * Math.PI) / 180;
  return {
    x: wrapX(((lon + 180) / 360) * WORLD_TILES),
    y: clampY(((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * WORLD_TILES),
  };
}

export function tileToLonLat({ x, y }: Vec): LonLat {
  return {
    lon: (wrapX(x) / WORLD_TILES) * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD_TILES))) * 180) / Math.PI,
  };
}

/** Ground size of a tile. For radio only: movement and combat are measured in tiles. */
export function metresPerTile(y: number): number {
  return EARTH_CIRCUMFERENCE_M / WORLD_TILES / Math.cosh(Math.PI * (1 - (2 * y) / WORLD_TILES));
}

/**
 * Ids pack their parts in one safe integer: usable as a Map key and as a PostgreSQL bigint. A chunk belongs to one
 * level; a zone owns all its levels.
 */
const pack = (cx: number, cy: number, perAxis: number): number => cy * perAxis + cx;
const LEVEL_CHUNKS = WORLD_CHUNKS * WORLD_CHUNKS;
export const chunkIdAt = (x: number, y: number, level: number): number => (level - MIN_LEVEL) * LEVEL_CHUNKS + pack(Math.floor(wrapX(x) / CHUNK_TILES), Math.floor(clampY(y) / CHUNK_TILES), WORLD_CHUNKS);
export const zoneIdAt = (x: number, y: number): number => pack(Math.floor(wrapX(x) / ZONE_TILES), Math.floor(clampY(y) / ZONE_TILES), WORLD_ZONES);
export const chunkOf = (id: number): Pos => ({ x: id % WORLD_CHUNKS, y: Math.floor(id / WORLD_CHUNKS) % WORLD_CHUNKS, level: Math.floor(id / LEVEL_CHUNKS) + MIN_LEVEL });
export const zoneOf = (id: number): Vec => ({ x: id % WORLD_ZONES, y: Math.floor(id / WORLD_ZONES) });
export const chunkOrigin = (id: number): Pos => {
  const { x, y, level } = chunkOf(id);
  return { x: x * CHUNK_TILES, y: y * CHUNK_TILES, level };
};
export const zoneOrigin = (id: number): Vec => ({ x: zoneOf(id).x * ZONE_TILES, y: zoneOf(id).y * ZONE_TILES });

/**
 * Privacy: replaces a real position by a uniform random point of its zoom 14 cell.
 * Runs in the browser, before anything is sent. The result reveals the cell and nothing more.
 */
export function blurPosition(real: LonLat, random: () => number): Vec {
  const { x, y } = lonLatToTile(real);
  const origin = zoneOrigin(zoneIdAt(x, y));
  return { x: origin.x + Math.floor(random() * ZONE_TILES), y: origin.y + Math.floor(random() * ZONE_TILES) };
}
