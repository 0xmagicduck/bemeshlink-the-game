/**
 * Draws the atlas: `node tools/f-art/atlas.ts`. Writes `atlas.png` and `atlas.json` in the client feature; both are committed.
 * Same sources, same bytes.
 */
import { writeFileSync } from 'node:fs';
import { book } from './book.ts';
import { PALETTE, type Pic } from './draw.ts';
import { TRAITS } from './people.ts';
import { png } from './png.ts';

export const FOLDER = new URL('../../apps/client/src/features/f-art/', import.meta.url);
/** Around what fills its frame, its own edge again: at a scale that is not whole, the sampling may fall one pixel aside, and a tile must not show a line. */
const BORDER = 1;
/** Phones of ten years ago take 4096; narrower packs as well. */
const WIDTH = 2048;
/** An icon keeps its empty sides: the interface shows it in a slot, as it is. */
const WHOLE = /^(items|ui|skills|tiers)\./;
/** [x, y, width, height in the atlas, left and top of it in the drawing, width and height of the drawing] */
type Frame = [number, number, number, number, number, number, number, number];
/** `vents`: where a drawing smokes, in its own pixels. */
export type Manifest = { frames: Record<string, number[]>; vents: Record<string, readonly number[]>; traits: typeof TRAITS };

export function trimmed(key: string, g: Pic): { left: number; top: number; w: number; h: number } {
  if (WHOLE.test(key)) return { left: 0, top: 0, w: g.w, h: g.h };
  let [left, right, top, low] = [g.w, 0, g.h, 0];
  g.px.forEach((v, i) => {
    if (v) [left, right, top, low] = [Math.min(left, i % g.w), Math.max(right, i % g.w), Math.min(top, Math.floor(i / g.w)), Math.max(low, Math.floor(i / g.w))];
  });
  return right < left ? { left: 0, top: 0, w: 1, h: 1 } : { left, top, w: right - left + 1, h: low - top + 1 };
}
export function pack(all: Record<string, Pic>): { image: Uint8Array; manifest: string; size: [number, number] } {
  const cut = Object.entries(all).map(([key, g]) => {
    const { left, top, w, h } = trimmed(key, g);
    const px = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = g.get(x + left, y + top);
    return { key, left, top, w, h, fw: g.w, fh: g.h, px, same: `${w}:${Buffer.from(px).toString('latin1')}` };
  });
  // The highest first, on shelves. Two parts alike are stored once.
  const places = new Map<string, [number, number]>();
  let [x, y, line] = [0, 0, 0];
  const unique = [...new Map(cut.map((c) => [c.same, c])).values()].toSorted((a, b) => b.h - a.h || b.w - a.w || (a.key < b.key ? -1 : 1));
  for (const { same, w, h } of unique) {
    if (x + w + 2 * BORDER > WIDTH) [x, y, line] = [0, y + line, 0];
    places.set(same, [x + BORDER, y + BORDER]);
    [x, line] = [x + w + 2 * BORDER, Math.max(line, h + 2 * BORDER)];
  }
  const height = y + line;
  const px = new Uint8Array(WIDTH * height);
  const clamp = (v: number, size: number): number => Math.min(Math.max(v, 0), size - 1);
  for (const { same, w, h, fw, fh, px: from } of unique) {
    const [x0, y0] = places.get(same)!;
    // The others keep an empty pixel: nothing leaks from a neighbour.
    const b = w === fw && h === fh ? BORDER : 0;
    for (let j = -b; j < h + b; j++) for (let i = -b; i < w + b; i++) px[(y0 + j) * WIDTH + x0 + i] = from[clamp(j, h) * w + clamp(i, w)]!;
  }
  const frames = Object.fromEntries(cut.map(({ key, left, top, w, h, fw, fh, same }) => [key, [...places.get(same)!, w, h, left, top, fw, fh] satisfies Frame]));
  return { image: png(WIDTH, height, px, PALETTE), manifest: JSON.stringify({ frames, vents: Object.fromEntries(Object.entries(all).flatMap(([key, g]) => (g.vent ? [[key, g.vent]] : []))), traits: TRAITS } satisfies Manifest), size: [WIDTH, height] };
}
if (import.meta.main) {
  const { image, manifest, size } = pack(await book());
  writeFileSync(new URL('atlas.png', FOLDER), image);
  writeFileSync(new URL('atlas.json', FOLDER), `${manifest}\n`);
  console.log(`atlas ${size.join(' x ')}, ${Object.keys(JSON.parse(manifest).frames).length} drawings, ${(image.length / 1024).toFixed(0)} kB and ${(manifest.length / 1024).toFixed(0)} kB of places`);
}
