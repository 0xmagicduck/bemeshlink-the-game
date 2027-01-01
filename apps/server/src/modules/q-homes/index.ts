import type { ServerModule } from '../../core/api.ts';
import { edit } from './edit.ts';
import { home } from './home.ts';
import { layFloors } from './interiors.ts';
import { levels } from './levels.ts';
import { notes } from './notes.ts';
import { rights } from './rights.ts';
import { rooms } from './rooms.ts';
import { standIn } from './standin.ts';

/** Homes: what stands where, floors above and below, comfort, furniture that lives, rights of the guests, plans and notes. */
export const module: ServerModule = {
  setup(ctx) {
    ctx.terrain.refine((_zone, level, terrain) => void (level < 4 && level > -2 && layFloors(terrain)));
    const h = home(ctx);
    edit(h);
    levels(h);
    rooms(h);
    rights(h);
    notes(h);
    standIn(h);
  },
};
