/** Bits of a clan role. Stored in the database: append only. */
export const CLAN_PERMISSION = {
  invite: 1,
  kick: 2,
  /** Edit and assign roles below one's own rank. */
  roles: 4,
  settings: 8,
  build: 16,
  /** Remove or upgrade what others built. */
  demolish: 32,
  chestTake: 64,
  treasuryDeposit: 128,
  treasuryWithdraw: 256,
  territory: 512,
  diplomacy: 1024,
  war: 2048,
  channelTalk: 4096,
  channelKey: 8192,
  /** Tax and shares. */
  economy: 16_384,
} as const;
export type ClanPermission = keyof typeof CLAN_PERMISSION;
export const ALL_CLAN_PERMISSIONS = Object.values(CLAN_PERMISSION).reduce((a, b) => a | b, 0);

export const can = (permissions: number, what: ClanPermission): boolean => (permissions & CLAN_PERMISSION[what]) !== 0;

/**
 * What a person or a group may do in a home. Stored in the database: append only. It only adds: whoever guards a door, a
 * chest or a place to build (lot G) lets in first the owner, then who has the bit (`ctx.ask('homeRights')`), then who passes
 * `structureAccess` or `claim.share`.
 */
export const HOME_RIGHT = { enter: 1, use: 2, store: 4, decorate: 8 } as const;

export type Member = { permissions: number; rank: number };
/** Nobody acts on an equal, and nobody grants a permission he does not have. Rank 0 is the leader. */
export const canManage = (actor: Member, target: Member, what: ClanPermission): boolean => can(actor.permissions, what) && actor.rank < target.rank;
export const canGrant = (actor: Member, role: Member): boolean => canManage(actor, role, 'roles') && (role.permissions & ~actor.permissions) === 0;

export type Access = 'owner' | 'clan' | 'allies' | 'everyone';
/** Who may use a door, a chest, a workshop. */
export function canUse(access: Access, who: { owner: boolean; sameClan: boolean; allied: boolean }): boolean {
  return who.owner || access === 'everyone' || (access !== 'owner' && who.sameClan) || (access === 'allies' && who.allied);
}
