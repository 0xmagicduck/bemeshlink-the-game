import type { BiomeKey, Season, Weather } from '@bml/shared';
import type { Situation } from '../../core/sound.ts';
import type { Place } from './bank.ts';

/** What surrounds the player, as he can see it himself. */
export type Around = { biome: BiomeKey | ''; time: Situation['time']; season: Season; weather: Pick<Weather, 'kind' | 'intensity' | 'wind' | 'celsius'>; below: boolean; indoors: boolean };

const share = (table: Partial<Record<BiomeKey, number>>, biome: Around['biome']): number => (biome && table[biome]) || 0;
const LEAVES = { forest: 1, upland: 0.35, farmland: 0.3, town: 0.35, plain: 0.25, wetland: 0.3 } as const;
const GRASS = { plain: 1, farmland: 0.8, heath: 0.9, upland: 0.6, wetland: 0.8, coast: 0.5 } as const;
const WIRES = { industrial: 1, town: 0.6, upland: 0.7, heath: 0.5, snowfield: 0.6, farmland: 0.4 } as const;
const CRICKETS = { plain: 1, farmland: 1, heath: 0.9, wetland: 0.7, coast: 0.4, forest: 0.4, town: 0.3, desert: 0.5, upland: 0.5 } as const;

/** The lasting sounds of a place, and how strong each is: nothing here that one could not see or feel. */
export function bedsOf({ biome, time, season, weather, below, indoors }: Around): Record<string, number> {
  if (below) return { 'air.cave': 1 };
  const wet = weather.kind === 'rain' || weather.kind === 'storm' ? 0.35 + 0.65 * (weather.intensity / 255) : 0;
  const wind = Math.min(weather.wind / 20 + (weather.kind === 'storm' ? 0.3 : 0), 1) * (weather.kind === 'fog' ? 0.2 : 1);
  const walls = indoors ? 0.22 : 1;
  const warm = weather.celsius >= 13 && !wet;
  const out: Record<string, number> = {
    'air.room': indoors ? 1 : 0,
    'air.wind': (0.12 + 0.88 * wind) * walls,
    'air.leaves': share(LEAVES, biome) * (0.2 + 0.8 * wind) * (season === 'winter' ? 0.25 : 1) * walls,
    'air.grass': share(GRASS, biome) * (0.15 + 0.85 * wind) * (season === 'winter' ? 0.5 : 1) * walls,
    'air.surf': biome === 'coast' ? (0.45 + 0.55 * wind) * (indoors ? 0.35 : 1) : 0,
    'air.wires': share(WIRES, biome) * Math.max(wind - 0.35, 0) * 1.5 * walls,
    'air.crickets': warm && (time === 'night' || time === 'dusk') && season !== 'winter' ? share(CRICKETS, biome) * (season === 'summer' ? 1 : 0.4) * walls : 0,
    'air.meadow': warm && time === 'day' && (season === 'summer' || season === 'spring') ? share(CRICKETS, biome) * (season === 'summer' ? 1 : 0.5) * walls : 0,
    'air.rain': wet * (indoors ? 0.25 : 1),
    'air.roof': indoors ? wet : 0,
    'air.snow': weather.kind === 'snow' ? (indoors ? 0.1 : 0.4 + 0.6 * (weather.intensity / 255)) : 0,
  };
  // By steps, and without what nobody would hear.
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round(v * 20) / 20]).filter(([, v]) => (v as number) >= 0.05));
}

export const placeOf = ({ biome, below, indoors }: Around): Place => (below ? 'cave' : indoors ? 'room' : biome === 'forest' ? 'wood' : 'open');

