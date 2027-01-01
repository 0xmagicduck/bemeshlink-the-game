import { content, stackSize } from '@bml/content';
import { type Goods, type ItemStack, type Pos, type Replicas, type Vec, FLAG, zoneIdAt } from '@bml/shared';
import { type Access, canUse } from '@bml/shared/rules/permissions';
import { EMPTY, type Leg, MONEY, exchange, merged } from '@bml/shared/rules/n-economy/index';
import { type Place, TOWNS, inTown, nearestTown, placeOfTown } from '@bml/shared/rules/n-economy/places';
import type { Container, Player, ServerContext } from '../../core/api.ts';

/** What every part of the lot needs to know about things, people and places. */
export const CELL = content.items.need(MONEY).id;
export const EMPTY_CELL = content.items.need(EMPTY).id;
export const keyOf = (item: number): string => content.items.byId(item)?.key ?? '';

const lasts = (item: number): number | undefined => {
  const d = content.items.byId(item);
  return d?.tool?.durability ?? d?.weapon?.durability ?? d?.armor?.durability;
};
/** Good enough to count as what was asked: half worn at most, and tied to nobody (a key, a station). */
export const sound = (s: ItemStack): boolean => s.ref === undefined && (s.wear === undefined || s.wear * 2 >= (lasts(s.item) ?? 0));
/** In cells. */
export const worth = (list: readonly (Goods | ItemStack)[]): number => list.reduce((n, s) => n + (content.items.byId(s.item)?.value ?? 0) * s.qty * ('wear' in s && s.wear !== undefined ? s.wear / (lasts(s.item) ?? s.wear) : 1), 0);
/** Things that exist, each once, and at least `least` of them. */
export const valid = (goods: readonly Goods[], least = 1): boolean => goods.length >= least && merged(goods).length === goods.length && goods.every((g) => g.qty > 0 && !!content.items.byId(g.item));

export const hands = (p: Player): Container[] => p.containers.filter((c) => c.kind === 'bag' || c.kind === 'hotbar');
export const dead = (p: Player): boolean => ((p.comps.flags ?? 0) & FLAG.dead) !== 0;
/** See `exchange`. Nothing moves either when one of the boxes is leaving for another process. */
export function swap(ctx: ServerContext, legs: readonly Leg<Container>[]): ItemStack[][] | undefined {
  const owners = new Set(legs.flatMap((l) => [...l.picks.map((p) => p.box.owner), ...l.to.map((b) => b.owner)]));
  if ([...owners].some((id) => ctx.entities.get(id)?.frozen !== false || ctx.entities.get(id)!.ghost)) return undefined;
  return exchange(ctx.inventory, legs, stackSize);
}

export const clanOf = (ctx: ServerContext, player: number | undefined): number | undefined => (player === undefined ? undefined : ctx.replica('member').get(player)?.clan);
export function mayUse(ctx: ServerContext, player: number, owner: number | undefined, access: Access): boolean {
  const [clan, his] = [clanOf(ctx, player), clanOf(ctx, owner)];
  const allied = clan !== undefined && his !== undefined && ctx.replica('pact').get(`${Math.min(clan, his)}:${Math.max(clan, his)}`)?.kind === 'alliance';
  return canUse(access, { owner: owner === player, sameClan: clan !== undefined && clan === his, allied });
}

// ---- Places ----------------------------------------------------------------------------------------------------------
/** The clan whose territory this is. */
export function clanAt(ctx: ServerContext, at: Vec): Replicas['clan'] | undefined {
  const zone = zoneIdAt(at.x, at.y);
  // shortcut: a walk through the clans, for each sale and each contract; an index by cell from a thousand clans on.
  for (const clan of ctx.replica('clan').values()) if (clan.cells.includes(zone)) return clan;
  return undefined;
}
export const placeAt = (ctx: ServerContext, at: Vec): Place => {
  const clan = clanAt(ctx, at);
  return clan ? { t: 'territory', clan: clan.id, name: clan.name } : placeOfTown(nearestTown(at));
};
/** The place a client named, with the name we know it by. */
export function placeNamed(ctx: ServerContext, place: Place): Place | undefined {
  if (place.t === 'city') return TOWNS[place.city - 1] && placeOfTown(TOWNS[place.city - 1]!);
  const clan = ctx.replica('clan').get(place.clan);
  return clan && { t: 'territory', clan: clan.id, name: clan.name };
}
export const isIn = (ctx: ServerContext, at: Pos, place: Place): boolean => (place.t === 'city' ? inTown(at, place.city) || nearestTown(at).id === place.city : (ctx.replica('clan').get(place.clan)?.cells.includes(zoneIdAt(at.x, at.y)) ?? false));
