import { computed } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { makeAccount } from './account.ts';
import { makePanel } from './panel.tsx';
import { makeScreens } from './screens.tsx';
import './style.css';
import * as i18n from './texts.ts';

/** A card with a face: who one is here, and who the others are. */
const ICON = 'M3 5h18v14H3zM6.5 15.5c.5-1.6 1.6-2.4 3-2.4s2.5.8 3 2.4M9.5 8.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4M15 9.5h3.5M15 13h3.5';

/** The title, the place of arrival, and what one does with his account and with unpleasant people. */
export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { connection, session, playing } = ctx.state;
    const account = makeAccount(ctx);
    const { Title, Arrival, Ended, Recovery } = makeScreens(ctx, account);
    ctx.ui.screen({ id: 'ended', priority: 100, when: computed(() => connection.value === 'ended' || connection.value === 'outdated'), component: Ended });
    ctx.ui.screen({ id: 'recovery', priority: 95, when: computed(() => account.code.value !== ''), component: Recovery });
    ctx.ui.screen({ id: 'arrival', priority: 50, when: computed(() => session.value?.spawned === false && !playing.value), component: Arrival });
    ctx.ui.screen({ id: 'title', priority: 10, when: computed(() => !playing.value), component: Title });
    const { Panel, show } = makePanel(ctx, account);
    ctx.ui.panel({ id: 'account', title: 'account.title', component: Panel, icon: ICON, order: 90, key: 'KeyU' });
    ctx.actions((entity) => {
      const { name } = entity.comps;
      if (entity.kind !== 'player' || entity.id === ctx.state.me.peek()?.id || !name) return [];
      return [{ label: 'people.act', aside: true, run: () => show({ who: { t: 'near', player: entity.id }, name }) }];
    });
  },
};
