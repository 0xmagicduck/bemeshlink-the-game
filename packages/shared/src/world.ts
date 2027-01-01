import { type Pos, CHUNK_TILES, MIN_LEVEL, WORLD_TILES, WORLD_ZONES, ZONE_CHUNKS, ZONE_TILES, zoneOf } from './coords.ts';

/** Place of interest found by the generator, for the lots that populate the world. */
export type Poi = { kind: 'village' | 'city' | 'ruin' | 'cave' | 'dungeon' | 'camp' | 'mast' | 'boss'; x: number; y: number; level: number; radius: number; name?: string };

/** What a generator returns for one level of a zone: the same bytes for the same place, always. Row by row, from the north west. */
export type ZoneTerrain = {
  ground: Uint8Array;
  objects: Uint16Array;
  /** One biome per chunk. */
  biomes: Uint8Array;
  pois: Poi[];
};
/**
 * Region of a zone: a cell of 16 x 16 zones, about 25 km in Belgium. Key of the `region` replica, and the grain at which the
 * director thinks.
 */
export const REGION_ZONES = 16;
export const regionOf = (zone: number): number => {
  const { x, y } = zoneOf(zone);
  return Math.floor(y / REGION_ZONES) * (WORLD_ZONES / REGION_ZONES) + Math.floor(x / REGION_ZONES);
};

export const ZONE_AREA = ZONE_TILES * ZONE_TILES;
export const emptyTerrain = (): ZoneTerrain => ({ ground: new Uint8Array(ZONE_AREA), objects: new Uint16Array(ZONE_AREA), biomes: new Uint8Array(ZONE_CHUNKS * ZONE_CHUNKS), pois: [] });

/** A player's change: `ground` or `object` replaces the generated value. */
export type TileChange = { x: number; y: number; level: number; ground?: number; object?: number };

/** Packs a tile in a safe integer, for Map keys and the database. */
export const tileKey = (x: number, y: number, level: number): number => ((level - MIN_LEVEL) * WORLD_TILES + y) * WORLD_TILES + x;
export const tileOf = (key: number): Pos => {
  const row = Math.floor(key / WORLD_TILES);
  return { x: key % WORLD_TILES, y: row % WORLD_TILES, level: Math.floor(row / WORLD_TILES) + MIN_LEVEL };
};
/** Index of a tile inside its zone or its chunk. */
export const indexInZone = (x: number, y: number): number => (y % ZONE_TILES) * ZONE_TILES + (x % ZONE_TILES);
export const indexInChunk = (x: number, y: number): number => (y % CHUNK_TILES) * CHUNK_TILES + (x % CHUNK_TILES);

/** Tiles covered by a structure, from its top left tile. An odd rotation swaps width and height. */
export function footprint(x: number, y: number, size: { w: number; h: number }, rot: number): { x: number; y: number }[] {
  const [w, h] = rot % 2 ? [size.h, size.w] : [size.w, size.h];
  const out: { x: number; y: number }[] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: (Math.floor(x) + dx) % WORLD_TILES, y: Math.floor(y) + dy });
  return out;
}
