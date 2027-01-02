import { content, stackSize } from '@bml/content';
import { type Goods, type ItemStack, type Pos, type Replicas, type Vec, CHUNK_TILES, FLAG, reaches, zoneIdAt } from '@bml/shared';
import { type Access, canUse } from '@bml/shared/rules/permissions';
import { EMPTY, type Leg, MONEY, exchange, isSound, merged, worthOf } from '@bml/shared/rules/n-economy/index';
import { type Place, TOWNS, inTown, nearestTown, placeOfTown } from '@bml/shared/rules/n-economy/places';
import type { Container, Entity, Player, ServerContext } from '../../core/api.ts';

/** What every part of the lot needs to know about things, people and places. */
export const CELL = content.items.need(MONEY).id;
export const EMPTY_CELL = content.items.need(EMPTY).id;
export const keyOf = (item: number): string => content.items.byId(item)?.key ?? '';

const def = (item: number): ReturnType<typeof content.items.byId> => content.items.byId(item);
export const sound = (s: ItemStack): boolean => isSound(s, def(s.item));
/** In cells. */
export const worth = (list: readonly (Goods | ItemStack)[]): number => worthOf(list, def);
/** Things that exist, each once, and at least `least` of them. */
export const valid = (goods: readonly Goods[], least = 1): boolean => goods.length >= least && merged(goods).length === goods.length && goods.every((g) => g.qty > 0 && !!content.items.byId(g.item));

export const hands = (p: Player): Container[] => p.containers.filter((c) => c.kind === 'bag' || c.kind === 'hotbar');
export const dead = (p: Player): boolean => ((p.comps.flags ?? 0) & FLAG.dead) !== 0;
/** He has it before his eyes. Whatever is not is answered like what does not exist: ids must not tell who is where. */
export const sees = (ctx: ServerContext, p: Player, e: Entity | undefined): e is Entity => !!e && reaches(p.pos, e.pos, 2 * CHUNK_TILES) && ctx.canPerceive(p, e);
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

// ---- Who receives a delivery -------------------------------------------------------------------------------------------
/** Containers a delivery may be put in, the best first. */
export const KEEPS = ['takings', 'chest', 'station', 'vehicle'] as const;
/**
 * Has the author anything in that place to put goods in, that whoever brings them cannot open again? With `room`, it must have a
 * free slot. Read in the database, a save late: the place may be asleep, or in another process.
 */
export async function receives(ctx: ServerContext, author: number, place: Place, signer = 0, room = false): Promise<boolean> {
  const { rows } = await ctx.db.query<Pos & { kind: string; access: Access | null; slots: (ItemStack | null)[] }>(
    "SELECT e.x, e.y, e.level, b.kind, b.slots, e.comps->'build'->>'access' AS access FROM entities e JOIN containers b ON b.owner_kind = 'entity' AND b.owner_id = e.id::text AND b.kind = ANY($2) WHERE e.comps->'build'->>'owner' = $1",
    [String(author), KEEPS],
  );
  return rows.some((r) => isIn(ctx, r, place) && (r.kind === 'takings' || !mayUse(ctx, signer, author, r.access ?? 'owner')) && (!room || r.slots.some((s) => !s)));
}
