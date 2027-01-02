import { content } from '@bml/content';
import type { ClientFeature } from '../../core/api.ts';
import { Asked, Barter } from './barter.tsx';
import { createLedger } from './ledger.tsx';
import { createStall } from './stall.tsx';
import { createMarket, provable } from './state.ts';
import './style.css';
import * as i18n from './texts.ts';

const LEDGER_ICON = 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 17h14M9 8h6M9 12h6';

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const m = createMarket(ctx);
    ctx.ui.panel({ id: 'economy', title: 'economy.title', component: createLedger(m), icon: LEDGER_ICON, order: 40, key: 'KeyL', badge: m.fresh, needs: 'contacts', or: m.party });
    ctx.ui.panel({ id: 'stall', title: 'stall.title', component: createStall(m) });
    ctx.ui.panel({ id: 'trade', title: 'trade.title', component: () => <Barter m={m} /> });
    ctx.ui.hud('topLeft', { order: 200, component: () => <Asked m={m} /> });
    ctx.actions((e) => {
      const stall = e.kind === 'structure' && content.structures.byId(e.def)?.stall;
      const due = provable(m, e);
      return [
        ...(stall ? [{ label: 'stall.look', run: () => m.openStall(e.id) }] : []),
        ...(due ? [{ label: 'economy.prove', run: () => ctx.send('contract.prove', { contract: due.id, ...(due.terms.t !== 'escort' && { entity: e.id }) }) }] : []),
        ...(e.kind === 'player' && e.id !== ctx.state.me.value?.id ? [{ label: 'trade.ask', run: () => ctx.send('trade.ask', { player: e.id }) }] : []),
      ];
    });
    // What he signed is asked for once in the world: he can have it noted without a radio.
    ctx.state.playing.subscribe((playing) => void (playing && ctx.send('contract.list', {})));
  },
};
