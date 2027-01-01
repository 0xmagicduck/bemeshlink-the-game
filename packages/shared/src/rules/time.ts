import { WORLD_TILES } from '../coords.ts';
import type { Weather } from '../protocol/common.ts';
import { heightAt, valueNoise } from './relief.ts';

const MINUTE = 60_000;
/** A game day lasts two hours, a season seven real days. */
export const DAY_MS = 120 * MINUTE;
export const SEASON_MS = 7 * 24 * 60 * MINUTE;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

const fraction = (v: number): number => v - Math.floor(v);

/** Local time of day, 0..1: 0 is midnight, 0.5 is noon. Each longitude has its own, as on Earth. */
export const dayFraction = (now: number, x: number): number => fraction(now / DAY_MS + x / WORLD_TILES);

/** 0 at night, 1 by day, linear at dawn (0.22 to 0.3) and dusk (0.7 to 0.78). */
export function daylight(now: number, x: number): number {
  const noonDistance = Math.abs(dayFraction(now, x) - 0.5);
  return Math.min(Math.max((0.28 - noonDistance) / 0.08, 0), 1);
}
export const isNight = (now: number, x: number): boolean => daylight(now, x) === 0;

/** Northern seasons; the south is half a year ahead. */
export function seasonAt(now: number, y: number): Season {
  const south = y > WORLD_TILES / 2 ? 2 : 0;
  return SEASONS[(Math.floor(now / SEASON_MS) + south) % 4]!;
}

const SLOT_MS = 20 * MINUTE;
const REGION = 8192;
const SEASON_CELSIUS: Record<Season, number> = { spring: 11, summer: 21, autumn: 11, winter: 1 };

/** Weather is a function of place and time: every process and the radio service agree without talking. World events add to it. */
export function weatherAt(now: number, x: number, y: number): Weather {
  const slot = Math.floor(now / SLOT_MS);
  const t = fraction(now / SLOT_MS);
  const field = (seed: number): number => {
    const before = valueNoise(x, y, REGION, seed + slot * 16);
    return before + (valueNoise(x, y, REGION, seed + (slot + 1) * 16) - before) * t;
  };
  const wet = field(1);
  const wind = field(2);
  const equator = 1 - Math.abs(y / WORLD_TILES - 0.5) * 2;
  const celsius = Math.round(
    (SEASON_CELSIUS[seasonAt(now, y)] - 11) * (1.4 - equator) + equator * 34 - 9 + daylight(now, x) * 7 - heightAt(x, y) / 150 - wet * 4,
  );
  const kind = wet > 0.8 ? (celsius <= 0 ? 'snow' : 'storm') : wet > 0.62 ? (celsius <= 0 ? 'snow' : 'rain') : wet > 0.5 ? 'cloudy' : wet < 0.16 && wind < 0.4 ? 'fog' : 'clear';
  return { kind, intensity: Math.round(wet * 255), wind: Math.round(wind * 20), windDir: Math.floor(field(3) * 255), celsius: Math.min(Math.max(celsius, -60), 60) };
}
