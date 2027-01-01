import { content } from '@bml/content';
import { DAY_MS, type Pos, wrapX } from '@bml/shared';
import { wildTraits } from '@bml/shared/rules/r-animals/index';
import { PHASE, type ServerModule } from '../../core/api.ts';
import { createFarm } from './farm.ts';
import { createHands } from './hands.ts';
import { createLife } from './life.ts';
import { createMounts } from './mounts.ts';
import { createPost } from './post.ts';
import { createWalk } from './walk.ts';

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

    // Test mode: `animal horse 2 tame`, at one's feet; `herd cow 20`, loose.
    ctx.command('animal', { test: true }, ({ player }, [key = 'horse', count = '1', how = '', trust = '100']) => {
      const p = player === undefined ? undefined : ctx.players.get(player);
      const def = content.animals.get(key);
      if (!p || !def) return ['animal <key> <count> [tame|young|wild] [trust], in the process of the player'];
      const made: string[] = [];
      for (let i = 0; i < Number(count); i++) {
        const at: Pos = { x: wrapX(p.pos.x + ctx.rng.next() * 3 - 1.5), y: p.pos.y + ctx.rng.next() * 3 - 1.5, level: p.pos.level };
        const spot = ctx.tiles.blocked(Math.floor(at.x), Math.floor(at.y), at.level) ? p.pos : at;
        const s = { ...farm.fresh(spot, wildTraits(def.coats, ctx.rng), ctx.clock.now() - (how === 'young' ? 0 : def.grownDays * 1.2) * DAY_MS), trust: how === 'wild' ? 0 : Number(trust), fedAt: 0 };
        const e = farm.spawn(def, spot, s);
        if (!e) continue;
        if (how !== 'wild') farm.gained(e, s, p.id, 'tamed');
        made.push(String(e.id));
      }
      return made;
    });
  },
};
