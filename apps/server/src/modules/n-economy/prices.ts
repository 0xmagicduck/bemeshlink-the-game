import { content } from '@bml/content';
import { SOURCES } from '@bml/content/e-content/sources';
import { type Till, faded, priceFactor } from '@bml/shared/rules/n-economy/index';
import type { ServerContext } from '../../core/api.ts';
import { CELL, keyOf, worth } from './goods.ts';

/** Landscapes where each raw thing is found: what a place gives is cheap there. */
const FOUND = new Map<string, Set<string>>();
for (const s of SOURCES) for (const [item] of s.draws) {
  if (!FOUND.has(item)) FOUND.set(item, new Set());
  for (const biome of Object.keys(s.every)) FOUND.get(item)!.add(biome);
}

/**
 * Prices of merchants, each in his place: no list for the world exists, and two of them never agree. What he has bought empties his
 * purse, what he has sold makes the rest dearer. Lot H asks for the factor and sells; this only remembers.
 */
export function prices(ctx: ServerContext): void {
  const now = (): number => ctx.clock.now();
  /** Kept with the merchant, by the process where he stands. */
  const till = (npc: number): Till | undefined => {
    const e = ctx.entities.get(npc);
    if (!e || e.ghost || e.kind === 'player') return undefined;
    const data = ctx.data<{ till?: Till }>(e, () => ({}));
    data.till = faded(data.till ?? { at: now(), paid: 0, taken: {} }, now());
    ctx.touch(e);
    return data.till;
  };
  ctx.answer('price', ({ npc, item, side }) => {
    const def = content.items.get(item);
    const t = def && till(npc);
    if (!def || !t) return 1;
    const biome = ctx.ask('biome', ctx.entities.get(npc)!.pos);
    const found = FOUND.get(item);
    return priceFactor(t, def.id, side, biome && found ? (found.has(biome) ? 'plenty' : 'scarce') : undefined);
  });
  ctx.events.on('goods.moved', ({ how, from, to, stacks }) => {
    if (how !== 'merchant') return;
    const sold = 'entity' in from && till(from.entity);
    if (sold) for (const s of stacks) {
      if (s.item === CELL) sold.paid += s.qty;
      else sold.taken[s.item] = (sold.taken[s.item] ?? 0) + worth([s]);
    }
    // What he is brought, he has again to sell.
    const bought = 'entity' in to && till(to.entity);
    if (bought) for (const s of stacks) if (keyOf(s.item) && s.item !== CELL && bought.taken[s.item]) bought.taken[s.item] = Math.max(bought.taken[s.item]! - worth([s]), 0);
  });
}
