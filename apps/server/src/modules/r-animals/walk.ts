import { content } from '@bml/content';
import { MOVE_STEP_MS, type Pos, type Vec, clampY, deltaX, distance, isNight, reaches, stepMovement, wrapX } from '@bml/shared';
import { type AnimalState, startle, windOf } from '@bml/shared/rules/r-animals/index';
import type { Entity, Player } from '../../core/api.ts';
import { type Brain, type Farm, VOICE } from './farm.ts';
import type { Life } from './life.ts';

/** Tiles: how far one strays from home, how near one stays on a rope, and how far a dog hears. */
const RANGE = 7;
const ROPE = 1.8;
const HEARS = 18;
/** Nobody watches: nobody walks. */
const WATCHED = 64;
const PATIENCE_MS = 5000;
const BARK_MS = 20_000;
const TRAIL_TILES = 96;
const TRAIL_MS = 4 * 60_000;
/** Ticks against a wall before giving up. */
const GIVE_UP = 25;

export function createWalk(farm: Farm, life: Life) {
  const { ctx, stateOf, defOf, brainOf, brains } = farm;
  const ridden = (e: Entity): boolean => !!e.comps.carrier && (e.comps.carrier.riders.some(Boolean) || !!e.comps.carrier.towedBy);
  const fastest = (e: Entity): number => Math.max(defOf(e).speed * 2.2, 6.6, defOf(e).carrier?.speed ?? 0);
  const blocked = new Map<number, (x: number, y: number) => boolean>();
  const wall = (level: number): ((x: number, y: number) => boolean) => {
    let f = blocked.get(level);
    if (!f) blocked.set(level, (f = (x, y) => ctx.tiles.blocked(x, y, level)));
    return f;
  };
  const mood = (e: Entity, m: NonNullable<Entity['comps']['mood']>): void => {
    if (e.comps.mood !== m) ctx.entities.set(e, { mood: m });
  };
  /** Its voice, seen and heard by whoever is around. */
  const voice = (e: Entity, kind: 'roar' | 'eat' = 'roar'): void => ctx.entities.set(e, { act: { kind, seq: ((e.comps.act?.seq ?? 0) + 1) % 256, dir: e.comps.dir ?? 0 } });

  /** One tick towards its goal, sliding along walls, then around them. */
  const walk = (e: Entity, b: Brain, dt: number): void => {
    const goal = b.goal!;
    const [dx, dy] = [deltaX(e.pos.x, goal.x), goal.y - e.pos.y];
    const left = Math.hypot(dx, dy);
    if (left < 0.25 || goal.level !== e.pos.level) return void delete b.goal;
    // Against a wall it tries one side, then the other.
    const turn = !b.stuck ? 0 : b.stuck % 16 < 8 ? 1 : -1;
    const [ux, uy] = turn ? [(-dy / left) * turn + (dx / left) * 0.2, (dx / left) * turn + (dy / left) * 0.2] : [dx / left, dy / left];
    const steps = Math.min(4, Math.max(1, Math.round(dt / MOVE_STEP_MS)));
    const pace = Math.min(b.pace, (left * 1000) / (steps * MOVE_STEP_MS));
    let to: Pos = e.pos;
    for (let i = 0; i < steps; i++) to = stepMovement(to, { dx: ux * 127, dy: uy * 127, run: false }, pace, wall(e.pos.level));
    const gone = distance(e.pos, to);
    if (gone < 0.02 || (!turn && gone < (pace * steps * MOVE_STEP_MS) / 5000)) {
      b.stuck = (b.stuck ?? 0) + 1;
      if (b.stuck > GIVE_UP) {
        delete b.goal;
        delete b.stuck;
      }
      if (gone < 0.02) return;
    } else if (b.stuck && b.stuck % 8 === 7) delete b.stuck;
    else if (b.stuck) b.stuck++;
    const dir = Math.round((Math.atan2(to.y - e.pos.y, deltaX(e.pos.x, to.x)) / (2 * Math.PI)) * 256 + 256) % 256;
    if (!ctx.entities.move(e, to)) return void delete b.goal;
    if (e.ghost || e.frozen) return;
    if (Math.abs(((dir - (e.comps.dir ?? 0) + 384) % 256) - 128) > 6) ctx.entities.set(e, { dir });
  };

  const follow = (e: Entity, b: Brain, leader: number): void => {
    const who = ctx.entities.get(leader);
    if (!who || who.pos.level !== e.pos.level || distance(who.pos, e.pos) > VOICE) {
      // He may be loading, or still on his way to this side of a border: a few seconds of patience.
      b.alone ??= ctx.clock.now();
      delete b.goal;
      if (ctx.clock.now() - b.alone < PATIENCE_MS) return;
      delete b.alone;
      farm.rope(e, undefined);
      farm.tell(leader, 'animals.ropeLost', { who: farm.nameOf(e) }, 'warning');
      return;
    }
    delete b.alone;
    const away = distance(who.pos, e.pos);
    if (away <= ROPE) return void delete b.goal;
    b.goal = who.pos;
    b.pace = Math.min(fastest(e), 2 + away * 2);
  };

  /** Somebody looks it over: it stands still, and looks back. */
  const hold = (e: Entity): void => {
    const b = brainOf(e);
    if (b.fleeing || ridden(e) || e.comps.animal?.led) return;
    delete b.goal;
    b.until = Math.max(b.until, ctx.clock.now() + 6000);
  };
  /** Runs away from there, and forgets everything else for a while. */
  const flee = (e: Entity, b: Brain, from: Vec, strength: number): void => {
    const [dx, dy] = [deltaX(from.x, e.pos.x), e.pos.y - from.y];
    const d = Math.hypot(dx, dy) || 1;
    const run = 6 + strength / 10;
    b.goal = { x: wrapX(e.pos.x + (dx / d) * run + ctx.rng.next() * 4 - 2), y: clampY(e.pos.y + (dy / d) * run + ctx.rng.next() * 4 - 2), level: e.pos.level };
    b.pace = fastest(e);
    b.fleeing = true;
    b.until = ctx.clock.now() + 4000;
    mood(e, 'fleeing');
  };
  ctx.onEffect('fright', (e, { from, strength }) => {
    const s = stateOf(e);
    if (!s) return;
    const b = brainOf(e);
    const now = ctx.clock.now();
    // A burst of shots is one fright.
    if (s.calmAt !== undefined && now < s.calmAt - 1000) return;
    const does = startle(s, strength);
    if (does === 'calm') return;
    s.calmAt = now + 2500;
    ctx.touch(e);
    voice(e);
    if (!ridden(e)) return flee(e, b, from, strength);
    const riders = (e.comps.carrier?.riders ?? []).filter(Boolean);
    if (does === 'throws') {
      for (const id of riders) {
        const p = ctx.players.get(id);
        if (!p) continue;
        ctx.riding.dismount(p);
        farm.tell(id, 'animals.thrown', { who: farm.nameOf(e) }, 'warning');
      }
      return flee(e, b, from, strength);
    }
    ctx.entities.speed(e, 'fear', 0.3);
    mood(e, 'alert');
    b.until = now + 2500;
    for (const id of riders) farm.tell(id, 'animals.balks', { who: farm.nameOf(e) });
  });
  ctx.events.on('attack.made', ({ attacker, target }) => {
    const e = ctx.entities.get(target);
    const from = ctx.entities.get(attacker);
    if (e?.kind === 'animal' && from) ctx.effect(target, 'fright', { from: { x: from.pos.x, y: from.pos.y }, strength: 75 });
  });

  // ---- Dogs --------------------------------------------------------------------------------------------------------------
  const carries = (mob: Entity, item: string): boolean => {
    const def = content.mobs.byId(mob.def);
    return !!def && content.loot.need(def.loot).entries.some((l) => l.item === item);
  };
  const guard = (e: Entity, s: AnimalState, b: Brain, now: number): void => {
    if (b.barkedAt !== undefined && now - b.barkedAt < BARK_MS) return;
    const keeper = ctx.entities.near(e.pos, VOICE, 'player').find((p) => p.id === s.keeper);
    const stranger = ctx.entities.near(e.pos, HEARS).find((x) => {
      if (x.kind === 'player') return !farm.mayHandle(x.id, s) && ctx.canPerceive(e, x);
      return x.kind === 'mob' && !content.mobs.byId(x.def)?.wildlife && ctx.canPerceive(e, x);
    });
    if (!stranger) return void (e.comps.mood === 'alert' && mood(e, 'calm'));
    b.barkedAt = now;
    mood(e, 'alert');
    voice(e);
    // It tells where, not who: a growl has no name.
    if (keeper) farm.tell(keeper.id, `animals.growls.${windOf(keeper.pos, stranger.pos)}`, { who: farm.nameOf(e) }, 'warning');
    if (stranger.kind === 'mob') for (const m of ctx.entities.near(e.pos, 10, 'mob')) if (!content.mobs.byId(m.def)?.wildlife) ctx.effect(m.id, 'fright', { from: { x: e.pos.x, y: e.pos.y }, strength: 50 });
  };
  /** What it was made to smell, or nothing around that smells like it. */
  const sniff = (p: Player, e: Entity, item: string): boolean => {
    const prey = ctx.entities.near(e.pos, TRAIL_TILES, 'mob').some((m) => carries(m, item));
    if (prey) {
      const b = brainOf(e);
      b.trail = { item: content.items.need(item).id, until: ctx.clock.now() + TRAIL_MS };
      b.until = 0;
    }
    farm.tell(p.id, prey ? 'animals.onTrail' : 'animals.noTrail', { who: farm.nameOf(e) });
    return prey;
  };
  const track = (e: Entity, s: AnimalState, b: Brain, now: number): boolean => {
    if (!b.trail) return false;
    const item = content.items.byId(b.trail.item)!.key;
    const keeper = ctx.entities.near(e.pos, 2 * VOICE, 'player').find((p) => farm.mayHandle(p.id, s));
    const prey = ctx.entities.near(e.pos, TRAIL_TILES, 'mob').filter((m) => carries(m, item)).toSorted((x, y) => distance(e.pos, x.pos) - distance(e.pos, y.pos))[0];
    if (!prey || !keeper || now > b.trail.until) return void delete b.trail, false;
    const left = distance(e.pos, prey.pos);
    if (left < 9) {
      delete b.trail;
      voice(e);
      farm.tell(keeper.id, `animals.found.${windOf(keeper.pos, prey.pos)}`, { who: farm.nameOf(e) }, 'success');
      return true;
    }
    // It runs ahead, and waits for legs that have only two feet.
    if (distance(keeper.pos, e.pos) > 9) return void delete b.goal, true;
    b.goal = { x: wrapX(e.pos.x + (deltaX(e.pos.x, prey.pos.x) / left) * 6), y: clampY(e.pos.y + ((prey.pos.y - e.pos.y) / left) * 6), level: e.pos.level };
    b.pace = 5;
    mood(e, 'chasing');
    return true;
  };

  // ---- One idea a second ---------------------------------------------------------------------------------------------------
  const think = (e: Entity, now: number): void => {
    const s = stateOf(e);
    if (!s) return;
    const b = brainOf(e);
    const def = defOf(e);
    if (s.calmAt !== undefined && now >= s.calmAt) {
      delete s.calmAt;
      ctx.touch(e);
      ctx.entities.speed(e, 'fear', 1);
      if (ridden(e)) mood(e, 'calm');
    }
    if (ridden(e) || e.comps.animal?.led) return;
    const people = ctx.entities.near(e.pos, WATCHED, 'player');
    if (!people.length) return void delete b.goal;
    if (def.talent === 'guard' && s.keeper !== undefined) {
      if (track(e, s, b, now)) return;
      guard(e, s, b, now);
    }
    if (now < b.until) return;
    if (b.fleeing) {
      delete b.fleeing;
      delete b.goal;
      mood(e, 'calm');
    }
    // A hand held out with something good in it. Nobody sleeps through that.
    // From a stranger, a kept one takes nothing: it would be led out of its base by a handful of hay.
    const hand = people.find((p) => p.comps.held && (s.keeper === undefined || farm.mayHandle(p.id, s)) && reaches(p.pos, e.pos, 7) && life.feeds(def, p.comps.held) && s.food < 95 && ctx.canPerceive(e, p));
    if (hand) {
      mood(e, 'calm');
      if (distance(hand.pos, e.pos) > 1.6) [b.goal, b.pace] = [hand.pos, def.speed];
      else delete b.goal;
      b.until = now + 1000;
      return;
    }
    // The young keep to their mother.
    const mother = e.comps.animal?.age === 'young' && s.parents[0] !== undefined ? ctx.entities.get(s.parents[0]) : undefined;
    const home = mother && mother.pos.level === e.pos.level && distance(mother.pos, e.pos) < 30 ? mother.pos : s.home;
    if (isNight(now, e.pos.x) && def.key !== 'nightlight' && !(def.talent === 'guard' && s.keeper !== undefined)) {
      if (e.comps.mood !== 'sleeping') {
        const roof = ctx.entities.near(e.pos, 14, 'structure').find((h) => content.structures.byId(h.def)?.animals?.shelter);
        if (roof && distance(roof.pos, e.pos) > 3) [b.goal, b.pace] = [{ x: roof.pos.x + ctx.rng.next() * 3 - 1, y: roof.pos.y + 1.6 + ctx.rng.next(), level: e.pos.level }, def.speed * 0.6];
        mood(e, 'sleeping');
      }
      b.until = now + 10_000;
      return;
    }
    if (e.comps.mood !== 'calm' && e.comps.mood !== 'alert') mood(e, 'calm');
    b.until = now + 3000 + ctx.rng.next() * 9000;
    if (ctx.rng.chance(0.12)) voice(e);
    if (!ctx.rng.chance(0.55) && e.pos.level === home.level && distance(home, e.pos) < RANGE) return;
    const around = home.level === e.pos.level ? home : e.pos;
    b.goal = { x: wrapX(around.x + (ctx.rng.next() * 2 - 1) * RANGE), y: clampY(around.y + (ctx.rng.next() * 2 - 1) * RANGE), level: e.pos.level };
    b.pace = def.speed * 0.45;
  };

  // ---- The ones who call and lead -------------------------------------------------------------------------------------------
  ctx.intent('animal.whistle', (p) => {
    let count = 0;
    for (const e of ctx.entities.near(p.pos, VOICE, 'animal')) {
      const s = stateOf(e);
      if (!s || s.keeper !== p.id || ridden(e) || e.comps.animal?.led) continue;
      const b = brainOf(e);
      [b.goal, b.pace, b.until] = [p.pos, fastest(e) * 0.7, ctx.clock.now() + 12_000];
      mood(e, 'calm');
      count++;
    }
    farm.tell(p.id, count ? 'animals.come' : 'animals.noneComes', { count });
  });
  /** A slope, they follow. Rungs, they look at you. */
  ctx.events.on('level.changed', ({ player, level }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    const from = [...led(player)].filter((e) => e.pos.level !== level && distance(e.pos, p.pos) < 8);
    if (!from.length) return;
    const at = [Math.floor(p.pos.x), Math.floor(p.pos.y)] as const;
    for (const e of from) {
      let ramp = false;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const [tx, ty] = [wrapX(at[0] + x), at[1] + y];
        ramp ||= !!content.objects.byId(ctx.tiles.get(tx, ty, e.pos.level)?.object ?? 0)?.ramp || ctx.entities.structuresAt(tx, ty, e.pos.level).some((h) => content.structures.byId(h.def)?.ramp);
      }
      if (ramp && ctx.entities.move(e, p.pos)) void ctx.entities.changeLevel(e, level).catch(() => {});
      else {
        farm.rope(e, undefined);
        farm.tell(player, 'animals.noLadder', { who: farm.nameOf(e) }, 'warning');
      }
    }
  });
  /**
   * Whoever holds a rope is about to change process: what he leads goes through with him, now, while both sides know of each other.
   * Once he is gone, nobody here looks over the border.
   */
  ctx.events.on('player.departed', ({ player }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ x: wrapX(p.pos.x + x! * 1.5), y: clampY(p.pos.y + y! * 1.5), level: p.pos.level })).filter((to) => !life.landAt(to));
    for (const e of led(player)) if (reaches(e.pos, p.pos, VOICE / 2)) ways.some((to) => ctx.entities.move(e, to));
  });
  function* led(player: number): Generator<Entity> {
    for (const e of ctx.entities.owned('animal')) if (e.comps.animal?.led === player) yield e;
  }

  let herd: Entity[] = [];
  /** The slowest beast each one leads: a caravan goes at its pace. */
  let caravans = new Map<number, number>();
  let turn = 0;
  const tick = (now: number, dt: number): Entity[] => {
    if (turn % 10 === 0) {
      herd = [...ctx.entities.owned('animal')];
      caravans = new Map();
      for (const e of herd) {
        const by = e.comps.animal?.led;
        if (by) caravans.set(by, Math.min(caravans.get(by) ?? Infinity, fastest(e)));
      }
      const alive = new Set(herd.map((e) => e.id));
      for (const id of brains.keys()) if (!alive.has(id)) brains.delete(id);
    }
    const mine = turn++ % 10;
    const looked: Entity[] = [];
    herd.forEach((e, i) => {
      if (ctx.entities.get(e.id) !== e || e.ghost || e.frozen) return;
      const leader = e.comps.animal?.led;
      if (i % 10 === mine) {
        think(e, now);
        looked.push(e);
      }
      if (ridden(e)) return;
      if (leader) follow(e, brainOf(e), leader);
      const b = brains.get(e.id);
      if (b?.goal) walk(e, b, dt);
    });
    return looked;
  };
  return { tick, sniff, voice, hold, caravan: (player: number): number => caravans.get(player) ?? Infinity };
}
export type Walk = ReturnType<typeof createWalk>;
