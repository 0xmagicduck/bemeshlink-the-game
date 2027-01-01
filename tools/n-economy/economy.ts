import { content, stackSize } from '@bml/content';
import { yieldOf } from '@bml/content/e-content/progression';
import { SOURCES } from '@bml/content/e-content/sources';
import { type Goods, type ItemStack, type MerchantDef, DAY_MS, WALK_SPEED } from '@bml/shared';
import { addStack, takeSlot } from '@bml/shared/rules/inventory';
import { ASKS, CELL_WH, EMPTY, MONEY, PAYS, type Till, exchange, faded, holds, merged, minus, pick, priceFactor, taxOf } from '@bml/shared/rules/n-economy/index';

const id = (key: string): number => content.items.need(key).id;
const value = (key: string): number => content.items.need(key).value ?? 0;
const [CELL, CASE] = [id(MONEY), id(EMPTY)];
const buys = (m: MerchantDef, key: string): boolean => content.items.need(key).tags?.some((t) => m.buys.tags.includes(t)) ?? false;

// ---- Is there a way around that makes money? -------------------------------------------------------------------------
/**
 * The cheapest way to have each thing without using one's hands: bought from a merchant on his best day, or made from such things,
 * with energy for nothing. Whatever a merchant would pay more for, on his own best day, is a loop.
 */
export function loops(asks: number = ASKS[0], most: number = PAYS[1]): { item: string; costs: number; pays: number }[] {
  const cost = new Map<string, number>([[MONEY, 1]]);
  for (const m of content.merchants.list) for (const o of m.offers) cost.set(o.give.item, Math.min(cost.get(o.give.item) ?? Infinity, (o.price.qty * asks) / o.give.qty));
  for (let moved = true; moved; ) {
    moved = false;
    for (const r of content.recipes.list) {
      const total = r.input.reduce((n, c) => n + (cost.get(c.item) ?? Infinity) * c.qty, 0);
      if (!Number.isFinite(total)) continue;
      // What comes along shares the cost by its value.
      const worth = r.output.reduce((n, c) => n + value(c.item) * c.qty, 0);
      for (const o of r.output) {
        const each = worth ? (total * value(o.item)) / worth : total / o.qty;
        if (each < (cost.get(o.item) ?? Infinity) - 1e-9) {
          cost.set(o.item, each);
          moved = true;
        }
      }
    }
  }
  return [...cost].flatMap(([item, costs]) => {
    // A cell is worth a cell: one that costs less is a loop by itself.
    const pays = item === MONEY ? 1 : Math.max(0, ...content.merchants.list.filter((m) => buys(m, item)).map((m) => value(item) * m.buys.rate * most));
    return pays > costs ? [{ item, costs, pays }] : [];
  });
}

// ---- Two hundred people ----------------------------------------------------------------------------------------------
type Box = { slots: (ItemStack | undefined)[] };
type Agent = { bag: Box; stall: Box; till: Box; clan: boolean; maker: boolean; merchant: number; /** What he brings back, and how much dearer or cheaper than its work he sells it */ good: string; ask: number; /** Wh in the battery of a maker */ current: number; /** Cells a minute of his life brings, as he has come to expect */ wage: number; wh: number };
const SEED = 7;
/** Two hours a real day, in steps of a game hour. */
const ACTIVE = 1 / 12;
const MINUTES = DAY_MS / 24 / 60_000;
/** Eating, drinking, carrying, getting lost: as in lot E. */
const DAILY_LIFE = 1.5;
/** A VHF handheld on, three percent of the time in transmission. */
const RADIO_W = 0.3 + 12 * 0.03;
/** What charges cells at this level: a water wheel, half of it for the rest of the house, and a lead battery behind it. */
export const WHEEL_W = content.structures.need('water-wheel').power!.supplyW! / 2;
const BATTERY_WH = 600;
/** Share of his cells somebody is ready to leave at a merchant he walks by: a guess, and the one that sets the level. A fifth gives 45 cells a head instead of 29, half gives 18; each settles. */
const SPENDS = 1 / 3;
const CHARGER = content.structures.need('cell-charger').workshop!;
const box = (n: number): Box => ({ slots: Array.from({ length: n }, () => undefined) });

/** Minutes of work for one of these, in the best landscape for it. */
function minutesFor(item: string): number {
  let best = Infinity;
  for (const s of SOURCES) {
    const gives = yieldOf(s.key).get(item);
    if (gives) for (const every of Object.values(s.every)) best = Math.min(best, ((s.seconds + every / WALK_SPEED) / 60 / gives) * DAILY_LIFE);
  }
  return best;
}
/** Ten cases, down to what the ground gives. */
function rawOf(item: string, qty: number): { item: string; qty: number }[] {
  if (Number.isFinite(minutesFor(item))) return [{ item, qty }];
  const r = content.recipes.list.find((x) => x.output[0]!.item === item)!;
  return r.input.flatMap((c) => rawOf(c.item, (c.qty * qty) / r.output[0]!.qty));
}

