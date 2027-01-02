import { content, stackSize } from '@bml/content';
import { BEHAVIORS } from '@bml/content/e-content/creatures';
import { type BossDef, FLAG, type ItemStack, MOVE_STEP_MS, type MobDef, type PartialComponents, type Pos, type Rng, type Vec, clampY, distance, isNight, lineClear, regionOf, stepMovement, wrapX, zoneIdAt } from '@bml/shared';
import { ARENA_EDGE, RUN, RUN_TILES, SPAWN_RING, SPAWN_UNDER, ahead, dirOf, inCone, sneaks, struck, turnBetween, windupOf } from '@bml/shared/rules/h-combat/index';
import type { Entity, Player, ServerContext } from '../../core/api.ts';
import type { Attacks } from './attacks.ts';
import { type Creature, type Damage, towards } from './damage.ts';

type Behavior = keyof typeof BEHAVIORS;
type Mood = NonNullable<PartialComponents['mood']>;
/** What a creature has in mind. In memory only: it dies with its process, and another one comes. */
export type Brain = {
  e: Entity; def: MobDef | BossDef; radius: number; home: Pos; group: number; /** How many they were */ size: number; side: 1 | -1;
  /** Where it goes, and how fast against its pace. */
  go: Vec | undefined; pace: number;
  next: number; target: number | undefined; lost: number;
  /** One thing at a time: what it does, since when, until when. */
  mode: string; until: number;
  strike: { at: number; dir: number; amount: number } | undefined; cool: number; stun: number;
  calmAt: number; stuck: number; detour: { dir: number; until: number } | undefined;
  carries: number | undefined; shots: number; /** Of its run, in tiles */ left: number; asleep: number; seq: number; post: boolean; lastPrey: Vec | undefined;
};
/** They go over what stands on the ground. */
const FLIES = new Set(['pheasant', 'duck', 'crow', 'parcel-drone', 'cave-bat']);
/** Afraid of fire: they stay out of its light. */
const DARK = new Set<string>(['swarm', 'pack']);
const PEACEFUL = new Set<string>(['flee', 'graze', 'burrow', 'flock', 'scavenge', 'mow']);
const FAR = 72;
const AWAKE = 46;
/** Living things per player, at the normal level of a region. */
const CROWD = 9;
const ZONE_MAX = 320;
/** Minutes a body stays. */
const CORPSE_MS = 6 * 60_000;
export const SIGNAL_MS = 90_000;
export type Emission = { at: Pos; until: number; player: number };

export function rollLoot(key: string, rng: Rng, depth = 0): ItemStack[] {
  const table = content.loot.get(key);
  const out: ItemStack[] = [];
  for (let n = table ? rng.int(...table.rolls) : 0; n > 0; n--) {
    const entry = table!.entries[Number(rng.weighted(Object.fromEntries(table!.entries.map((e, i) => [i, e.weight]))))]!;
    if (entry.table && depth < 3) out.push(...rollLoot(entry.table, rng, depth + 1));
    const item = entry.item ? content.items.get(entry.item) : undefined;
    if (item) out.push({ item: item.id, qty: Math.min(rng.int(...entry.qty), stackSize(item.id)) });
  }
  return out;
}

