import { content } from '@bml/content';
import type { ClientFeature, ClientEntity } from '../../core/api.ts';
import { Button } from '../../core/kit.tsx';
import { drawAnimals } from './draw.ts';
import { Book, Mail, Write } from './sheet.tsx';
import { createStock } from './stock.ts';
import './style.css';
import { en, fr } from './texts.ts';

/** As far as a voice. */
const CALL_TILES = 20;

/** Animals: seen from four sides, looked after from one sheet, and letters that take the time of a flight. */
export const feature: ClientFeature = {
  i18n: { fr, en },
  setup(ctx) {
    const s = createStock(ctx);
    drawAnimals(ctx);
    ctx.ui.panel({ id: 'r-animals.book', title: 'animals.book', component: () => <Book s={s} /> });
    ctx.ui.panel({ id: 'r-animals.write', title: 'animals.write', component: () => <Write s={s} /> });
    ctx.ui.panel({ id: 'r-animals.letters', title: 'animals.letters', component: () => <Mail s={s} /> });

    const around = (e: ClientEntity) => {
      const animal = e.comps.animal;
      const def = s.def(e);
      if (!animal || !def) return [];
      const me = ctx.state.me.peek()?.id;
      const feed = { label: 'animals.feed', run: () => ctx.send('animal.feed', { entity: e.id }) };
      const look = { label: 'animals.look', run: () => s.look(e) };
      if (animal.keeper === undefined) return [feed];
      const rope = { label: animal.led === me ? 'animals.letGo' : s.mine(e) ? 'animals.lead' : 'animals.askRope', run: () => ctx.send('animal.lead', { entity: e.id, on: animal.led !== me }) };
      const ready = animal.age !== 'young' && s.infos.peek().get(e.id)?.harvest.some((h) => h.readyAt <= ctx.state.now());
      return [...(ready ? [{ label: 'animals.harvest', run: () => ctx.send('animal.harvest', { entity: e.id }) }] : []), look, feed, rope];
    };
    ctx.actions((e) => {
      if (e.kind === 'animal') return around(e);
      if (e.kind === 'mob') {
        const key = content.mobs.byId(e.def)?.key;
        const def = content.animals.list.find((a) => a.wild === key);
        // Nobody thinks of it with empty hands.
        return def && s.carried((i) => s.feeds(def, i)) ? [{ label: 'animals.offer', run: () => ctx.send('animal.feed', { entity: e.id }) }] : [];
      }
      const yard = e.kind === 'structure' ? content.structures.byId(e.def)?.animals : undefined;
      if (yard?.loft) return [{ label: 'animals.readLetters', run: () => ctx.ui.open('r-animals.letters') }];
      if (yard?.trough !== 'water') return [];
      return [{ label: 'animals.fill', run: () => {
        const bucket = s.carried((i) => content.items.byId(i)?.tool?.kind === 'bucket');
        if (bucket) ctx.send('inv.useOn', { container: bucket.container, slot: bucket.slot, entity: e.id });
        else ctx.ui.toast('warning', 'animals.needsTool', { tool: ctx.t('animals.tool.bucket') });
      } }];
    });

    const whistle = (): void => {
      const here = ctx.state.entities.get(ctx.state.me.peek()?.id ?? 0);
      if (!here || !ctx.state.playing.peek()) return;
      ctx.sound.cue('animal.whistle', { at: here.shown });
      ctx.send('animal.whistle', {});
    };
    ctx.keys.bind('KeyH', 'animals.whistle', whistle);
    /** On a phone, only when one of his is in sight and out of reach: that is when one whistles. */
    ctx.ui.hud('bottomRight', { order: 40, component: () => {
      void ctx.state.revision.value;
      const me = ctx.state.me.value;
      const away = me && !me.comps.ride && [...ctx.state.entities.values()].some((e) => e.comps.animal?.keeper === me.id && e.comps.animal.led === undefined && !s.near(e, 6) && s.near(e, CALL_TILES));
      return away ? <Button class="beast-whistle" onClick={whistle}>{ctx.t('animals.whistle')}</Button> : null;
    } });
  },
};
