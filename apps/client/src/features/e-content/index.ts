import type { ClientFeature } from '../../core/api.ts';
import { drawing } from './sprites.ts';

export const feature: ClientFeature = {
  i18n: { fr: {}, en: {} },
  setup(ctx) {
    ctx.sprites.provide(drawing);
  },
};
