import type { Sprites } from '../f-art/book.ts';
import { Pic } from '../f-art/draw.ts';
import { type Scenery, piece } from '../f-art/scenery.ts';
import { FARM, SALVAGE } from './farm.ts';
import { GROUNDS, PACKS } from './floors.ts';
import { PARLOUR, WORKS } from './parlour.ts';
import { FIXED, RUINS } from './ruins.ts';
import { LODGE, SHORE } from './shore.ts';
import { GLASSHOUSE, SIGNALS } from './signals.ts';

const pieces: Scenery = { ...FARM, ...SALVAGE, ...WORKS, ...PARLOUR, ...SHORE, ...LODGE, ...SIGNALS, ...GLASSHOUSE, ...FIXED };

/** Air around what stands: its outline is never cut by the edge of the frame, and the atlas trims what stays empty. */
const AIR = 8;
const airy = (pieces: Scenery): Scenery => Object.fromEntries(Object.entries(pieces).map(([key, p]) => [key, p.shadow === false ? p : { ...p, w: p.w + 2 * AIR, h: p.h + AIR, paint: (g) => void g.at(AIR, AIR, 0, 1, p.paint), ...(p.vent && { vent: [p.vent[0] + AIR, p.vent[1] + AIR] as const }) }]));

const FURNITURE = airy(pieces);

/** The icon is the piece itself, drawn again at the size of a slot: never a shrunk picture. */
function icon({ w, h, paint }: Scenery[string]): Sprites[string] {
  const g = new Pic(w, h);
  paint(g);
  let [left, top, right, foot] = [w, h, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g.get(x, y)) [left, top, right, foot] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(foot, y + 1)];
  const scale = Math.min(29 / (right - left), 29 / (foot - top), 1.25);
  return piece(32, 32, (g) => void g.at(16 - ((left + right) / 2) * scale, 16 - ((top + foot) / 2) * scale, 0, scale, paint), false);
}
export const SPRITES: Sprites = Object.fromEntries([
  ...Object.entries(FURNITURE).map(([key, p]) => [`structures.${key}`, p] as const),
  ...Object.entries(airy(RUINS)).map(([key, p]) => [`objects.${key}`, p] as const),
  ...Object.entries(GROUNDS).map(([key, p]) => [`grounds.${key}`, p] as const),
  ...Object.entries(PACKS).map(([key, p]) => [`items.${key}`, p] as const),
  // Nobody carries a trunk of somebody else.
  ...Object.entries(FURNITURE).filter(([key]) => !key.includes('.') && key !== 'old-trunk').map(([key, p]) => [`items.${key}`, icon(p)] as const),
]);
