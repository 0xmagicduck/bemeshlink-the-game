import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader, PbfWriter } from 'pbf';
import { zxyToTileId } from 'pmtiles';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

/** What the generator reads in a tile. Everything else (addresses, names of shops, heights) stays out of the repository. */
const KEPT_POIS = new Set(['place_of_worship', 'station', 'school', 'hospital', 'townhall', 'fire_station', 'police', 'library', 'castle', 'tower', 'communications_tower']);
const KEPT_PLACES = new Set(['locality']);
const WORLD_LAYERS = new Set(['water', 'earth', 'landcover']);
/** Between the world and the ground: what an overview shows. */
const OVERVIEW: Record<string, ReadonlySet<unknown>> = {
  water: new Set(['ocean', 'lake', 'water', 'river', 'canal']),
  landuse: new Set(['residential', 'forest', 'wood', 'industrial', 'farmland', 'wetland', 'beach', 'glacier']),
  roads: new Set(['highway', 'major_road']),
};
const LAYERS = new Set(['water', 'landuse', 'buildings', 'roads', 'pois', 'places']);

/** Smaller copy of a vector tile: the layers of the game only, on a coarser grid (`extent`), without useless points or attributes. */
export function slim(tile: Uint8Array, zoom: number, extent: number): Uint8Array {
  const out = new PbfWriter();
  for (const [name, layer] of Object.entries(new VectorTile(new PbfReader(tile)).layers)) {
    if (!(zoom < 8 ? WORLD_LAYERS : LAYERS).has(name)) continue;
    const keys: string[] = [];
    const values: (string | boolean)[] = [];
    const index = <T>(list: T[], v: T): number => (list.includes(v) ? list.indexOf(v) : list.push(v) - 1);
    const features: { type: number; tags: number[]; geometry: number[] }[] = [];
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const p = f.properties;
      if (f.type === 1 ? !(name === 'pois' && KEPT_POIS.has(String(p.kind))) && !(name === 'places' && KEPT_PLACES.has(String(p.kind))) : name === 'pois' || name === 'places') continue;
      if (zoom >= 8 && zoom < 14 && !OVERVIEW[name]?.has(p.kind)) continue;
      // Parts of a building stand on its own footprint.
      if (p.kind === 'building_part') continue;
      const geometry = lines(f.loadGeometry(), f.type, extent / layer.extent);
      if (!geometry.length) continue;
      const tags: number[] = [];
      const wanted: Record<string, unknown> = {
        ...(name !== 'buildings' && { kind: p.kind }),
        ...(name === 'roads' && { kind_detail: p.kind_detail, is_tunnel: p.is_tunnel || undefined, is_bridge: p.is_bridge || undefined }),
        ...(name === 'places' && { kind_detail: p.kind_detail, name: p.name }),
      };
      for (const [k, v] of Object.entries(wanted)) if (v !== undefined) tags.push(index(keys, k), index(values, v as string | boolean));
      features.push({ type: f.type, tags, geometry });
    }
    if (!features.length) continue;
    out.writeMessage(3, (_, pbf) => {
      pbf.writeVarintField(15, 2);
      pbf.writeStringField(1, name);
      for (const f of features) {
        pbf.writeMessage(2, (__, sub) => {
          sub.writePackedVarint(2, f.tags);
          sub.writeVarintField(3, f.type);
          sub.writePackedVarint(4, f.geometry);
        }, 0);
      }
      for (const k of keys) pbf.writeStringField(3, k);
      for (const v of values) pbf.writeMessage(4, (__, sub) => (typeof v === 'boolean' ? sub.writeBooleanField(7, v) : sub.writeStringField(1, v)), 0);
      pbf.writeVarintField(5, extent);
    }, 0);
  }
  return out.finish();
}

