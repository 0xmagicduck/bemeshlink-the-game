import type { BiomeKey, GroundDef, Tier } from '@bml/shared';

/** One rock for each depth, the last one all the way down. The mass is dark and what was dug is pale, as on the survey of a cave. `gas` and `water`: chance, for each tile dug, of opening a pocket or a spring. */
type Stratum = { rock: string; floor: string; fr: string; en: string; tier: Tier; seconds: number; span: number; color: number; floorColor: number; gas: number; water: number };
export const STRATA: readonly Stratum[] = [
  { rock: 'weathered-rock', floor: 'weathered-floor', fr: 'Roche altérée', en: 'Weathered rock', tier: 1, seconds: 4, span: 4, color: 0x2b3733, floorColor: 0x55605a, gas: 0, water: 0.004 },
  { rock: 'shale', floor: 'shale-floor', fr: 'Schiste', en: 'Shale', tier: 1, seconds: 5, span: 3, color: 0x232d35, floorColor: 0x4a565e, gas: 0.012, water: 0.006 },
  { rock: 'sandstone', floor: 'sandstone-floor', fr: 'Grès', en: 'Sandstone', tier: 2, seconds: 6, span: 5, color: 0x38342a, floorColor: 0x6b6450, gas: 0.008, water: 0.012 },
  { rock: 'limestone-rock', floor: 'limestone-floor', fr: 'Calcaire profond', en: 'Deep limestone', tier: 2, seconds: 7, span: 6, color: 0x343a37, floorColor: 0x6d736a, gas: 0.006, water: 0.02 },
  { rock: 'granite', floor: 'granite-floor', fr: 'Granite', en: 'Granite', tier: 3, seconds: 10, span: 7, color: 0x362e35, floorColor: 0x63565f, gas: 0.01, water: 0.01 },
  { rock: 'basalt', floor: 'basalt-floor', fr: 'Basalte', en: 'Basalt', tier: 4, seconds: 13, span: 5, color: 0x191f26, floorColor: 0x3e4750, gas: 0.02, water: 0.006 },
];
export const stratumAt = (level: number): Stratum => STRATA[Math.min(-level, STRATA.length) - 1]!;

export const GROUNDS: GroundDef[] = [
  ...STRATA.flatMap((s, i): GroundDef[] => [
    { id: 128 + i, key: s.rock, name: { fr: s.fr, en: s.en }, solid: true, opaque: true, unbuildable: true, rock: { tier: s.tier, seconds: s.seconds, span: s.span, leaves: s.floor }, color: s.color },
    { id: 136 + i, key: s.floor, name: { fr: `Galerie (${s.fr.toLowerCase()})`, en: `Gallery (${s.en.toLowerCase()})` }, step: 'stone', color: s.floorColor },
  ]),
  // Fallen from the roof: loose, so that hands are enough. What it leaves is the floor of its depth.
  { id: 144, key: 'fallen-rock', name: { fr: 'Éboulement', en: 'Cave-in' }, solid: true, opaque: true, unbuildable: true, rock: { tier: 1, seconds: 3, span: 3, leaves: 'gallery' }, color: 0x454d49 },
];

/**
 * Ores of the depths. `levels`: first and last depth; `countries`: landscapes above, and how much more often there; `height`: -1 under
 * the hollows, 1 under the heights. `tier` is that of the pick.
 */
export type Ore = { item: string; seam: string; fr: string; en: string; tier: Tier; levels: readonly [number, number]; weight: number; countries: Partial<Record<BiomeKey, number>>; height: -1 | 0 | 1; color: number };
export const ORES: readonly Ore[] = [
  { item: 'coal', seam: 'seam-coal', fr: 'Veine de charbon', en: 'Coal seam', tier: 1, levels: [1, 3], weight: 5, countries: { industrial: 3, forest: 2, wetland: 1.5 }, height: -1, color: 0x14191c },
  { item: 'galena', seam: 'seam-galena', fr: 'Filon de galène', en: 'Galena vein', tier: 1, levels: [1, 3], weight: 3, countries: { upland: 2, wetland: 1.5 }, height: 0, color: 0x9fb0c0 },
  { item: 'copper-ore', seam: 'seam-copper', fr: 'Filon de cuivre', en: 'Copper vein', tier: 1, levels: [1, 4], weight: 4, countries: { upland: 2, desert: 3, industrial: 1.5 }, height: 1, color: 0xb0764a },
  { item: 'iron-ore', seam: 'seam-iron', fr: 'Filon de fer', en: 'Iron vein', tier: 2, levels: [2, 5], weight: 5, countries: { heath: 2, wetland: 1.5, snowfield: 2 }, height: -1, color: 0x9a6252 },
  { item: 'tin-ore', seam: 'seam-tin', fr: 'Filon d’étain', en: 'Tin vein', tier: 2, levels: [2, 5], weight: 3, countries: { heath: 2, upland: 2 }, height: 1, color: 0xa9b0a8 },
  { item: 'quartz', seam: 'seam-quartz', fr: 'Filon de quartz', en: 'Quartz vein', tier: 2, levels: [2, 6], weight: 3, countries: { coast: 1.5, desert: 2, snowfield: 2 }, height: 1, color: 0xcfdcdc },
  { item: 'silver', seam: 'seam-silver', fr: 'Filon d’argent', en: 'Silver vein', tier: 3, levels: [3, 15], weight: 2, countries: { upland: 2, desert: 2, snowfield: 2 }, height: 1, color: 0xd6dfe2 },
  { item: 'bauxite', seam: 'seam-bauxite', fr: 'Poche de bauxite', en: 'Bauxite pocket', tier: 2, levels: [3, 5], weight: 4, countries: { plain: 2, farmland: 2, desert: 2 }, height: -1, color: 0xa4684a },
  { item: 'spodumene', seam: 'seam-spodumene', fr: 'Filon de spodumène', en: 'Spodumene vein', tier: 3, levels: [4, 15], weight: 3, countries: { upland: 2, heath: 2, forest: 1.5 }, height: 1, color: 0xa8c0a0 },
  { item: 'ilmenite', seam: 'seam-ilmenite', fr: 'Filon d’ilménite', en: 'Ilmenite vein', tier: 3, levels: [5, 15], weight: 3, countries: { coast: 2, snowfield: 2, upland: 1.5 }, height: 0, color: 0x7a8290 },
];
export const oreOf = (item: string): Ore | undefined => ORES.find((o) => o.item === item);

/** Litres a minute that a spring gives: what one pump can hold back. */
export const SPRING = [20, 90] as const;
/** What the instruments see, in tiles and in levels. */
export const INSTRUMENTS = {
  'ore-detector': { range: 48, levels: 2, spread: 10, drainWh: 0.4 },
  'prospecting-hammer': { range: 24, levels: 0, spread: 40, drainWh: 0 },
  'hand-auger': { range: 10, levels: 1, spread: 64, drainWh: 0 },
} as const;
export type Instrument = keyof typeof INSTRUMENTS;
/** Chance, for each tile dug in coal, of a pocket of gas. */
export const COAL_GAS = 0.05;
/** Lamps, by key: minutes they burn, and what fills them again. A naked flame lights the gas. */
export const LAMPS: Record<string, { minutes: number; fuel?: string; naked?: true; tiles: number }> = {
  torch: { minutes: 20, naked: true, tiles: 5 },
  'oil-lantern': { minutes: 60, fuel: 'rapeseed-fuel', naked: true, tiles: 6 },
  'safety-lamp': { minutes: 90, fuel: 'rapeseed-fuel', tiles: 4.5 },
  headlamp: { minutes: 120, fuel: 'charged-cell', tiles: 8 },
};
