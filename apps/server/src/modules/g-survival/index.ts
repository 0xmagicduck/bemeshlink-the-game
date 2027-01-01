import { content } from '@bml/content';
import type { ServerModule } from '../../core/api.ts';

const START: [item: string, qty: number][] = [['water-flask', 1], ['biscuit', 3], ['wood', 5], ['vhf-receiver', 1]];

/** Provisional: the starting kit only. */
export const module: ServerModule = {
  setup(ctx) {
    ctx.events.on('player.entered', ({ player, firstTime }) => {
      const p = ctx.players.get(player);
      if (!firstTime || !p) return;
      for (const [key, qty] of START) ctx.inventory.give(p, { item: content.items.need(key).id, qty });
    });
  },
};