export type Day = { day: number; cells: number; cases: number; perHead: number; price: number; minted: number; paidByMerchants: number; spentAtMerchants: number; energyWh: number; burnt: number; lostInCharge: number; buried: number; sales: number; poorest: number; richest: number };
/** So many days of the game. Everything changes hands by `exchange`, as in the game, and every cell is counted each day. */
/** `start`: cells in each bag on the first day. */
export function live(people = 200, days = 30, start = 0): Day[] {
  let seed = SEED;
  const random = (): number => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) | 0;
    return (seed >>> 0) / 2 ** 32;
  };
  const any = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const cases = content.recipes.need(EMPTY);
  const charge = content.recipes.need(MONEY);
  const CHARGE_WH = ((CHARGER.drawW ?? 0) * charge.seconds) / 3600;
  const perCase = merged(rawOf(EMPTY, 1).map(({ item, qty }) => ({ item: id(item), qty }))).map((g) => ({ item: content.items.byId(g.item)!.key, qty: g.qty }));
  const GOODS = [...new Set([...perCase.map((c) => c.item), 'wood', 'stone', 'plant-fibre', 'iron-ore', 'coal', 'nettle'])];
  const minutes = new Map(GOODS.map((k) => [k, minutesFor(k)]));
  const caseMinutes = perCase.reduce((n, c) => n + minutes.get(c.item)! * c.qty, 0) + cases.seconds / 60 / cases.output[0]!.qty;
  const agents: Agent[] = Array.from({ length: people }, (_, i) => ({ bag: box(32), stall: box(16), till: box(8), clan: i % 3 === 0, maker: i % 5 === 0, merchant: i % content.merchants.list.length, good: GOODS[i % GOODS.length]!, ask: 1, current: 0, wage: 0.5, wh: 5 }));
  const tills: Till[] = content.merchants.list.map(() => ({ at: 0, paid: 0, taken: {} }));
  const clan = box(64);
  const ledger = { minted: 0, paidByMerchants: 0, spentAtMerchants: 0, energyWh: 0, burnt: 0, lostInCharge: 0, buried: 0, sales: 0 };
  let prices: number[] = [];
  const add = (b: Box, item: number, qty: number): number => qty - addStack(b.slots, { item, qty }, stackSize).left;
  const take = (b: Box, item: number, qty: number): number => {
    const picks = pick([b], [{ item, qty: Math.min(qty, holds([b], item)) }]) ?? [];
    for (const p of picks) takeSlot(b.slots, p.slot, p.qty);
    return picks.reduce((n, p) => n + p.qty, 0);
  };
  const hands = { takeSlot: (b: Box, slot: number, qty: number) => takeSlot(b.slots, slot, qty), add: (b: Box, s: ItemStack) => addStack(b.slots, s, stackSize).left };
  const trade = (from: Agent, to: Agent, goods: Goods[], price: Goods[]): boolean => {
    const tax = from.clan ? taxOf(price, 5) : [];
    const used: NonNullable<ReturnType<typeof pick<Box>>> = [];
    const [a, b, c] = [pick([from.stall], goods), pick([to.bag], minus(price, tax), undefined, used), pick([to.bag], tax, undefined, used)];
    return !!a && !!b && !!c && !!exchange(hands, [{ picks: a, to: [to.bag] }, { picks: b, to: [from.till] }, { picks: c, to: [clan] }], stackSize);
  };
  const cells = (): number => [clan, ...agents.flatMap((a) => [a.bag, a.stall, a.till])].reduce((n, b) => n + holds([b], CELL), 0);

  /** Buys as much as he wants, in minutes of work, at the best of five stalls he walks by. */
  function shop(me: Agent, want: number): void {
    const stall = Array.from({ length: 5 }, () => any(agents)).filter((a) => a.good !== me.good && holds([a.stall], id(a.good)) > 0).toSorted((a, b) => a.ask - b.ask)[0];
    if (!stall) return;
    const { good } = stall;
    const item = id(good);
    const qty = Math.min(Math.max(Math.round(want / minutes.get(good)!), 1), holds([stall.stall], item));
    const due = Math.max(Math.round(qty * minutes.get(good)! * stall.ask), 1);
    // He would rather do it himself than pay more than his time.
    if (due > qty * minutes.get(good)! * me.wage * 2 || !trade(stall, me, [{ item, qty }], [{ item: CELL, qty: due }])) return;
    ledger.sales++;
    prices.push(due / (qty * minutes.get(good)!));
    stall.ask *= 1.04;
  }
  function work(me: Agent): number {
    const before = holds([me.bag, me.till], CELL);
    let left = MINUTES;
    if (me.maker) {
      const empty = holds([me.bag], CASE);
      // A spent case is only a matter of current. A new one is work: worth it while it pays more than what he could sell.
      const fresh = empty < 10 && 0.9 / caseMinutes > me.wage ? 10 : 0;
      if (fresh) {
        left -= caseMinutes * fresh;
        add(me.bag, CASE, fresh);
      }
      if (empty + fresh >= 10 && me.current >= CHARGE_WH) {
        take(me.bag, CASE, 10);
        me.current -= CHARGE_WH;
        ledger.energyWh += CHARGE_WH;
        ledger.minted += add(me.bag, CELL, charge.output[0]!.qty);
        ledger.lostInCharge += 10 - charge.output[0]!.qty;
      }
    }
    if (left > 0) add(me.stall, id(me.good), Math.round(left / minutes.get(me.good)!));
    return holds([me.bag, me.till], CELL) - before;
  }
  function visit(me: Agent, now: number): void {
    const [m, t] = [content.merchants.list[me.merchant]!, (tills[me.merchant] = faded(tills[me.merchant]!, now))];
    const spare = holds([me.stall], id(me.good));
    const pays = Math.floor(spare * value(me.good) * m.buys.rate * priceFactor(t, id(me.good), 'sell', 'plenty'));
    // Only what nobody wants at a better price.
    if (buys(m, me.good) && spare > 10 && pays > spare * minutes.get(me.good)! * me.ask * 0.6) {
      take(me.stall, id(me.good), spare);
      ledger.paidByMerchants += add(me.bag, CELL, pays);
      t.paid += pays;
    }
    // Who has more spends more: a share of what he carries, at prices that rise under his hand.
    let purse = holds([me.bag], CELL) * SPENDS;
    for (let n = 0; n < m.offers.length; n++) {
      const o = any(m.offers);
      const asks = Math.ceil(o.price.qty * priceFactor(t, id(o.give.item), 'buy'));
      if (asks > purse) continue;
      purse -= asks;
      ledger.spentAtMerchants += take(me.bag, CELL, asks);
      t.taken[id(o.give.item)] = (t.taken[id(o.give.item)] ?? 0) + value(o.give.item) * o.give.qty;
    }
  }

  for (const a of agents) add(a.bag, CELL, start);
  const out: Day[] = [];
  let before = cells();
  for (let hour = 0; hour < days * 24; hour++) {
    const now = (hour * DAY_MS) / 24;
    for (const me of agents) {
      if (me.maker) me.current = Math.min(me.current + (WHEEL_W * MINUTES) / 60, BATTERY_WH);
      if (random() > ACTIVE) continue;
      let earned = take(me.till, CELL, Infinity);
      add(me.bag, CELL, earned);
      me.wh -= (RADIO_W * MINUTES) / 60;
      if (me.wh < CELL_WH && take(me.bag, CELL, 1)) {
        me.wh += CELL_WH;
        ledger.burnt++;
        add(me.bag, CASE, 1);
      }
      earned += work(me);
      if (random() < 0.3) visit(me, now);
      // Half of what one uses is somebody else's work.
      shop(me, (MINUTES * (0.5 + random())) / 2);
      // Used at once: food, walls, tools.
      for (const g of GOODS) take(me.bag, id(g), Infinity);
      // Cases go back to who can fill them.
      const maker = me.maker ? undefined : any(agents);
      const spent = holds([me.bag], CASE);
      if (maker?.maker && spent && take(maker.bag, CELL, 1)) {
        add(me.bag, CELL, 1);
        take(me.bag, CASE, spent);
        add(maker.bag, CASE, spent);
      }
      me.ask = Math.max(me.ask * 0.985, 0.05);
      me.wage += (earned / MINUTES - me.wage) * 0.05;
      if (random() < 0.004) {
        const lost = take(me.bag, CELL, Infinity);
        const found = add(any(agents).bag, CELL, Math.floor(lost / 2));
        ledger.buried += lost - found;
      }
    }
    if (hour % 24 !== 23) continue;
    // The clan pays its relays with what it levied.
    for (let share = Math.floor(holds([clan], CELL) / 10); share > 0; share = 0) for (let i = 0; i < 10; i++) add(any(agents).till, CELL, take(clan, CELL, share));
    const all = cells();
    const { minted, paidByMerchants, spentAtMerchants, burnt, buried } = ledger;
    const expected = before + minted + paidByMerchants - spentAtMerchants - burnt - buried;
    if (all !== expected) throw new Error(`day ${out.length + 1}: ${all} cells, ${expected} accounted for`);
    before = all;
    const fortunes = agents.map((a) => holds([a.bag, a.till], CELL)).toSorted((a, b) => a - b);
    out.push({ day: out.length + 1, cells: all, cases: agents.reduce((n, a) => n + holds([a.bag], CASE), 0), perHead: +(all / people).toFixed(1), price: +(prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2), ...ledger, poorest: fortunes[Math.floor(people / 10)]!, richest: fortunes[Math.floor(people * 0.9)]! });
    for (const k of Object.keys(ledger) as (keyof typeof ledger)[]) ledger[k] = 0;
    prices = [];
  }
  return out;
}
