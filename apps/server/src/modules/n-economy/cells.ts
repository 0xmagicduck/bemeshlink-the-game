import { content } from '@bml/content';
import { CELL_WH } from '@bml/shared/rules/n-economy/index';
import type { ServerContext } from '../../core/api.ts';
import { CELL, EMPTY_CELL } from './goods.ts';

/** Money that burns: a charged cell feeds the emptiest set he carries, and leaves its case. */
export function cells(ctx: ServerContext): void {
  ctx.use('inv.use', 30, (p, { container: id, slot }) => {
    const from = ctx.inventory.container(id)!;
    // From his own bag: what is in a till or a chest is moved by hand first, where its guards are asked.
    if (from.owner !== p.id || from.slots[slot]?.item !== CELL) return false;
    const sets = p.containers.flatMap((container) => container.slots.flatMap((s, i) => {
      const full = (s && content.items.byId(s.item)?.radio?.batteryWh) ?? 0;
      return s && full && s.qty === 1 ? [{ container, slot: i, full: full * 10, load: s.load ?? full * 10 }] : [];
    }));
    // In tenths of Wh, as the item keeps them. A charge is not spent for the last drop.
    const set = sets.filter((s) => s.full - s.load >= Math.min(CELL_WH * 5, s.full)).toSorted((a, b) => a.load / a.full - b.load / b.full)[0];
    if (!set) return ctx.toast(p.id, 'info', sets.length ? 'economy.cell.full' : 'economy.cell.nothing'), true;
    ctx.inventory.takeSlot(from, slot, 1);
    ctx.inventory.patch(set.container, set.slot, { load: Math.min(set.load + CELL_WH * 10, set.full) });
    if (ctx.inventory.give(p, { item: EMPTY_CELL, qty: 1 })) ctx.inventory.drop(p.pos, [{ item: EMPTY_CELL, qty: 1 }]);
    ctx.events.emit('item.used', { player: p.id, item: 'charged-cell' });
    ctx.toast(p.id, 'success', 'economy.cell.used', { item: { t: 'item', v: set.container.slots[set.slot]!.item } });
    return true;
  });
}
