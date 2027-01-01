import { validLook } from '@bml/shared/rules/f-art/index';
import type { ServerModule } from '../../core/api.ts';

export const module: ServerModule = {
  setup(ctx) {
    ctx.intent('look.set', (player, { look }) => {
      if (validLook(look)) ctx.entities.set(player, { look });
    });
  },
};
