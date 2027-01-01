import { type Access, canUse } from '@bml/shared/rules/permissions';
import type { ServerContext } from '../../core/api.ts';

/** May this player operate a station? The zone asks it for what he touches, the service for the far end of a cable. */
export function mayUse(ctx: ServerContext, player: number, owner: number | undefined, access: Access): boolean {
  const clan = ctx.replica('member').get(player)?.clan;
  const his = owner === undefined ? undefined : ctx.replica('member').get(owner)?.clan;
  const allied = clan !== undefined && his !== undefined && ctx.replica('pact').get(`${Math.min(clan, his)}:${Math.max(clan, his)}`)?.kind === 'alliance';
  return canUse(access, { owner: owner === player || owner === undefined, sameClan: clan !== undefined && clan === his, allied });
}
