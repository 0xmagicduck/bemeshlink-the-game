import { content } from '@bml/content';
import { DAY_MS, type Pos, wrapX } from '@bml/shared';
import { wildTraits } from '@bml/shared/rules/r-animals/index';
import { PHASE, type Player, type ServerModule } from '../../core/api.ts';
import { createFarm } from './farm.ts';
import { createHands } from './hands.ts';
import { createLife } from './life.ts';
import { createMounts } from './mounts.ts';
import { createPost } from './post.ts';
import { createWalk } from './walk.ts';

declare module '@bml/shared/registry' {
  interface Effects {
    'animal.test': { args: string[] };
  }
}

/** Animals: companions with needs, not machines. What they need is computed from dates, what they want is decided once a second. */
export const module: ServerModule = {
  setup(ctx) {
    const farm = createFarm(ctx);
    const life = createLife(farm);
    const walk = createWalk(farm, life);
    const hands = createHands(farm, life, walk);
    const mounts = createMounts(farm, walk);
    const post = createPost(farm, life, hands);

    ctx.events.on('animal.killed', ({ entity }) => {
      const e = ctx.entities.get(entity);
      if (e && !e.ghost) farm.goneFor(e, farm.stateOf(e), 'died');
    });
    let spent = 0;
    ctx.system(PHASE.ai + 20, (now, dt) => {
      const from = performance.now();
      for (const e of walk.tick(now, dt)) {
        life.visit(e, now);
        if (ctx.entities.get(e.id) !== e || e.frozen) continue;
        mounts.look(e, now);
        post.settle(e, now);
      }
      life.hourly(now);
      post.tick(now);
      spent += (performance.now() - from - spent) / 50;
    });
    ctx.gauge('animals_tick_ms', () => spent);

    // Test mode: `animal horse 2 tame`, at one's feet; `animal hay-rack 3 1`, a structure so many tiles away.
    const make = (p: Player, [key = 'horse', one = '1', other = '', trust = '100']: string[]): string[] => {
      const yard = content.structures.get(key);
      if (yard) {
        const pos = { x: Math.floor(p.pos.x) + Number(one) + 0.5, y: Math.floor(p.pos.y) + Number(other) + 0.5, level: p.pos.level };
        const e = ctx.entities.spawn({ kind: 'structure', def: yard.id, pos, comps: { build: { rot: 0, tier: 1, decay: 0, owner: p.id, access: 'owner' } }, ...(yard.slots && { containers: [{ kind: 'chest' as const, slots: yard.slots }] }) });
        return e ? [String(e.id)] : [];
      }
      const def = content.animals.need(key);
      const spread = Number(one) > 1 ? 3 : 0;
      return Array.from({ length: Number(one) }, () => {
        const at: Pos = { x: wrapX(p.pos.x + (ctx.rng.next() - 0.5) * 3), y: p.pos.y + (ctx.rng.next() - 0.5) * spread, level: p.pos.level };
        const spot = ctx.tiles.blocked(Math.floor(at.x), Math.floor(at.y), at.level) ? p.pos : at;
        const s = { ...farm.fresh(spot, wildTraits(def.coats, ctx.rng), ctx.clock.now() - (other === 'young' ? 0 : def.grownDays * 1.2) * DAY_MS), trust: other === 'wild' ? 0 : Number(trust), fedAt: 0 };
        const e = farm.spawn(def, spot, s);
        if (e && other !== 'wild') farm.gained(e, s, p.id, 'tamed');
        return e ? String(e.id) : '';
      }).filter(Boolean);
    };
    ctx.command('animal', { test: true }, ({ player }, args) => {
      const p = player === undefined ? undefined : ctx.players.get(player);
      if (p && !p.ghost) return make(p, args);
      // He is simulated by another process: no answer, but it is done.
      if (player !== undefined) ctx.effect(player, 'animal.test', { args });
      return [];
    });
    ctx.onEffect('animal.test', (e, { args }) => {
      const p = ctx.players.get(e.id);
      if (p && ctx.config.testMode) make(p, args);
    });
  },
};
