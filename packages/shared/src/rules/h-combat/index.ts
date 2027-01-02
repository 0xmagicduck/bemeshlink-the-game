import type { DamageKind, GearSlot, ItemStack } from '../../protocol/common.ts';
import { type Vec, deltaX, wrapX } from '../../coords.ts';
import type { ItemDef, MobDef, WeaponDef } from '../../content.ts';
import { FLAG, type PartialComponents } from '../../protocol/entity.ts';
import { type RaidSlot, type War, buildingProtection, warActive } from '../protection.ts';

/** The rules of a fight, used by both sides: the server decides with them, the client foresees and draws with them. */

// ---- Directions: 256 per turn, 0 = east, clockwise -----------------------------------------------------------------
export const dirOf = (from: Vec, to: Vec): number => Math.round((Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / (2 * Math.PI)) * 256) & 255;
export const unit = (dir: number): Vec => ({ x: Math.cos((dir / 128) * Math.PI), y: Math.sin((dir / 128) * Math.PI) });
/** From 0 to 128. */
export const turnBetween = (a: number, b: number): number => Math.abs(((((a - b) % 256) + 384) % 256) - 128);
export const ahead = (from: Vec, dir: number, tiles: number): Vec => ({ x: wrapX(from.x + unit(dir).x * tiles), y: from.y + unit(dir).y * tiles });

/** A body of `radius` within reach of a blow: whoever is on top of you is always in front. */
export function inCone(from: Vec, dir: number, to: Vec, range: number, arc: number, radius = 0.35): boolean {
  const away = Math.hypot(deltaX(from.x, to.x), to.y - from.y);
  if (away > range + radius) return false;
  // Seen from here, a large body fills more than its middle.
  const wide = away > radius ? (Math.asin(radius / away) / Math.PI) * 128 : 128;
  return turnBetween(dirOf(from, to), dir) <= arc + wide;
}
/** Distance from a place to the segment that leaves `from`. */
export function offLane(from: Vec, dir: number, length: number, to: Vec): number {
  const [u, x, y] = [unit(dir), deltaX(from.x, to.x), to.y - from.y];
  const along = Math.min(Math.max(x * u.x + y * u.y, 0), length);
  return Math.hypot(x - u.x * along, y - u.y * along);
}

// ---- Weapons -------------------------------------------------------------------------------------------------------
/** Bare hands. A tool in hand hits a little harder, and wears like at work. */
export const FISTS: WeaponDef = { damage: 5, kind: 'blunt', cooldownMs: 800, range: 1.3, arc: 36, knockback: 0.4, durability: 0 };
export const weaponOf = (item: ItemDef | undefined): WeaponDef => item?.weapon ?? (item?.tool ? { ...FISTS, damage: 5 + 2 * (item.tier ?? 1), kind: item.tool.kind === 'hammer' || item.tool.kind === 'wrench' ? 'blunt' : 'blade' } : FISTS);

/** What is thrown, at a tile within `range`. `fuseMs`: after it has landed. `breaks`: what it does to buildings, against its damage. */
export const THROWN: Record<string, { fuseMs: number; radius: number; speed: number; breaks: number; /** Burns on the ground that long */ burnMs?: number }> = {
  'fire-bottle': { fuseMs: 0, radius: 2.2, speed: 9, breaks: 0.5, burnMs: 5000 },
  'nail-bomb': { fuseMs: 1500, radius: 3, speed: 9, breaks: 1 },
  'demolition-charge': { fuseMs: 8000, radius: 3.5, speed: 4, breaks: 4 },
};
/** Whole at the centre, a third at the edge. */
export const blast = (damage: number, radius: number, away: number): number => (away > radius ? 0 : damage * (1 - (away / radius) * (2 / 3)));

/** Tenths of Wh of one blow or one shot of a weapon with a battery. */
export const SHOT_CHARGE: Record<string, number> = { 'shock-pole': 5, 'coil-gun': 15 };
/** What is left to fire: rounds, or what the battery allows. A new battery is full. */
export const loadedIn = (item: ItemDef, stack: Pick<ItemStack, 'load'>): number =>
  item.battery && SHOT_CHARGE[item.key] ? Math.floor((stack.load ?? item.battery.capacityWh * 10) / SHOT_CHARGE[item.key]!) : (stack.load ?? 0);
export const capacityOf = (item: ItemDef): number => (item.battery && SHOT_CHARGE[item.key] ? Math.floor((item.battery.capacityWh * 10) / SHOT_CHARGE[item.key]!) : (item.weapon?.ranged?.magazine ?? 0));

