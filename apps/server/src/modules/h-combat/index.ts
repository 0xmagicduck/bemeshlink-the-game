import { content } from '@bml/content';
import { type Poi, type Pos, hash } from '@bml/shared';
import { ahead } from '@bml/shared/rules/h-combat/index';
import { PHASE, type ServerModule, type Zone } from '../../core/api.ts';
import { type Attacks, attacks } from './attacks.ts';
import { bosses } from './bosses.ts';
import { SIGNAL_MS, creatures } from './creatures.ts';
import { fighting } from './damage.ts';
import { merchants } from './merchants.ts';

/** Who keeps the places nobody lives in any more. */
const GARRISONS: Partial<Record<Poi['kind'], readonly (readonly [mob: string, count: number])[][]>> = {
  camp: [[['toll-keeper', 2], ['road-archer', 1]], [['mast-cutter', 2], ['wave-hunter', 1]], [['toll-keeper', 1], ['prowler', 2]]],
  ruin: [[['watch-unit', 1]], [['rat', 5]], [['feral-dog', 3]]],
  dungeon: [[['watch-unit', 2], ['rat', 4]], [['blind-salamander', 2], ['cave-bat', 4]]],
  cave: [[['cave-bat', 5]], [['blind-salamander', 1], ['cave-bat', 3]]],
  mast: [[['mast-cutter', 2]], [], []],
};
/** Before an emptied camp fills again. */
const GARRISON_MS = 3 * 3_600_000;
type Posts = { camps?: Record<string, number> };

