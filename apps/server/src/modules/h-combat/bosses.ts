import { content } from '@bml/content';
import { BOSSES } from '@bml/content/e-content/creatures';
import { type BossDef, type Poi, type Pos, type Vec, distance, hash } from '@bml/shared';
import { ARENA_EDGE, TELLS, TELL_STEP_MS, type Tell, ahead, dirOf, phaseAt, struck } from '@bml/shared/rules/h-combat/index';
import type { Entity, ServerContext, Zone } from '../../core/api.ts';
import { type Brain, type Creatures, SIGNAL_MS } from './creatures.ts';
import { towards } from './damage.ts';

type Attack = BossDef['phases'][number]['attacks'][number];
type Blow = { attack: Attack; tell: Tell; at: number; /** Where it was announced, one for each place */ marks: { pos: Pos; dir: number; range: number }[]; again: number };
type Fight = { phase: number; ready: Record<string, number>; blow?: Blow; dash?: { dir: number; left: number; blow: Blow; hit: Set<number> }; rest: number; summoned: Set<number>; helpers: number[]; boredAt: number; armoured: number };
/** With the zone: a boss that fell stays down while nobody looks. */
export type Lairs = { back: Record<string, number> };

const STEEL = new Set(content.armorSets.list.filter((s) => ['scrap', 'composite'].includes(s.key)).flatMap((s) => s.pieces.map((p) => content.items.need(p).id)));
/** Blind: it only knows who talks. */
const BLIND = 'the-listener';
const PACK = 'white-matriarch';

