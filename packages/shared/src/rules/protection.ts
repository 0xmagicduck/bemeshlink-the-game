const MINUTE = 60_000;
export const BEGINNER_MS = 24 * 60 * MINUTE;
export const RESPAWN_INVULNERABLE_MS = MINUTE;
export const COMBAT_MS = MINUTE;
/** An avatar stays this long after a disconnection in combat. */
export const COMBAT_LOGOUT_MS = MINUTE;
/** A base is shielded this long after its last defender left, so that disconnecting is not a parry. */
export const OFFLINE_SHIELD_DELAY_MS = 15 * MINUTE;
export const WAR_NOTICE_MS = 24 * 60 * MINUTE;
export const RAID_SLOT_MINUTES = { min: 60, max: 240 } as const;

/** Real UTC time of day, not the two hour game day: players have to be able to be there. */
export type RaidSlot = { startMinute: number; minutes: number };
export type War = { a: number; b: number; startsAt: number; endsAt: number; slot: RaidSlot };
export type Shield = { beginnerUntil: number; invulnerableUntil: number };

export const validSlot = (s: RaidSlot): boolean => Number.isInteger(s.startMinute) && s.startMinute >= 0 && s.startMinute < 1440 && Number.isInteger(s.minutes) && s.minutes >= RAID_SLOT_MINUTES.min && s.minutes <= RAID_SLOT_MINUTES.max;

/** The slot may run past midnight. */
export function inRaidSlot(slot: RaidSlot, now: number): boolean {
  const minute = Math.floor(now / MINUTE) % 1440;
  return (minute - slot.startMinute + 1440) % 1440 < slot.minutes;
}
export const warActive = (war: War, now: number): boolean => now >= war.startsAt && now < war.endsAt;
export const warBetween = (wars: readonly War[], a: number | undefined, b: number | undefined, now: number): War | undefined =>
  a === undefined || b === undefined ? undefined : wars.find((w) => ((w.a === a && w.b === b) || (w.a === b && w.b === a)) && warActive(w, now));

/** Why an attack on a player is refused, as an i18n key, or undefined. The attacker's own protections are lost by `afterAttack`. */
export function playerProtection(target: Shield, now: number, sameClan: boolean, allied: boolean): string | undefined {
  if (now < target.invulnerableUntil) return 'protection.invulnerable';
  if (now < target.beginnerUntil) return 'protection.beginner';
  if (sameClan) return 'protection.clan';
  return allied ? 'protection.ally' : undefined;
}
/** Attacking a player ends one's own protections at once. */
export const afterAttack = (shield: Shield, now: number): Shield => ({ beginnerUntil: Math.min(shield.beginnerUntil, now), invulnerableUntil: Math.min(shield.invulnerableUntil, now) });

/** Buildings are damaged only between clans at war, during the daily slot; the offline shield yields to that slot. */
export function buildingProtection(war: War | undefined, now: number): string | undefined {
  if (!war) return 'protection.noWar';
  return inRaidSlot(war.slot, now) ? undefined : 'protection.outsideSlot';
}

/** Shown on a claim. Outside a raid slot nobody can damage it; `offline` tells that nobody defends it either. */
export const offlineShield = (lastDefenderAt: number, defendersOnline: boolean, now: number): boolean => !defendersOnline && now - lastDefenderAt >= OFFLINE_SHIELD_DELAY_MS;
