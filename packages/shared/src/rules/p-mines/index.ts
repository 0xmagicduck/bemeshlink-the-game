import { hash } from '../rng.ts';

/** Pure rules of the mines: roof, air, water, gas, veins, drills. The same inputs give the same answer, whoever asks. */
type Tiles = (x: number, y: number) => boolean;
type Vec = { x: number; y: number };
const clamp = (n: number, min: number, max: number): number => Math.min(Math.max(n, min), max);

// ---- Roof ------------------------------------------------------------------------------------------------------------
/** Steps to the nearest rock beyond which nobody counts: no rock bears that much. */
const FAR = 9;
/** Tiles around a dug one whose roof it changes. */
export const ROOF_REACH = FAR - 1;
/**
 * Width of roof above each tile around a place: the side of the largest open square centred there. A gallery counts its width and
 * never its length, and a crossing of two galleries is no wider than they are. 0 in the rock.
 */
export function spans(open: Tiles, cx: number, cy: number, reach: number): (x: number, y: number) => number {
  const r = reach + FAR;
  const side = 2 * r + 1;
  const d = new Uint8Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) d[j * side + i] = open(cx - r + i, cy - r + j) ? FAR : 0;
  const near = (i: number, j: number): number => (i < 0 || j < 0 || i >= side || j >= side ? FAR : d[j * side + i]!);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) d[j * side + i] = Math.min(near(i, j), near(i - 1, j) + 1, near(i - 1, j - 1) + 1, near(i, j - 1) + 1, near(i + 1, j - 1) + 1);
  for (let j = side - 1; j >= 0; j--) for (let i = side - 1; i >= 0; i--) d[j * side + i] = Math.min(near(i, j), near(i + 1, j) + 1, near(i + 1, j + 1) + 1, near(i, j + 1) + 1, near(i - 1, j + 1) + 1);
  return (x, y) => {
    const steps = near(x - cx + r, y - cy + r);
    return steps && steps * 2 - 1;
  };
}
/** Percent of what the roof bears. Above 100 it is coming down. `prop`: span of the best prop that reaches there. */
export const roofStrain = (span: number, rock: number, prop = 0): number => Math.round((span * 100) / (rock + prop));
/** A prop of span 3 helps the roof three tiles around it. */
export const propReaches = (prop: Vec & { span: number }, x: number, y: number): boolean => Math.max(Math.abs(prop.x - x), Math.abs(prop.y - y)) <= prop.span;
/** A roof that bears its last tile drops some dust: the only word of a roof that will hold. */
export const UNEASY = 80;

export const SIGNS = ['dust', 'creak', 'cracks'] as const;
export type Sign = (typeof SIGNS)[number];
const SIGN_MS = 8000;
/** From the first dust to the fall: time to run, or to set a prop. */
export const FALL_MS = SIGN_MS * SIGNS.length;
/** Undefined once it falls. */
export const signAt = (elapsed: number): Sign | undefined => SIGNS[Math.floor(Math.max(elapsed, 0) / SIGN_MS)];

// ---- Air ---------------------------------------------------------------------------------------------------------------
/** A closed pocket keeps that much: whoever is walled in has the time to dig himself out. */
export const STALE = 15;
/** Below the first one breathes badly, below the second he suffocates. */
export const AIR = { thin: 50, unbreathable: 25 } as const;
/** Percent of oxygen lost at each step away from fresh air. */
export const airLoss = (level: number): number => 0.6 + 0.2 * -level;
/** What arrives at the bottom of a shaft. */
export const airBelow = (above: number): number => Math.max(above - 4, STALE);
/** A space of that many tiles is too vast to be breathed empty, and keeps this percent. So does any natural cave: its cracks breathe. */
const BREATHED = 3000;
export const VAST = 60;
/** Oxygen of a tile: the best of what comes along the galleries, from a way up or from a fan. `fresh`: percent given by a tile, if it gives any. */
export function oxygenAt(open: Tiles, fresh: (x: number, y: number) => number | undefined, from: Vec, loss: number): number {
  const seen = new Set<number>();
  let ring: Vec[] = [from];
  let best = STALE;
  const keyOf = (x: number, y: number): number => y * 2 ** 23 + x;
  seen.add(keyOf(from.x, from.y));
  for (let steps = 0; ring.length && seen.size < BREATHED; steps++) {
    if (100 - steps * loss <= best) break;
    const next: Vec[] = [];
    for (const { x, y } of ring) {
      best = Math.max(best, (fresh(x, y) ?? 0) - steps * loss);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        const key = keyOf(nx, ny);
        if (seen.has(key) || !open(nx, ny)) continue;
        seen.add(key);
        next.push({ x: nx, y: ny });
      }
    }
    ring = next;
  }
  return Math.round(seen.size < BREATHED ? best : Math.max(best, VAST));
}

/** Reach of a pocket of gas, in tiles, and the share at which a flame lights it. */
export const GAS_TILES = 6;
export const EXPLOSIVE = 25;
const GAS_MS = { ventilated: 3 * 60_000, still: 40 * 60_000 };
/** What is left of a pocket. Moving air takes it away, still air hardly. */
export const gasLeft = (percent: number, elapsed: number, ventilated: boolean): number => Math.max(Math.round(percent - (100 * Math.max(elapsed, 0)) / (ventilated ? GAS_MS.ventilated : GAS_MS.still)), 0);

