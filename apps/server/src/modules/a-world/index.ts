import type { ServerModule } from '../../core/api.ts';
import { proceduralTerrain } from './procedural.ts';

export const module: ServerModule = {
  setup(ctx) {
    ctx.terrain.provide((zone, level) => proceduralTerrain(zone, ctx.config.seed, level));
  },
};
