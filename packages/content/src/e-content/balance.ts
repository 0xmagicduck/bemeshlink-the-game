import type { DamageKind, Tier } from '@bml/shared';

/**
 * The figures of the game, and the pure functions that use them. Reasons in docs/DECISIONS.md, heading "Contenu et équilibrage".
 * Server and client import them from '@bml/content/e-content/balance': one rule, one place.
 */
const at = <T>(table: readonly T[], tier: Tier): T => table[tier - 1]!;

// Gathering and wear
/** How much faster each tier works. Seconds in the data are those of the minimum tool. */
export const TOOL_SPEED = [1, 1.5, 2.2, 3.2, 4.5] as const;
/** Blows before a tool, a weapon or a piece of armour is worn out. */
export const TOOL_USES = [80, 200, 500, 1000, 1800] as const;
/** Each skill level takes this off the time: 20 levels are worth about one tier. */
export const SPEED_PER_LEVEL = 0.02;
export const MAX_LEVEL = 20;

/** Seconds of one blow. `tool`: tier of the one in hand if it is of the kind asked. Undefined when it is missing or too weak; a kind asked without a tier means the first. */
export function gatherSeconds(gather: { seconds: number; tool?: string; tier?: Tier }, tool: Tier | undefined, level: number): number | undefined {
  const needed = gather.tier ?? (gather.tool ? 1 : undefined);
  if (needed !== undefined && (tool ?? 0) < needed) return undefined;
  const faster = needed === undefined ? 1 : at(TOOL_SPEED, tool!) / at(TOOL_SPEED, needed);
  return gather.seconds / (faster * (1 + level * SPEED_PER_LEVEL));
}
/** Best tier each kit can mend, and the value lost to wear that one of them puts back: about two and a half times its own. */
export const REPAIR_KITS: Record<string, { tier: Tier; mends: number }> = { 'repair-kit': { tier: 3, mends: 2.5 }, 'machine-kit': { tier: 5, mends: 18 } };
/** Kits asked to make good as new. Undefined when this kit is not made for that. Whole kits: one waits until it is worth one. */
export function kitsToRepair(kit: string, gear: { tier?: Tier; value?: number }, wornShare: number): number | undefined {
  const k = REPAIR_KITS[kit];
  return k && (gear.tier ?? 1) <= k.tier ? Math.ceil(((gear.value ?? 0) * Math.min(Math.max(wornShare, 0), 1)) / k.mends) : undefined;
}

// Skills and recipes
/** Experience for level n is `SKILL_BASE * n * n`, as in `SkillDef`. */
export const SKILL_BASE = 10;
export const levelAt = (xp: number): number => Math.min(Math.floor(Math.sqrt(Math.max(xp, 0) / SKILL_BASE)), MAX_LEVEL);
/** Level asked by the recipes of each tier, and experience each of them gives: about ten pieces of work lead to the next tier. */
export const RECIPE_LEVEL = [0, 3, 6, 10, 14] as const;
export const RECIPE_XP = [10, 25, 60, 140, 300] as const;
/** Seconds of work, times this by tier: the tables give those of a first try by hand, and fine work is slow. It sets the hours to each radio. */
export const RECIPE_PACE = [1, 1.6, 1.6, 1.8, 2] as const;
export const GATHER_XP = 2;

// Value
/** Labour in the value of what is made. Never above 2: see `BUY_RATE`. */
export const LABOUR = [1.1, 1.25, 1.4, 1.6, 1.8] as const;
/** What a merchant pays at most, and asks at least, as a share of the value. 1.8 x 0.5 < 1.25: whatever is bought then worked sells at a loss. */
export const BUY_RATE = 0.5;
export const SELL_RATE = 1.25;
/** What a merchant gives, in whole cells: he does not take retail what is worth less than one. */
export const merchantPays = (value: number, qty: number, rate: number): number => Math.floor(value * qty * Math.min(rate, BUY_RATE));
export const merchantAsks = (value: number, qty: number): number => Math.max(Math.ceil(value * qty * SELL_RATE), 1);

// Body. Every vital sign goes from 100, fine, to 0.
/** Points lost in a real hour at rest: a day of the game lasts two. */
export const PER_HOUR = { hunger: 12, thirst: 20, fatigue: 14 } as const;
/** Effort: 1 at rest or walking, 1.5 while working, 2 running or fighting. */
export type Effort = 1 | 1.5 | 2;
/** Felt temperatures without harm. */
export const COMFORT = [8, 29] as const;
/** What the body feels: wet clothes lose half of their warmth, and wet skin four degrees. */
export const feltCelsius = (air: number, clothes: number, wet: number): number => air + (clothes > 0 ? clothes * (1 - wet / 2) : clothes) - 4 * wet;
/** Points lost over some seconds. Cold makes hungry, heat makes thirsty. */
export function needsLost(seconds: number, effort: Effort, felt: number): { hunger: number; thirst: number; fatigue: number } {
  const hours = (seconds / 3600) * effort;
  const cold = Math.max(COMFORT[0] - felt, 0);
  const heat = Math.max(felt - COMFORT[1], 0);
  return { hunger: PER_HOUR.hunger * hours * (1 + cold / 20), thirst: PER_HOUR.thirst * hours * (1 + heat / 10), fatigue: PER_HOUR.fatigue * hours };
}
/** Health lost in a minute out of comfort: nothing for five degrees, so that one has time to walk home. */
export function exposureDamage(felt: number): { kind: DamageKind; perMinute: number } | undefined {
  const cold = COMFORT[0] - 5 - felt;
  const heat = felt - COMFORT[1] - 5;
  return cold > 0 ? { kind: 'cold', perMinute: cold * 0.5 } : heat > 0 ? { kind: 'heat', perMinute: heat * 0.5 } : undefined;
}
/** Health lost in a minute when nothing is left. An empty stomach takes fifty minutes to kill, thirst twenty-five. */
export const STARVING = { hunger: 2, thirst: 4 } as const;

// Combat
export const PLAYER_HP = 100;
/** Damage per second expected of a weapon: half as much again for each tier. */
export const weaponDps = (tier: Tier): number => 12 * 1.5 ** (tier - 1);
/** Shares of all pieces, modules and set bonus add up, and never stop more than three quarters. */
export const MAX_RESIST = 0.75;
export const absorbed = (shares: readonly number[]): number => Math.min(shares.reduce((sum, s) => sum + s, 0), MAX_RESIST);
/** Whole points, and a hit always hurts. */
export const damageTaken = (damage: number, shares: readonly number[]): number => Math.max(Math.round(damage * (1 - absorbed(shares))), 1);
/** Creatures by level, 1 to 20. A level 1 falls in three blows; an unarmoured player stands half a minute against it, five seconds against a level 20. */
export const mobHp = (level: number): number => 18 + 12 * level;
export const mobDps = (level: number): number => 3 + 0.85 * level;
export const mobXp = (level: number): number => 5 + 5 * level;
