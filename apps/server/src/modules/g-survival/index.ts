import { content } from '@bml/content';
import type { ServerModule } from '../../core/api.ts';
import { bases, claimTable } from './bases.ts';
import { body } from './body.ts';
import { build } from './build.ts';
import { craft } from './craft.ts';
import { gather } from './gather.ts';
import { power } from './power.ts';
import { type Rights, rights } from './rights.ts';
import { skills } from './skills.ts';
import { survival } from './state.ts';

declare module '@bml/shared/registry' {
  interface Effects {
    /** Test mode. */
    'survival.test': { args: string[] };
  }
}
type Kit = [item: string, qty: number][];
const HOTBAR: Kit = [['water-flask', 1], ['biscuit', 3]];
/** No set: the first one is made by hand. */
const START: Kit = [['wood', 5], ['watch', 1]];

export const module: ServerModule = {
  setup(ctx) {
    const s = survival(ctx);
    const sk = skills(s);
    const table = claimTable(s, (): Rights => may);
    const may = rights(s);
    const making = craft(s, sk);
    const current = power(s, making);
    const building = build(s, { skills: sk, rights: may, craft: making, power: current, claims: table, cleared: (at) => gathering.cleared(at) });
    const gathering = gather(s, sk, building.harvest, building.ripe);
    const flesh = body(s, sk, may, (p) => gathering.busy(p) || making.busy(p) || current.busy(p));
    const places = bases(s, { body: flesh, craft: making, rights: may, table });
    building.moved.push(places.moved);

    ctx.events.on('player.entered', ({ player, firstTime }) => {
      const p = ctx.players.get(player);
      if (!firstTime || !p) return;
      const hotbar = ctx.inventory.of(p, 'hotbar');
      if (hotbar) for (const [key, qty] of HOTBAR) ctx.inventory.add(hotbar, { item: content.items.need(key).id, qty });
      for (const [key, qty] of START) ctx.inventory.give(p, { item: content.items.need(key).id, qty });
    });

    /** Test mode only: what takes hours, and what lot H will do. */
    ctx.command('survival.test', { test: true }, (session, args) => {
      if (session.player !== undefined) ctx.effect(session.player, 'survival.test', { args });
    });
    ctx.onEffect('survival.test', (target, { args: [what, key = '', n = ''] }) => {
      const p = ctx.players.get(target.id);
      if (!p || !ctx.config.testMode) return;
      if (what === 'die') ctx.events.emit('player.died', { player: p.id, cause: { key: `death.${key || 'hunger'}`, params: [] } });
      else if (what === 'hurt') {
        const hp = p.comps.hp!;
        ctx.entities.set(p, { hp: { ...hp, now: Math.max(hp.now - Number(key), 1) } });
      } else if (what === 'vital') flesh.change(p, { [key]: Number(n) - s.mine(p)[key as 'hunger'] });
      else if (what === 'skill') sk.learn(p, key, Number(n));
      else if (what === 'wound') flesh.wound(p, key);
    });
  },
};