export function bosses(ctx: ServerContext, beasts: Creatures) {
  const fights = new Map<number, Fight>();
  ctx.onReset(() => fights.clear());
  const { rng } = ctx;
  const fightOf = (b: Brain): Fight => fights.get(b.e.id) ?? fights.set(b.e.id, { phase: 0, ready: {}, rest: 0, summoned: new Set(), helpers: [], boredAt: 0, armoured: 0 }).get(b.e.id)!;
  const arena = (b: Brain): number => (b.def as BossDef).arena.radius;
  const around = (b: Brain, tiles: number): Entity[] => ctx.entities.near(b.home, tiles, 'player').filter((p) => beasts.alive(p));
  /** Those who are in its arena, and whoever has just hurt it from the edge. */
  function inside(b: Brain): Entity[] {
    const all = around(b, arena(b));
    const foe = ctx.clock.now() < b.lost && b.target !== undefined ? ctx.entities.get(b.target) : undefined;
    return foe && foe.pos.level === b.home.level && beasts.alive(foe) && !all.includes(foe) ? [...all, foe] : all;
  }
  /** It does not go far from its lair, even for him. */
  const keep = (b: Brain, to: Vec): Vec => (distance(b.home, to) > arena(b) + 4 ? ahead(b.home, dirOf(b.home, to), arena(b) + 4) : to);

  /** Whom it goes for. */
  function choose(b: Brain, all: Entity[]): Entity | undefined {
    const near = (list: Entity[]): Entity | undefined => list.toSorted((a, c) => distance(b.e.pos, a.pos) - distance(b.e.pos, c.pos))[0];
    if (b.def.key === BLIND) return near(all.filter((p) => distance(b.e.pos, p.pos) < b.def.sight + b.radius));
    return near(all.filter((p) => p.id === b.target)) ?? near(all);
  }
  /** What it goes for without seeing: whoever talks, for as long as the words hang; then the one who hurts it; then the last place where somebody spoke. */
  function signal(b: Brain, t: number): Vec | undefined {
    const said = beasts.air.filter((a) => a.at.level === b.e.pos.level && distance(a.at, b.home) <= arena(b)).at(-1);
    return said && t < said.until - SIGNAL_MS + 8000 ? said.at : t < b.lost ? b.lastPrey : said?.at;
  }

  function announce(b: Brain, f: Fight, attack: Attack, aim: Vec, all: Entity[], t: number, again = 0): void {
    const tell = TELLS[attack.key]!;
    const level = b.e.pos.level;
    const dir = dirOf(b.e.pos, aim);
    const marks: Blow['marks'] = [];
    if (tell.shape === 'disc' && tell.at === 'targets') {
      // Under each of them, then at random around: standing in a corner is no answer.
      const under = all.filter((p) => distance(b.e.pos, p.pos) <= attack.range + b.radius).slice(0, tell.count);
      for (let i = 0; i < (tell.count ?? 1); i++) {
        const p = under[i];
        if (!p && (i >= 2 * under.length || tell.count === 1)) break;
        const pos = p ? p.pos : { ...ahead(under[i % under.length]!.pos, rng.int(0, 255), 2 + rng.next() * 3), level };
        marks.push({ pos, dir: 0, range: tell.radius ?? attack.range });
      }
    } else {
      // Blind, it goes as far as the voice and a little more. The others, as far as they can.
      const range = attack.key === 'home-on-signal' ? Math.min(distance(b.e.pos, aim) + 3, attack.range) : attack.range + (tell.shape === 'cone' ? b.radius : 0);
      marks.push({ pos: b.e.pos, dir, range });
    }
    if (!marks.length) return;
    f.blow = { attack, tell, at: t + attack.windupMs, marks, again };
    f.ready[attack.key] = t + attack.cooldownMs;
    b.go = undefined;
    ctx.entities.set(b.e, { dir });
    beasts.act(b, attack.key === 'howl' ? 'roar' : tell.shape === 'lane' ? 'charge' : 'swing', dir);
    beasts.mood(b, 'winding');
    for (const m of marks) ctx.sendNear(m.pos, 64, 'effect', { key: `tell.${attack.key}`, pos: m.pos, dir: m.dir, power: Math.min(Math.round(attack.windupMs / TELL_STEP_MS), 255) });
  }

  function hit(b: Brain, blow: Blow, p: Entity, from: Vec): void {
    const { attack, tell } = blow;
    let { damage } = attack;
    if (attack.key === 'magnet-pull') {
      const steel = (p.comps.gear ?? []).filter((g) => STEEL.has(g.item)).length;
      if (!steel) return;
      // Each piece weighs: with the whole suit one ends under the hook.
      ctx.effect(p.id, 'knockback', towards(p.pos, from, Math.min(steel * 2, distance(p.pos, from) - b.radius)));
      ctx.effect(p.id, 'damage', { amount: damage, kind: attack.kind, source: b.e.id });
      return;
    }
    if (attack.key === 'howl') damage = 1;
    ctx.effect(p.id, 'h-combat.blow', { damage: { amount: damage, kind: attack.kind, source: b.e.id }, ...(attack.key === 'hamstring' && { wound: 'lame' }), ...(tell.push > 0 && { push: towards(from, p.pos, tell.push) }) });
  }
  function strike(b: Brain, f: Fight, blow: Blow, t: number): void {
    const { attack, tell, marks } = blow;
    f.blow = undefined;
    beasts.mood(b, 'attacking');
    const first = marks[0]!;
    if (tell.shape === 'lane' && tell.dash) {
      f.dash = { dir: first.dir, left: first.range, blow, hit: new Set() };
      return;
    }
    beasts.act(b, attack.key === 'howl' ? 'roar' : 'swing', first.dir);
    const reach = Math.max(...marks.map((m) => m.range));
    const seen = new Set<number>();
    for (const m of marks) {
      ctx.sendNear(m.pos, 64, 'effect', { key: `hit.${attack.key}`, pos: m.pos, dir: m.dir, power: Math.min(Math.round(m.range * 8), 255) });
      for (const p of ctx.entities.near(m.pos, reach + 1, 'player')) if (!seen.has(p.id) && beasts.alive(p) && struck(tell, m.pos, m.dir, m.range, p.pos) && ctx.canPerceive(m.pos, p)) {
        seen.add(p.id);
        hit(b, blow, p, m.pos);
      }
    }
    if (attack.key === 'howl' || attack.key === 'encircle') rally(b, f, marks[0]!.pos, t);
    // Short: between two blows, there is a moment to answer.
    f.rest = t + 700;
  }
  /** Runs where it said it would. */
  function dash(b: Brain, f: Fight, t: number, dt: number): void {
    const d = f.dash!;
    const before = b.e.pos;
    const moved = beasts.step(b, ahead(before, d.dir, 4), b.def.speed * 2, dt);
    d.left -= distance(before, b.e.pos);
    for (const p of ctx.entities.near(b.e.pos, b.radius + 1.6, 'player')) if (!d.hit.has(p.id) && beasts.alive(p) && struck(d.blow.tell, before, d.dir, distance(before, b.e.pos) + b.radius, p.pos) && ctx.canPerceive(b.e, p)) {
      d.hit.add(p.id);
      hit(b, d.blow, p, b.e.pos);
    }
    if (moved && d.left > 0.1 && distance(b.e.pos, b.home) < arena(b) + 4) return;
    f.dash = undefined;
    f.rest = t + 900;
    beasts.mood(b, 'alert');
    if (!moved && d.left > 1) {
      // Something solid: that was the idea.
      ctx.sendNear(b.e.pos, 48, 'effect', { key: 'crash', pos: { ...ahead(b.e.pos, d.dir, b.radius), level: b.e.pos.level }, dir: d.dir, power: 255 });
      return beasts.stagger(b, 3200);
    }
    if (d.blow.again > 0) {
      const next = choose(b, inside(b));
      if (next) announce(b, f, { ...d.blow.attack, windupMs: 600 }, next.pos, [], t, 0);
    }
  }
  /** The pack goes for the same one, from all sides. */
  function rally(b: Brain, f: Fight, at: Vec, t: number): void {
    const prey = inside(b).toSorted((a, c) => distance(a.pos, at) - distance(c.pos, at))[0];
    for (const m of beasts.mates(b)) if (m !== b && prey) [m.target, m.lost, m.mode, m.until, m.next] = [prey.id, t + 8000, 'rush', t, 0];
    if (prey && f.helpers.length) b.side = b.side === 1 ? -1 : 1;
  }
  function summon(b: Brain, f: Fight, phase: number): void {
    f.summoned.add(phase);
    for (const s of (b.def as BossDef).phases[phase]!.summons ?? []) {
      const def = content.mobs.need(s.item);
      for (let i = 0; i < s.qty; i++) {
        const at = beasts.freeNear({ ...ahead(b.e.pos, i * (256 / s.qty), b.radius + 3), level: b.e.pos.level }, 2);
        const m = at && beasts.spawn(def, at, { group: b.group, size: s.qty, home: b.home, post: true });
        if (m) f.helpers.push(m.e.id);
      }
    }
  }
  const helpers = (f: Fight): Brain[] => f.helpers.flatMap((id) => beasts.brains.get(id) ?? []);

  function run(b: Brain, t: number, dt: number): void {
    const def = b.def as BossDef;
    const f = fightOf(b);
    if (f.dash) return dash(b, f, t, dt);
    if (f.blow) return void (t >= f.blow.at && strike(b, f, f.blow, t));
    const all = inside(b);
    // As soon as everybody has gone, it mends: nobody wears it down by coming and going.
    if (around(b, arena(b) + ARENA_EDGE).length) f.boredAt = 0;
    else if (!f.boredAt) f.boredAt = t + 3000;
    else if (t > f.boredAt) {
      f.boredAt = t + 1000;
      const { now } = b.e.comps.hp!;
      if (now < def.hp) ctx.entities.set(b.e, { hp: { now: Math.min(now + Math.ceil(def.hp / 20), def.hp), max: def.hp } });
      else if (f.summoned.size) {
        for (const m of helpers(f)) leave(m);
        Object.assign(f, { phase: 0, summoned: new Set(), helpers: [], ready: {} });
        ctx.entities.set(b.e, { level: 0 });
      }
    }
    if (!all.length) {
      // Alone again: it goes back, and forgets.
      b.target = undefined;
      if (distance(b.e.pos, b.home) > 2 && def.speed) [b.go, b.pace] = [b.home, 0.5];
      else beasts.mood(b, 'sleeping');
      return beasts.travel(b, t, dt);
    }
    const phase = phaseAt(def.phases, b.e.comps.hp!.now / def.hp);
    if (phase !== f.phase) {
      f.phase = phase;
      f.rest = t + 1600;
      ctx.entities.set(b.e, { level: phase });
      beasts.act(b, 'roar');
      beasts.mood(b, 'enraged');
      ctx.sendNear(b.e.pos, 64, 'effect', { key: 'phase', pos: b.e.pos, dir: 0, power: 255 });
    }
    if (!f.summoned.has(phase)) summon(b, f, phase);
    if (def.key === PACK && f.summoned.size && !helpers(f).length && f.summoned.size === def.phases.length) {
      // Her pack is down: she goes, and comes back with the night.
      const lair = lairs(b);
      if (lair) {
        lair.data.back[lair.key] = t + 30 * 60_000;
        ctx.touch(lair.zone);
      }
      ctx.sendNear(b.e.pos, 64, 'effect', { key: 'leaves', pos: b.e.pos, dir: 0, power: 255 });
      return leave(b);
    }
    if (t < f.rest) return;
    const target = choose(b, all);
    const voice = def.key === BLIND ? signal(b, t) : undefined;
    const aim = voice ?? target?.pos;
    if (!aim) {
      // It turns its dish, slowly.
      if (!b.go) [b.go, b.pace] = [ahead(b.home, rng.int(0, 255), arena(b) * 0.4), 0.3];
      beasts.mood(b, 'alert');
      return beasts.travel(b, t, dt);
    }
    if (target) b.target = target.id;
    const d = distance(b.e.pos, aim);
    const options = def.phases[phase]!.attacks.filter((a) => t >= (f.ready[a.key] ?? 0) && d <= a.range + b.radius && fits(b, a, d, !!voice, all));
    // The rarest first: what it does all the time fills the rest.
    const attack = options.toSorted((a, c) => c.cooldownMs - a.cooldownMs)[0];
    if (attack) return announce(b, f, attack, aim, all.toSorted((p, q) => distance(p.pos, aim) - distance(q.pos, aim)), t, attack.key === 'double-charge' ? 1 : 0);
    if (!def.speed) return;
    // She stays behind the others.
    const hold = def.key === PACK && helpers(f).length ? 8 : 0;
    [b.go, b.pace] = hold ? [keep(b, ahead(aim, dirOf(aim, b.e.pos) + 10 * b.side, hold)), 0.8] : [keep(b, aim), 0.75];
    if (!hold && d < b.radius + 1) b.go = undefined;
    beasts.mood(b, b.e.comps.hp!.now < def.hp * 0.3 ? 'enraged' : 'chasing');
    beasts.travel(b, t, dt);
  }
  /** Not every attack at every moment: each has the situation that calls for it. */
  function fits(b: Brain, a: Attack, d: number, voice: boolean, all: Entity[]): boolean {
    switch (a.key) {
      case 'charge': case 'double-charge': case 'reap-row': return d > b.radius + 2.5;
      case 'home-on-signal': return voice && d > b.radius + 2;
      case 'magnet-pull': return all.some((p) => p.comps.gear?.some((g) => STEEL.has(g.item)));
      case 'trample': case 'sweep': return d < a.range + b.radius;
      default: return true;
    }
  }
  function leave(b: Brain): void {
    fights.delete(b.e.id);
    beasts.brains.delete(b.e.id);
    ctx.entities.remove(b.e);
  }

  // ---- Lairs ---------------------------------------------------------------------------------------------------------
  const nests = new Map<number, string>();
  ctx.onReset(() => nests.clear());
  const zoneOfLair = (b: Brain): Zone | undefined => [...ctx.zones.list()].find((z) => z.pois.some((p) => keyOf(p) === nests.get(b.e.id)));
  const lairs = (b: Brain): { zone: Zone; data: Lairs; key: string } | undefined => {
    const zone = zoneOfLair(b);
    if (!zone) return undefined;
    const data = ctx.zones.data<Partial<Lairs>>(zone, () => ({}));
    data.back ??= {};
    return { zone, data: data as Lairs, key: nests.get(b.e.id)! };
  };
  const keyOf = (p: Poi): string => `${p.x},${p.y},${p.level}`;
  function bossOf(p: Poi): BossDef | undefined {
    const biome = ctx.ask('biome', p);
    const fit = BOSSES.filter((b) => b.biomes.some((x) => x === biome));
    return fit.length ? content.bosses.need(fit[hash(ctx.config.seed, p.x, p.y) % fit.length]!.def.key) : undefined;
  }
  /** Puts back those whose time has come. */
  function settle(t: number): void {
    const there = new Set(nests.values());
    for (const zone of ctx.zones.list()) for (const p of zone.pois) {
      if (p.kind !== 'boss' || there.has(keyOf(p))) continue;
      if ((ctx.zones.data<Partial<Lairs>>(zone, () => ({})).back?.[keyOf(p)] ?? 0) > t) continue;
      // Never in front of somebody.
      if (ctx.entities.near(p, 40, 'player').length) continue;
      const def = bossOf(p);
      const at = def && beasts.freeNear(p, 6);
      const b = at && beasts.spawn(def, at, { home: { x: p.x, y: p.y, level: p.level }, post: true });
      if (b) nests.set(b.e.id, keyOf(p));
    }
    for (const id of nests.keys()) if (!beasts.brains.has(id)) nests.delete(id);
  }
  beasts.onDeath.push((b, d) => {
    if (!('phases' in b.def)) return;
    const lair = lairs(b);
    if (lair) {
      lair.data.back[lair.key] = ctx.clock.now() + b.def.respawnHours * 3_600_000;
      ctx.touch(lair.zone);
    }
    for (const m of helpers(fightOf(b))) beasts.away(m, b.e.pos);
    fights.delete(b.e.id);
    nests.delete(b.e.id);
    const name = d.player === undefined ? undefined : ctx.players.get(d.player)?.name;
    // The chronicle says who fell, never where.
    if (name) ctx.service('director').cast('note', { text: { key: 'combat.bossDown', params: [{ key: 'boss', value: { t: 'mob', v: b.def.id } }, { key: 'name', value: { t: 'text', v: name } }] } });
  });
  for (const def of content.bosses.list) beasts.bosses.set(def.key, run);
  return { settle };
}
