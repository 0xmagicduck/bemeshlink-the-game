import type { Goods, ItemStack } from '../../protocol/common.ts';
import type { ClientMessages } from '../../protocol/client.ts';
import type { ServerMessages } from '../../protocol/server.ts';
import { DAY_MS } from '../time.ts';
import { type Slots, type StackSize, addStack, takeSlot } from '../inventory.ts';

/** Pure rules of trade, needed by the client, the server and the simulation. Import them as '@bml/shared/rules/n-economy/index'. */
export const MONEY = 'charged-cell';
export const EMPTY = 'empty-cell';
/** What one cell gives back, in Wh. Charging it takes a quarter more, and one in ten does not survive: see the recipe. */
export const CELL_WH = 2;
/** Tiles between two people who trade: an arm each. */
export const TRADE_REACH = 4;

// ---- Moving goods ----------------------------------------------------------------------------------------------------
type Box = { readonly slots: readonly (ItemStack | undefined)[] };
/** So many of one precise slot. */
export type Pick<B> = { box: B; slot: number; qty: number };
/** One side of an exchange: what leaves, and where it goes, the first box that has room first. */
export type Leg<B> = { picks: Pick<B>[]; to: readonly B[] };
type Hands<B> = { takeSlot(box: B, slot: number, qty: number): ItemStack | undefined; add(box: B, stack: ItemStack): number };

/** The same item once, whatever the number of lines. */
export function merged(goods: readonly Goods[]): Goods[] {
  const sum = new Map<number, number>();
  for (const { item, qty } of goods) sum.set(item, (sum.get(item) ?? 0) + qty);
  return [...sum].map(([item, qty]) => ({ item, qty }));
}
export const times = (goods: readonly Goods[], n: number): Goods[] => goods.map(({ item, qty }) => ({ item, qty: qty * n }));
export const holds = (boxes: readonly Box[], item: number, good: (s: ItemStack) => boolean = () => true): number =>
  boxes.reduce((n, b) => n + b.slots.reduce((m, s) => m + (s?.item === item && good(s) ? s.qty : 0), 0), 0);

/**
 * Chooses the slots that make up these goods, all or nothing. `good` leaves out what is too worn to count. `used`: what an
 * earlier choice of the same exchange has already reserved, and what this one adds to it.
 */
export function pick<B extends Box>(boxes: readonly B[], goods: readonly Goods[], good: (s: ItemStack) => boolean = () => true, used: Pick<B>[] = []): Pick<B>[] | undefined {
  const out: Pick<B>[] = [];
  for (const { item, qty } of merged(goods)) {
    let left = qty;
    for (const box of boxes) {
      // From the end: the front of a bag is what the player arranged.
      for (let slot = box.slots.length - 1; slot >= 0 && left > 0; slot--) {
        const s = box.slots[slot];
        if (s?.item !== item || !good(s)) continue;
        const free = s.qty - used.reduce((n, u) => n + (u.box === box && u.slot === slot ? u.qty : 0), 0);
        const taken = Math.min(free, left);
        if (taken <= 0) continue;
        out.push({ box, slot, qty: taken });
        left -= taken;
      }
    }
    if (left > 0) return undefined;
  }
  used.push(...out);
  return out;
}

/** Takes everything first, then gives: two full bags can still exchange. Undefined as soon as something is missing or does not fit. */
function settle<B>(hands: Hands<B>, legs: readonly Leg<B>[]): ItemStack[][] | undefined {
  const taken: ItemStack[][] = [];
  for (const { picks } of legs) {
    const stacks: ItemStack[] = [];
    for (const p of picks) {
      const stack = hands.takeSlot(p.box, p.slot, p.qty);
      if (!stack) return undefined;
      stacks.push(stack);
    }
    taken.push(stacks);
  }
  for (const [i, { to }] of legs.entries()) {
    for (const stack of taken[i]!) {
      let left = stack.qty;
      for (const box of to) if (left > 0) left = hands.add(box, { ...stack, qty: left });
      if (left > 0) return undefined;
    }
  }
  return taken;
}
/**
 * The only way goods change hands in this lot: all the legs, or none. It is first played on copies, so that nothing ever has to
 * be given back. Returns what went through each leg.
 */
export function exchange<B extends Box>(hands: Hands<B>, legs: readonly Leg<B>[], size: StackSize): ItemStack[][] | undefined {
  const copies = new Map<B, { slots: Slots }>();
  const copy = (b: B): { slots: Slots } => {
    if (!copies.has(b)) copies.set(b, { slots: [...b.slots] });
    return copies.get(b)!;
  };
  const dry = settle({ takeSlot: (b, slot, qty) => takeSlot(b.slots, slot, qty), add: (b, stack) => addStack(b.slots, stack, size).left }, legs.map(({ picks, to }) => ({ picks: picks.map((p) => ({ ...p, box: copy(p.box) })), to: to.map(copy) })));
  return dry && settle(hands, legs);
}

/** Share of a clan on a sale: whole things only, rounded down. */
export const taxOf = (price: readonly Goods[], percent: number): Goods[] => price.flatMap(({ item, qty }) => (Math.floor((qty * percent) / 100) > 0 ? [{ item, qty: Math.floor((qty * percent) / 100) }] : []));
export const minus = (goods: readonly Goods[], less: readonly Goods[]): Goods[] => merged(goods).flatMap(({ item, qty }) => {
  const left = qty - less.reduce((n, g) => n + (g.item === item ? g.qty : 0), 0);
  return left > 0 ? [{ item, qty: left }] : [];
});