const zigzag = (n: number): number => (n << 1) ^ (n >> 31);
/** Geometry commands of the vector tile format, points that add nothing left out. */
function lines(rings: { x: number; y: number }[][], type: number, scale: number): number[] {
  const out: number[] = [];
  let [px, py] = [0, 0];
  for (const ring of rings) {
    const pts: [number, number][] = [];
    for (const { x, y } of ring) {
      const [nx, ny] = [Math.round(x * scale), Math.round(y * scale)];
      const [a, b] = [pts.at(-2), pts.at(-1)];
      if (b && b[0] === nx && b[1] === ny) continue;
      if (a && b && (b[0] - a[0]) * (ny - b[1]) === (b[1] - a[1]) * (nx - b[0]) && (b[0] - a[0]) * (nx - b[0]) + (b[1] - a[1]) * (ny - b[1]) >= 0) pts.pop();
      pts.push([nx, ny]);
    }
    // The format closes a ring by itself.
    if (type === 3 && pts.length > 1 && pts[0]![0] === pts.at(-1)![0] && pts[0]![1] === pts.at(-1)![1]) pts.pop();
    if (pts.length < type) continue;
    pts.forEach(([x, y], i) => {
      if (i === 0) out.push((1 << 3) | 1);
      else if (i === 1) out.push(((pts.length - 1) << 3) | 2);
      out.push(zigzag(x - px), zigzag(y - py));
      [px, py] = [x, y];
    });
    if (type === 3) out.push((1 << 3) | 7);
  }
  return out;
}

const varint = (out: number[], n: number): void => {
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128);
  out.push(n);
};

/** Writes a PMTiles v3 archive: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md. Equal tiles are kept once. */
export function archive(tiles: { z: number; x: number; y: number; data: Uint8Array }[], metadata: object): Uint8Array {
  const entries: { id: number; offset: number; length: number; run: number }[] = [];
  const known = new Map<string, { offset: number; length: number }>();
  const blobs: Uint8Array[] = [];
  let size = 0;
  for (const { id, data } of tiles.map((t) => ({ id: zxyToTileId(t.z, t.x, t.y), data: t.data })).toSorted((a, b) => a.id - b.id)) {
    const digest = createHash('sha256').update(data).digest('base64');
    let at = known.get(digest);
    if (!at) {
      const blob = gzipSync(data, { level: 9 });
      known.set(digest, (at = { offset: size, length: blob.length }));
      blobs.push(blob);
      size += blob.length;
    }
    const last = entries.at(-1);
    if (last && last.offset === at.offset && last.id + last.run === id) last.run++;
    else entries.push({ id, ...at, run: 1 });
  }
  const directory = (list: typeof entries): Uint8Array => {
    const out: number[] = [];
    varint(out, list.length);
    list.forEach((e, i) => varint(out, e.id - (list[i - 1]?.id ?? 0)));
    for (const e of list) varint(out, e.run);
    for (const e of list) varint(out, e.length);
    list.forEach((e, i) => varint(out, i > 0 && e.offset === list[i - 1]!.offset + list[i - 1]!.length ? 0 : e.offset + 1));
    return gzipSync(Uint8Array.from(out), { level: 9 });
  };
  // The root directory has to fit in the first 16 KB: the rest goes in leaves.
  const LEAF = 2048;
  const leaves: Uint8Array[] = [];
  const root: typeof entries = [];
  let leafSize = 0;
  for (let i = 0; i < entries.length; i += LEAF) {
    const leaf = directory(entries.slice(i, i + LEAF));
    root.push({ id: entries[i]!.id, offset: leafSize, length: leaf.length, run: 0 });
    leaves.push(leaf);
    leafSize += leaf.length;
  }
  const rootBytes = directory(root);
  const meta = gzipSync(JSON.stringify(metadata));
  const header = new DataView(new ArrayBuffer(127));
  'PMTiles'.split('').forEach((c, i) => header.setUint8(i, c.charCodeAt(0)));
  header.setUint8(7, 3);
  let at = 127;
  const metaAt = at + rootBytes.length;
  const leafAt = metaAt + meta.length;
  [at, rootBytes.length, metaAt, meta.length, leafAt, leafSize, leafAt + leafSize, size, tiles.length, entries.length, blobs.length].forEach((v, i) => header.setBigUint64(8 + i * 8, BigInt(v), true));
  // Clustered, gzip inside and outside, vector tiles, zooms, the whole world.
  [1, 2, 2, 1, Math.min(...tiles.map((t) => t.z)), Math.max(...tiles.map((t) => t.z))].forEach((v, i) => header.setUint8(96 + i, v));
  [-1_800_000_000, -850_000_000, 1_800_000_000, 850_000_000].forEach((v, i) => header.setInt32(102 + i * 4, v, true));
  return Buffer.concat([new Uint8Array(header.buffer), rootBytes, meta, ...leaves, ...blobs]);
}
