import { content } from '@bml/content';
import { type Goods, type ServerMessages, type StructureDef, reaches } from '@bml/shared';
import { type Pick, holds, minus, pick, taxOf, times as multiplied } from '@bml/shared/rules/n-economy/index';
import { can } from '@bml/shared/rules/permissions';
import type { Container, Entity, Player, ServerContext } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import type { Given, beginners } from './beginner.ts';
import { clanAt, hands, keyOf, mayUse, sees, sound, swap, valid, worth } from './goods.ts';
import type { Sale } from './journal.ts';

type Offer = { id: number; give: Goods; price: Goods[] };
export type Stall = { /** Name of its owner, for those who come while he is away */ owner: string; access: ServerMessages['stall.state']['access']; revision: number; offers: Offer[]; /** While its owner is new: what it has given away for him */ fresh?: Given };
const LOOK_MS = 250;
const PAGE = 20;

export type Stalls = { /** The stall of this id, if he stands at it */ at(p: Player, id: number): Entity | undefined; near(p: Player): Entity[]; defOf(e: Entity): StructureDef | undefined; /** Who is looking at it */ watching(stall: number): number[] };

/**
 * A stall sells alone: its stock and its takings are containers of the structure, its prices are in its private state, so that a
 * sale is one exchange in one zone, whoever is away.
 */
