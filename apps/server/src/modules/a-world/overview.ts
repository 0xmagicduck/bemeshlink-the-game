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
  [COVER.none, color('meadow')], [COVER.sea, color('sea')], [COVER.water, color('water')], [COVER.meadow, color('meadow')], [COVER.forest, color('litter')], [COVER.field, 0x4c5a44], [COVER.heath, color('heath')],
  [COVER.marsh, 0x2c5650], [COVER.sand, color('sand')], [COVER.bare, color('rock')], [COVER.snow, color('snow')], [COVER.town, 0x68736c], [COVER.works, 0x55625d], [COVER.park, color('grass')], [COVER.plaza, color('pavement')],
  [ROAD, 0xb9c2b0], [RAIL, 0x23393f], [HOUSE, 0x3d4441],
] as const) PALETTE.set([c >> 16, (c >> 8) & 255, c & 255], index * 3);

/**
 * One tile of the overview map, as a PNG. Only the map files speak: nothing of the players, of what they built or of what the
 * ground hides can be in it, and it is the same for everybody.
 */
export async function drawOverview(map: WorldMap, z: number, x: number, y: number): Promise<Uint8Array> {
  const grid: Grid = { data: new Uint8Array(PIXELS * PIXELS).fill(COVER.meadow), width: PIXELS, x0: 0, y0: 0, x1: PIXELS, y1: PIXELS };
  const far = await map.above(z, x, y);
  if (far) draw(grid, far, z, x, y);
  // The versioned extract has nothing between the country and the street.
  if (far?.z !== z && z >= MAX_ZOOM - 1) {
    const n = 2 ** (DETAIL_ZOOM - z);
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) {
      const near = await map.tile(DETAIL_ZOOM, x * n + dx, y * n + dy);
      if (near) draw(grid, near, z, x, y);
    }
  }
  return png(grid.data as Uint8Array);
}

function draw(grid: Grid, tile: Tile, z: number, x: number, y: number): void {
  const scale = PIXELS * 2 ** (z - tile.z);
  const [ox, oy] = [tile.x * scale - x * PIXELS, tile.y * scale - y * PIXELS];
  const place = (rings: Point[][]): Point[][] => rings.map((r) => r.map((p) => ({ x: p.x * scale + ox, y: p.y * scale + oy })));
  const window: Grid = { ...grid, x0: Math.max(ox, 0), y0: Math.max(oy, 0), x1: Math.min(ox + scale, PIXELS), y1: Math.min(oy + scale, PIXELS) };
  const g: Grid = { ...window, data: grid.data.subarray(window.y0 * PIXELS + window.x0) };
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
