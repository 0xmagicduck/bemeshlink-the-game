import { type Vec, WORLD_TILES, ZONE_TILES, clampY, deltaX, metresPerTile, wrapX } from '../../coords.ts';
import { heightAt } from '../relief.ts';
import { daylight, seasonAt } from '../time.ts';

/** How waves lose their strength. Distances in metres, frequencies in MHz, losses in dB. */

/** Radius of the Earth with standard refraction, 4/3. */
const EFFECTIVE_RADIUS_M = 8_495_000;
/** Two sets in one cell are somewhere in it. */
export const NEAREST_M = 100;

export const freeSpace = (metres: number, mhz: number): number => 20 * Math.log10(metres / 1000) + 20 * Math.log10(mhz) + 32.45;
/** Near the ground, the reflected wave cancels the direct one: twice the distance costs 12 dB, and height is worth power. */
export const planeEarth = (metres: number, a: number, b: number): number => 40 * Math.log10(metres) - 20 * Math.log10(a) - 20 * Math.log10(b);
/** Medium waves follow the ground, which drinks them little by little. */
export const groundWave = (metres: number, mhz: number): number => freeSpace(metres, mhz) + 0.1 * mhz * (metres / 1000);

/** Loss over an edge, ITU-R P.526. `v` compares its height with the width of the beam there. */
const edge = (v: number): number => (v <= -0.78 ? 0 : 6.9 + 20 * Math.log10(Math.sqrt((v - 0.1) ** 2 + 1) + v - 0.1));

/** Main obstacle, then the main one on each side of it (Deygout). `heights` are evenly spaced, both antennas included. */
function diffraction(heights: readonly number[], step: number, mhz: number, from: number, to: number, depth: number): number {
  const length = (to - from) * step;
  const [a, b] = [heights[from]!, heights[to]!];
  const wave = 300 / mhz;
  let [worst, at] = [-Infinity, -1];
  for (let i = from + 1; i < to; i++) {
    const [d1, d2] = [(i - from) * step, (to - i) * step];
    const above = heights[i]! + (d1 * d2) / (2 * EFFECTIVE_RADIUS_M) - (a + ((b - a) * d1) / length);
    const v = above * Math.sqrt((2 * length) / (wave * d1 * d2));
    if (v > worst) [worst, at] = [v, i];
  }
  const loss = at < 0 ? 0 : edge(worst);
  return loss === 0 || depth === 0 ? loss : loss + diffraction(heights, step, mhz, from, at, depth - 1) + diffraction(heights, step, mhz, at, to, depth - 1);
}

/** Relief along a path, read on a lattice of half a cell: thousands of stations look at the same hills. */
const LATTICE = ZONE_TILES / 2;
const ground = new Map<number, number>();
function groundNear(x: number, y: number): number {
  const [gx, gy] = [Math.round(wrapX(x) / LATTICE), Math.round(clampY(y) / LATTICE)];
  const key = gy * ((WORLD_TILES / LATTICE) * 2) + gx;
  let h = ground.get(key);
  if (h === undefined) {
    h = heightAt(gx * LATTICE, gy * LATTICE);
    if (ground.size > 400_000) ground.clear();
    ground.set(key, h);
  }
  return h;
}

export type End = Vec & { /** Altitude of the ground */ altitude: number; /** Of the antenna above it, in metres */ height: number };
/**
 * From one antenna to another over the relief, above 30 MHz. `near`: tiles around each end which the altitude of the end already
 * accounts for. A station that overlooks the land around has the height of that view, mast or not.
 */
export function overGround(a: End, b: End, metres: number, mhz: number, near: number): { loss: number; relief: number } {
  const [dx, dy] = [deltaX(a.x, b.x), b.y - a.y];
  const tiles = Math.max(Math.hypot(dx, dy), 1);
  const n = Math.min(Math.max(Math.ceil(tiles / LATTICE), 2), 400);
  const heights = [a.altitude + a.height];
  let [sum, count] = [0, 0];
  for (let i = 1; i < n; i++) {
    const along = (i / n) * tiles;
    const own = along < near || tiles - along < near || tiles < LATTICE;
    const h = own ? -Infinity : groundNear(a.x + (dx * i) / n, a.y + (dy * i) / n);
    heights.push(h);
    if (!own) [sum, count] = [sum + h, count + 1];
  }
  heights.push(b.altitude + b.height);
  const plain = count ? sum / count : Math.min(a.altitude, b.altitude);
  const view = (e: End): number => Math.min(Math.max(e.height, e.altitude + e.height - plain, 1), 400);
  const relief = diffraction(heights, metres / n, mhz, 0, n, 1);
  return { loss: Math.max(freeSpace(metres, mhz), planeEarth(metres, view(a), view(b))) + relief, relief };
}

/** Height of the layer that sends short waves back, and the longest hop it allows. */
const LAYER_KM = 300;
const HOP_KM = 3200;
/**
 * By the sky, below 30 MHz. By day the low layer drinks the low frequencies; by night the high one no longer holds the high
 * ones. A solar storm does both. `storm`: 0 calm, 1 blackout.
 */
export function bySky(a: Vec, b: Vec, metres: number, mhz: number, now: number, storm: number): number {
  const km = metres / 1000;
  const hops = Math.max(Math.ceil(km / HOP_KM), 1);
  const half = km / hops / 2;
  const slant = 2 * hops * Math.hypot(half, LAYER_KM);
  const oblique = Math.min(Math.hypot(half, LAYER_KM) / LAYER_KM, 3.4);
  const dx = deltaX(a.x, b.x);
  let loss = freeSpace(slant * 1000, mhz) + 12 + 6 * (hops - 1);
  for (let i = 0; i < hops; i++) {
    const t = (i + 0.5) / hops;
    const y = a.y + (b.y - a.y) * t;
    const day = daylight(now, wrapX(a.x + dx * t));
    const season = seasonAt(now, y);
    const critical = (3.2 + day * (season === 'winter' ? 6.5 : season === 'summer' ? 4.5 : 5.5)) * (1 - 0.4 * storm);
    const over = mhz / (critical * oblique) - 1;
    loss += Math.max(0, over) * 200 + ((677 * (0.04 + 0.96 * day) * (season === 'summer' ? 1.2 : 1)) / (mhz + 1.2) ** 2) * Math.min(oblique, 3) * (1 + 4 * storm);
  }
  return loss;
}

/** dB per km of woods or ruins at 145 MHz (`BiomeDef.radioLoss`), over the last kilometre, for an antenna that is not above them. */
export const clutter = (perKm: number, height: number, mhz: number): number => perKm * Math.min(Math.max(1 - height / 18, 0), 1) * (mhz / 145) ** 0.3;

export const metresBetween = (a: Vec, b: Vec): number => Math.hypot(deltaX(a.x, b.x), b.y - a.y) * metresPerTile((a.y + b.y) / 2);
