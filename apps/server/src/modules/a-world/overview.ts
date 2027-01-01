import { content } from '@bml/content';
import { crc32, deflateSync } from 'node:zlib';
import { COVER, areasOf } from './cover.ts';
import { DETAIL_ZOOM, type Tile, type WorldMap } from './map.ts';
import { type Grid, type Point, fill, stroke } from './raster.ts';

/** Deepest zoom of the overview: one zone. Closer, the ground itself is the map. */
export const MAX_ZOOM = 14;
/** Twice the 256 pixels of a web map, for dense screens. */
const PIXELS = 512;

const ROAD = 20;
const RAIL = 21;
const HOUSE = 22;
const color = (ground: string): number => content.grounds.need(ground).color;
/** By cover, then what is drawn over it. */
const PALETTE = new Uint8Array(3 * 32);
for (const [index, c] of [
  [COVER.none, color('meadow')], [COVER.sea, color('sea')], [COVER.water, color('water')], [COVER.meadow, color('meadow')], [COVER.forest, color('litter')], [COVER.field, color('meadow')], [COVER.heath, color('heath')],
  [COVER.marsh, 0x2c5650], [COVER.sand, color('sand')], [COVER.bare, color('rock')], [COVER.snow, color('snow')], [COVER.town, 0x68736c], [COVER.works, 0x55625d], [COVER.park, color('grass')], [COVER.plaza, color('pavement')],
  [ROAD, 0xb9c2b0], [RAIL, 0x23393f], [HOUSE, 0x3d4441],
] as const) PALETTE.set([c >> 16, (c >> 8) & 255, c & 255], index * 3);

/** Share of a tile over which it gives way to a coarser one, where the finer map ends. */
const FADE = 0.45;
/** Ordered dither, 4 by 4. */
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Tile of the map files that the overview shows there. Zoom 9 takes that of 8: the versioned extract has more ground at 8. */
const sheet = (map: WorldMap, z: number, x: number, y: number): Promise<Tile | undefined> => (z === 9 ? map.above(8, x >> 1, y >> 1) : map.above(z, x, y));

/**
 * One tile of the overview map, as a PNG. Only the map files speak: nothing of the players, of what they built or of what the
 * ground hides can be in it, and it is the same for everybody.
 */
export async function drawOverview(map: WorldMap, z: number, x: number, y: number): Promise<Uint8Array> {
  const grid: Grid = { data: new Uint8Array(PIXELS * PIXELS).fill(COVER.meadow), width: PIXELS, x0: 0, y0: 0, x1: PIXELS, y1: PIXELS };
  const far = await sheet(map, z, x, y);
  if (far) await lay(map, grid, far, z, x, y);
  // The versioned extract has nothing between the country and the street.
  if (far?.z !== z && z >= MAX_ZOOM - 1) {
    const n = 2 ** (DETAIL_ZOOM - z);
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) {
      const near = await map.tile(DETAIL_ZOOM, x * n + dx, y * n + dy);
      if (near) await lay(map, grid, near, z, x, y, false);
    }
  }
  return png(grid.data as Uint8Array);
}

export type PlaceName = { fr: string; en: string; kind: 'country' | 'water' | 'city' | 'town' | 'village'; rank: number; /** In the tile, 0..1 */ x: number; y: number };
/** Names to write on one tile of the overview: countries, seas, towns. Those of the map files, like the picture. */
export async function namesOf(map: WorldMap, z: number, x: number, y: number): Promise<PlaceName[]> {
  const tile = await sheet(map, z, x, y);
  const out: PlaceName[] = [];
  for (const f of tile?.features ?? []) {
    const kind = f.type !== 1 || !f.fr ? undefined : f.layer === 'water' ? 'water' : f.layer !== 'places' ? undefined : f.kind === 'country' ? 'country' : f.kind === 'locality' ? (['city', 'town', 'village'] as const).find((k) => k === f.detail) : undefined;
    const p = f.rings()[0]?.[0];
    if (!kind || !p || p.x < 0 || p.y < 0 || p.x >= 1 || p.y >= 1) continue;
    const scale = 2 ** (z - tile!.z);
    const [px, py] = [(tile!.x + p.x) * scale - x, (tile!.y + p.y) * scale - y];
    if (px >= 0 && py >= 0 && px < 1 && py < 1) out.push({ fr: f.fr, en: f.en, kind, rank: f.rank, x: px, y: py });
  }
  return out;
}

