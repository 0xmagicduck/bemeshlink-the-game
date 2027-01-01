import { content } from '@bml/content';
import type { ServerMessages } from '@bml/shared';
import { signal } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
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
      // It has just spoken, or joined the others: the board has one more sheet.
      else if (before.connected !== cities[0]!.connected || (before.progress < 100) !== (cities[0]!.progress < 100)) setTimeout(() => ctx.send('chronicle.read', {}), 1500);
    });
    ctx.on('chronicle', ({ entries, more }) => {
      const known = new Set(board.value.entries.map((e) => e.id));
      const all = [...board.value.entries, ...entries.filter((e) => !known.has(e.id))].toSorted((a, b) => b.at - a.at || b.id - a.id);
      // A second reading of the top says nothing of what is under.
      const end = !known.size || all.at(-1)!.id === entries.at(-1)?.id;
      older = end ? more : older;
      board.value = { ...board.value, entries: all, more: older };
    });

    // ---- What one feels ---------------------------------------------------------------------------------------------------
    const events = new Map<number, ServerMessages['world.event']>();
    ctx.on('world.event', (e) => {
      const known = events.has(e.id);
      events.set(e.id, e);
      const def = content.events.byId(e.event);
      if (!known && def) ctx.ui.toast('info', 'event.start', { name: ctx.name(def), desc: def.desc?.[ctx.lang.value] ?? '' });
    });
    ctx.on('world.event.end', ({ id }) => {
      const def = content.events.byId(events.get(id)?.event ?? -1);
      events.delete(id);
      if (def) ctx.ui.toast('info', 'event.end', { name: ctx.name(def) });
    });
    sky(ctx, { storm: () => strongest(events.values(), 'hfBlackout'), haze: () => strongest(events.values(), 'powerLoss') });
  },
};
