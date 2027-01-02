import type { StructureDef } from '../../content.ts';
import { footprint } from '../../world.ts';

export const MAX_PLANS = 32;
/** Side of the widest plan. */
export const PLAN_TILES_MAX = 24;
/** A house on paper, stored as it is: append fields only. Places are those of the top left tile, levels count from the one where it was drawn. */
export type Blueprint = {
  w: number;
  h: number;
  pieces: (readonly [def: number, x: number, y: number, level: number, rot: number, tint?: number, pattern?: number])[];
  floors: (readonly [x: number, y: number, level: number, item: number])[];
};

/** By quarter turns to the right: a table turned still covers the same tiles of the house. */
export function turned(plan: Blueprint, rot: number, sizeOf: (def: number) => StructureDef['size'] | undefined): Blueprint {
  if (!rot) return plan;
  const around = (x: number, y: number): [number, number] => [plan.h - 1 - y, x];
  const once: Blueprint = {
    w: plan.h, h: plan.w,
    pieces: plan.pieces.map(([def, x, y, level, r, ...paint]) => {
      const tiles = footprint(x, y, sizeOf(def) ?? { w: 1, h: 1 }, r).map((t) => around(t.x, t.y));
      return [def, Math.min(...tiles.map((t) => t[0])), Math.min(...tiles.map((t) => t[1])), level, (r + 1) % 4, ...paint] as Blueprint['pieces'][number];
    }),
    floors: plan.floors.map(([x, y, level, item]) => [...around(x, y), level, item] as const),
  };
  return turned(once, rot - 1, sizeOf);
}
