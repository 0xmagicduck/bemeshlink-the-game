import { DAY_MS, type Rng, hash } from '@bml/shared';
import { REGIONS } from '@bml/shared/rules/j-director/index';

/**
 * The world without its players, one region at a time: what it holds, who holds it. Nothing here knows the game around: the
 * service feeds it, and `tools/j-director/simulate.ts` runs sixty days of it in a second.
 */
export const FORCES = ['drifters', 'mutes', 'machine'] as const;
export type Force = (typeof FORCES)[number];
/** Levels around 1. `force`: how present each faction is, 0 to 1. `got`: what people did there since the last step. */
export type Region = {
  resources: number;
  wildlife: number;
  force: Record<Force, number>;
  held?: Force;
  /** Said in the chronicle, and not over. */
  bare?: boolean;
  still?: boolean;
  /** Last time somebody was there. */
  seen: number;
  got: { gathered: number; hunted: number } & Partial<Record<Force, number>>;
};
export type Fact = { region: number } & ({ kind: 'taken' | 'left'; force: Force } | { kind: 'bare' | 'green' | 'still' | 'herds' });
/** What touches a region for this step, besides its people. */
export type Push = { march?: Force; good?: boolean; /** A city there is linked: masts attract those who hate them */ linked?: boolean; winter?: boolean };

/** Six hours of the game, half a real one. */
export const STEP_MS = DAY_MS / 4;
const DT = STEP_MS / DAY_MS;
/** By game day. What is gone comes back by a tenth, whatever was taken. */
const REGROW = 0.1;
const MULTIPLY = 0.12;
/** Things gathered, or beasts killed, in a day for the region to empty as fast as it fills. What is scarce is harder to find, so it never ends. */
const GATHERED = 12_000;
const HUNTED = 400;
const GROW = 0.35;
/** Each faction lives off one and fears another: drifters get round the Mutes, the Mutes cut off the machines, the machines chase the drifters. */
const HUNT = 1.1;
/** What a faction that holds too much loses to its own quarrels: without it the whole world ends up beating to one drum. */
const QUARREL = 0.35;
/** Each region suits one of them better, always the same. */
const HOME = 0.3;
const PREY: Record<Force, Force> = { drifters: 'mutes', mutes: 'machine', machine: 'drifters' };
const FEARS: Record<Force, Force> = { mutes: 'drifters', machine: 'mutes', drifters: 'machine' };
const SPREAD = 0.06;
const MARCH = 0.5;
/** Killed in a day to push one back as fast as it comes. */
const ROUTED = 60;
/** There is always somebody left. */
const LAST = 0.02;
export const FLOOR = 0.2;
const HOLD = 0.5;
const LOSE = 0.3;
const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

export const settle = (rng: Rng, now: number): Region => ({
  resources: 0.85 + rng.next() * 0.3, wildlife: 0.8 + rng.next() * 0.4,
  force: { drifters: 0.05 + rng.next() * 0.35, mutes: 0.05 + rng.next() * 0.35, machine: 0.05 + rng.next() * 0.35 },
  seen: now, got: { gathered: 0, hunted: 0 },
});

export const regionAt = (x: number, y: number): number => y * REGIONS + ((x % REGIONS) + REGIONS) % REGIONS;
export function around(region: number): number[] {
  const [x, y] = [region % REGIONS, Math.floor(region / REGIONS)];
  return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].flatMap(([a, b]) => (b! < 0 || b! >= REGIONS ? [] : [regionAt(a!, b!)]));
}

/** Moves the whole world by `STEP_MS`. Everybody reads the state of before: the order of the regions does not count. */
export function step(world: Map<number, Region>, rng: Rng, push: (region: number) => Push = () => ({})): Fact[] {
  const before = new Map([...world].map(([id, r]) => [id, { wildlife: r.wildlife, force: { ...r.force } }]));
  const facts: Fact[] = [];
  for (const [region, r] of world) {
    const p = push(region);
    const was = before.get(region)!;
    const near = around(region).flatMap((id) => before.get(id) ?? []);
    /** What comes from the neighbours, or goes to them. */
    const drift = (of: (n: typeof was) => number): number => (near.length ? near.reduce((sum, n) => sum + of(n), 0) / near.length - of(was) : 0);
    const full = p.good ? 1.4 : 1;
    r.resources = clamp(r.resources + REGROW * DT * (full - r.resources) * (p.winter ? 0.5 : 1) - (REGROW * r.got.gathered * r.resources) / GATHERED, FLOOR, 1.5);
    r.wildlife = clamp(r.wildlife + MULTIPLY * DT * (full - r.wildlife) * (p.winter ? 0.4 : 1) + SPREAD * DT * drift((n) => n.wildlife) - (MULTIPLY * r.got.hunted * r.wildlife) / HUNTED, FLOOR, 1.5);
    const total = FORCES.reduce((sum, f) => sum + was.force[f], 0);
    for (const f of FORCES) {
      const own = was.force[f];
      const chase = HUNT * (was.force[PREY[f]] - was.force[FEARS[f]]);
      const luck = (rng.next() - 0.5) * 1.6;
      const fought = Math.min((r.got[f] ?? 0) / ROUTED, 1);
      const lure = p.linked ? (f === 'mutes' ? 0.06 : f === 'drifters' ? -0.06 : 0) : 0;
      r.force[f] = clamp((own + DT * (own * (GROW * (1 - total) + chase + luck + lure + (FORCES[hash(1907, region) % 3] === f ? HOME : 0) - QUARREL * own) + SPREAD * drift((n) => n.force[f]) + (p.march === f ? MARCH * (1 - own) : 0))) * (1 - 0.5 * fought), LAST, 1);
    }
    r.got = { gathered: 0, hunted: 0 };

    if (r.held && r.force[r.held] < LOSE) {
      facts.push({ region, kind: 'left', force: r.held });
      delete r.held;
    }
    const first = FORCES.reduce((a, b) => (r.force[b] > r.force[a] ? b : a));
    if (first !== r.held && r.force[first] > HOLD) {
      r.held = first;
      facts.push({ region, kind: 'taken', force: first });
    }
    for (const [level, low, high, mark, gone, back] of [[r.resources, 0.45, 0.8, 'bare', 'bare', 'green'], [r.wildlife, 0.45, 0.8, 'still', 'still', 'herds']] as const) {
      if (!r[mark] && level < low) {
        r[mark] = true;
        facts.push({ region, kind: gone });
      } else if (r[mark] && level > high) {
        delete r[mark];
        facts.push({ region, kind: back });
      }
    }
  }
  return facts;
}
/** How likely each is to march there: whoever is strong next door, and not at home here. */
export const pressure = (world: ReadonlyMap<number, Region>, region: number, f: Force): number => (world.get(region)?.held === f ? 0 : around(region).reduce((sum, n) => sum + (world.get(n)?.force[f] ?? 0), 0.3));
/** What the others read: multipliers around 1, in steps of a twentieth so that nothing is published for nothing. */
export function shown(r: Region, march = false): { resources: number; wildlife: number; faction?: string; danger: number } {
  const round = (v: number): number => Math.round(v * 20) / 20;
  const presence = FORCES.reduce((sum, f) => sum + r.force[f], 0);
  return { resources: round(r.resources), wildlife: round(r.wildlife), ...(r.held && { faction: r.held }), danger: round((0.6 + presence * 0.5) * (march ? 1.6 : 1)) };
}
