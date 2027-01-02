import { content } from '@bml/content';
import { FLAG, type Poi, type Pos, distance, hash } from '@bml/shared';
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
    /** Until when they are seen talking. */
    const quiet = new Map<number, number>();
    ctx.onReset(() => quiet.clear());
    // The flag travels and is saved, its end is not.
    for (const back of ['player.arrived', 'player.entered'] as const) ctx.events.on(back, ({ player }) => {
      if ((ctx.players.get(player)?.comps.flags ?? 0) & FLAG.transmitting) quiet.set(player, ctx.clock.now() + 2500);
    });

    // ---- Places ------------------------------------------------------------------------------------------------------
    const keyOf = (p: Poi): string => `${Math.floor(p.x)},${Math.floor(p.y)},${p.level}`;
    const garrison = new Map<number, { zone: Zone; key: string; left: number }>();
    ctx.onReset(() => garrison.clear());
    /** Puts them back in the places that are empty and whose time has come: never in front of somebody, nor in his home. */
    function man(t: number): void {
      for (const id of garrison.keys()) if (!beasts.brains.has(id)) garrison.delete(id);
      const there = new Set([...garrison.values()].map((g) => g.key));
      for (const zone of ctx.zones.list()) for (const p of zone.pois) {
        const choices = GARRISONS[p.kind];
        if (!choices || there.has(keyOf(p)) || (ctx.zones.data<Posts>(zone, () => ({})).camps?.[keyOf(p)] ?? 0) > t || ctx.ask('claim', p) || !beasts.unseen(p, 40)) continue;
        const all = choices[hash(ctx.config.seed, Math.floor(p.x), Math.floor(p.y)) % choices.length]!;
        const post = { zone, key: keyOf(p), left: 0 };
        // Underground the place is the foot of the stair: one comes down before one is bitten.
        const aside = (at: Pos): boolean => beasts.nobodys(at) && (p.level >= 0 || distance(at, p) > 7);
        for (const [mob, count] of all) {
          const at = beasts.freeNear(p, p.level < 0 ? 9 : 4, false, aside);
          for (const b of at ? beasts.band(content.mobs.need(mob), at, count, true, aside) : []) {
            garrison.set(b.e.id, post);
            post.left++;
          }
        }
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
      shops.settle(zone, zone.pois.filter((p) => p.level === level));
      // A level that has just been dug: nobody is there yet.
      if (level !== 0) man(ctx.clock.now());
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
      if (wild && n % 50 === 3) {
        lairs.settle(t);
        man(t);
      }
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
        else beasts.band(content.mobs.need(a), near(c, d), Number(b || 1), true, () => true);
      } else if (what === 'crowd') {
        const kinds = content.mobs.list;
        for (let i = 0; i < Number(a); i++) {
          const at = beasts.freeNear(p.pos, Number(b));
          if (at) beasts.band(kinds[i % kinds.length]!, at, 1, true, () => true);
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
