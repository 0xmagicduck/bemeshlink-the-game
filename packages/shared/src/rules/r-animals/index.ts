import type { AnimalDef } from '../../content.ts';
import type { Pos, Vec } from '../../coords.ts';
import type { Rng } from '../rng.ts';
import { DAY_MS } from '../time.ts';

/**
 * Owned by lot R. An animal is an entity of kind `animal`: where it is, what it carries and the state below travel and
 * are saved with it. Hunger, age and production are computed from dates, never replayed tick by tick.
 */
export type AnimalTraits = { /** 0..100 each, inherited with a ceiling */ hardiness: number; yield: number; temper: number; /** Index of its coat */ coat: number };
/** Private state (`ctx.data`), only read by lot R. The register of births is the `animals` table. */
export type AnimalState = {
  keeper?: number;
  /** Who has been feeding it lately: it is his once it trusts him enough. */
  friend?: number;
  /** 0..100 at the date `at`, with everything else that varies. */
  trust: number;
  food: number;
  water: number;
  warmth: number;
  health: number;
  at: number;
  bornAt: number;
  /** Last time it was fed by hand: trust takes time. */
  fedAt: number;
  /** When each product was last taken, by item key. Moved forward by the days it went hungry. */
  taken: Record<string, number>;
  ill?: boolean;
  /** Carrying young until then, by this father. */
  dueAt?: number;
  sire?: { id: number; name?: string; traits: AnimalTraits; parents: number[] };
  parents: number[];
  /** What they were called, for the one who keeps the line. */
  names?: string[];
  traits: AnimalTraits;
  /** It grazes and sleeps around here. */
  home: Pos;
  /** 0..100, of a mount, at the date `restedAt`. */
  stamina: number;
  restedAt: number;
  /** A fright holds it back until then. Kept here, for it may cross a border meanwhile. */
  calmAt?: number;
  /** Loft where a pigeon was raised, the only place it flies to, and who raised it there. */
  nest?: Pos & { loft: number; name: string; raiser: number };
  /** Since when it has lived beside the one that could become its own. */
  nestlingSince?: number;
};

/** It calls somebody its keeper from this trust on, accepts to breed and gives its milk from the next one. */
export const KEEPS = 30;
export const TRUSTS = 45;
/** A full belly lasts two game days. */
const DRAIN = 50;
const RESERVES_DAYS = 100 / DRAIN;
export const TRAIT_CEILING = 95;

const clamp = (v: number, lo = 0, hi = 100): number => Math.min(hi, Math.max(lo, v));
export const ageDays = (s: Pick<AnimalState, 'bornAt'>, now: number): number => (now - s.bornAt) / DAY_MS;
export const isAdult = (def: AnimalDef, s: Pick<AnimalState, 'bornAt'>, now: number): boolean => ageDays(s, now) >= def.grownDays;
export const ageOf = (def: AnimalDef, s: Pick<AnimalState, 'bornAt'>, now: number): 'young' | 'adult' | 'old' =>
  !isAdult(def, s, now) ? 'young' : ageDays(s, now) >= def.lifeDays * 0.8 ? 'old' : 'adult';

/** What the place offered since `s.at`, in units (an armful, a bucket), and how cold it was there: 0 mild, 1 deadly. */
export type Keep = { food: number; water: number; cold: number };
export type Lived = { state: AnimalState; /** Units really taken from the place */ eaten: number; drunk: number; /** Its health ran out: it goes */ leaves: boolean };

/** What one unit brings to this animal. 0 for one that finds its own food, like bees. */
export const ration = (perDay: number): number => (perDay > 0 ? DRAIN / perDay : 0);
/** Units it would take to have lacked nothing since then. */
export const appetite = (def: AnimalDef, s: AnimalState, now: number): { food: number; water: number } => {
  const days = Math.max(0, now - s.at) / DAY_MS;
  const wanted = (level: number, perDay: number): number => (perDay > 0 ? Math.max(0, Math.floor((100 - level + DRAIN * days) / ration(perDay))) : 0);
  return { food: wanted(s.food, def.foodPerDay), water: wanted(s.water, def.waterPerDay) };
};

/**
 * From `s.at` to `now` in one step, whatever the distance: a zone that wakes up after a week calls it once per animal.
 * Nobody dies of it: at the end of its strength an animal goes back to the wild, which is `leaves`.
 */
