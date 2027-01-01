import { WORLD_TILES, clampY, wrapX } from '../coords.ts';
import { hash } from './rng.ts';

/**
 * Invented altitude in metres, continuous everywhere, wrapping at the antimeridian. OpenStreetMap has none.
 * Only integer hashing, + - * / and floor: every engine computes the same bits.
 */

/** Value noise on a lattice of `cell` tiles (a power of two, so that the lattice wraps with the world). 0..1 */
export function valueNoise(x: number, y: number, cell: number, seed: number): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const columns = WORLD_TILES / cell;
  const right = (gx + 1) % columns;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(seed, gx, gy);
  const b = hash(seed, right, gy);
  const c = hash(seed, gx, gy + 1);
  const d = hash(seed, right, gy + 1);
  const top = a + (b - a) * u;
  return (top + (c + (d - c) * u - top) * v) / 2 ** 32;
}

const OCTAVES: readonly (readonly [cell: number, metres: number])[] = [[16_384, 420], [4096, 170], [1024, 60], [256, 16], [64, 3]];

export function heightAt(x: number, y: number): number {
  const wx = wrapX(x);
  const wy = clampY(y);
  let h = 0;
  for (const [cell, metres] of OCTAVES) h += valueNoise(wx, wy, cell, cell) * metres;
  return h;
}
