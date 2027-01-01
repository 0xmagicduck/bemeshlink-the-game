import type { ServerModule } from '../../core/api.ts';
import { scatter } from './scatter.ts';

export const module: ServerModule = {
  setup(ctx) {
    ctx.terrain.refine((zone, level, terrain) => scatter(zone, level, terrain, ctx.config.seed));
  },
};
