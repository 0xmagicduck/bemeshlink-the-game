import { type Access, HOME_RIGHT, type Pos, type Vec, can, canUse, distance, offlineShield } from '@bml/shared';
import type { Entity, Player, Veto } from '../../core/api.ts';
import type { Survival } from './state.ts';

const WIDEST_CLAIM = 26;
/** A bag on the ground is first for the one who lost it. */
const CORPSE_MS = 15 * 60_000;

export type Rights = ReturnType<typeof rights>;
/** Who may do what, where: the owner first, then what lot Q grants, then the clan, the allies and those one shares with. */
export function rights(s: Survival) {
  const { ctx } = s;
  /** The claim that covers a place, whatever the level: the cellar goes with the house. */
  function claimAt(at: Vec): Entity | undefined {
    return ctx.entities.near({ x: at.x, y: at.y, level: 0 }, WIDEST_CLAIM, 'structure').filter((e) => {
      const claim = s.defOf(e)?.claim;
      return claim && distance(e.pos, at) <= claim.radius;
    }).toSorted((a, b) => distance(a.pos, at) - distance(b.pos, at))[0];
  }
  const clanOf = (player: number | undefined): number | undefined => (player === undefined ? undefined : ctx.replica('member').get(player)?.clan);
  const allied = (a: number | undefined, b: number | undefined): boolean => a !== undefined && b !== undefined && ctx.replica('pact').get(`${Math.min(a, b)}:${Math.max(a, b)}`)?.kind === 'alliance';
  const shared = (player: number, claim: Entity | undefined): boolean => !!claim && !!s.built(claim)?.claim?.shared.some((x) => x.id === player);
  const granted = (player: number, at: Pos, right: number): boolean => ((ctx.ask('homeRights', { player, at }) ?? 0) & right) !== 0;

  function mayUse(player: number, e: Entity, right: number): boolean {
    const { owner, access = 'owner' } = e.comps.build ?? {};
    if (owner === undefined || owner === player || granted(player, e.pos, right)) return true;
    const [clan, his] = [clanOf(player), clanOf(owner)];
    const friend = access !== 'owner' && shared(player, claimAt(e.pos));
    return friend || canUse(access as Access, { owner: false, sameClan: clan !== undefined && clan === his, allied: allied(clan, his) });
  }
  /** May he build, dig or gather there? Free ground is everybody's. */
  function mayBuild(player: number, at: Pos): boolean {
    const claim = claimAt(at);
    const owner = claim?.comps.build?.owner;
    if (!claim || owner === undefined || owner === player || shared(player, claim) || granted(player, at, HOME_RIGHT.decorate)) return true;
    const member = ctx.replica('member').get(player);
    return member !== undefined && member.clan === clanOf(owner) && can(member.permissions, 'build');
  }
  /** Takes down, mends or changes what somebody built. */
  function mayChange(player: number, e: Entity, what: 'build' | 'demolish'): boolean {
    const owner = e.comps.build?.owner;
    if (owner === undefined) return false;
    if (owner === player) return true;
    const member = ctx.replica('member').get(player);
    return member !== undefined && member.clan === clanOf(owner) && can(member.permissions, what);
  }
  const no = (ok: boolean): Veto => (ok ? undefined : 'build.notYours');
  const right = (e: Entity): number => {
    const def = s.defOf(e);
    return def?.opens || def?.category === 'bed' ? HOME_RIGHT.enter : def?.slots ? HOME_RIGHT.store : HOME_RIGHT.use;
  };

  ctx.guard('tile.change', (p, at) => no(mayBuild(p.id, at)));
  ctx.guard('structure.use', (p, e) => no(mayUse(p.id, e, right(e))));
  ctx.guard('ride.mount', (p, e) => (e.kind === 'vehicle' ? no(mayUse(p.id, e, HOME_RIGHT.use)) : undefined));
  const fallen = (p: Player, e: Entity): Veto => {
    const data = ctx.data<{ owner?: number; at?: number }>(e, () => ({}));
    if (data.owner === undefined || data.owner === p.id || s.now() - data.at! > CORPSE_MS) return undefined;
    return clanOf(p.id) !== undefined && clanOf(p.id) === clanOf(data.owner) ? undefined : 'death.notYours';
  };
  ctx.guard('container.open', (p, e) => (e.kind === 'corpse' ? fallen(p, e) : e.kind === 'structure' || e.kind === 'vehicle' ? no(mayUse(p.id, e, HOME_RIGHT.store)) : undefined));
  ctx.guard('item.move', (p, from, to) => {
    for (const [c, taking] of [[from, true], [to, false]] as const) {
      const e = c && c.owner !== p.id ? ctx.entities.get(c.owner) : undefined;
      if (!e) continue;
      if (e.kind === 'corpse') return taking ? fallen(p, e) : undefined;
      if (e.kind !== 'structure' && e.kind !== 'vehicle') continue;
      if (!mayUse(p.id, e, HOME_RIGHT.store)) return 'build.notYours';
      // One may look and put in without taking: only when the right comes from the clan alone.
      const { owner, access } = e.comps.build ?? {};
      const member = ctx.replica('member').get(p.id);
      const byClan = taking && owner !== undefined && owner !== p.id && access !== 'everyone' && member?.clan !== undefined && member.clan === clanOf(owner);
      if (byClan && !can(member!.permissions, 'chestTake') && !shared(p.id, claimAt(e.pos)) && !granted(p.id, e.pos, HOME_RIGHT.store)) return 'build.noTake';
    }
    return undefined;
  });
  ctx.answer('claim', (at) => {
    const claim = claimAt(at);
    const owner = claim?.comps.build?.owner;
    const clan = clanOf(owner);
    return claim && owner !== undefined ? { entity: claim.id, owner, ...(clan !== undefined && { clan }) } : undefined;
  });
  /** His, his clan's, or one shared with him. */
  const athome = (player: number, claim: Entity | undefined): boolean => {
    const owner = claim?.comps.build?.owner;
    return !!claim && owner !== undefined && (owner === player || shared(player, claim) || (clanOf(owner) !== undefined && clanOf(owner) === clanOf(player)));
  };
  const shielded = (claim: Entity): boolean => {
    const data = s.built(claim)?.claim;
    const radius = s.defOf(claim)!.claim!.radius;
    const present = ctx.entities.near(claim.pos, radius, 'player').some((e) => !!ctx.players.get(e.id)?.online && athome(e.id, claim));
    return !!data && offlineShield(data.defendedAt, present, s.now());
  };
  return { claimAt, clanOf, allied, mayUse, mayBuild, mayChange, athome, shielded };
}
