import type { Weather } from '../../protocol/common.ts';
import type { Vec } from '../../coords.ts';
import { hash } from '../rng.ts';
import { daylight, weatherAt } from '../time.ts';

/** What the listener hears when nobody speaks, and what the sun does to the waves. */
const HOUR = 3_600_000;
/** One slot in twelve begins a storm: about two a day. */
const SLOT = HOUR;
const STORM_CHANCE = 12;
const STORM_SEED = 0x50_1a;

/** 0 calm, 255 blackout. A function of time, like the weather: everybody reads the same sky. It rises in a few minutes and fades. */
export function solarStorm(now: number): { storm: number; until: number } {
  const slot = Math.floor(now / SLOT);
  let best = { storm: 0, until: 0 };
  for (let s = slot - 2; s <= slot; s++) {
    const h = hash(STORM_SEED, s);
    if (h % STORM_CHANCE) continue;
    const begins = s * SLOT + ((h >>> 8) % SLOT);
    const lasts = HOUR * (0.5 + ((h >>> 4) % 100) / 80);
    const t = (now - begins) / lasts;
    if (t < 0 || t >= 1) continue;
    const peak = 110 + ((h >>> 12) % 146);
    const storm = Math.round(peak * Math.min(t / 0.1, 1 - (t - 0.1) / 0.9, 1));
    if (storm > best.storm) best = { storm, until: begins + lasts };
  }
  return best;
}

/** Noise of the band in dBm: that of the receiver, static from the sky below 30 MHz, lightning everywhere but less and less. */
export function noiseFloor(khz: number, sky?: { weather?: Pick<Weather, 'kind' | 'intensity'>; /** Longitude, for the night static */ x?: number; now?: number; /** Extra dB of a world event */ extra?: number }): number {
  const mhz = khz / 1000;
  const receiver = mhz > 400 ? -119 : mhz > 30 ? -117 : mhz > 2 ? -95 - 18 * Math.log10(mhz / 3.5) : -75;
  const night = mhz < 30 && sky?.x !== undefined ? (1 - daylight(sky.now ?? 0, sky.x)) * 4 : 0;
  const lightning = sky?.weather?.kind === 'storm' ? (mhz > 400 ? 3 : mhz > 30 ? 9 : 18) : 0;
  return receiver + night + lightning + (sky?.extra ?? 0);
}

/** Leaves heavy with rain drink more. Fog, a lid of warm air over cold, carries far waves further: a gain. */
export const wetLeaves = (kind: Weather['kind']): number => (kind === 'rain' || kind === 'storm' ? 1.3 : kind === 'snow' ? 1.15 : 1);
export const lid = (kind: Weather['kind'], metres: number, khz: number): number => (kind === 'fog' && khz > 30_000 ? Math.min(metres / 10_000, 1) * 6 : 0);

const STRIKE_MS = 10 * 60_000;
const STRIKE_SEED = 0x11_97;
/** Metres of mast for one strike at every look at a thunderstorm. */
const SURE_METRES = 250;
/** Nobody looks further back: a mast forgotten for longer has been struck or has not. */
const LOOKED = 1000;
/**
 * How many times lightning struck this mast between two dates. A function of time like the weather: the zone that wakes up and the
 * service that goes on without it find the same strikes, and a mast nobody visits is not safer than another.
 */
export function strikes(id: number, metres: number, at: Vec, from: number, to: number): number {
  let n = 0;
  const end = Math.floor(to / STRIKE_MS);
  for (let slot = Math.max(Math.floor(from / STRIKE_MS) + 1, end - LOOKED); slot <= end; slot++) {
    if (hash(STRIKE_SEED, id, slot) / 2 ** 32 < metres / SURE_METRES && weatherAt(slot * STRIKE_MS, at.x, at.y).kind === 'storm') n++;
  }
  return n;
}