export function stalls(ctx: ServerContext, fresh: ReturnType<typeof beginners>, log: { sale(row: Sale): void }): Stalls {
  const warn = (p: Player, key: string): void => ctx.toast(p.id, 'warning', key);
  const defOf = (e: Entity): StructureDef | undefined => {
    const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
    return def?.stall ? def : undefined;
  };
  const ownerOf = (e: Entity): number | undefined => e.comps.build?.owner;
  const state = (e: Entity): Stall => ctx.data<Stall>(e, () => ({ owner: '', access: 'everyone', revision: 0, offers: [] }));
  const box = (e: Entity, kind: 'stall' | 'takings' | 'tax'): Container => ctx.inventory.of(e, kind) ?? ctx.inventory.resize(e, kind, kind === 'stall' ? defOf(e)!.slots! : defOf(e)!.stall!.takings);
  const within = (p: Player, e: Entity | undefined): e is Entity => !!e && !!defOf(e) && !e.ghost && !e.frozen && reaches(p.pos, e.pos, REACH) && ctx.canPerceive(p, e);
  const at = (p: Player, id: number): Entity | undefined => {
    const e = ctx.entities.get(id);
    if (within(p, e)) return e;
    warn(p, ctx.entities.get(id)?.ghost && sees(ctx, p, ctx.entities.get(id)) ? 'error.acrossBorder' : 'error.tooFar');
    return undefined;
  };
  const mine = (p: Player, id: number): Entity | undefined => {
    const e = at(p, id);
    if (!e || ownerOf(e) === p.id) return e;
    warn(p, 'stall.notYours');
    return undefined;
  };
  const collects = (p: Player, e: Entity): boolean => {
    const member = ctx.replica('member').get(p.id);
    return !!member && clanAt(ctx, e.pos)?.id === member.clan && (can(member.permissions, 'economy') || can(member.permissions, 'treasuryDeposit'));
  };

  const view = (p: Player, e: Entity): ServerMessages['stall.state'] => {
    const s = state(e);
    const stock = box(e, 'stall');
    return { entity: e.id, owner: s.owner, mine: ownerOf(e) === p.id, access: s.access, revision: s.revision, offers: s.offers.map((o) => ({ ...o, left: Math.min(Math.floor(holds([stock], o.give.item, sound) / o.give.qty), 65_535) })) };
  };
  /** Players looking at a stall, and what they were last told. */
  const watchers = new Map<number, { entity: number; told: string }>();
  function show(p: Player, e: Entity): void {
    const now = view(p, e);
    const told = JSON.stringify(now);
    if (watchers.get(p.id)?.entity === e.id && watchers.get(p.id)!.told === told) return;
    watchers.set(p.id, { entity: e.id, told });
    ctx.send(p.id, 'stall.state', now);
  }
  function changed(e: Entity): void {
    const s = state(e);
    s.revision = (s.revision + 1) % 65_536;
    ctx.touch(e);
    for (const [player, w] of watchers) if (w.entity === e.id && ctx.players.get(player)) show(ctx.players.get(player)!, e);
  }
  let look = 0;
  ctx.system(900, () => {
    const t = performance.now();
    if (t < look) return;
    look = t + LOOK_MS;
    for (const [player, { entity }] of watchers) {
      const [p, e] = [ctx.players.get(player), ctx.entities.get(entity)];
      if (p?.online && within(p, e)) show(p, e);
      else watchers.delete(player);
    }
  });
  ctx.onReset(() => watchers.clear());

  ctx.events.on('structure.built', ({ entity, by }) => {
    const e = ctx.entities.get(entity);
    if (!e || e.ghost || !defOf(e)) return;
    state(e).owner = (by !== undefined && ctx.players.get(by)?.name) || '';
    for (const kind of ['stall', 'takings', 'tax'] as const) box(e, kind);
    ctx.touch(e);
  });
  ctx.intent('stall.open', (p, { entity }) => {
    const e = at(p, entity);
    if (!e) return;
    watchers.delete(p.id);
    if (ownerOf(e) === p.id && state(e).owner !== p.name) {
      state(e).owner = p.name;
      ctx.touch(e);
    }
    show(p, e);
    // Its boxes are for those who may put a hand in them.
    if (ownerOf(e) === p.id || collects(p, e)) ctx.inventory.open(p, e);
  });
  ctx.intent('stall.access', (p, { entity, access }) => {
    const e = mine(p, entity);
    if (!e) return;
    state(e).access = access;
    changed(e);
  });
  ctx.intent('stall.offer', (p, { entity, offer, sale }) => {
    const e = mine(p, entity);
    if (!e) return;
    const s = state(e);
    const index = s.offers.findIndex((o) => o.id === offer);
    if (offer !== undefined && index < 0) return warn(p, 'stall.changed');
    if (!sale) {
      if (index < 0) return;
      s.offers.splice(index, 1);
      return changed(e);
    }
    if (!valid([sale.give]) || !valid(sale.price) || sale.price.some((g) => g.item === sale.give.item)) return warn(p, 'stall.badOffer');
    if (index < 0 && s.offers.length >= defOf(e)!.stall!.offers) return warn(p, 'stall.full');
    const [gives, gets] = [worth([sale.give]), worth(sale.price)];
    if (!fresh.mayLose(p, gives - gets)) return warn(p, 'trade.giftLimit');
    if (fresh.warns(p, `stall:${JSON.stringify(sale)}`, gives, gets)) return;
    // shortcut: each stall counts for itself, several of them give as many times more; a count by account if it is ever abused.
    const young = fresh.copy(p);
    if (!young) delete s.fresh;
    else s.fresh ??= young;
    const line = { id: offer ?? ctx.newId(), ...sale };
    if (index < 0) s.offers.push(line);
    else s.offers[index] = line;
    changed(e);
  });
  /** Only to say which side is full: the exchange has already refused. */
  const roomFor = (p: Player, goods: Goods[]): boolean => {
    const free = hands(p).reduce((n, c) => n + c.slots.filter((s) => !s).length, 0);
    return goods.every(({ item, qty }) => free * (content.items.byId(item)?.stack ?? 1) + hands(p).reduce((n, c) => n + c.slots.reduce((m, s) => m + (s?.item === item ? (content.items.byId(item)?.stack ?? 1) - s.qty : 0), 0), 0) >= qty);
  };
  ctx.intent('stall.buy', (p, { entity, offer, times, revision }) => {
    const e = at(p, entity);
    if (!e) return;
    const s = state(e);
    const owner = ownerOf(e);
    if (owner === p.id) return warn(p, 'stall.own');
    if (!mayUse(ctx, p.id, owner, s.access)) return warn(p, 'stall.closed');
    const o = s.offers.find((x) => x.id === offer);
    // The price may have changed while his finger was coming down.
    if (!o || revision !== s.revision) return warn(p, 'stall.changed');
    if (times < 1) return;
    const [give, price] = [multiplied([o.give], times), multiplied(o.price, times)];
    const clan = clanAt(ctx, e.pos);
    const tax = clan ? taxOf(price, clan.tax) : [];
    const used: Pick<Container>[] = [];
    const goods = pick([box(e, 'stall')], give, sound, used);
    if (!goods) return warn(p, 'stall.soldOut');
    const [net, due] = [pick(hands(p), minus(price, tax), sound, used), pick(hands(p), tax, sound, used)];
    if (!net || !due) return warn(p, 'stall.cannotPay');
    const loss = worth(price) - worth(give);
    if (!fresh.mayLose(p, loss)) return warn(p, 'trade.giftLimit');
    if (s.fresh && !fresh.may(s.fresh, -loss)) return warn(p, 'stall.giftLimit');
    const moved = swap(ctx, [{ picks: goods, to: hands(p) }, { picks: net, to: [box(e, 'takings')] }, { picks: due, to: [box(e, 'tax')] }]);
    if (!moved) return warn(p, !roomFor(p, give) ? 'error.bagFull' : 'stall.takingsFull');
    fresh.lost(p, loss);
    if (s.fresh && fresh.count(s.fresh, -loss)) ctx.touch(e);
    const [sold, paid, taken] = moved as [typeof moved[0], typeof moved[0], typeof moved[0]];
    const id = ctx.newId();
    ctx.events.emit('goods.moved', { how: 'stall', from: { entity: e.id }, to: { player: p.id }, stacks: sold, ref: id });
    ctx.events.emit('goods.moved', { how: 'stall', from: { player: p.id }, to: { entity: e.id }, stacks: paid, ref: id });
    if (clan && taken.length) ctx.events.emit('goods.moved', { how: 'tax', from: { player: p.id }, to: { clan: clan.id }, stacks: taken, ref: id });
    log.sale({ id, stall_id: e.id, owner_id: owner ?? 0, at: ctx.clock.now(), buyer_id: p.id, buyer: p.name, give: give[0]!, price, tax });
    ctx.events.emit('item.gained', { player: p.id, item: keyOf(o.give.item), qty: give[0]!.qty, how: 'shop' });
    ctx.toast(p.id, 'success', 'stall.bought', { n: give[0]!.qty, item: { t: 'item', v: o.give.item } });
    show(p, e);
  });
  const reading = new Set<number>();
  ctx.intent('stall.log', async (p, { entity, before }) => {
    const e = mine(p, entity);
    if (!e || reading.has(p.id)) return;
    reading.add(p.id);
    try {
      // The sale he has just seen is perhaps not written yet.
      await ctx.flush();
      const { rows } = await ctx.db.query<Sale>('SELECT * FROM stall_sales WHERE stall_id = $1 AND id < $2 ORDER BY id DESC LIMIT $3', [e.id, before ?? Number.MAX_SAFE_INTEGER, PAGE + 1]);
      ctx.send(p.id, 'stall.log', { entity: e.id, sales: rows.slice(0, PAGE).map(({ id, at: when, buyer, give, price, tax }) => ({ id, at: when, buyer, give, price, tax })), more: rows.length > PAGE });
    } finally {
      reading.delete(p.id);
    }
  });

  // ---- Hands off ---------------------------------------------------------------------------------------------------
  ctx.guard('container.open', (p, e) => (!defOf(e) || ownerOf(e) === p.id || collects(p, e) ? undefined : 'stall.notYours'));
  ctx.guard('item.move', (p, from, to) => {
    for (const c of [from, to]) {
      const e = c && ctx.entities.get(c.owner);
      if (!e || !defOf(e)) continue;
      // What was sold or levied is counted: nobody adds to it by hand.
      if (c === to && c.kind !== 'stall') return 'stall.noDeposit';
      if (c.kind === 'tax' ? !collects(p, e) : ownerOf(e) !== p.id) return c.kind === 'tax' ? 'stall.taxOfClan' : 'stall.notYours';
    }
    return undefined;
  });
  ctx.guard('structure.remove', (_p, e) => (defOf(e) && e.containers.some((c) => c.slots.some((s) => s)) ? 'stall.notEmpty' : undefined));
  return { at, defOf, near: (p) => ctx.entities.near(p.pos, REACH, 'structure').filter((e) => within(p, e)), watching: (stall) => [...watchers].filter(([, w]) => w.entity === stall).map(([p]) => p) };
}