// ---- What a thing is worth --------------------------------------------------------------------------------------------
type Lasts = { durability: number };
type Def = { value?: number; tool?: Lasts; weapon?: Lasts; armor?: Lasts } | undefined;
/** Share of its life a thing still has, 0 to 1. */
export const fresh = (s: Goods | ItemStack, def: Def): number => {
  const lasts = def?.tool?.durability ?? def?.weapon?.durability ?? def?.armor?.durability;
  return lasts && 'wear' in s && s.wear !== undefined ? Math.min(s.wear / lasts, 1) : 1;
};
/** In cells, worn things for what is left of them: both sides of a table and the server count alike. What has no price counts for nothing. */
export const worthOf = (list: readonly (Goods | ItemStack)[], def: (item: number) => Def): number => list.reduce((n, s) => n + (def(s.item)?.value ?? 0) * s.qty * fresh(s, def(s.item)), 0);
/** Good enough to count as what was asked: half worn at most, and tied to nobody (a key, a station). */
export const isSound = (s: ItemStack, def: Def): boolean => s.ref === undefined && fresh(s, def) >= 0.5;

/** One gives three times what he receives, and more than a trifle. A gift is allowed: it only has to be seen. */
export const lopsided = (gives: number, gets: number): boolean => gives > 3 * gets && gives - gets > 20;
/** What a newcomer may give away in a day for nothing, in cells of value: accounts made to feed another one stop there. */
export const GIFT_LIMIT = 150;
export const DAY_REAL_MS = 24 * 3_600_000;

// ---- Merchants -------------------------------------------------------------------------------------------------------
/** Cells a merchant spends before he wants nothing more, and gets back in a day of the real world. */
export const PURSE = 150;
/** Bounds of the factor on what he asks and on what he pays. 1.15 x 0.5 x 1.8 < 0.9 x 1.25: no place is worth a loop between two merchants. */
export const ASKS = [0.9, 2] as const;
export const PAYS = [0, 1.15] as const;
/** Near where it is gathered, and far from there. What is made has no country. */
export const PLACE = { plenty: 0.9, scarce: 1.15 } as const;
/** `paid`: cells he gave for everything; `taken`: cells he received for this item. Both fade with time. */
export type Till = { at: number; paid: number; taken: Record<number, number> };
export function faded(till: Till, now: number): Till {
  const back = (PURSE * Math.max(now - till.at, 0)) / DAY_REAL_MS;
  return { at: now, paid: Math.max(till.paid - back, 0), taken: Object.fromEntries(Object.entries(till.taken).flatMap(([item, n]) => (n > back ? [[item, n - back]] : []))) };
}
export function priceFactor(till: Till, item: number, side: 'buy' | 'sell', place?: keyof typeof PLACE): number {
  const land = place ? PLACE[place] : 1;
  const [f, [low, high]] = side === 'buy' ? [land * (1 + (till.taken[item] ?? 0) / PURSE), ASKS] : [land * (1 - till.paid / PURSE), PAYS];
  return Math.min(Math.max(f, low), high);
}

// ---- Notices ---------------------------------------------------------------------------------------------------------
export const NOTICE = { most: 8, hours: 72, everyMs: 20_000 } as const;
/** On the air: kind, place, hours, then three bytes for each line. */
export const noticeBytes = (price: readonly Goods[]): number => 12 + 5 * (1 + price.length);

// ---- Contracts -------------------------------------------------------------------------------------------------------
export type Terms = ClientMessages['contract.offer']['terms'];
export type ContractState = ServerMessages['contract.state']['state'];
/** `goods`: what was delivered at the stall itself, for its author. */
export type ContractPart = 'pay' | 'deposit' | 'goods';
export const CONTRACT = { most: 8, /** Of the real world, like those of a notice: an economy of people who sleep */ hours: 720, wh: 100_000, relayHours: 240, /** Given to what is under way when the time is up */ graceMs: 60_000 } as const;
export const HOUR_MS = 3_600_000;
/** An hour of the game: what a relay is paid for. */
export const GAME_HOUR_MS = DAY_MS / 24;
export const ended = (state: ContractState): boolean => state !== 'open' && state !== 'signed';
/**
 * What the stall owes this person: what was delivered there at once, the rest once it is over. The deposit is the declared value of
 * what was entrusted, so a broken contract gives it to the author. An escort depends on both: when it fails, each takes back his own
 * (`expired`). So does a delivery nobody was there to receive.
 */
export function owed(c: { state: ContractState; author: number; signer?: number }, player: number): ContractPart[] {
  if (player === c.author) return c.state === 'broken' ? ['goods', 'pay', 'deposit'] : c.state === 'kept' || !ended(c.state) ? ['goods'] : ['goods', 'pay'];
  if (player !== c.signer || !ended(c.state) || c.state === 'broken') return [];
  return c.state === 'kept' ? ['pay', 'deposit'] : ['deposit'];
}
/** What is still to be brought. */
export const missing = (wanted: readonly Goods[], done: readonly Goods[]): Goods[] => minus(wanted, done);