// ---- Water ---------------------------------------------------------------------------------------------------------------
/** One tile full to the roof, in litres of the game. */
export const TILE_LITRES = 60;
/** Water stops there: some air is always caught under the roof. */
export const FULL = 90;
/** From ankles to chin. */
export const WATER = { slow: 25, swim: 75 } as const;
/**
 * Percent of a flooded gallery after some time, by direct computation: absent for a minute or for a month, same formula. `flow` and
 * `pumped` in litres a minute, `tiles`: size of the gallery. A way down drains everything.
 */
export function waterAt(w: { percent: number; flow: number; pumped: number; tiles: number; drains: boolean }, elapsed: number): number {
  if (w.drains) return 0;
  const litres = ((w.flow - w.pumped) * Math.max(elapsed, 0)) / 60_000;
  return clamp(w.percent + (litres * 100) / (Math.max(w.tiles, 1) * TILE_LITRES), 0, FULL);
}

// ---- Veins ---------------------------------------------------------------------------------------------------------------
export type Vein = { id: number; level: number; x: number; y: number; ore: number; /** 1 to 5 */ richness: number; remaining: number };
export const VEIN_REACH = 4;
/** A blot with a torn edge. */
export const inVein = (v: Pick<Vein, 'id' | 'x' | 'y' | 'richness'>, x: number, y: number): boolean => {
  const [dx, dy] = [x - v.x, y - v.y];
  return dx * dx * 4 + dy * dy * 4 <= (v.richness + 3) ** 2 - (hash(v.id % 0x7fffffff, x, y) % 9);
};
export function veinTiles(v: Pick<Vein, 'id' | 'x' | 'y' | 'richness'>): Vec[] {
  const out: Vec[] = [];
  for (let y = v.y - VEIN_REACH; y <= v.y + VEIN_REACH; y++) for (let x = v.x - VEIN_REACH; x <= v.x + VEIN_REACH; x++) if (inVein(v, x, y)) out.push({ x, y });
  return out;
}
/** Ore of a new vein. Picks take a part of it, tile after tile; a drill reaches the rest. */
export const veinContent = (v: Pick<Vein, 'id' | 'x' | 'y' | 'richness'>): number => veinTiles(v).length * (3 + 2 * v.richness);

/** Weight of an ore under a place. `height`: metres above sea level. */
export function oreWeight(ore: { weight: number; levels: readonly [number, number]; countries: Partial<Record<string, number>>; height: number }, depth: number, biome: string, height: number): number {
  if (depth < ore.levels[0] || depth > ore.levels[1]) return 0;
  return ore.weight * (ore.countries[biome] ?? 1) * (ore.height === 0 ? 1 : (height > 150) === (ore.height > 0) ? 1.6 : 0.6);
}

const SOUNDING = 4;
/** Where an instrument speaks from: the middle of a square of four tiles. The same answer all over it, otherwise a few steps would give the place. */
export const soundedFrom = ({ x, y }: Vec): Vec => ({ x: (Math.floor(x / SOUNDING) + 0.5) * SOUNDING, y: (Math.floor(y / SOUNDING) + 0.5) * SOUNDING });
export type Reading = { ore: number; /** 256 per turn */ dir: number; spread: number; depth: 'above' | 'here' | 'below'; richness: number };
/** A direction and a richness, never a distance. `error`: -1 to 1, drawn once for this vein, so that asking again teaches nothing. */
export function prospect(v: Vein, from: { x: number; y: number; level: number }, spread: number, error: number): Reading {
  const turn = Math.atan2(v.y - from.y, v.x - from.x) / (2 * Math.PI);
  return { ore: v.ore, dir: (Math.round(turn * 256 + error * spread * 0.9) + 512) % 256, spread, depth: v.level === from.level ? 'here' : v.level > from.level ? 'above' : 'below', richness: v.richness };
}

// ---- Machines --------------------------------------------------------------------------------------------------------------
export type DrillStop = 'full' | 'worn' | 'exhausted';
/** What a drill has brought up since `at`, whether somebody looked or not. `on`: share of that time with power. */
export function drillRun(d: { at: number; now: number; on: number; oreMs: number; wear: number; wearPerOre: number; room: number; remaining: number }): { ores: number; at: number; wear: number; stop?: DrillStop } {
  const stopOf = (ores: number): DrillStop | undefined => (d.remaining - ores <= 0 ? 'exhausted' : d.room - ores <= 0 ? 'full' : d.wear + (ores + 1) * d.wearPerOre > 100 ? 'worn' : undefined);
  const turned = Math.max(d.now - d.at, 0) * d.on;
  const ores = Math.max(Math.min(Math.floor(turned / d.oreMs), d.room, d.remaining, Math.floor((100 - d.wear) / d.wearPerOre + 1e-9)), 0);
  const stop = stopOf(ores);
  // A stopped drill owes nothing for the time it stood still.
  return { ores, wear: Math.min(d.wear + ores * d.wearPerOre, 100), at: stop || d.on === 0 ? d.now : d.now - (turned - ores * d.oreMs) / d.on, ...(stop && { stop }) };
}

/** Tiles a cart rolls after a push. Each shoulder more adds as much as the first. */
export const PUSH_TILES = 8;
export const MAX_PUSH = 32;

/** Share of its light a flame keeps. */
export const flame = (oxygen: number): number => clamp(oxygen / 60, 0.35, 1);