export type Creatures = ReturnType<typeof creatures>;
export function creatures(ctx: ServerContext, hands: () => Attacks) {
  const now = (): number => ctx.clock.now();
  const brains = new Map<number, Brain>();
  const groups = new Map<number, Set<number>>();
  /** What was said on the air, and from where: those who listen come. */
  const air: Emission[] = [];
  /** Burrows: what went to ground comes out again. */
  const burrows: { def: MobDef; at: Pos; home: Pos; when: number }[] = [];
  ctx.onReset(() => {
    brains.clear();
    groups.clear();
    air.length = burrows.length = 0;
  });
  const { rng } = ctx;

  // ---- Birth and death ----------------------------------------------------------------------------------------------
  const isBoss = (b: Brain): boolean => 'phases' in b.def;
  function spawn(def: MobDef | BossDef, at: Pos, more: { group?: number; size?: number; home?: Pos; post?: boolean } = {}): Brain | undefined {
    const e = ctx.entities.spawn({ kind: 'mob', def: def.id, pos: at, comps: { hp: { now: def.hp, max: def.hp }, dir: rng.int(0, 255), mood: def.behavior === 'ambush' ? 'sleeping' : 'calm', level: 'phases' in def ? 0 : def.level } });
    if (!e) return undefined;
    const b: Brain = {
      e, def, radius: def.radius ?? 0.35, home: more.home ?? at, group: more.group ?? e.id, size: more.size ?? 1, side: rng.chance(0.5) ? 1 : -1, go: undefined, pace: 1, next: now() + rng.int(0, 500), target: undefined, lost: 0, mode: '', until: 0,
      strike: undefined, cool: 0, stun: 0, calmAt: 0, stuck: 0, detour: undefined, carries: undefined, shots: 0, left: 0, asleep: 0, seq: 0, post: !!more.post, lastPrey: undefined,
    };
    brains.set(e.id, b);
    (groups.get(b.group) ?? groups.set(b.group, new Set()).get(b.group)!).add(e.id);
    return b;
  }
  /** A group around a place, each where he can stand. */
  function band(def: MobDef, at: Pos, count: number, post = false, fits = nobodys): Brain[] {
    const group = ctx.newId();
    const out: Brain[] = [];
    for (let i = 0; i < count; i++) {
      const spot = freeNear(at, i ? 3 : 1.5, FLIES.has(def.key), fits);
      const b = spot && spawn(def, spot, { group, size: count, home: at, post });
      if (b) out.push(b);
    }
    return out;
  }
  function freeNear(at: Pos, spread: number, flies = false, fits: (at: Pos) => boolean = () => true): Pos | undefined {
    for (let n = 0; n < 24; n++) {
      const r = n < 2 ? 0 : spread * (1 + n / 8) * Math.sqrt(rng.next());
      const a = rng.int(0, 255);
      const to = { ...ahead(at, a, r), level: at.level };
      if ((!blocked(Math.floor(to.x), Math.floor(to.y), at.level) || (flies && open(Math.floor(to.x), Math.floor(to.y), at.level))) && fits(to)) return to;
    }
    return undefined;
  }
  const blocked = (x: number, y: number, level: number): boolean => ctx.tiles.blocked(x, y, level);
  /** For those who fly: only walls, rock and roofs. */
  const open = (x: number, y: number, level: number): boolean => {
    const t = ctx.tiles.get(x, y, level);
    return !!t && !content.grounds.byId(t.ground)?.opaque && !content.objects.byId(t.object)?.encloses && !content.grounds.byId(t.ground)?.cover && !ctx.entities.structureAt(x, y, level);
  };
  function remove(b: Brain): void {
    brains.delete(b.e.id);
    const g = groups.get(b.group);
    g?.delete(b.e.id);
    if (!g?.size) groups.delete(b.group);
    ctx.entities.remove(b.e);
  }
  const mates = (b: Brain): Brain[] => [...(groups.get(b.group) ?? [])].flatMap((id) => brains.get(id) ?? []);

  /** Told to lot J from time to time, by zone. */
  const killed = new Map<number, Record<string, number>>();
  ctx.onReset(() => killed.clear());
  const onDeath: ((b: Brain, d: Damage) => void)[] = [];
  function died(e: Entity, d: Damage): void {
    const b = brains.get(e.id);
    if (!b) return;
    const boss = isBoss(b);
    const { key } = b.def;
    const counts = killed.get(zoneIdAt(e.pos.x, e.pos.y)) ?? killed.set(zoneIdAt(e.pos.x, e.pos.y), {}).get(zoneIdAt(e.pos.x, e.pos.y))!;
    counts[`killed:${key}`] = (counts[`killed:${key}`] ?? 0) + 1;
    ctx.events.emit('mob.killed', { mob: key, boss, ...(d.player !== undefined && { killer: d.player }), at: e.pos });
    for (const hook of onDeath) hook(b, d);
    const stacks = rollLoot(b.def.loot, rng);
    const until = now() + CORPSE_MS * (boss ? 3 : 1);
    ctx.entities.spawn({ kind: 'corpse', def: b.def.id, pos: e.pos, persistent: false, comps: { dir: e.comps.dir ?? 0 }, data: { until } satisfies Body, containers: [{ kind: 'corpse', slots: [...stacks, ...Array.from({ length: Math.max((boss ? 12 : 4) - stacks.length, 0) }, () => undefined)] }] });
    ctx.sendNear(e.pos, 40, 'effect', { key: `dies.${key}`.slice(0, 32), pos: e.pos, dir: e.comps.dir ?? 0, power: Math.min(Math.round(b.radius * 200), 255) });
    remove(b);
  }

  // ---- Senses ---------------------------------------------------------------------------------------------------------
  const alive = (p: Entity | undefined): p is Entity => !!p && p.comps.hp?.now !== 0 && !((p.comps.flags ?? 0) & (FLAG.dead | FLAG.invulnerable));
  const awareness = (p: Entity, sight: number): number => sight * (sneaks(p.comps) ? 0.45 : 1);
  /** People it knows are there, the nearest first. */
  function people(b: Brain, sight = b.def.sight): Entity[] {
    return ctx.entities.near(b.e.pos, sight, 'player')
      .filter((p) => alive(p) && distance(b.e.pos, p.pos) <= awareness(p, sight))
      .toSorted((a, c) => distance(b.e.pos, a.pos) - distance(b.e.pos, c.pos)).slice(0, 4)
      .filter((p) => ctx.canPerceive(b.e, p) && !friendly(b, p));
  }
  const friendly = (b: Brain, p: Entity): boolean => b.def.faction !== 'wild' && b.def.faction !== 'machine' && !!ctx.players.get(p.id) && (ctx.ask('standing', { player: p.id, faction: b.def.faction }) ?? 0) >= 25;
  const lit = (at: Pos): boolean => ctx.entities.near(at, 6, 'structure').some((s) => (content.structures.byId(s.def)?.light ?? 0) * 0.8 > distance(at, s.pos) && (!s.comps.power || (s.comps.power.on && s.comps.power.supplied)));
  const heard = (b: Brain, tiles: number): Emission | undefined => air.filter((a) => a.at.level === b.e.pos.level && distance(a.at, b.e.pos) <= tiles).at(-1);

  // ---- Body ------------------------------------------------------------------------------------------------------------
  const mood = (b: Brain, m: Mood): void => void (b.e.comps.mood !== m && ctx.entities.set(b.e, { mood: m }));
  const act = (b: Brain, kind: 'swing' | 'shoot' | 'roar' | 'charge' | 'gather', dir = b.e.comps.dir ?? 0): void => {
    b.seq = (b.seq + 1) & 255;
    ctx.entities.set(b.e, { dir, act: { kind, seq: b.seq, dir } });
  };
  /** True when it got somewhere. */
  function step(b: Brain, to: Vec, speed: number, dt: number): boolean {
    const d = distance(b.e.pos, to);
    const far = Math.min((speed * dt) / 1000, d, 0.95);
    if (far < 0.01) return true;
    const v = towards(b.e.pos, to, 127);
    const { level } = b.e.pos;
    const wall = FLIES.has(b.def.key) && level >= 0 ? (x: number, y: number) => !open(x, y, level) : (x: number, y: number) => blocked(x, y, level);
    const at = stepMovement(b.e.pos, { dx: v.x, dy: v.y, run: false }, (far * 1000) / MOVE_STEP_MS, wall);
    const gone = distance(b.e.pos, at);
    if (gone < 0.004) return false;
    const dir = dirOf(b.e.pos, at);
    if (turnBetween(dir, b.e.comps.dir ?? 0) > 6) ctx.entities.set(b.e, { dir });
    // A process on the other side of the border: it turns round.
    return ctx.entities.move(b.e, at) && gone > far * 0.3;
  }
  function travel(b: Brain, t: number, dt: number): void {
    if (!b.go) return;
    if (distance(b.e.pos, b.go) < 0.3) return void (b.go = undefined);
    const speed = b.def.speed * b.pace;
    const goal = b.detour && t < b.detour.until ? ahead(b.e.pos, b.detour.dir, 2) : b.go;
    if (step(b, goal, speed, dt)) return void (b.stuck = Math.max(b.stuck - dt, 0));
    b.stuck += dt;
    // shortcut: it feels its way along a wall and forgets; a real path when creatures have to besiege bases.
    if (b.stuck > 200) b.detour = { dir: dirOf(b.e.pos, b.go) + b.side * rng.int(50, 90), until: t + rng.int(500, 1100) };
    if (b.stuck > 2500) [b.side, b.stuck, b.go] = [b.side === 1 ? -1 : 1, 0, undefined];
  }
  const away = (b: Brain, from: Vec, tiles = 12): void => {
    // Not all in a line: each its own way.
    b.go = ahead(b.e.pos, dirOf(from, b.e.pos) + (b.e.id % 5) * 8 - 16, tiles);
    b.go = { x: wrapX(b.go.x), y: clampY(b.go.y) };
  };
  const wander = (b: Brain, tiles = 6): void => {
    b.pace = 0.35;
    mood(b, 'calm');
    if (!b.go && rng.chance(0.3)) b.go = ahead(b.home, rng.int(0, 255), tiles * Math.sqrt(rng.next()));
  };
  const reach = (b: Brain, p: Entity): number => b.radius + ('attack' in b.def ? b.def.attack.range : 2) + (p.kind === 'player' ? 0 : 0.5);
  const clear = (a: Pos, c: Pos): boolean => lineClear(a, c, (x, y, level) => blocked(x, y, level));

  /** Gathers itself: the blow lands later, where it was aimed. */
  function windup(b: Brain, at: Vec, t: number, share = 1): void {
    if (t < b.cool || b.strike || !('attack' in b.def)) return;
    const dir = dirOf(b.e.pos, at);
    b.strike = { at: t + windupOf(b.def), dir, amount: b.def.attack.damage * share };
    b.cool = t + Math.max(b.def.attack.cooldownMs, windupOf(b.def) + 300);
    b.go = undefined;
    if (turnBetween(dir, b.e.comps.dir ?? 0) > 2) ctx.entities.set(b.e, { dir });
    mood(b, 'winding');
  }
  function land(b: Brain): void {
    const { dir, amount } = b.strike!;
    b.strike = undefined;
    if (!('attack' in b.def)) return;
    const { attack } = b.def;
    mood(b, 'attacking');
    if (attack.projectile) {
      act(b, 'shoot', dir);
      b.shots++;
      hands().fire({ at: b.e.pos, dir: dir + rng.int(-4, 4), left: attack.range + 4, speed: 20, damage: amount, kind: attack.kind, source: b.e.id, push: 0.3 }, attack.projectile);
      return;
    }
    act(b, 'swing', dir);
    sweep(b, dir, attack.range + b.radius, 36, amount, attack.kind, b.radius > 0.45 ? 1 : 0.3);
  }
  function sweep(b: Brain, dir: number, range: number, arc: number, amount: number, kind: Damage['kind'], push: number): Entity[] {
    const hit = ctx.entities.near(b.e.pos, range + 1, 'player').filter((p) => alive(p) && inCone(b.e.pos, dir, p.pos, range, arc) && ctx.canPerceive(b.e, p) && clear(b.e.pos, p.pos));
    for (const p of hit) {
      ctx.effect(p.id, 'h-combat.blow', { damage: { amount, kind, source: b.e.id }, ...(push && { push: towards(b.e.pos, p.pos, push) }) });
    }
    return hit;
  }

  // ---- What each one does ---------------------------------------------------------------------------------------------
  /** Runs at the prey and strikes when it is there. */
  function chase(b: Brain, p: Entity, t: number, pace = 1, share = 1): void {
    b.pace = pace;
    b.lastPrey = p.pos;
    const way = clear(b.e.pos, p.pos);
    // At arm's length, on its own side: it does not climb on him, nor hide him. One stops a third of a tile before a place.
    const side = (off: number): Vec => ahead(p.pos, dirOf(p.pos, b.e.pos), reach(b, p) - off);
    const d = distance(b.e.pos, p.pos);
    if (d <= reach(b, p) - 0.25 && way) {
      b.go = d < b.radius + 0.6 ? side(0) : undefined;
      return windup(b, p.pos, t, share);
    }
    mood(b, 'chasing');
    b.go = way ? side(0.6) : p.pos;
  }
  /** Keeps the one it has as long as it can follow him. */
  function prey(b: Brain, seen: Entity[], t: number, leash = 40): Entity | undefined {
    const old = b.target === undefined ? undefined : ctx.entities.get(b.target);
    if (alive(old) && old.pos.level === b.e.pos.level && distance(b.home, b.e.pos) < leash) {
      const kept = seen.find((p) => p.id === old.id) ?? (distance(b.e.pos, old.pos) < b.def.sight * 1.6 && ctx.canPerceive(b.e, old) ? old : undefined);
      if (kept) b.lost = t + 4000;
      if (kept || t < b.lost) return kept ?? old;
    }
    b.target = undefined;
    return undefined;
  }
  const alarm = (b: Brain, by: number): void => {
    for (const m of mates(b)) if (m.target === undefined) [m.target, m.lost, m.next, m.calmAt] = [by, now() + 6000, 0, now() + 20_000];
  };
  const flee = (b: Brain, from: Vec, t: number, ms = 3000): void => {
    [b.mode, b.until, b.pace, b.strike] = ['flee', t + ms, 1, undefined];
    mood(b, 'fleeing');
    away(b, from, 12);
  };
  /** Steps back from the light of a fire, and says so. */
  const dazzled = (b: Brain, t: number): boolean => {
    if (!DARK.has(b.def.behavior) || b.def.level >= 12 || !lit(b.e.pos)) return false;
    const fire = ctx.entities.near(b.e.pos, 8, 'structure').find((s) => content.structures.byId(s.def)?.light);
    flee(b, fire?.pos ?? b.home, t, 2500);
    return true;
  };

  const DO: Record<Behavior, (b: Brain, seen: Entity[], t: number) => void> = {
    flee(b, [p], t) {
      if (p) return flee(b, p.pos, t);
      wander(b, 8);
    },
    graze(b, [p], t) {
      if (p && distance(b.e.pos, p.pos) < 2.5) for (const m of mates(b)) flee(m, p.pos, t, 2500);
      else {
        const all = mates(b);
        const lead = all[0];
        if (lead && lead !== b && distance(lead.e.pos, b.e.pos) > 5) [b.go, b.pace] = [ahead(lead.e.pos, rng.int(0, 255), 2), 0.5];
        else wander(b, 7);
        if (lead) b.home = lead.home;
        if (!b.go && rng.chance(0.15)) act(b, 'gather');
      }
    },
    burrow(b, [p], t) {
      if (b.mode === 'hole' && b.go) return;
      if (b.mode === 'hole' && distance(b.e.pos, b.lastPrey ?? b.home) < 1) {
        burrows.push({ def: b.def as MobDef, at: b.e.pos, home: b.home, when: t + rng.int(25_000, 60_000) });
        ctx.sendNear(b.e.pos, 20, 'effect', { key: 'rustle', pos: b.e.pos, dir: 0, power: 60 });
        return remove(b);
      }
      if (!p) return wander(b, 5);
      mood(b, 'fleeing');
      b.pace = 1;
      const hole = thicket(b, p.pos);
      if (!hole) return flee(b, p.pos, t);
      [b.mode, b.go, b.lastPrey] = ['hole', hole, hole];
    },
    flock(b, [p], t) {
      if (b.mode === 'air') {
        if (t < b.until) return;
        // Back to the same place, once it is quiet.
        if (p && distance(p.pos, b.home) < 8) return void (b.until = t + 3000);
        [b.mode, b.go, b.pace] = ['', b.home, 0.8];
        return;
      }
      if (p && distance(b.e.pos, p.pos) < 5) for (const m of mates(b)) {
        [m.mode, m.until, m.pace] = ['air', t + 9000 + (m.e.id % 7) * 300, 1.3];
        mood(m, 'fleeing');
        act(m, 'charge');
        away(m, p.pos, 16);
      }
      else if (!b.go) wander(b, 4);
    },
    scavenge(b, [p], t) {
      if (b.carries !== undefined) {
        if (distance(b.e.pos, b.home) > 30 || (!b.go && t > b.until)) b.carries = undefined;
        return;
      }
      if (b.target !== undefined && b.def.key === 'fox') {
        const quarry = prey(b, [], t, 12);
        if (quarry) return chase(b, quarry, t);
      }
      if (p && distance(b.e.pos, p.pos) < 3) return flee(b, p.pos, t, 2000);
      const food = ctx.entities.near(b.e.pos, 12, 'item').find((i) => !i.ghost && !carried.has(i.id) && content.items.byId(i.comps.stack?.item ?? 0)?.tags?.includes('food') && ctx.canPerceive(b.e, i) && !(p && distance(i.pos, p.pos) < 2));
      if (!food) return wander(b, 9);
      mood(b, 'alert');
      [b.go, b.pace] = [food.pos, 0.7];
      if (distance(b.e.pos, food.pos) < 0.8) take(b, food, p?.pos ?? b.home, t);
    },
    swarm(b, seen, t) {
      if (dazzled(b, t)) return;
      const many = mates(b).filter((m) => distance(m.e.pos, b.e.pos) < 9).length >= 3;
      // By day they keep to the walls. Whoever hurts one has them all.
      const bold = b.e.pos.level < 0 || isNight(t, b.e.pos.x) || t < b.calmAt;
      const p = prey(b, seen, t) ?? (bold ? seen[0] : undefined);
      if (!p) return seen[0] && distance(seen[0].pos, b.e.pos) < 4 ? flee(b, seen[0].pos, t, 1500) : wander(b, 5);
      if (!many) return void (distance(b.e.pos, p.pos) < 5 ? flee(b, p.pos, t, 1200) : ((b.go = ahead(p.pos, dirOf(p.pos, b.e.pos) + 20 * b.side, 6)), (b.pace = 0.7), mood(b, 'alert')));
      b.target = p.id;
      chase(b, p, t);
    },
    skirmish(b, seen, t) {
      const p = prey(b, seen, t) ?? seen[0];
      if (!p) return wander(b, 10);
      b.target = p.id;
      if (b.mode === 'back' && t < b.until) return;
      if (b.shots > 0) {
        // It has bitten: back to the side, and from elsewhere.
        [b.mode, b.until, b.shots, b.pace, b.side] = ['back', t + 1500, 0, 1, b.side === 1 ? -1 : 1];
        b.go = ahead(p.pos, dirOf(p.pos, b.e.pos) + 45 * b.side, 6);
        return mood(b, 'alert');
      }
      chase(b, p, t);
      if (b.strike) b.shots = 1;
    },
    pack(b, seen, t) {
      if (dazzled(b, t)) return;
      const all = mates(b);
      // Half are down: the others have understood.
      if (b.size >= 3 && all.length <= b.size / 2) return flee(b, seen[0]?.pos ?? b.lastPrey ?? b.home, t, 6000);
      const p = prey(b, seen, t) ?? seen[0];
      if (!p) return wander(b, 9);
      if (b.target === undefined) alarm(b, p.id);
      b.target = p.id;
      const near = all.filter((m) => distance(m.e.pos, p.pos) < 7.5);
      const at = all.indexOf(b);
      if (b.mode !== 'rush' || t > b.until + 5000) {
        // A ring, each at his own place; then all at once.
        [b.go, b.pace] = [ahead(p.pos, ((at * 256) / all.length + t / 60) % 256, 5), 0.85];
        mood(b, 'alert');
        if (b.mode !== 'ring') [b.mode, b.until] = ['ring', t + 4500];
        if (near.length >= all.length || t > b.until) {
          act(b, 'roar', dirOf(b.e.pos, p.pos));
          for (const m of all) [m.mode, m.until, m.next] = ['rush', t, 0];
        }
        return;
      }
      // Each has his own side: nobody keeps four of them in front of him.
      const mine = dirOf(p.pos, b.e.pos);
      const turn = ((dirOf(p.pos, all[0]!.e.pos) + (at * 256) / all.length - mine + 384) % 256) - 128;
      const off = reach(b, p) - 0.35;
      const round = ahead(p.pos, mine + Math.min(Math.max(turn, -40), 40), off);
      // One is there already: to his own side first. Otherwise he bites, and goes round between two bites.
      if (Math.abs(turn) > 12 && distance(b.e.pos, p.pos) < off + 1 && all.slice(0, at).some((m) => distance(m.e.pos, b.e.pos) < 0.8)) {
        [b.go, b.pace] = [round, 1.1];
        return mood(b, 'chasing');
      }
      chase(b, p, t, 1.1);
      if (!b.strike && !b.go && Math.abs(turn) > 12) b.go = round;
    },
    ambush(b, seen, t) {
      const p = seen[0];
      if (b.mode !== 'out') {
        mood(b, 'sleeping');
        b.go = undefined;
        if (!p || distance(b.e.pos, p.pos) > 3 + b.radius) return;
        [b.mode, b.until] = ['out', t + 5000];
        // Once, very hard. Then it is only a small animal.
        b.cool = 0;
        chase(b, p, t, 2, 2);
        b.shots = b.strike ? 0 : 1;
        return;
      }
      if (!p || t > b.until) {
        [b.go, b.pace] = [b.home, 0.8];
        if (distance(b.e.pos, b.home) < 1) b.mode = '';
        return mood(b, 'calm');
      }
      chase(b, p, t, 1, b.shots ? 2 : 1);
      if (b.strike) b.shots = 0;
    },
    charge(b, seen, t) {
      if (b.mode === 'run') return;
      const p = prey(b, seen, t) ?? (seen[0] && distance(seen[0].pos, b.e.pos) < 6 ? seen[0] : undefined);
      if (!p) return wander(b, 8);
      b.target = p.id;
      const d = distance(b.e.pos, p.pos);
      if (t >= b.cool && d > 2 && d < 9 && clear(b.e.pos, p.pos)) {
        // Lowers its head: from here on it can no longer turn.
        [b.mode, b.until, b.go] = ['aim', t + 750, undefined];
        b.strike = { at: t + 750, dir: dirOf(b.e.pos, p.pos), amount: (b.def as MobDef).attack.damage };
        b.cool = t + 3200;
        ctx.entities.set(b.e, { dir: b.strike.dir });
        act(b, 'charge', b.strike.dir);
        return mood(b, 'winding');
      }
      if (t < b.cool - 1800) return;
      if (d < 3) [b.go, b.pace] = [ahead(p.pos, dirOf(p.pos, b.e.pos), 5), 0.9];
      else [b.go, b.pace] = [p.pos, 0.7];
      mood(b, 'chasing');
    },
    territorial(b, seen, t) {
      const p = prey(b, seen, t, 14);
      if (p) return chase(b, p, t);
      const close = seen[0] && distance(seen[0].pos, b.e.pos) < b.def.sight * 0.6 ? seen[0] : undefined;
      if (!close || distance(b.e.pos, b.home) > 14) {
        b.mode = '';
        if (distance(b.e.pos, b.home) > 9) [b.go, b.pace] = [b.home, 0.6];
        return wander(b, 6);
      }
      b.go = undefined;
      const dir = dirOf(b.e.pos, close.pos);
      if (b.mode !== 'warn') {
        [b.mode, b.until] = ['warn', t + 2600];
        act(b, 'roar', dir);
        ctx.sendNear(b.e.pos, 20, 'effect', { key: 'warn', pos: b.e.pos, dir, power: 130 });
        return mood(b, 'alert');
      }
      if (turnBetween(dir, b.e.comps.dir ?? 0) > 8) ctx.entities.set(b.e, { dir });
      if (t > b.until) [b.target, b.mode] = [close.id, ''];
    },
    guard(b, seen, t) {
      const p = prey(b, seen, t, 26) ?? seen[0];
      if (p && b.target === undefined) {
        // The alarm first, one second in the open.
        if (b.mode !== 'alarm') {
          [b.mode, b.until, b.go] = ['alarm', t + 1000, undefined];
          act(b, 'roar', dirOf(b.e.pos, p.pos));
          ctx.sendNear(b.e.pos, 30, 'effect', { key: 'alarm', pos: b.e.pos, dir: 0, power: 200 });
          return mood(b, 'alert');
        }
        if (t < b.until) return;
        b.target = p.id;
        for (const other of brains.values()) if (other.def.faction === b.def.faction && !PEACEFUL.has(other.def.behavior) && other.target === undefined && other.e.pos.level === b.e.pos.level && distance(other.e.pos, b.e.pos) < 18) [other.target, other.lost] = [p.id, t + 6000];
      }
      if (p) return chase(b, p, t);
      b.mode = '';
      const call = heard(b, 40);
      mood(b, call ? 'alert' : 'calm');
      if (b.go) return;
      b.shots = (b.shots + 1) % 4;
      [b.go, b.pace] = call ? [call.at, 0.8] : [ahead(b.home, b.shots * 64 + 32, 6), 0.4];
    },
    patrol(b, seen, t) {
      // It takes no notice: whoever is in front of its brushes is rubbish.
      const d = b.e.comps.dir ?? 0;
      const front = seen.find((p) => inCone(b.e.pos, d, p.pos, reach(b, p) + 0.4, 30));
      if (front) return windup(b, front.pos, t);
      mood(b, 'calm');
      b.pace = 0.7;
      if (b.go) return;
      for (const turn of [0, 18, -18, 36, -36, 64, -64, 96, -96, 128]) {
        const to = ahead(b.e.pos, d + turn * b.side, 5);
        const g = ctx.tiles.get(Math.floor(to.x), Math.floor(to.y), b.e.pos.level);
        if (g && content.grounds.byId(g.ground)?.step === 'road' && !blocked(Math.floor(to.x), Math.floor(to.y), b.e.pos.level)) return void (b.go = to);
      }
      b.go = ahead(b.home, rng.int(0, 255), 7);
    },
    hover(b, seen, t) {
      const p = prey(b, seen, t) ?? seen[0];
      if (!p) {
        const call = heard(b, 50);
        return call ? void ((b.go = call.at), (b.pace = 0.6)) : wander(b, 12);
      }
      b.target = p.id;
      const moved = !b.lastPrey || distance(b.lastPrey, p.pos) > 0.6;
      if (moved) [b.lastPrey, b.until] = [p.pos, t + 1800];
      // He stands still: that must be the address.
      if (!moved && t > b.until && t > b.cool) {
        return chase(b, p, t, 1.5);
      }
      // Round him from where it is: a place chosen across the circle would take it over his head.
      [b.go, b.pace] = [ahead(p.pos, dirOf(p.pos, b.e.pos) + 40 * b.side, 5), 0.6];
      mood(b, 'alert');
    },
    mow(b, seen, t) {
      const front = seen.find((p) => inCone(b.e.pos, b.e.comps.dir ?? 0, p.pos, reach(b, p), 40));
      if (front) windup(b, front.pos, t);
      if (b.strike || b.go) return;
      mood(b, 'calm');
      // Up, one row aside, down.
      b.shots = (b.shots + 1) % 16;
      const row = b.shots < 8 ? b.shots >> 1 : (15 - b.shots) >> 1;
      [b.go, b.pace] = [{ x: wrapX(b.home.x + ([1, 2].includes(b.shots % 4) ? 5 : -5)), y: clampY(b.home.y + row * 1.2 - 2) }, 0.8];
    },
    shooter(b, seen, t) {
      const p = prey(b, seen, t) ?? seen[0];
      if (!p) return wander(b, 8);
      if (b.target === undefined) alarm(b, p.id);
      b.target = p.id;
      const range = (b.def as MobDef).attack.range;
      const d = distance(b.e.pos, p.pos);
      if (b.mode === 'cover' && t < b.until) return;
      if (b.shots >= 4) {
        // Empty: out of sight, and the time to load again.
        [b.mode, b.until, b.shots, b.pace] = ['cover', t + 3500, 0, 1];
        b.go = cover(b, p.pos) ?? ahead(b.e.pos, dirOf(p.pos, b.e.pos), 6);
        return mood(b, 'fleeing');
      }
      b.mode = '';
      if (d < 5) return void ((b.go = ahead(b.e.pos, dirOf(p.pos, b.e.pos) + 20 * b.side, 4)), (b.pace = 0.9), d < 2.5 && t > b.cool ? windup(b, p.pos, t) : mood(b, 'alert'));
      if (d <= range && ctx.tiles.sight(b.e.pos, p.pos)) return t > b.cool ? windup(b, lead(p, d / 20), t) : mood(b, 'alert');
      [b.go, b.pace] = [p.pos, 0.9];
      mood(b, 'chasing');
    },
    brawler(b, seen, t) {
      const strong = (p: Entity): number => (p.comps.hp?.now ?? 0) + 40 * (p.comps.gear ?? []).slice(0, 5).filter((g) => g.item).length;
      const p = seen.toSorted((a, c) => strong(c) - strong(a))[0] ?? prey(b, seen, t);
      if (!p) return wander(b, 5);
      if (b.target === undefined) alarm(b, p.id);
      b.target = p.id;
      chase(b, p, t);
    },
    thief(b, seen, t) {
      if (b.carries !== undefined) {
        if (!b.go) away(b, seen[0]?.pos ?? b.home, 14);
        // Far enough, and nobody behind: he sits down and looks at what he took.
        if (!seen.length && distance(b.e.pos, b.home) > 34) b.carries = undefined;
        return mood(b, 'fleeing');
      }
      const p = prey(b, seen, t, 14);
      // Cornered, he defends himself.
      if (p && t < b.calmAt) return chase(b, p, t);
      if (seen[0] && distance(seen[0].pos, b.e.pos) < 3) return flee(b, seen[0].pos, t, 1800);
      const box = ctx.entities.near(b.e.pos, 16, 'structure').find((s) => !s.ghost && ctx.canPerceive(b.e, s) && s.containers.some((c) => c.kind === 'chest' && c.slots.some(Boolean)) && !seen.some((q) => distance(q.pos, s.pos) < 4));
      if (!box) return wander(b, 10);
      mood(b, 'alert');
      [b.go, b.pace] = [box.pos, 0.6];
      if (distance(b.e.pos, box.pos) > 1.6) return;
      const chest = box.containers.find((c) => c.kind === 'chest')!;
      const slot = chest.slots.findIndex(Boolean);
      // A handful: he could have asked.
      const stack = ctx.inventory.takeSlot(chest, slot, Math.min(chest.slots[slot]!.qty, 3))!;
      const had = new Set(ctx.entities.near(b.e.pos, 2, 'item').map((i) => i.id));
      ctx.inventory.drop(b.e.pos, [stack]);
      const loot = ctx.entities.near(b.e.pos, 3, 'item').find((i) => !had.has(i.id));
      act(b, 'gather');
      if (loot) take(b, loot, seen[0]?.pos ?? box.pos, t);
    },
    saboteur(b, seen, t) {
      const p = prey(b, seen, t, 24);
      if (p) return chase(b, p, t);
      const mast = ctx.entities.near(b.e.pos, 30, 'structure').filter((s) => (content.structures.byId(s.def)?.mast || content.structures.byId(s.def)?.radio) && (s.comps.hp?.now ?? 0) > SPARED * (s.comps.hp?.max ?? 1)).toSorted((a, c) => distance(a.pos, b.e.pos) - distance(c.pos, b.e.pos))[0];
      // Only who stands in the way.
      if (seen[0] && distance(seen[0].pos, b.e.pos) < 2.5) return void ((b.target = seen[0].id), (b.lost = t + 5000));
      if (!mast) return wander(b, 10);
      [b.go, b.pace] = [mast.pos, 0.6];
      if (distance(b.e.pos, mast.pos) > 2) return mood(b, 'calm');
      b.go = undefined;
      if (t < b.cool) return;
      b.cool = t + 2400;
      act(b, 'swing', dirOf(b.e.pos, mast.pos));
      // He puts it out of tune; he does not bring it down while its owner sleeps.
      const { now: left, max } = mast.comps.hp!;
      ctx.effect(mast.id, 'damage', { amount: Math.min((b.def as MobDef).attack.damage, Math.max(left - SPARED * max, 1)), kind: 'blade', source: b.e.id });
    },
    listener(b, seen, t) {
      const p = prey(b, seen, t, 400) ?? seen.find((q) => air.some((a) => a.player === q.id)) ?? (t < b.calmAt ? seen[0] : undefined);
      if (p) {
        b.target = p.id;
        return DO.shooter(b, seen.length ? seen : [p], t);
      }
      const call = heard(b, 160);
      if (!call) return wander(b, 10);
      b.home = call.at;
      mood(b, 'alert');
      [b.go, b.pace] = [call.at, 0.75];
    },
  };
  /** What a saw leaves of a mast. */
  const SPARED = 0.2;
  const lead = (p: Entity, seconds: number): Vec => (p.comps.velocity ? { x: p.pos.x + p.comps.velocity.x * seconds, y: p.pos.y + p.comps.velocity.y * seconds } : p.pos);
  /** A place behind something, near here. */
  const cover = (b: Brain, from: Vec): Vec | undefined => {
    for (let i = 0; i < 12; i++) {
      const at = { ...ahead(b.e.pos, i * 21, 3 + (i % 3) * 2), level: b.e.pos.level };
      if (!blocked(Math.floor(at.x), Math.floor(at.y), at.level) && !clear({ ...from, level: at.level }, at)) return at;
    }
    return undefined;
  };
  const THICKETS = new Set(['bush', 'hedge', 'berry-bush', 'reeds'].map((k) => content.objects.get(k)?.id));
  const thicket = (b: Brain, from: Vec): Vec | undefined => {
    const [x0, y0] = [Math.floor(b.e.pos.x), Math.floor(b.e.pos.y)];
    let best: Vec | undefined;
    for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
      const [x, y] = [wrapX(x0 + dx), y0 + dy];
      if (!THICKETS.has(ctx.tiles.get(x, y, b.e.pos.level)?.object) || blocked(x, y, b.e.pos.level)) continue;
      const at = { x: x + 0.5, y: y + 0.5 };
      if (distance(at, b.e.pos) < distance(at, from) && (!best || distance(at, b.e.pos) < distance(best, b.e.pos))) best = at;
    }
    return best;
  };
  /** Items it runs away with: they stay what they are, and follow it. Whoever catches it finds them at its feet. */
  const carried = new Set<number>();
  ctx.onReset(() => carried.clear());
  ctx.guard('item.pickup', (_p, e) => (carried.has(e.id) ? 'combat.carried' : undefined));
  function take(b: Brain, item: Entity, from: Vec, t: number): void {
    b.carries = item.id;
    b.until = t + 9000;
    b.pace = 1;
    mood(b, 'fleeing');
    away(b, from, 18);
  }

  // ---- Blows received -------------------------------------------------------------------------------------------------
  function hurt(e: Entity, d: Damage): void {
    const b = brains.get(e.id);
    if (!b) return;
    const t = now();
    b.asleep = 0;
    b.next = 0;
    b.calmAt = t + 20_000;
    const from = d.source === undefined ? undefined : ctx.entities.get(d.source);
    b.carries = undefined;
    if (!from || from.id === e.id) return;
    if (isBoss(b)) {
      // Whoever hurts it is in the fight, wherever he stands. Even blind, it feels where that came from.
      if (from.kind === 'player') [b.target, b.lost, b.lastPrey] = [b.target ?? from.id, t + 6000, from.pos];
      return;
    }
    if (['flee', 'graze', 'burrow', 'flock'].includes(b.def.behavior)) for (const m of mates(b)) flee(m, from.pos, t, 5000);
    else if (b.def.key === 'crow') flee(b, from.pos, t, 5000);
    else if (b.def.behavior !== 'mow' && b.def.behavior !== 'patrol' && from.kind === 'player') {
      [b.target, b.lost] = [from.id, t + 8000];
      alarm(b, from.id);
      if (b.def.behavior === 'ambush') [b.mode, b.until] = ['out', t + 6000];
    }
  }
  const creature: Creature = {
    calm: (e) => {
      const b = brains.get(e.id);
      return !!b && b.target === undefined && ['calm', 'sleeping'].includes(e.comps.mood ?? 'calm') && !(isBoss(b) && e.comps.hp!.now < b.def.hp);
    },
    hurt,
    died,
    // Run into a wall, or parried: now is the time.
    weak: (e) => ((brains.get(e.id)?.stun ?? 0) > now() ? 1.5 : 1),
    push: (e) => {
      const b = brains.get(e.id);
      return !!b && b.radius < 0.75 && !isBoss(b);
    },
    beyond: (e, player) => {
      const [b, p] = [brains.get(e.id), ctx.entities.get(player)];
      return !!b && 'arena' in b.def && (!p || p.pos.level !== b.home.level || distance(p.pos, b.home) > b.def.arena.radius + ARENA_EDGE);
    },
  };
  ctx.onEffect('h-combat.stagger', (e, { ms }) => {
    const b = brains.get(e.id);
    if (b) stagger(b, ms);
  });
  function stagger(b: Brain, ms: number): void {
    b.stun = now() + ms;
    [b.strike, b.go, b.mode] = [undefined, undefined, ''];
    ctx.entities.flag(b.e, 'stunned', true);
    mood(b, 'calm');
  }
  ctx.onEffect('fright', (e, { from, strength }) => {
    const b = brains.get(e.id);
    if (!b || isBoss(b)) return;
    if (PEACEFUL.has(b.def.behavior) ? b.def.behavior !== 'mow' : b.def.faction === 'wild' && strength > b.def.level * 3) flee(b, from, now(), 3000);
  });
  /** A shot, a blast: game runs, the others come and look. */
  function noise(at: Pos, tiles: number, by?: number): void {
    for (const e of ctx.entities.near(at, tiles)) {
      if (e.kind === 'animal') ctx.effect(e.id, 'fright', { from: at, strength: 30 });
      const b = e.kind === 'mob' ? brains.get(e.id) : undefined;
      if (!b) continue;
      if (PEACEFUL.has(b.def.behavior)) ctx.effect(e.id, 'fright', { from: at, strength: 30 });
      else if (b.target === undefined && by !== undefined && !isBoss(b) && !['patrol', 'ambush'].includes(b.def.behavior)) [b.go, b.pace, b.next] = [at, 0.8, now() + 1500];
    }
  }

  // ---- Life of a tick ------------------------------------------------------------------------------------------------
  const bosses = new Map<string, (b: Brain, t: number, dt: number) => void>();
  function think(b: Brain, t: number): void {
    const { behavior, attack } = b.def as MobDef;
    const seen = people(b);
    // Somebody is near: it thinks often. Otherwise, hardly.
    b.next = t + (seen.length || b.target !== undefined ? 200 : 700) + (b.e.id % 5) * 20;
    if (b.mode === 'flee') {
      if (t < b.until) return void (!b.go && away(b, seen[0]?.pos ?? b.home, 8));
      [b.mode, b.go] = ['', undefined];
    }
    if (b.strike) return;
    // Healed by time, once it is left alone.
    if (t > b.calmAt && b.target === undefined && b.e.comps.hp!.now < b.def.hp && behavior !== 'mow') ctx.entities.set(b.e, { hp: { now: Math.min(b.e.comps.hp!.now + Math.ceil(b.def.hp / 20), b.def.hp), max: b.def.hp } });
    (DO[behavior as Behavior] ?? (attack ? DO.territorial : DO.flee))(b, seen, t);
    // Nobody stands on anybody. A pack that attacks has already given each his side.
    if (!b.strike && b.mode !== 'run' && b.mode !== 'rush' && (b.go || b.target !== undefined)) {
      const crowd = ctx.entities.near(b.e.pos, 1.1, 'mob').find((o) => o.id < b.e.id);
      const quarry = b.target === undefined ? undefined : ctx.entities.get(b.target);
      // Around the same prey, each finds his own side of it. Exactly on the same spot too.
      if (crowd && quarry) {
        const mine = dirOf(quarry.pos, b.e.pos);
        const turn = ((mine - dirOf(quarry.pos, crowd.pos) + 384) % 256) - 128;
        b.go = ahead(quarry.pos, mine + (turn === 0 ? b.side : Math.sign(turn)) * 44, Math.max(reach(b, quarry) - 0.35, 0.9));
      } else if (crowd) b.go = ahead(b.go ?? b.e.pos, distance(crowd.pos, b.e.pos) > 0.05 ? dirOf(crowd.pos, b.e.pos) : (b.e.id * 37) & 255, 1.2);
    }
  }
  /** Straight on, until something stops it. */
  function rush(b: Brain, t: number, dt: number): void {
    const dir = b.e.comps.dir ?? 0;
    const { damage, kind } = (b.def as MobDef).attack;
    const from = b.e.pos;
    const moved = step(b, ahead(from, dir, Math.min(3, b.left)), b.def.speed * 1.7, dt);
    const gone = distance(from, b.e.pos);
    b.left -= gone;
    // By the very rule that drew the lane: whoever is out of it is out of reach.
    const hit = ctx.entities.near(b.e.pos, 2, 'player').filter((p) => alive(p) && struck(RUN, from, dir, gone + b.radius, p.pos) && ctx.canPerceive(b.e, p) && clear(b.e.pos, p.pos));
    for (const p of hit) ctx.effect(p.id, 'h-combat.blow', { damage: { amount: damage, kind, source: b.e.id }, push: towards(b.e.pos, p.pos, RUN.push) });
    if (hit.length || t > b.until || (moved && b.left < 0.1)) return void ([b.mode, b.go] = ['', undefined]);
    if (moved) return;
    stagger(b, 1800);
    ctx.sendNear(b.e.pos, 24, 'effect', { key: 'crash', pos: { ...ahead(b.e.pos, dir, 0.6), level: b.e.pos.level }, dir, power: 180 });
  }
  function tick(t: number, dt: number): void {
    while (air.length && t > air[0]!.until) air.shift();
    for (const b of brains.values()) {
      if (t < b.asleep) continue;
      if (b.stun) {
        if (t < b.stun) continue;
        b.stun = 0;
        ctx.entities.flag(b.e, 'stunned', false);
      }
      const big = bosses.get(b.def.key);
      if (big) {
        big(b, t, dt);
        continue;
      }
      if (b.strike && t >= b.strike.at) {
        if (b.mode === 'aim') {
          [b.strike, b.mode, b.until, b.left] = [undefined, 'run', t + 1500, RUN_TILES - b.radius];
          mood(b, 'attacking');
        } else land(b);
      }
      if (b.mode === 'run') {
        rush(b, t, dt);
        continue;
      }
      if (t >= b.next) think(b, t);
      if (!brains.has(b.e.id)) continue;
      if (!b.strike) travel(b, t, dt);
      if (b.carries !== undefined) follow(b);
    }
  }
  function follow(b: Brain): void {
    const item = ctx.entities.get(b.carries!);
    if (!item) return void (b.carries = undefined);
    carried.add(item.id);
    ctx.entities.move(item, { x: b.e.pos.x, y: clampY(b.e.pos.y + 0.1) });
  }

  // ---- Who lives where -----------------------------------------------------------------------------------------------
  /** Around a counter, people can breathe. */
  const safe = (at: Pos): boolean => ctx.entities.near(at, 22, 'npc').some((n) => content.merchants.byId(n.def));
  /** In no room, at nobody's place, far from a counter: something wild may be there. */
  const nobodys = (at: Pos): boolean => !(at.level >= 0 && ctx.roomOf(at)) && !ctx.ask('claim', at) && !safe(at);
  /** Nobody there to see it come: so many tiles away, or behind the rock. */
  const unseen = (at: Pos, tiles: number): boolean => ctx.entities.near(at, tiles, 'player').every((p) => at.level < 0 && distance(p.pos, at) > SPAWN_UNDER[0] && !ctx.tiles.sight(p.pos, at));
  function weights(p: Player, at: Pos, t: number): Record<string, number> {
    const biome = content.biomes.get(at.level < 0 ? 'underground' : (ctx.ask('biome', at) ?? ''));
    const table = (isNight(t, at.x) ? biome?.night : biome?.day) ?? {};
    const region = ctx.replica('region').get(regionOf(zoneIdAt(at.x, at.y)));
    const events = [...ctx.replica('worldEvent').values()].filter((e) => t >= e.startsAt && t < e.endsAt && (e.zone === undefined || e.zone === zoneIdAt(at.x, at.y))).flatMap((e) => content.events.get(e.event)?.effects.mobs ?? []);
    const green = (ctx.data<{ beginnerUntil?: number }>(p, () => ({})).beginnerUntil ?? 0) > t;
    const out: Record<string, number> = {};
    for (const [key, w] of Object.entries(table)) {
      const def = content.mobs.get(key);
      if (!def) continue;
      const game = PEACEFUL.has(def.behavior);
      let n = w * (game ? (region?.wildlife ?? 1) : (region?.danger ?? 1));
      if (region?.faction === def.faction) n *= 2;
      if (events.some((m) => m === key || m === def.faction || m === def.behavior)) n *= 3;
      // The first day, the worst stays away.
      if (green && !game && def.level > 5) n *= 0.25;
      if (n > 0) out[key] = n;
    }
    return out;
  }
  function populate(p: Player, t: number): void {
    const { level } = p.pos;
    const around = ctx.entities.near(p.pos, 48, 'mob').length;
    const wildlife = ctx.replica('region').get(regionOf(zoneIdAt(p.pos.x, p.pos.y)))?.wildlife ?? 1;
    if (around >= CROWD * Math.min(Math.max(wildlife, 0.3), 2) || brains.size >= ZONE_MAX * 4) return;
    const [near, far] = level < 0 ? SPAWN_UNDER : SPAWN_RING;
    const at = { ...ahead(p.pos, rng.int(0, 255), rng.int(near, far)), level };
    const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
    const ground = content.grounds.byId(ctx.tiles.get(x, y, level)?.ground ?? 0);
    if (!ground || (level >= 0 && ground.cover) || blocked(x, y, level) || !nobodys(at)) return;
    if (ctx.entities.near(at, near - 4, 'player').length || (level < 0 && ctx.tiles.sight(p.pos, at))) return;
    const table = weights(p, at, t);
    if (!Object.keys(table).length) return;
    const def = content.mobs.get(rng.weighted(table) ?? '');
    if (def) band(def, at, def.group ? rng.int(...def.group) : 1);
  }
  /** Twice a second, a part of them each time: who sleeps, who leaves, who is born. */
  let turn = 0;
  function census(t: number, wild: boolean): void {
    turn = (turn + 1) % 4;
    let i = 0;
    for (const b of brains.values()) {
      if (i++ % 4 !== turn) continue;
      const close = ctx.entities.near(b.e.pos, AWAKE, 'player').length > 0;
      if (close) b.asleep = 0;
      else {
        b.asleep = t + 2500;
        if (!b.post && !ctx.entities.near(b.e.pos, FAR, 'player').length && rng.chance(0.2)) remove(b);
      }
    }
    if (wild) for (const p of ctx.players.list()) if (p.online && p.id % 4 === turn) populate(p, t);
    for (const x of burrows.splice(0)) {
      if (t < x.when || ctx.entities.near(x.at, 8, 'player').length) burrows.push(x);
      else if (ctx.entities.near(x.at, FAR, 'player').length) spawn(x.def, x.at, { home: x.home });
    }
    for (const id of carried) if (![...brains.values()].some((b) => b.carries === id)) carried.delete(id);
    for (const e of ctx.entities.owned('corpse')) {
      const body = bodyOf(e);
      if (body && (t > body.until || (body.emptied && t > body.emptied))) ctx.entities.remove(e);
    }
  }
  const bodyOf = (e: Entity): Body | undefined => {
    if (!content.mobs.byId(e.def) && !content.bosses.byId(e.def)) return undefined;
    return ctx.data<Body>(e, () => ({ until: 0 }));
  };
  // A body gives and does not take: what a player would leave in it would vanish with it.
  ctx.guard('item.move', (_p, from, to) => (to?.kind === 'corpse' && to !== from && isBody(to.owner) ? 'error.cannotMove' : undefined));
  const isBody = (id: number): boolean => {
    const e = ctx.entities.get(id);
    return e?.kind === 'corpse' && !!(content.mobs.byId(e.def) ?? content.bosses.byId(e.def));
  };
  ctx.events.on('item.moved', ({ player, from, item, qty }) => {
    if (from.kind !== 'corpse' || !isBody(from.entity)) return;
    ctx.events.emit('item.gained', { player, item, qty, how: 'loot' });
    const e = ctx.entities.get(from.entity)!;
    if (e.containers.every((c) => c.slots.every((s) => !s))) ctx.data<Body>(e, () => ({ until: 0 })).emptied = now() + 8000;
  });
  ctx.zones.onUnload((zone) => {
    for (const e of ctx.zones.entities(zone)) {
      const b = brains.get(e.id);
      if (!b) continue;
      brains.delete(e.id);
      groups.get(b.group)?.delete(e.id);
    }
  });

  return {
    creature, brains, bosses, onDeath, air, spawn, band, freeNear, noise, tick, census, mates, people, mood, act, step, travel, wander, sweep, clear, alive, stagger, away, safe,
    nobodys, unseen,
    report(): void {
      for (const [zone, counts] of killed) ctx.service('director').cast('report', { zone, counts });
      killed.clear();
    },
  };
}
type Body = { until: number; emptied?: number };