/** Creatures, bosses, merchants, fights, and what protects players from one another. */
export const module: ServerModule = {
  setup(ctx) {
    let hands: Attacks;
    /** Test mode is for the other lots too: no creature, and no counter in the middle of their square, until it is asked for. */
    let wild = !ctx.config.testMode || ctx.config.env.BML_WILD === '1';
    const beasts = creatures(ctx, () => hands);
    const fight = fighting(ctx, beasts.creature);
    hands = attacks(ctx, fight, beasts.noise);
    const lairs = bosses(ctx, beasts);
    const shops = merchants(ctx, beasts);

    // ---- On the air: whoever transmits is heard by those who hunt the waves ------------------------------------------
    // Asked just before a text goes out. It never says no here.
    ctx.guard('radio.send', (p) => {
      const t = ctx.clock.now();
      beasts.air.push({ at: p.pos, until: t + SIGNAL_MS, player: p.id });
      ctx.entities.flag(p, 'transmitting', true);
      quiet.set(p.id, t + 2500);
      return undefined;
    });
    const quiet = new Map<number, number>();
    ctx.onReset(() => quiet.clear());

    // ---- Places ------------------------------------------------------------------------------------------------------
    const keyOf = (p: Poi): string => `${Math.floor(p.x)},${Math.floor(p.y)},${p.level}`;
    const garrison = new Map<number, { zone: Zone; key: string; left: number }>();
    ctx.onReset(() => garrison.clear());
    function man(zone: Zone, pois: readonly Poi[]): void {
      const t = ctx.clock.now();
      const camps = (ctx.zones.data<Posts>(zone, () => ({})).camps ??= {});
      for (const p of pois) {
        const choices = GARRISONS[p.kind];
        if (!choices || (camps[keyOf(p)] ?? 0) > t) continue;
        const all = choices[hash(ctx.config.seed, Math.floor(p.x), Math.floor(p.y)) % choices.length]!;
        let left = 0;
        const post = { zone, key: keyOf(p), left };
        for (const [mob, count] of all) for (const b of beasts.band(content.mobs.need(mob), { ...ahead(p, left * 40, Math.min(p.radius / 3, 5)), level: p.level }, count, true)) {
          garrison.set(b.e.id, post);
          left++;
        }
        post.left = left;
      }
    }
    beasts.onDeath.push((b) => {
      const post = garrison.get(b.e.id);
      if (!post || !garrison.delete(b.e.id) || --post.left > 0) return;
      (ctx.zones.data<Posts>(post.zone, () => ({})).camps ??= {})[post.key] = ctx.clock.now() + GARRISON_MS;
      ctx.touch(post.zone);
    });
    const inhabit = (zone: Zone, level: number): void => {
      if (!wild) return;
      const here = zone.pois.filter((p) => p.level === level);
      shops.settle(zone, here);
      man(zone, here);
    };
    ctx.zones.onLoad((zone) => inhabit(zone, 0));
    ctx.zones.onLevel((zone, level) => void (level !== 0 && inhabit(zone, level)));

    // ---- Each tick ---------------------------------------------------------------------------------------------------
    let n = 0;
    let reportAt = 0;
    ctx.system(PHASE.ai, (t, dt) => beasts.tick(t, dt));
    ctx.system(PHASE.combat, (t, dt) => {
      hands.tick(t, dt);
      n++;
      if (n % 5 === 0) {
        beasts.census(t, wild);
        hands.counts();
        for (const [id, until] of quiet) if (t > until) {
          const p = ctx.players.get(id);
          if (p) ctx.entities.flag(p, 'transmitting', false);
          quiet.delete(id);
        }
      }
      if (n % 10 === 0) for (const p of ctx.players.list()) fight.show(p);
      if (wild && n % 50 === 3) lairs.settle(t);
      if (t > reportAt) {
        reportAt = t + 60_000;
        beasts.report();
      }
    });
    ctx.gauge('mobs', () => beasts.brains.size);

    // ---- Test mode ---------------------------------------------------------------------------------------------------
    /**
     * `combat.test spawn <mob or boss> [count] [dx] [dy]`, `merchant <key> [dx] [dy]`, `hp <n>`, `free` (no protection), `revive`,
     * `hurt <kind> <amount>`, `clear` (no creature around), `crowd <count> <radius>`, `say` (as if he transmitted), `wild` (lets the creatures and the merchants come)
     */
    ctx.command('combat.test', { test: true }, (session, [what = '', ...args]) => void (session.player !== undefined && ctx.effect(session.player, 'h-combat.test', { what, args })));
    ctx.onEffect('h-combat.test', (e, { what, args }) => {
      const p = ctx.players.get(e.id);
      if (!p || !ctx.config.testMode) return;
      const [a = '', b = '', c = '', d = ''] = args;
      const near = (dx: string, dy: string): Pos => ({ x: p.pos.x + Number(dx || 3), y: p.pos.y + Number(dy || 0), level: p.pos.level });
      if (what === 'spawn') {
        const boss = content.bosses.get(a);
        if (boss) beasts.spawn(boss, near(c, d), { post: true });
        else beasts.band(content.mobs.need(a), near(c, d), Number(b || 1), true);
      } else if (what === 'crowd') {
        const kinds = content.mobs.list;
        for (let i = 0; i < Number(a); i++) {
          const at = beasts.freeNear(p.pos, Number(b));
          if (at) beasts.band(kinds[i % kinds.length]!, at, 1, true);
        }
      } else if (what === 'merchant') {
        const zone = [...ctx.zones.list()].find((z) => [...ctx.zones.entities(z)].some((x) => x.id === p.id));
        if (zone) shops.open(zone, content.merchants.need(a), near(b, c), `test:${a}`);
      } else if (what === 'hp') ctx.entities.set(p, { hp: { now: Number(a), max: 100 } });
      else if (what === 'free' || what === 'revive') {
        Object.assign(fight.fighter(p), { beginnerUntil: 0, invulnerableUntil: 0, wounds: {} });
        if (what === 'revive') {
          ctx.entities.flag(p, 'dead', false);
          ctx.entities.set(p, { hp: { now: 100, max: 100 } });
          ctx.events.emit('player.respawned', { player: p.id });
        }
        fight.tell(p);
      } else if (what === 'hurt') ctx.effect(p.id, 'damage', { kind: a as 'fall', amount: Number(b) });
      else if (what === 'wild' && !wild) {
        wild = true;
        for (const zone of ctx.zones.list()) inhabit(zone, 0);
      } else if (what === 'say') beasts.air.push({ at: p.pos, until: ctx.clock.now() + SIGNAL_MS, player: p.id });
      else if (what === 'clear') for (const m of ctx.entities.near(p.pos, 80, 'mob')) if (beasts.brains.delete(m.id)) ctx.entities.remove(m);
    });
  },
};
declare module '@bml/shared/registry' {
  interface Effects {
    'h-combat.test': { what: string; args: string[] };
  }
}