export function live(def: AnimalDef, s: AnimalState, now: number, keep: Keep): Lived {
  const days = Math.max(0, now - s.at) / DAY_MS;
  const need = (level: number, perDay: number, offered: number): { level: number; used: number; lacked: number } => {
    if (perDay <= 0) return { level: 100, used: 0, lacked: 0 };
    const used = Math.min(Math.max(0, Math.floor(offered)), Math.max(0, Math.floor((100 - level + DRAIN * days) / ration(perDay))));
    const left = level + used * ration(perDay) - DRAIN * days;
    return { level: clamp(left), used, lacked: Math.min(days, Math.max(0, -left / DRAIN)) };
  };
  const food = need(s.food, def.foodPerDay, keep.food);
  const water = need(s.water, def.waterPerDay, keep.water);
  const frail = 1.5 - s.traits.hardiness / 100;
  // A wild one has always managed.
  const hard = s.keeper === undefined ? 0 : Math.max(food.lacked, water.lacked);
  const cold = s.keeper === undefined ? 0 : keep.cold * days;
  const worn = (hard * 6 + cold * 4 + (s.ill ? days * 5 : 0)) * frail;
  const health = clamp(s.health - worn + (hard === 0 && !s.ill ? (days - cold) * 20 : 0));
  return {
    eaten: food.used,
    drunk: water.used,
    leaves: health <= 0,
    state: {
      ...s,
      at: Math.max(s.at, now),
      food: food.level,
      water: water.level,
      warmth: clamp(100 - keep.cold * 100),
      health,
      trust: clamp(s.trust - hard * 8),
      // What grew back while it starved is not there.
      taken: hard > 0 ? Object.fromEntries(Object.entries(s.taken).map(([k, at]) => [k, Math.min(now, at + hard * DAY_MS)])) : s.taken,
    },
  };
}

/** Game days an average animal holds with nothing at all, before it leaves. */
export const holdsDays = (s: AnimalState): number => RESERVES_DAYS + 100 / (6 * (1.5 - s.traits.hardiness / 100));

/** One game day of risk: thirst, cold, crowding and old age make it likely, hardiness does the rest. `draw` is 0..1. */
export const fallsIll = (s: AnimalState, crowd: number, old: boolean, draw: number): boolean =>
  !s.ill && draw < (0.01 + (s.water < 20 || s.food < 20 ? 0.06 : 0) + (s.warmth < 50 ? 0.06 : 0) + (old ? 0.03 : 0) + Math.max(0, crowd - 1) * 0.1) * (1.6 - s.traits.hardiness / 100);

type Trusting = { trust: number; traits: Pick<AnimalTraits, 'temper'> };
const trustOfMeal = (def: AnimalDef, s: Trusting, skill: number): number => def.taming.trust * (1 + skill * 0.02) * (0.75 + s.traits.temper / 200);
/** Trust for one meal from the hand. Nothing more until `everyMinutes` have passed: it eats, and waits to see. */
export const trustGained = (def: AnimalDef, s: AnimalState, now: number, skill = 0): number => (now - s.fedAt < def.taming.everyMinutes * 60_000 ? 0 : trustOfMeal(def, s, skill));
/** What more trust will open, and how many meals that count it still takes. Nothing once it has all been earned. */
export function nextTrust(def: AnimalDef, s: Trusting, skill = 0): { opens: 'keeps' | 'mates' | 'tack' | 'rides'; meals: number } | undefined {
  const steps = [['keeps', KEEPS], [def.carrier ? 'tack' : 'mates', TRUSTS], ['rides', def.carrier?.trust ?? 0]] as const;
  const next = steps.find(([, trust]) => s.trust < trust);
  return next && { opens: next[0], meals: Math.ceil((next[1] - s.trust) / trustOfMeal(def, s, skill)) };
}

/** Closer than cousins: same animal, parent and child, or a parent in common. */
export const akin = (a: { id: number; parents: number[] }, b: { id: number; parents: number[] }): boolean =>
  a.id === b.id || a.parents.includes(b.id) || b.parents.includes(a.id) || a.parents.some((p) => b.parents.includes(p));

/**
 * The whole rule of breeding: a young one is half its mother and half its father, give or take a little, and a shade better the
 * further they are from the ceiling. Close kin only ever lose. One in eight wears a coat nobody expected.
 */
export function inherit(a: AnimalTraits, b: AnimalTraits, kin: boolean, coats: number, rng: Rng): AnimalTraits {
  const mix = (x: number, y: number): number => {
    const mean = (x + y) / 2;
    const draw = rng.next() * 12 - 4;
    return Math.round(clamp(kin ? mean - 2 - rng.next() * 8 : mean + (draw > 0 ? (draw * (TRAIT_CEILING - mean)) / 60 : draw), 1, TRAIT_CEILING));
  };
  return { hardiness: mix(a.hardiness, b.hardiness), yield: mix(a.yield, b.yield), temper: mix(a.temper, b.temper), coat: rng.chance(1 / 8) ? rng.int(0, coats - 1) : rng.chance(0.5) ? a.coat : b.coat };
}
/** Born in the wild: nothing special, which is why breeding is worth it. */
export const wildTraits = (coats: number, rng: Rng): AnimalTraits => {
  const t = (): number => Math.round(20 + (rng.next() + rng.next()) * 20);
  return { hardiness: t(), yield: t(), temper: t(), coat: rng.int(0, coats - 1) };
};

/** i18n key of what stops these two, or nothing. */
export function matchRefusal(def: AnimalDef, a: AnimalState, b: AnimalState, now: number, heads: number): string | undefined {
  if (!def.breeding) return 'animals.noBreeding';
  if (!isAdult(def, a, now) || !isAdult(def, b, now)) return 'animals.tooYoung';
  if (a.dueAt !== undefined || b.dueAt !== undefined) return 'animals.expecting';
  if (a.trust < TRUSTS || b.trust < TRUSTS) return 'animals.noTrust';
  if (a.health < 60 || b.health < 60 || a.food < 50 || b.food < 50) return 'animals.tooWeak';
  return heads >= def.breeding.perClaim ? 'animals.crowded' : undefined;
}

