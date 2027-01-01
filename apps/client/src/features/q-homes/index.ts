import type { ClientFeature } from '../../core/api.ts';
import { edit } from './edit.tsx';
import { model } from './model.ts';
import { pieces } from './pieces.ts';
import { roofs } from './roofs.ts';
import { sheets } from './sheet.tsx';
import './style.css';
import * as i18n from './texts.ts';

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const m = model(ctx);
    roofs(ctx, m);
    pieces(ctx);
    const crate = edit(ctx, m);
    sheets(ctx, m, crate);
    ctx.keys.bind('KeyJ', 'keys.arrange', () => crate.start());
  },
};
