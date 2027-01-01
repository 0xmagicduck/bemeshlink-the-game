import type { ItemStack } from '../protocol/common.ts';

/**
 * Inventory operations. They mutate the slots they are given, synchronously, and conserve items: what leaves one place
 * arrives in the other or stays. Nothing else in the code base may write a slot.
 */
export type Slots = (ItemStack | undefined)[];
/** Largest pile of an item, from its definition. */
export type StackSize = (item: number) => number;
/** Whether a slot takes an item: armour slots, hotbar... */
export type Accepts = (slot: number, item: number) => boolean;

/** Two stacks merge only when nothing distinguishes their items. */
export const sameItem = (a: ItemStack, b: ItemStack): boolean => a.item === b.item && a.wear === b.wear && a.load === b.load && a.tint === b.tint && a.ref === b.ref;

export const countItem = (slots: Slots, item: number): number => slots.reduce((sum, s) => sum + (s?.item === item ? s.qty : 0), 0);

const validQty = (qty: number): boolean => Number.isInteger(qty) && qty > 0;

/** Puts as much as possible, existing piles first. Returns what did not fit and the slots touched. */
export function addStack(slots: Slots, stack: ItemStack, size: StackSize, accepts: Accepts = () => true): { left: number; touched: number[] } {
  const touched: number[] = [];
  let left = validQty(stack.qty) ? stack.qty : 0;
  const max = size(stack.item);
  for (const pass of ['pile', 'empty'] as const) {
    for (let i = 0; i < slots.length && left > 0; i++) {
      const s = slots[i];
      if (pass === 'pile' ? !s || !sameItem(s, stack) || s.qty >= max : s !== undefined || !accepts(i, stack.item)) continue;
      const moved = Math.min(left, max - (s?.qty ?? 0));
      slots[i] = { ...stack, qty: (s?.qty ?? 0) + moved };
      left -= moved;
      touched.push(i);
    }
  }
  return { left, touched };
}

/** Takes exactly `qty` of an item, or nothing at all. */
export function removeItem(slots: Slots, item: number, qty: number): number[] | undefined {
  if (!validQty(qty) || countItem(slots, item) < qty) return undefined;
  const touched: number[] = [];
  let left = qty;
  // From the end: the front of a bag is what the player arranged.
  for (let i = slots.length - 1; i >= 0 && left > 0; i--) {
    const s = slots[i];
    if (s?.item !== item) continue;
    const taken = Math.min(left, s.qty);
    slots[i] = taken === s.qty ? undefined : { ...s, qty: s.qty - taken };
    left -= taken;
    touched.push(i);
  }
  return touched;
}

/** Takes up to everything from one slot. */
export function takeSlot(slots: Slots, slot: number, qty: number): ItemStack | undefined {
  const s = slots[slot];
  if (!s || !validQty(qty) || qty > s.qty) return undefined;
  slots[slot] = qty === s.qty ? undefined : { ...s, qty: s.qty - qty };
  return { ...s, qty };
}

/** Moves, merges, splits or swaps. False when nothing could change. `from` and `to` may be the same array. */
export function moveStack(from: Slots, fromSlot: number, to: Slots, toSlot: number, qty: number, size: StackSize, rules: { from?: Accepts; to?: Accepts } = {}): boolean {
  const source = from[fromSlot];
  if (!source || !validQty(qty) || qty > source.qty) return false;
  if (!Number.isInteger(toSlot) || toSlot < 0 || toSlot >= to.length || (from === to && fromSlot === toSlot)) return false;
  if (rules.to && !rules.to(toSlot, source.item)) return false;
  const target = to[toSlot];
  const max = size(source.item);
  if (!target || sameItem(target, source)) {
    const moved = Math.min(qty, max - (target?.qty ?? 0));
    if (moved <= 0) return false;
    to[toSlot] = { ...source, qty: (target?.qty ?? 0) + moved };
    from[fromSlot] = moved === source.qty ? undefined : { ...source, qty: source.qty - moved };
    return true;
  }
  // Different items: only whole piles swap, and only if the other item may come back here.
  if (qty !== source.qty || (rules.from && !rules.from(fromSlot, target.item))) return false;
  to[toSlot] = source;
  from[fromSlot] = target;
  return true;
}