/** Draws a tile. Where the map has no other of that zoom beside it, its edge dissolves in what the coarser one shows. */
async function lay(map: WorldMap, grid: Grid, tile: Tile, z: number, x: number, y: number, under = true): Promise<void> {
  const holes: [dx: number, dy: number][] = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) if (tile.y + dy >= 0 && tile.y + dy < 2 ** tile.z && !(await map.tile(tile.z, tile.x + dx, tile.y + dy))) holes.push([dx, dy]);
  if (!holes.length) return draw(grid, tile, z, x, y);
  const coarse = under && tile.z ? await map.above(tile.z - 1, tile.x >> 1, tile.y >> 1) : undefined;
  if (coarse) await lay(map, grid, coarse, z, x, y);
  const fine: Grid = { ...grid, data: grid.data.slice() };
  draw(fine, tile, z, x, y, under);
  const scale = PIXELS * 2 ** (z - tile.z);
  for (let py = 0; py < PIXELS; py++) for (let px = 0; px < PIXELS; px++) {
    const i = py * PIXELS + px;
    if (fine.data[i] === grid.data[i]) continue;
    const [u, v] = [(px + x * PIXELS) / scale - tile.x, (py + y * PIXELS) / scale - tile.y];
    const edge = Math.min(...holes.map(([dx, dy]) => Math.max(dx < 0 ? u : dx > 0 ? 1 - u : 0, dy < 0 ? v : dy > 0 ? 1 - v : 0)));
    if (edge / FADE > (DITHER[(py & 3) * 4 + (px & 3)]! + 0.5) / 16) grid.data[i] = fine.data[i]!;
  }
}

function draw(grid: Grid, tile: Tile, z: number, x: number, y: number, alone = false): void {
  const scale = PIXELS * 2 ** (z - tile.z);
  const [ox, oy] = [tile.x * scale - x * PIXELS, tile.y * scale - y * PIXELS];
  const place = (rings: Point[][]): Point[][] => rings.map((r) => r.map((p) => ({ x: p.x * scale + ox, y: p.y * scale + oy })));
  const window: Grid = { ...grid, x0: Math.max(ox, 0), y0: Math.max(oy, 0), x1: Math.min(ox + scale, PIXELS), y1: Math.min(oy + scale, PIXELS) };
  const g: Grid = { ...window, data: grid.data.subarray(window.y0 * PIXELS + window.x0) };
  // What the country has in common is not in the tiles between the world and the ground: open land.
  if (alone) fill(g, [[{ x: ox, y: oy }, { x: ox + scale, y: oy }, { x: ox + scale, y: oy + scale }, { x: ox, y: oy + scale }]], COVER.meadow);
  for (const { rings, value } of areasOf(tile)) fill(g, place(rings), value);
  if (z >= 13) for (const f of tile.features) if (f.layer === 'buildings' && f.type === 3) fill(g, place(f.rings()), HOUSE);
  if (z < 8) return;
  const width = z >= 13 ? 1.6 : 1.1;
  for (const f of tile.features) {
    if (f.layer !== 'roads' || f.type !== 2 || f.tunnel) continue;
    const strong = f.kind === 'highway' ? 1.8 : f.kind === 'major_road' ? 1.2 : f.kind === 'minor_road' && z >= 12 ? 0.8 : f.kind === 'rail' && z >= 11 ? 0.8 : 0;
    if (strong) for (const line of place(f.rings())) stroke(g, line, Math.max(width * strong, 1.1), f.kind === 'rail' ? RAIL : ROAD);
  }
}

function png(pixels: Uint8Array): Uint8Array {
  const chunk = (type: string, data: Uint8Array): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(PIXELS, 0);
  header.writeUInt32BE(PIXELS, 4);
  // 8 bits, palette.
  header.set([8, 3], 8);
  const rows = Buffer.alloc((PIXELS + 1) * PIXELS);
  for (let y = 0; y < PIXELS; y++) rows.set(pixels.subarray(y * PIXELS, (y + 1) * PIXELS), y * (PIXELS + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('PLTE', PALETTE), chunk('IDAT', deflateSync(rows)), chunk('IEND', new Uint8Array())]);
}
