/** Pure rules of clans, needed by both the client and the server. Import it as '@bml/shared/rules/i-clans/index'. */
import type { Localized } from '../../content.ts';
import type { WAR_GOALS } from '../../protocol/common.ts';
import { ALL_CLAN_PERMISSIONS, CLAN_PERMISSION as P } from '../permissions.ts';
import { WAR_NOTICE_MS, type War, buildingProtection, warActive } from '../protection.ts';

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const MAX_MEMBERS = 64;
export const MAX_ROLES = 16;
/** Percent. Above it, a stall would rather go elsewhere, and so would the clan. */
export const MAX_TAX = 30;
export const INVITE_MS = DAY;
export const PROPOSAL_MS = 7 * DAY;
/** How long the other side is warned that a word given is taken back. */
export const BREAK_NOTICE_MS = DAY;
export const TRUCE_MS = 7 * DAY;
/** From its first raid window to the day it dies out by itself. */
export const WAR_MS = 7 * DAY;
export const WAR_TARGET = 30;
export const MAX_WARS = 3;
export const PACT_DAYS = { min: 1, max: 90 } as const;
/** Same victim again sooner: no point. Nobody wins a war at the door of a bed. */
export const SAME_VICTIM_MS = 30 * 60_000;
/** Slots of a treasury: what fits in `clan.state`. */
export const TREASURY_SLOTS = 120;
/** Lines a clan ledger keeps: a few months of a busy clan. */
export const LEDGER_LINES = 2000;

/** As far as the core carries a voice: words between clans and invitations go no further without a radio. */
export const VOICE_TILES = 20;

/** Cells a clan may call its own. */
export const territoryLimit = (members: number): number => 2 + members;

/** Cloth of a pennant. The value is stored: append only. Never the red of the radio. */
export const CLAN_COLORS: readonly { color: number; name: Localized }[] = [
  { color: 0xd8bd72, name: { fr: 'Paille', en: 'Straw' } },
  { color: 0xe89f42, name: { fr: 'Ambre', en: 'Amber' } },
  { color: 0xc98058, name: { fr: 'Rouille', en: 'Rust' } },
  { color: 0xb37f53, name: { fr: 'Noyer', en: 'Walnut' } },
  { color: 0x86a656, name: { fr: 'Mousse', en: 'Moss' } },
  { color: 0x4d9c78, name: { fr: 'Sapin', en: 'Fir' } },
  { color: 0x78bba2, name: { fr: 'Vert-de-gris', en: 'Verdigris' } },
  { color: 0x76a5bf, name: { fr: 'Guède', en: 'Woad' } },
  { color: 0xb08ebb, name: { fr: 'Prune', en: 'Plum' } },
  { color: 0xded8bd, name: { fr: 'Chaux', en: 'Lime' } },
];
export const validColor = (color: number): boolean => CLAN_COLORS.some((c) => c.color === color);

/** Same name for whoever reads quickly: case, accents, spaces and signs do not count. */
export const clanKey = (name: string): string => name.normalize('NFKD').replaceAll(/\p{M}/gu, '').toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');
export const validName = (name: string): boolean => name.length <= 24 && clanKey(name).length >= 3;
/** As written on the pennant. Undefined: not a tag. */
export const cleanTag = (tag: string): string | undefined => {
  const t = tag.trim().toUpperCase();
  return /^[A-Z0-9]{2,5}$/.test(t) ? t : undefined;
};

/** Roles of a new clan, by rank. Their names are keys, translated by the client until somebody renames them. */
export const FIRST_ROLES = [
  { name: 'clan.role.leader', rank: 0, permissions: ALL_CLAN_PERMISSIONS },
  { name: 'clan.role.officer', rank: 10, permissions: ALL_CLAN_PERMISSIONS & ~(P.settings | P.war | P.economy) },
  { name: 'clan.role.member', rank: 20, permissions: P.build | P.chestTake | P.treasuryDeposit | P.channelTalk },
] as const;

/** What each one gets of `qty`, by weight, and what does not divide. */
export function shareOut(qty: number, weights: readonly number[]): { parts: number[]; left: number } {
  const total = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => (total ? Math.floor((qty * w) / total) : 0));
  return { parts, left: qty - parts.reduce((a, b) => a + b, 0) };
}

// ---- War -----------------------------------------------------------------------------------------------------------
export type WarGoal = (typeof WAR_GOALS)[number];
export type Side = { war: number; clan: number };
type Front = War & { id: number };

/** A member is in the wars of the day he joined, and in those declared since, wherever he has gone. */
export const opposed = (wars: Iterable<Front>, one: readonly Side[], other: readonly Side[], now: number): Front | undefined => {
  for (const w of wars) {
    if (!warActive(w, now)) continue;
    const [a, b] = [one.find((s) => s.war === w.id)?.clan, other.find((s) => s.war === w.id)?.clan];
    if (a !== undefined && b !== undefined && a !== b) return w;
  }
  return undefined;
};
export type Tie = 'clan' | 'alliance' | 'pact' | undefined;
/** Who may strike whom, as a refusal to display. An open war comes before anything else. */
export const personVeto = (war: War | undefined, tie: Tie): string | undefined => (war || !tie ? undefined : tie === 'clan' ? 'protection.clan' : tie === 'alliance' ? 'protection.ally' : 'protection.pact');
/** A wall. `own`: the attacker built it, or may take it down by hand. */
export const wallVeto = (war: War | undefined, now: number, own: boolean, tie: Tie): string | undefined => (own ? undefined : tie === 'clan' ? 'protection.clan' : buildingProtection(war, now));

/** Points of what falls. Walls are only in the way. */
export const razePoints = (category: string): number => ({ treasury: 10, claim: 8, storage: 3, radio: 3, power: 3, workshop: 3 })[category] ?? 1;
export const KILL_POINTS = 2;

export type Outcome = 'attacker' | 'defender' | 'spent';
/** Why a war is over, or nothing. Time alone gives the victory to nobody. */
export const warOutcome = (w: { attackerScore: number; defenderScore: number; target: number; endsAt: number }, now: number): Outcome | undefined =>
  w.attackerScore >= w.target ? 'attacker' : w.defenderScore >= w.target ? 'defender' : now >= w.endsAt ? 'spent' : undefined;

/** May a war be declared with what binds the two clans today? Only a word about to lapse lets it through. */
export const bound = (relation: { kind: 'alliance' | 'pact'; until?: number } | undefined, now: number): boolean => relation !== undefined && (relation.kind === 'alliance' || (relation.until ?? Infinity) > now + WAR_NOTICE_MS);

/** Shortest pact worth offering to a clan one is already bound to until `until`: a new word never shortens the old one. */
export const leastPact = (until: number | undefined, now: number): number => Math.max(PACT_DAYS.min, Math.floor(((until ?? now) - now) / DAY) + 1);

/** Next opening and closing of the daily window, from `now`. Inside it, `opens` is in the past. */
export function nextRaid(slot: { startMinute: number; minutes: number }, war: { startsAt: number; endsAt: number }, now: number): { opens: number; closes: number } | undefined {
  if (now >= war.endsAt) return undefined;
  const MINUTE = 60_000;
  const from = Math.max(now, war.startsAt);
  let opens = Math.floor(from / DAY) * DAY + slot.startMinute * MINUTE - DAY;
  while (opens + slot.minutes * MINUTE <= from) opens += DAY;
  const at = Math.max(opens, war.startsAt);
  return at < war.endsAt ? { opens: at, closes: Math.min(opens + slot.minutes * MINUTE, war.endsAt) } : undefined;
}
