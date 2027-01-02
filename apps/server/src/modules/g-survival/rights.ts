import { type Access, CHUNK_TILES, HOME_RIGHT, type Pos, type Vec, can, canUse, distance, offlineShield } from '@bml/shared';
import type { Entity, Player, Veto } from '../../core/api.ts';
import type { Survival } from './state.ts';

export const WIDEST_CLAIM = 26;
/** Real time. A claim of a neighbouring process is seen this late at most. */
const LOOK_MS = 1000;
/** A bag on the ground is first for the one who lost it. */
const CORPSE_MS = 15 * 60_000;

export type Rights = ReturnType<typeof rights>;
/** Who may do what, where: the owner first, then what lot Q grants, then the clan, the allies and those one shares with. */
export function rights(s: Survival) {
  const { ctx } = s;
  /** Claims of this process, known at once. */
  const posts = new Map<number, Entity>();
  /** All those around a chunk, a neighbour's too: looked for among the walls once in a while, not at each question. */
  const around = new Map<string, { at: number; list: Entity[] }>();
  function postsNear(at: Vec): Entity[] {
    const [cx, cy] = [Math.floor(at.x / CHUNK_TILES), Math.floor(at.y / CHUNK_TILES)];
    const t = performance.now();
    let known = around.get(`${cx},${cy}`);
    if (!known || t - known.at > LOOK_MS) {
      if (around.size > 4096) around.clear();
      const middle = { x: (cx + 0.5) * CHUNK_TILES, y: (cy + 0.5) * CHUNK_TILES, level: 0 };
      around.set(`${cx},${cy}`, (known = { at: t, list: ctx.entities.near(middle, WIDEST_CLAIM + CHUNK_TILES, 'structure').filter((e) => s.defOf(e)?.claim) }));
    }
    return [...known.list.filter((e) => !posts.has(e.id) && ctx.entities.get(e.id) === e), ...posts.values()];
  }
  /** The claim that covers a place, whatever the level: the cellar goes with the house. */
  function claimAt(at: Vec): Entity | undefined {
    let best: Entity | undefined;
    for (const e of postsNear(at)) {
      const far = distance(e.pos, at);
      if (far <= s.defOf(e)!.claim!.radius && (!best || far < distance(best.pos, at))) best = e;
    }
    return best;
  }
  ctx.onReset(() => {
    posts.clear();
    around.clear();
  });
  const clanOf = (player: number | undefined): number | undefined => (player === undefined ? undefined : ctx.replica('member').get(player)?.clan);
  const allied = (a: number | undefined, b: number | undefined): boolean => a !== undefined && b !== undefined && ctx.replica('pact').get(`${Math.min(a, b)}:${Math.max(a, b)}`)?.kind === 'alliance';
  const shared = (player: number, claim: Entity | undefined): boolean => !!claim && !!s.built(claim)?.claim?.shared.some((x) => x.id === player);
  const granted = (player: number, at: Pos, right: number): boolean => ((ctx.ask('homeRights', { player, at }) ?? 0) & right) !== 0;

  /** `friend`: the claim there is shared with him. */
  function mayUseAs(player: number, { owner, access = 'owner' }: { owner?: number | undefined; access?: string | undefined }, at: Pos, right: number, friend: () => boolean): boolean {
    if (owner === undefined || owner === player || granted(player, at, right)) return true;
    const [clan, his] = [clanOf(player), clanOf(owner)];
    return (access !== 'owner' && friend()) || canUse(access as Access, { owner: false, sameClan: clan !== undefined && clan === his, allied: allied(clan, his) });
  }
  const mayUse = (player: number, e: Entity, right: number): boolean => mayUseAs(player, e.comps.build ?? {}, e.pos, right, () => shared(player, claimAt(e.pos)));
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
    // What nobody owns is cleared by whoever holds the land: `structure.remove` may still refuse.
    if (owner === undefined) return what === 'demolish' && e.kind === 'structure' && claimAt(e.pos)?.comps.build?.owner === player;
    if (owner === player) return true;
    const member = ctx.replica('member').get(player);
    if (member !== undefined && member.clan === clanOf(owner) && can(member.permissions, what)) return true;
    // Who arranges the house of his host: never the post that makes it one, nor what a third person built there.
    return e.kind === 'structure' && !s.defOf(e)?.claim && claimAt(e.pos)?.comps.build?.owner === owner && granted(player, e.pos, HOME_RIGHT.decorate);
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
  /** A stall has its own rules, and its own guard (lot N): the clan of the place takes its share there. */
  const stall = (e: Entity): boolean => e.kind === 'structure' && !!s.defOf(e)?.stall;
  ctx.guard('container.open', (p, e) => (e.kind === 'corpse' ? fallen(p, e) : stall(e) ? undefined : e.kind === 'structure' || e.kind === 'vehicle' ? no(mayUse(p.id, e, HOME_RIGHT.store)) : undefined));
  ctx.guard('item.move', (p, from, to) => {
    for (const [c, taking] of [[from, true], [to, false]] as const) {
      const e = c && c.owner !== p.id ? ctx.entities.get(c.owner) : undefined;
      if (!e) continue;
      if (e.kind === 'corpse') return taking ? fallen(p, e) : undefined;
      if ((e.kind !== 'structure' && e.kind !== 'vehicle') || stall(e)) continue;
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
  return { posts, claimAt, clanOf, allied, mayUse, mayUseAs, mayBuild, mayChange, athome, shielded };
}