/** What comes out of a weapon that is sold or falls apart. */
export const roundsIn = (item: ItemDef, { load, ref }: Pick<ItemStack, 'load' | 'ref'>): ItemStack[] => (item.weapon?.ranged && !item.battery && load && ref ? [{ item: ref, qty: load }] : []);

/** Blows come over a network: one may be that early, never two in a row. Returns when the next one is allowed, or nothing. */
export const EARLY_MS = 120;
export const nextBlow = (ready: number, now: number, cooldownMs: number): number | undefined => (now < ready - EARLY_MS ? undefined : Math.max(ready, now) + cooldownMs);

// ---- Damage --------------------------------------------------------------------------------------------------------
/** Somebody who did not see it coming. Never a draw: it has to be earned. */
export const SURPRISE = 2;
/** A weapon held across stops this much of what comes from the front; raised at the last moment, all of it. */
export const BLOCK = { share: 0.6, arc: 64, parryMs: 250, /** From one guard raised to the next that may parry: drumming is not a reflex */ againMs: 1000, speed: 0.5 } as const;
export const SNEAK_SPEED = 0.5;
/** Bent down, on his own feet: nobody is discreet in a saddle. */
export const sneaks = (c: PartialComponents): boolean => !!((c.flags ?? 0) & FLAG.sneaking) && !c.ride;

/** Share of each of the pieces worn, then the bonus of a whole set. Not rounded, not capped: see `damageTaken`. */
export function armourShares(worn: readonly (ItemDef | undefined)[], sets: readonly { key: string; pieces: readonly string[]; bonus: { resist?: Partial<Record<DamageKind, number>> } }[], kind: DamageKind): number[] {
  const shares = worn.map((i) => i?.armor?.resist[kind] ?? 0);
  for (const s of sets) if (s.bonus.resist?.[kind] && s.pieces.every((p) => worn.some((i) => i?.key === p))) shares.push(s.bonus.resist[kind]!);
  return shares;
}
/** Resistance of a creature or a wall: 1 stops all, below 0 hurts more. A machine does not bleed at all. */
export const resisted = (amount: number, resist: Partial<Record<DamageKind, number>> | undefined, kind: DamageKind): number => {
  const share = resist?.[kind] ?? 0;
  return share >= 1 ? 0 : Math.max(Math.round(amount * (1 - share)), 1);
};

export const WOUNDS = {
  bleeding: { everyMs: 3000, damage: 2, kind: 'bleed', ms: 45_000 },
  poison: { everyMs: 2000, damage: 2, kind: 'poison', ms: 20_000 },
  burn: { everyMs: 1000, damage: 3, kind: 'fire', ms: 4000 },
  fracture: { everyMs: 0, damage: 0, kind: 'fall', ms: 120_000 },
  /** Bitten in the leg: it passes. */
  lame: { everyMs: 0, damage: 0, kind: 'bleed', ms: 6000 },
} as const satisfies Record<string, { everyMs: number; damage: number; kind: DamageKind; ms: number }>;
export type Wound = keyof typeof WOUNDS;
export const LIMP = 0.65;
/** What a blow leaves behind, from what went through the armour: a deep cut bleeds, a heavy shock breaks. */
export function woundOf(kind: DamageKind, through: number): Wound | undefined {
  if (kind === 'bleed') return 'bleeding';
  if (kind === 'poison' || kind === 'fire') return through > 0 ? (kind === 'fire' ? 'burn' : 'poison') : undefined;
  if (kind === 'blade' || kind === 'pierce') return through >= 14 ? 'bleeding' : undefined;
  return (kind === 'fall' || kind === 'crush') && through >= 30 ? 'fracture' : undefined;
}

// ---- War -----------------------------------------------------------------------------------------------------------
/** Why this building cannot be damaged by this player. `sides`: the clans he fights for, one per war, his own included. */
export function raidProtection(wars: Iterable<War & { slot: RaidSlot }>, sides: readonly number[], owners: readonly number[], now: number): string | undefined {
  let why: string | undefined = 'protection.noWar';
  for (const w of wars) {
    const faces = (a: number, b: number): boolean => sides.includes(a) && owners.includes(b);
    if (!warActive(w, now) || !(faces(w.a, w.b) || faces(w.b, w.a))) continue;
    why = buildingProtection(w, now);
    if (!why) return undefined;
  }
  return why;
}

