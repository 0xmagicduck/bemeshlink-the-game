import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { ZONE_TILES, zoneOf } from '@bml/shared';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, read, readSync, fstatSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Point } from './raster.ts';

/** Vector tiles of the ground. A zone is exactly four of them: at zoom 14, buildings are already merged into blocks. */
export const DETAIL_ZOOM = 15;
/** Zooms that carry the land cover of satellites, the only thing known everywhere. */
const COVER_ZOOM = 7;
const KEPT = 24;

export const MAP_FILES = (env: NodeJS.ProcessEnv): string[] => [env.BML_MAP_FILE || join(import.meta.dirname, '../../../../../data/belgium.pmtiles'), join(import.meta.dirname, 'map.pmtiles')];

/** What tells one map from another, and one seed: the sizes and the headers, which hold the place of everything. */
export function mapPrint(files: string[], seed: number): string {
  const digest = createHash('sha256').update(String(seed));
  for (const path of files) {
    // One that cannot be read counts as absent: WorldMap.open says so and goes on without it.
    try {
      const fd = openSync(path, 'r');
      try {
        const header = Buffer.alloc(HEADER);
        readSync(fd, header, 0, HEADER, 0);
        digest.update(String(fstatSync(fd).size)).update(header);
      } finally {
        closeSync(fd);
      }
    } catch {
      continue;
    }
  }
  return digest.digest('hex').slice(0, 16);
}
const HEADER = 127;

const readAt = promisify(read);
function openFile(path: string): PMTiles {
  const fd = openSync(path, 'r');
  return new PMTiles({
    getKey: () => path,
    async getBytes(offset, length) {
      const data = new Uint8Array(length);
      const { bytesRead } = await readAt(fd, data, 0, length, offset);
      // The header asks for more than a small file holds.
      return { data: data.buffer.slice(0, bytesRead) };
    },
  });
}

export type Feature = { layer: string; kind: string; detail: string; name: string; /** Names in the two languages of the game, or the local one */ fr: string; en: string; /** Places: the more people, the higher */ rank: number; tunnel: boolean; bridge: boolean; type: 1 | 2 | 3; /** In the square of the tile, 0..1 outside of its margins */ rings(): Point[][] };
export type Tile = { z: number; x: number; y: number; features: Feature[] };

/** The map files there are, in order. One that is missing or broken is as if there was none: the generator invents. */
export class WorldMap {
  #files: PMTiles[] = [];
  #tiles = new Map<string, Promise<Tile | undefined>>();
  #warn: (message: string, fields: Record<string, unknown>) => void;
  #warned = new Set<string>();
  constructor(warn: (message: string, fields: Record<string, unknown>) => void = () => undefined) {
    this.#warn = warn;
  }
  static async open(paths: string[], warn?: (message: string, fields: Record<string, unknown>) => void): Promise<WorldMap> {
    const map = new WorldMap(warn);
    for (const path of paths) {
      if (!existsSync(path)) continue;
      try {
        const file = openFile(path);
        await file.getHeader();
        map.#files.push(file);
      } catch (e) {
        map.#problem(path, e);
      }
    }
    return map;
  }
  get files(): number {
    return this.#files.length;
  }
  /** Once for each file: a broken one would fill the log. */
  #problem(path: string, e: unknown): void {
    if (this.#warned.has(path)) return;
    this.#warned.add(path);
    this.#warn('map file unreadable, the terrain is invented', { path, error: (e as Error).message });
  }

  tile(z: number, x: number, y: number): Promise<Tile | undefined> {
    const side = 2 ** z;
    if (y < 0 || y >= side) return Promise.resolve(undefined);
    const column = ((x % side) + side) % side;
    const key = `${z}/${column}/${y}`;
    const tile = this.#tiles.get(key) ?? this.#load(z, column, y);
    this.#tiles.delete(key);
    this.#tiles.set(key, tile);
    if (this.#tiles.size > KEPT) this.#tiles.delete(this.#tiles.keys().next().value!);
    return tile;
  }
  async #load(z: number, x: number, y: number): Promise<Tile | undefined> {
    for (const file of this.#files) {
      try {
        const got = await file.getZxy(z, x, y);
        if (got) return { z, x, y, features: features(new Uint8Array(got.data)) };
      } catch (e) {
        this.#problem(file.source.getKey(), e);
      }
    }
    return undefined;
  }
  /** The four detailed tiles of a zone, or nothing: three quarters of a street are not worth a cliff. */
  async zone(zone: number): Promise<Tile[] | undefined> {
    const { x, y } = zoneOf(zone);
    const tiles = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => this.tile(DETAIL_ZOOM, x * 2 + dx!, y * 2 + dy!)));
    return tiles.every((t) => t !== undefined) ? tiles : undefined;
  }
  /** The nearest tile above that tells the land cover. */
  cover(zone: number): Promise<Tile | undefined> {
    const { x, y } = zoneOf(zone);
    return this.above(COVER_ZOOM, Math.floor(x / 2 ** (14 - COVER_ZOOM)), Math.floor(y / 2 ** (14 - COVER_ZOOM)));
  }
  async above(z: number, x: number, y: number): Promise<Tile | undefined> {
    for (let up = 0; up <= z; up++) {
      const tile = await this.tile(z - up, Math.floor(x / 2 ** up), Math.floor(y / 2 ** up));
      if (tile) return tile;
    }
    return undefined;
  }
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
function features(bytes: Uint8Array): Feature[] {
  const out: Feature[] = [];
  for (const [layer, l] of Object.entries(new VectorTile(new PbfReader(bytes)).layers)) {
    for (let i = 0; i < l.length; i++) {
      const f: VectorTileFeature = l.feature(i);
      const { kind, kind_detail, name, 'name:fr': fr = name, 'name:en': en = name, population_rank, is_tunnel, is_bridge } = f.properties;
      if (kind === 'building_part' || f.type === 0) continue;
      out.push({ layer, kind: text(kind), detail: text(kind_detail), name: text(name), fr: text(fr), en: text(en), rank: Number(population_rank ?? 0), tunnel: !!is_tunnel, bridge: !!is_bridge, type: f.type, rings: () => f.loadGeometry().map((ring) => ring.map((p) => ({ x: p.x / l.extent, y: p.y / l.extent }))) });
    }
  }
  return out;
}

/** Side of a tile of this zoom, in tiles of the game. */
export const tileSide = (z: number): number => ZONE_TILES * 2 ** (14 - z);