type Life = { cue: string; in: readonly (BiomeKey | 'below' | 'indoors')[]; at?: readonly Situation['time'][]; season?: readonly Season[]; /** m/s, at least */ wind?: number; /** Mean seconds between two */ every: number };
const BRIGHT = ['dawn', 'day'] as const;
const GREEN = ['spring', 'summer'] as const;
const DARK = ['dusk', 'night'] as const;
/** Who sings, where and when. Winter is quiet, and so is rain. */
export const LIVES: readonly Life[] = [
  { cue: 'life.blackbird', in: ['forest', 'plain', 'farmland', 'town'], at: ['dawn', 'dusk'], season: GREEN, every: 9 },
  { cue: 'life.blackbird', in: ['forest', 'plain', 'farmland', 'town'], at: ['day'], season: GREEN, every: 38 },
  { cue: 'life.tit', in: ['forest', 'plain', 'farmland', 'town'], at: BRIGHT, every: 34 },
  { cue: 'life.sparrow', in: ['town', 'farmland', 'industrial'], at: BRIGHT, every: 26 },
  { cue: 'life.cuckoo', in: ['forest', 'heath', 'wetland'], at: BRIGHT, season: ['spring'], every: 45 },
  { cue: 'life.buzzard', in: ['upland', 'farmland', 'heath', 'plain', 'desert'], at: ['day'], every: 60 },
  { cue: 'life.gull', in: ['coast'], at: ['dawn', 'day', 'dusk'], every: 16 },
  { cue: 'life.crow', in: ['farmland', 'upland', 'town', 'snowfield', 'industrial'], at: ['dawn', 'day', 'dusk'], season: ['autumn', 'winter'], every: 34 },
  { cue: 'life.owl', in: ['forest', 'farmland', 'town', 'heath'], at: ['night'], every: 42 },
  { cue: 'life.frog', in: ['wetland'], at: DARK, season: GREEN, every: 7 },
  { cue: 'life.wolf', in: ['forest', 'upland', 'snowfield'], at: ['night'], every: 150 },
  { cue: 'life.stag', in: ['forest', 'heath'], at: ['dawn', 'dusk'], season: ['autumn'], every: 60 },
  { cue: 'life.branch', in: ['forest'], wind: 6, every: 30 },
  { cue: 'life.sheet', in: ['industrial', 'town'], wind: 5, every: 32 },
  { cue: 'life.shutter', in: ['town'], wind: 7, every: 36 },
  { cue: 'life.halyard', in: ['coast', 'industrial'], wind: 4, every: 30 },
  { cue: 'life.ice', in: ['snowfield'], every: 48 },
  { cue: 'life.drip', in: ['below'], every: 8 },
  { cue: 'life.pebble', in: ['below'], every: 55 },
  { cue: 'life.beam', in: ['indoors'], wind: 3, every: 45 },
];
/** Chance of each in the next second. */
export function livesOf({ biome, time, season, weather, below, indoors }: Around): [cue: string, chance: number][] {
  const here = below ? 'below' : indoors ? 'indoors' : biome;
  const wet = weather.kind === 'rain' || weather.kind === 'storm';
  return LIVES.filter((l) => (l.in as readonly string[]).includes(here) && (!l.at || l.at.includes(time)) && (!l.season || l.season.includes(season)) && weather.wind >= (l.wind ?? 0) && !(wet && l.wind === undefined && here !== 'below')).map((l) => [l.cue, 1 / l.every]);
}

/** What a structure sounds like while it works, by its key; `on`: it has power, or somebody is at it. */
const WORKING: readonly (readonly [RegExp, string])[] = [
  [/forge|anvil/, 'work.forge'], [/sew|loom|spin/, 'work.sew'], [/still|tanning|kitchen|stove|brew/, 'work.boil'], [/electronic|radio-bench|hood/, 'work.solder'], [/machine-shop|loading|lathe/, 'work.lathe'], [/drill|pump/, 'work.drill'], [/./, 'work.saw'],
];
const RUNNING: readonly (readonly [RegExp, string])[] = [
  [/wood-heater|stove/, 'machine.stove'], [/campfire|torch|kiln|forge|brazier|fireplace|hearth/, 'machine.fire'], [/wind-/, 'machine.turbine'], [/water-wheel/, 'machine.wheel'], [/generator|engine/, 'machine.engine'], [/server|station|repeater|base|heater|beacon|bank/, 'machine.hum'],
];
export const workOf = (key: string): string => WORKING.find(([r]) => r.test(key))![1];
export const humOf = (key: string): string | undefined => RUNNING.find(([r]) => r.test(key))?.[1];
/** A carrier that moves, by its key. */
export const motorOf = (key: string): string => (/moped|moto/.test(key) ? 'machine.moped' : /electric|cart-rail|lift/.test(key) ? 'machine.electric' : /bicycle|bike/.test(key) ? 'machine.bicycle' : /pickup|truck|tractor|car\b/.test(key) ? 'machine.engine-car' : 'machine.wheels');