// ---- Creatures -----------------------------------------------------------------------------------------------------
/** A creature gathers itself before it strikes: time to step aside. */
export const windupOf = (def: Pick<MobDef, 'behavior' | 'attack'>): number => ({ ambush: 250, charge: 750, mow: 300, patrol: 500, hover: 500, shooter: 700, listener: 900 })[def.behavior] ?? Math.min(def.attack.cooldownMs / 3, 450);

/** Where the attack of a boss lands. Drawn on the ground while it winds up, and struck there: what one sees is what one gets. */
export type Tell =
  | { shape: 'lane'; /** Half its width */ wide: number; /** Runs through it */ dash?: boolean; push: number }
  | { shape: 'cone'; arc: number; push: number }
  /** Around the boss, or under those it aims at. `hole`: safe inside. */
  | { shape: 'disc'; radius?: number; hole?: number; at?: 'self' | 'targets'; count?: number; push: number };
/** A boar that has lowered its head: the lane it runs through, as long as it is drawn. */
export const RUN = { shape: 'lane', wide: 0.6, push: 2.5 } as const satisfies Tell;
export const RUN_TILES = 9;
/** Past its arena by that much, a boss is out of reach of everybody: where its name leaves the screen. */
export const ARENA_EDGE = 6;
export const TELLS: Record<string, Tell> = {
  charge: { shape: 'lane', wide: 1.3, dash: true, push: 3 },
  gore: { shape: 'cone', arc: 40, push: 1.5 },
  'double-charge': { shape: 'lane', wide: 1.3, dash: true, push: 3 },
  trample: { shape: 'disc', at: 'self', push: 2 },
  'reap-row': { shape: 'lane', wide: 2, dash: true, push: 1 },
  'straw-blast': { shape: 'cone', arc: 32, push: 4 },
  'stubble-fire': { shape: 'disc', radius: 1.8, at: 'targets', count: 5, push: 0 },
  'home-on-signal': { shape: 'lane', wide: 1.6, dash: true, push: 2 },
  sweep: { shape: 'cone', arc: 90, push: 2 },
  feedback: { shape: 'disc', hole: 4.5, at: 'self', push: 0 },
  'white-noise': { shape: 'disc', radius: 3, at: 'targets', count: 4, push: 0 },
  'drop-load': { shape: 'disc', radius: 2.3, at: 'targets', count: 2, push: 1 },
  'magnet-pull': { shape: 'disc', at: 'self', push: -9 },
  'swing-jib': { shape: 'cone', arc: 28, push: 4 },
  howl: { shape: 'disc', at: 'self', push: 0 },
  hamstring: { shape: 'cone', arc: 30, push: 0 },
  encircle: { shape: 'disc', radius: 2.6, at: 'targets', count: 1, push: 0 },
  throat: { shape: 'cone', arc: 20, push: 1 },
};
/** Is this body under the blow announced at `at`? */
export function struck(tell: Tell, at: Vec, dir: number, range: number, body: Vec, radius = 0.3): boolean {
  if (tell.shape === 'cone') return inCone(at, dir, body, range, tell.arc, radius);
  if (tell.shape === 'lane') return offLane(at, dir, range, body) <= tell.wide + radius;
  const away = Math.hypot(deltaX(at.x, body.x), body.y - at.y);
  return away <= (tell.radius ?? range) + radius && away >= (tell.hole ?? 0);
}
/** The time left before it lands travels in the `power` of the effect `tell.<key>`, by steps that fit in a byte. */
export const TELL_STEP_MS = 20;

/** Phase of a boss from its health: the last one whose share is above. */
export const phaseAt = (phases: readonly { below: number }[], share: number): number => phases.reduce((at, p, i) => (share <= p.below ? i : at), 0);

/** Of a place to spawn: nobody must see something appear. */
export const SPAWN_RING = [28, 44] as const;
export const SPAWN_UNDER = [14, 30] as const;

// ---- Merchants -----------------------------------------------------------------------------------------------------
export type Stock = { left: number; /** When the next one comes */ at: number };
/** One comes back at each `everyMs`, up to the full stock: computed, so that it also works while the zone sleeps. */
export function restock(s: Stock, full: number, everyMs: number, now: number): Stock {
  if (s.left >= full || now < s.at) return s;
  const came = 1 + Math.floor((now - s.at) / everyMs);
  return { left: Math.min(s.left + came, full), at: s.at + came * everyMs };
}

/** Whole cells for so many of one thing, from the thousandths one is worth. Both sides count with it: the price read is the price paid. */
export const paid = (each: number, qty: number): number => Math.floor((each * qty) / 1000);

export const ARMOUR_SLOTS: readonly GearSlot[] = ['head', 'body', 'hands', 'legs', 'feet'];