type Harvest = NonNullable<AnimalDef['harvest']>[number];
export const readyAt = (def: AnimalDef, s: AnimalState, h: Harvest): number => Math.max(s.taken[h.item] ?? 0, s.bornAt + def.grownDays * DAY_MS) + h.everyHours * 3_600_000;
/** One batch, never several that would have piled up. */
export const harvestQty = (s: AnimalState, h: Harvest, skill = 0): number =>
  Math.max(1, Math.round((h.qty[0] + ((h.qty[1] - h.qty[0]) * s.traits.yield) / 100) * (1 + skill * 0.02) * (s.health < 50 ? 0.5 : 1)));

// ---- Pasture ------------------------------------------------------------------------------------------------------
/** A square of pasture, in tiles, and the armfuls it holds. */
export const CELL = 8;
export const CELL_GRASS = 24;
/** Under this share, its grass turns to bare earth. */
export const WORN = 0.25;
/** Armfuls that grow back in a game day: spring, summer, autumn, winter. */
const REGROWTH = [5, 4, 3, 1] as const;
const grown = (season: number, ms: number): number => ((REGROWTH[season] ?? 3) * Math.max(0, ms)) / DAY_MS;
type Cell = { left: number; at: number };
export const grassAt = (cell: Cell | undefined, season: number, now: number): number => (cell ? Math.min(CELL_GRASS, cell.left + grown(season, now - cell.at)) : CELL_GRASS);
/**
 * What a square gave between two looks of an animal: what stood there, and all that grew meanwhile, since it was eaten as it grew. What
 * is left is written at `now`, so that the next mouth finds no more than that.
 */
export const grazed = (cell: Cell | undefined, season: number, since: number, now: number): number =>
  cell && cell.at >= now ? cell.left : grassAt(cell, season, Math.max(since, cell?.at ?? since)) + grown(season, now - Math.max(since, cell?.at ?? since));

// ---- Mounts --------------------------------------------------------------------------------------------------------
export const STAMINA_TILES = 3000;
/** A mount slows down under this breath: it is told, and shown. */
export const WINDED = 25;
/** Running drains it over `STAMINA_TILES`, a halt gives it back in ten minutes. */
export const tired = (def: AnimalDef, s: AnimalState, tiles: number, now: number): number => {
  const rest = tiles > 0 ? 0 : Math.max(0, now - s.restedAt) / 6000;
  return clamp(s.stamina + rest - (tiles / STAMINA_TILES) * 100 * (100 / (def.carrier?.stamina ?? 100)) * (1.5 - s.traits.hardiness / 100));
};
/** What slows a mount: tired, hungry or hurt, bareback, or a load pulled without a harness. */
export const mountFactor = (s: AnimalState, gear: readonly string[], ridden: boolean, tows: boolean): number =>
  (s.stamina <= 0 ? 0.45 : s.stamina < WINDED ? 0.75 : 1) * (s.food <= 0 || s.water <= 0 || s.health < 30 ? 0.6 : 1) * (ridden && !gear.includes('saddle') ? 0.85 : 1) * (tows && !gear.includes('harness') ? 0.55 : 1);

/** What a fright does. It is braver with a good temper and a rider it knows. */
export function startle(s: AnimalState, strength: number): 'calm' | 'balks' | 'throws' {
  const nerve = s.traits.temper * 0.5 + s.trust * 0.5;
  return strength <= nerve ? 'calm' : strength > nerve + 30 ? 'throws' : 'balks';
}

// ---- Pigeons ------------------------------------------------------------------------------------------------------
/** Tiles per second. Slower than any message in the air, faster than any messenger on the ground. */
const FLIGHT_SPEED = 30;
export const flightMs = (tiles: number, s: AnimalState, wind: number): number => Math.max(60_000, (tiles / (FLIGHT_SPEED * (0.8 + s.traits.yield / 250) * (1 - Math.min(0.4, wind * 0.02)))) * 1000);
/** Chance that it never arrives, 0..0.6: next to nothing within sight of home, then distance, storm, night, and a bird that left hungry. */
export const lossRisk = (tiles: number, s: AnimalState, storm: number, night: boolean): number =>
  clamp((Math.min(0.01, tiles / 100_000) + tiles / 2_000_000 + storm * 0.25 + (night ? 0.08 : 0) + (s.food < 30 ? 0.1 : 0)) * (1.5 - s.traits.hardiness / 100), 0, 0.6);

/** Eight winds, clockwise from the north, for what a dog points at. */
export const WINDS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export const windOf = (from: Vec, to: Vec): (typeof WINDS)[number] => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const [ax, ay] = [Math.abs(dx), Math.abs(dy)];
  const ns = dy < 0 ? 'n' : 's';
  const ew = dx < 0 ? 'w' : 'e';
  return ay > 2.4 * ax ? ns : ax > 2.4 * ay ? ew : `${ns}${ew}`;
};
