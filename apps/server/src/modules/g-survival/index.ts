import { content } from '@bml/content';
import type { ServerModule } from '../../core/api.ts';


type Kit = [item: string, qty: number][];
const HOTBAR: Kit = [['water-flask', 1], ['biscuit', 3]];
const START: Kit = [['wood', 5], ['watch', 1], ['vhf-receiver', 1]];

/** Provisional: the starting kit only. */
export const module: ServerModule = {
  setup(ctx) {
    ctx.events.on('player.entered', ({ player, firstTime }) => {
      const p = ctx.players.get(player);
      if (!firstTime || !p) return;
      const hotbar = ctx.inventory.of(p, 'hotbar');
      if (hotbar) for (const [key, qty] of HOTBAR) ctx.inventory.add(hotbar, { item: content.items.need(key).id, qty });
      for (const [key, qty] of START) ctx.inventory.give(p, { item: content.items.need(key).id, qty });
    });
  },
};
