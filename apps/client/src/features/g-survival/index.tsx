import { content } from '@bml/content';
import { FILLS } from '@bml/content/e-content/sources';
import type { ClientFeature } from '../../core/api.ts';
import { Tabs } from '../../core/kit.tsx';
import { bag } from './bag.tsx';
import { body } from './body.tsx';
import { build } from './build.tsx';
import { catalogue } from './catalogue.tsx';
import { feel } from './feel.ts';
import { model } from './model.ts';
import './style.css';
import * as i18n from './texts.ts';
import { thing } from './thing.tsx';

const BAG_ICON = 'M7 8V7a5 5 0 0 1 10 0v1M5 8h14l1 12H4zM9 13h6';

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { t } = ctx;
    const m = model(ctx);
    const signs = catalogue(ctx, m);
    const building = build(ctx, m, signs);
    const pockets = bag(ctx, m, signs, building);
    const flesh = body(ctx, m, pockets);
    thing(ctx, m, signs, pockets, building);
    feel(ctx, m);

    const Craft = () => (
      <>
        <signs.Queue />
        <signs.Recipes />
      </>
    );
    const Bag = () => (
      <Tabs
        label={t('bag.parts')}
        value={m.tab}
        tabs={[
          { id: 'bag', title: t('bag.title'), content: () => <pockets.Bag /> },
          { id: 'craft', title: t('craft.title'), content: () => <Craft /> },
          { id: 'build', title: t('build.title'), content: () => <building.List /> },
          { id: 'body', title: t('body.title'), content: () => <flesh.Body /> },
        ]}
      />
    );
    ctx.ui.hud('bottomLeft', { order: 10, component: pockets.Belt });
    ctx.ui.panel({ id: 'bag', title: 'bag.title', component: Bag, icon: BAG_ICON, order: 10, key: 'KeyI' });
    /** Straight to a part of the bag. */
    const jump = (tab: string) => () => {
      if (!ctx.state.playing.peek()) return;
      if (ctx.ui.opened.peek() === 'bag' && m.tab.peek() === tab) return ctx.ui.close();
      m.tab.value = tab;
      ctx.ui.open('bag');
    };
    ctx.keys.bind('KeyC', 'keys.craft', jump('craft'));
    ctx.keys.bind('KeyB', 'keys.build', jump('build'));
    ctx.keys.bind('KeyH', 'keys.body', jump('body'));
    ctx.keys.bind('KeyQ', 'keys.use', () => pockets.inHand());
    for (let i = 0; i < 8; i++) ctx.keys.bind(`Digit${i + 1}`, 'keys.hold', () => pockets.reach(i));

    ctx.tileActions(({ x, y }, { ground, object }) => {
      const def = content.objects.byId(object);
      const w = m.work.peek();
      if (w && w.x === x && w.y === y) return [{ label: 'gather.stop', run: () => ctx.send('gather.stop', {}) }];
      if (def?.gather) {
        const { tool, regrowMinutes } = def.gather;
        return [{ label: tool ? `gather.${tool}` : regrowMinutes ? 'gather.pick' : 'gather.search', run: () => ctx.send('gather.start', { x, y }) }];
      }
      const flask = content.grounds.byId(ground)?.water === 'fresh' ? m.carried((d) => FILLS[d.key])[0] : undefined;
      return flask ? [{ label: 'bag.fill', run: () => ctx.send('inv.useAt', { container: flask.container, slot: flask.slot, x, y }) }] : [];
    });
  },
};
