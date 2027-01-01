import { content } from '@bml/content';
import { merchantPays } from '@bml/content/e-content/balance';
import { type ItemStack, type MerchantDef, type Poi, type Pos, type ServerMessages, hash, reaches } from '@bml/shared';
import { type Stock, ahead, restock } from '@bml/shared/rules/h-combat/index';
import type { Entity, Player, ServerContext, Zone } from '../../core/api.ts';
import type { Creatures } from './creatures.ts';

const COUNTER = 4;
/** With the zone: what is left on each counter, by merchant, then by offer. */
type Counters = { stock?: Record<string, Record<number, Stock>> };
const MONEY = content.items.need('charged-cell').id;

export function merchants(ctx: ServerContext, beasts: Creatures) {
  /** Which zone and which counter an NPC keeps. */
  const posts = new Map<number, { zone: Zone; key: string; def: MerchantDef }>();
  ctx.onReset(() => posts.clear());
  const say = (p: Player, key: string, params?: Parameters<ServerContext['toast']>[3]): void => ctx.toast(p.id, 'warning', key, params);

  /** Two in a village, four in a city: never twice the same trade in one place. */
  function settle(zone: Zone, pois: readonly Poi[]): void {
    for (const p of pois) {
      const count = p.kind === 'city' ? 4 : p.kind === 'village' ? 2 : 0;
      const first = hash(ctx.config.seed, Math.floor(p.x), Math.floor(p.y));
      for (let i = 0; i < count; i++) {
        const def = content.merchants.list[(first + i * 3) % content.merchants.list.length]!;
        // Spread around the middle; not under a roof, which might be a player's.
        for (let n = 0; n < 12; n++) {
          const at = beasts.freeNear({ ...ahead(p, (first >> 4) + i * (256 / count) + n * 21, 3 + n), level: p.level }, 1.5);
          if (!at || ctx.roomOf(at) || ctx.ask('claim', at)) continue;
          open(zone, def, at, `${Math.floor(p.x)},${Math.floor(p.y)},${i}`);
          break;
        }
      }
    }
  }
  function open(zone: Zone, def: MerchantDef, at: Pos, key: string): Entity | undefined {
    const e = ctx.entities.spawn({ kind: 'npc', def: def.id, pos: at, comps: { dir: 64, mood: 'calm' } });
    if (e) posts.set(e.id, { zone, key, def });
    return e;
  }

  function stockOf(npc: number, i: number, t: number): Stock {
    const { zone, key, def } = posts.get(npc)!;
    const offer = def.offers[i]!;
    const counters = ctx.zones.data<Counters>(zone, () => ({}));
    const mine = ((counters.stock ??= {})[key] ??= {});
    return (mine[i] = restock(mine[i] ?? { left: offer.stock, at: 0 }, offer.stock, (offer.restockHours * 3_600_000) / offer.stock, t));
  }
  const factor = (npc: number, player: number, item: string, qty: number, side: 'buy' | 'sell'): number => Math.min(Math.max(ctx.ask('price', { npc, player, item, qty, side }) ?? 1, 0.25), 4);
  const asks = (npc: number, player: number, o: MerchantDef['offers'][number]): number => Math.max(Math.ceil(o.price.qty * factor(npc, player, o.give.item, o.give.qty, 'buy')), 1);
  /** What he gives for some of this: whole cells, never more than the value, whatever lot N says. */
  const pays = (npc: number, player: number, def: MerchantDef, item: string, qty: number): number => {
    const value = content.items.get(item)?.value ?? 0;
    return Math.min(merchantPays(value, qty, def.buys.rate) * factor(npc, player, item, qty, 'sell'), value * qty) | 0;
  };
  function sheet(p: Player, npc: number): ServerMessages['shop.open'] {
    const { def } = posts.get(npc)!;
    const t = ctx.clock.now();
    const offers = def.offers.map((o, i) => ({ offer: i, give: { item: content.items.need(o.give.item).id, qty: o.give.qty }, price: { item: content.items.need(o.price.item).id, qty: asks(npc, p.id, o) }, stock: stockOf(npc, i, t).left }));
    // What he carries and what this one takes: the smallest lot that is worth a cell.
    const carried = new Map<number, ItemStack>();
    for (const kind of ['hotbar', 'bag'] as const) for (const stack of ctx.inventory.of(p, kind)?.slots ?? []) if (stack && !carried.has(stack.item)) carried.set(stack.item, stack);
    const buys = [...carried].flatMap(([id, first]) => {
      const item = content.items.byId(id);
      if (!item || id === MONEY || !item.value || !item.tags?.some((g) => def.buys.tags.includes(g))) return [];
      // What does not pile up is sold one at a time, the first of the belt before the bag, for what is left of it.
      const qty = item.stack > 1 ? pays(npc, p.id, def, item.key, ctx.inventory.count(p, id)) : Math.floor(pays(npc, p.id, def, item.key, 1) * state(item, first));
      return [{ item: id, price: { item: MONEY, qty } }];
    }).slice(0, 64);
    const revision = hash(...offers.flatMap((o) => [o.price.qty, o.stock]), ...buys.flatMap((b) => [b.item, Math.round(factor(npc, p.id, content.items.byId(b.item)!.key, 1, 'sell') * 1000)])) & 0xffff;
    return { npc, merchant: def.id, revision, offers, buys };
  }
  /** Who stands at the counter, or a word to him. */
  function counter(p: Player, npc: number): boolean {
    const e = ctx.entities.get(npc);
    if (!e || !posts.has(npc)) {
      if (e?.ghost && e.kind === 'npc') say(p, 'error.acrossBorder');
      else say(p, 'error.gone');
      return false;
    }
    if (!reaches(p.pos, e.pos, COUNTER) || !ctx.canPerceive(p, e)) return say(p, 'error.tooFar'), false;
    return true;
  }
  ctx.intent('shop.open', (p, { npc }) => void (counter(p, npc) && ctx.send(p.id, 'shop.open', sheet(p, npc))));

  ctx.intent('shop.buy', (p, { npc, offer, times, revision }) => {
    if (!counter(p, npc)) return;
    const now = sheet(p, npc);
    const o = now.offers[offer];
    if (!o || times < 1) return;
    const again = (key: string): void => (say(p, key), void ctx.send(p.id, 'shop.open', now));
    if (now.revision !== revision) return again('shop.changed');
    if (o.stock < times) return again('shop.soldOut');
    const price = { item: o.price.item, qty: o.price.qty * times };
    const give = { item: o.give.item, qty: o.give.qty * times };
    if (!room(p, give)) return again('error.bagFull');
    if (!ctx.inventory.take(p, [price])) return again('shop.tooDear');
    const { zone, def } = posts.get(npc)!;
    const stock = stockOf(npc, offer, ctx.clock.now());
    const { restockHours, stock: full } = def.offers[offer]!;
    if (stock.left === full) stock.at = ctx.clock.now() + (restockHours * 3_600_000) / full;
    stock.left -= times;
    ctx.touch(zone);
    const left = ctx.inventory.give(p, give);
    if (left) ctx.inventory.drop(p.pos, [{ ...give, qty: left }]);
    done(p, npc, [price], [give]);
    ctx.events.emit('item.gained', { player: p.id, item: content.items.byId(give.item)!.key, qty: give.qty, how: 'shop' });
  });

  ctx.intent('shop.sell', (p, { npc, container: id, slot, qty, revision }) => {
    if (!counter(p, npc)) return;
    const box = ctx.inventory.container(id);
    const stack = box?.owner === p.id && (box.kind === 'bag' || box.kind === 'hotbar') ? box.slots[slot] : undefined;
    const item = stack && content.items.byId(stack.item);
    const { def } = posts.get(npc)!;
    // What piles up is sold by the pile, wherever it is in the bag: cells are counted whole.
    const loose = (item?.stack ?? 1) > 1 && stack?.wear === undefined && stack?.load === undefined;
    if (!box || !stack || !item || qty < 1 || qty > (loose ? ctx.inventory.count(p, stack.item) : stack.qty)) return say(p, 'error.gone');
    if (stack.item === MONEY || !item.tags?.some((g) => def.buys.tags.includes(g))) return say(p, 'shop.notMine');
    if (sheet(p, npc).revision !== revision) return say(p, 'shop.changed'), void ctx.send(p.id, 'shop.open', sheet(p, npc));
    const worth = Math.floor(pays(npc, p.id, def, item.key, qty) * state(item, stack));
    if (worth < 1) return say(p, 'shop.worthless');
    // What it holds comes back: a loaded weapon is not sold with its rounds.
    const sold = loose ? { item: stack.item, qty } : ctx.inventory.takeSlot(box, slot, qty)!;
    if (loose && !ctx.inventory.take(p, [sold])) return say(p, 'error.gone');
    const rounds = item.weapon?.ranged && !item.battery && sold.load && sold.ref ? [{ item: sold.ref, qty: sold.load }] : [];
    for (const s of [{ item: MONEY, qty: worth }, ...rounds]) {
      const left = ctx.inventory.give(p, s);
      if (left) ctx.inventory.drop(p.pos, [{ ...s, qty: left }]);
    }
    done(p, npc, [sold], [{ item: MONEY, qty: worth }]);
  });
  /** Worn things are worth what is left of them. */
  const state = (item: NonNullable<ReturnType<typeof content.items.byId>>, s: ItemStack): number => {
    const full = item.weapon?.durability ?? item.tool?.durability ?? item.armor?.durability;
    return full && s.wear !== undefined ? s.wear / full : 1;
  };
  function room(p: Player, s: ItemStack): boolean {
    const size = content.items.byId(s.item)!.stack;
    let free = 0;
    for (const kind of ['bag', 'hotbar'] as const) for (const have of ctx.inventory.of(p, kind)?.slots ?? []) free += !have ? size : have.item === s.item && have.wear === undefined && have.load === undefined ? size - have.qty : 0;
    return free >= s.qty;
  }
  function done(p: Player, npc: number, given: ItemStack[], got: ItemStack[]): void {
    ctx.events.emit('goods.moved', { how: 'merchant', from: { player: p.id }, to: { entity: npc }, stacks: given });
    ctx.events.emit('goods.moved', { how: 'merchant', from: { entity: npc }, to: { player: p.id }, stacks: got });
    ctx.send(p.id, 'shop.open', sheet(p, npc));
  }
  ctx.zones.onUnload((zone) => {
    for (const [id, post] of posts) if (post.zone.id === zone.id) posts.delete(id);
  });
  return { settle, open };
}
