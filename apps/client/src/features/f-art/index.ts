import type { ClientFeature } from '../../core/api.ts';
import { drawActors, players } from './actors.ts';
import { LOOK_TEXTS, looksPanel } from './looks.tsx';
import { groundIn, lookOfYear } from './seasons.ts';
import { Sheet } from './sheet.ts';

const sheet = new Sheet();
// Asked for at once: it arrives while the title is read. Without it, the provisional drawings stay.
const loaded = sheet.load().then(() => true, () => false);

/** Everything that is drawn: the atlas made by `tools/f-art`, and how people, creatures and buildings use it. */
export const feature: ClientFeature = {
  i18n: LOOK_TEXTS,
  setup(ctx) {
    const { sprites, scene, state } = ctx;
    // Registered now, used once the atlas is here: the lots after this one still have the last word.
    sprites.provide(sheet.find);
    sprites.grounds((key, color) => groundIn(sheet.season, key, color));
    drawActors(ctx, sheet);
    looksPanel(ctx, sheet);
    void loaded.then((ok) => {
      if (!ok) return;
      sprites.people(players(sheet));
      let looked = Infinity;
      scene.onFrame((ms) => {
        if ((looked += ms) < 1000) return;
        looked = 0;
        const season = lookOfYear(state.now(), state.me.peek()?.shown.y ?? 0);
        if (season === sheet.season) return;
        sheet.season = season;
        sprites.provide(sheet.find);
      });
      sprites.provide(sheet.find);
    });
  },
};
