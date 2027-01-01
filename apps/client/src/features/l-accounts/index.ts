import { computed } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { makeScreens } from './screens.tsx';
import './style.css';
import * as i18n from './texts.ts';

/** Provisional entry: guest in one click, then the place of arrival. Lot L adds accounts, recovery and the rest. */
export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { connection, session, playing } = ctx.state;
    const { Title, Arrival, Ended } = makeScreens(ctx);
    ctx.ui.screen({ id: 'ended', priority: 100, when: computed(() => connection.value === 'ended' || connection.value === 'outdated'), component: Ended });
    ctx.ui.screen({ id: 'arrival', priority: 50, when: computed(() => session.value?.spawned === false && !playing.value), component: Arrival });
    ctx.ui.screen({ id: 'title', priority: 10, when: computed(() => !playing.value), component: Title });
  },
};
