import { content } from '@bml/content';
import { signal } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { felt } from './felt.ts';
import { sky, strongest } from './sky.ts';
import { type Board, Station } from './station.tsx';
import './style.css';
import * as i18n from './texts.ts';

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const board = signal<Board>({ cities: [], entries: [], more: false });
    const station = content.structures.need('city-station').id;
    let older = false;
    ctx.ui.panel({ id: 'station', title: 'city.title', component: () => <Station ctx={ctx} board={board} /> });
    ctx.actions((e) => (e.kind === 'structure' && e.def === station ? [{
      label: 'city.look',
      run() {
        board.value = { cities: [], entries: [], more: false };
        older = false;
        ctx.send('city.list', undefined as never);
        ctx.send('chronicle.read', {});
      },
    }] : []));
    ctx.on('city.list', ({ cities }) => {
      const before = board.value.cities[0];
      const first = !before;
      board.value = { ...board.value, cities };
      // Opened by its answer: refused from afar, it stays folded.
      if (first) ctx.ui.open('station');
      // It has just spoken, or joined the others: the board has one more sheet, once the server has written it.
      else if (before.connected !== cities[0]!.connected || (before.progress < 100) !== (cities[0]!.progress < 100)) setTimeout(() => ctx.send('chronicle.read', {}), 4000);
    });
    ctx.on('chronicle', ({ entries, more }) => {
      const known = new Set(board.value.entries.map((e) => e.id));
      const all = [...board.value.entries, ...entries.filter((e) => !known.has(e.id))].toSorted((a, b) => b.at - a.at || b.id - a.id);
      // A second reading of the top says nothing of what is under.
      const end = !known.size || all.at(-1)!.id === entries.at(-1)?.id;
      older = end ? more : older;
      board.value = { ...board.value, entries: all, more: older };
    });

    const events = felt(ctx);
    sky(ctx, { storm: () => strongest(events.values(), 'hfBlackout'), haze: () => strongest(events.values(), 'powerLoss') });
  },
};
