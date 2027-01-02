import { content } from '@bml/content';
import type { ServerMessages } from '@bml/shared';
import type { ClientContext } from '../../core/api.ts';

/** What goes on where the player stands, as the server told it: one line when it begins, one when it is over. */
export function felt(ctx: Pick<ClientContext, 'on' | 'name' | 'lang'> & { ui: Pick<ClientContext['ui'], 'toast'> }): ReadonlyMap<number, ServerMessages['world.event']> {
  const events = new Map<number, ServerMessages['world.event']>();
  const said = new Set<number>();
  // The line was cut, or he was taken elsewhere: the server tells again all that is true here, and nothing of the rest.
  ctx.on('welcome', () => events.clear());
  ctx.on('world.event', (e) => {
    events.set(e.id, e);
    const def = content.events.byId(e.event);
    if (def && !said.has(e.id)) ctx.ui.toast('info', 'event.start', { name: ctx.name(def), desc: def.desc?.[ctx.lang.value] ?? '' });
    said.add(e.id);
  });
  ctx.on('world.event.end', ({ id }) => {
    const def = content.events.byId(events.get(id)?.event ?? -1);
    events.delete(id);
    said.delete(id);
    if (def) ctx.ui.toast('info', 'event.end', { name: ctx.name(def) });
  });
  return events;
}
