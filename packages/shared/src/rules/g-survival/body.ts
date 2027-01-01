/** What a body feels settles slowly: one has time to walk home. Degrees felt by the body for a vital sign of 0 to 100, 50 comfortable. */
const MIDDLE = 18.5;
const DEGREES = 0.6;
export const warmthOf = (felt: number): number => Math.min(Math.max(50 + (felt - MIDDLE) / DEGREES, 0), 100);
export const feltOf = (warmth: number): number => MIDDLE + (warmth - 50) * DEGREES;
/** Warmth outside of this is a discomfort: 8 and 29 degrees. */
export const COMFORTABLE = [32, 68] as const;
/** A body half adapts to the air in two minutes. */
const HALF_MS = 120_000;
export const settle = (warmth: number, felt: number, ms: number): number => {
  const to = warmthOf(felt);
  return to + (warmth - to) * 0.5 ** (ms / HALF_MS);
};

/** Wounds and ills, as buffs. `perMinute`: health lost. They pass with time; what cures them is in `consume.cures`. */
export const ILLS: Record<string, { seconds: number; perMinute?: number; kind?: 'bleed' | 'poison'; speed?: number; /** What it turns into, left alone */ becomes?: string }> = {
  bleeding: { seconds: 480, perMinute: 3, kind: 'bleed', becomes: 'infection' },
  fracture: { seconds: 3600, speed: 0.6 },
  burn: { seconds: 1200, speed: 0.9 },
  infection: { seconds: 2400, perMinute: 1, kind: 'poison', speed: 0.9 },
  poison: { seconds: 120, perMinute: 10, kind: 'poison' },
  pain: { seconds: 600, speed: 0.9 },
  heatstroke: { seconds: 900, speed: 0.75 },
  frostbite: { seconds: 1800, speed: 0.75 },
};
/** What a blow of this kind and strength leaves, with its chance. */
export function woundOf(kind: string, amount: number): { key: string; chance: number } | undefined {
  if ((kind === 'blade' || kind === 'pierce') && amount >= 12) return { key: 'bleeding', chance: Math.min(amount / 60, 0.8) };
  if ((kind === 'fall' || kind === 'crush') && amount >= 15) return { key: 'fracture', chance: Math.min(amount / 50, 0.9) };
  if (kind === 'fire' && amount >= 8) return { key: 'burn', chance: 0.5 };
  if (kind === 'poison' && amount >= 5) return { key: 'poison', chance: 0.6 };
  if (kind === 'blunt' && amount >= 20) return { key: 'pain', chance: 0.4 };
  return undefined;
}
/** Good moods: shares of what is lost, or gained. */
export const MOODS: Record<string, { hunger?: number; fatigue?: number; heal?: number }> = { fed: { hunger: 0.6 }, awake: { fatigue: 0.4 }, cheered: { heal: 1.5 } };

/** Points of fatigue given back in a minute: sitting on the ground, then by tier of bed. */
export const REST_PER_MINUTE = [3, 6, 9, 12, 14, 16] as const;
/** Health given back in a minute to whoever is neither hungry, thirsty nor hurt. */
export function healPerMinute(v: { hunger: number; thirst: number }, resting: boolean): number {
  return v.hunger < 30 || v.thirst < 30 ? 0 : resting ? 6 : 2;
}
/** An exhausted body drags its feet. */
export const tiredSpeed = (fatigue: number): number => (fatigue <= 0 ? 0.6 : fatigue < 20 ? 0.85 : 1);
/** A vital sign is shown from there down. */
export const SHOWN = 75;
export const LOW = 25;
