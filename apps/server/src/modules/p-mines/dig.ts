import { content } from '@bml/content';
import { gatherSeconds } from '@bml/content/e-content/balance';
import { COAL_GAS, stratumAt } from '@bml/content/p-mines/rocks';
import { type ClientMessages, type Effects, MIN_LEVEL, distance, reaches, tileKey, wrapX, zoneIdAt } from '@bml/shared';
import { ROOF_REACH, type Sign, UNEASY, propReaches, roofStrain, signAt, spans } from '@bml/shared/rules/p-mines/index';
import { PHASE, type Player, type ServerContext } from '../../core/api.ts';
import { type Store, oreOf } from './store.ts';
import { AROUND, type Carried, FLOORS, REACH, RING, type Tile, centre, defOf, groundAt, isOpen, mayDig, objectAt, occupied, offset, tileAt, toolOf, wear } from './tools.ts';

type Way = ClientMessages['dig.start']['way'];
type Job = { at: Tile; way: Way; startedAt: number; endsAt: number; /** Of the next blow */ blow: number };
type Fall = { at: Tile; since: number; sign: Sign | undefined; by?: number };
/** Without the right tool: stones, nails, patience. Nobody is ever walled in, and nobody mines that way. */
const BARE_HANDS = 5;
/** Tiles finished in one tick, by everybody: the others wait for the next one, and nobody sees a tenth of a second. */
const A_TICK = 4;
/** Between two swings of a pick, for those who look. */
const BLOW_MS = 900;
const XP = 2;
const FATIGUE = 0.35;
/** Tiles at which a roof is heard. */
const HEARD = 24;
const CRUSH = 35;
const SEAMS = new Set(content.objects.list.filter((o) => o.key.startsWith('seam-')).map((o) => o.id));
const FALLEN = content.grounds.need('fallen-rock').id;
const [SHAFT, FOOTHOLDS] = ['shaft', 'footholds'].map((k) => content.objects.need(k).id) as [number, number];
const RUBBLE = content.objects.need('fallen-roof').id;
const STONE = content.items.need('stone').id;
const LIMESTONE = content.items.need('limestone').id;

/** Digging, and what it does to the roof. */
export function digging(ctx: ServerContext, store: Store) {
  const jobs = new Map<number, Job>();
  const falls = new Map<number, Fall>();
  ctx.onReset(() => [jobs, falls].forEach((m) => m.clear()));
  ctx.gauge('mine_falls', () => falls.size);

  const tell = (p: number, job: Job | undefined, last?: Job): void => {
    const { at, startedAt, endsAt } = job ?? last ?? { at: { x: 0, y: 0, level: 0 }, startedAt: 0, endsAt: 0 };
    ctx.send(p, 'gather.state', { active: !!job, x: at.x, y: at.y, startedAt, endsAt });
  };
  const stop = (player: number): void => {
    const job = jobs.get(player);
    if (jobs.delete(player)) tell(player, undefined, job);
  };

  /** Why nobody digs there, or how. */
  const plan = (p: Player, at: Tile, way: Way): { refused: string } | { seconds: number; tool?: Carried } => {
    const here = tileAt(p.pos);
    const no = (refused: string) => ({ refused });
    const ground = groundAt(ctx, at);
    if (at.level !== here.level || !reaches(p.pos, centre(at), REACH)) return no('error.tooFar');
    // At arm's length and unknown: the rock of a neighbouring process, which has not shown it yet.
    if (!ground || !owns(at)) return no('error.acrossBorder');
    let rock = ground.rock;
    /** Asked before anything is said of a level he does not see: a refusal must not tell what somebody keeps there. */
    const veto = (): string | undefined => {
      const why = mayDig(ctx, p, way === 'up' ? { ...at, level: at.level + 1 } : at);
      return why && !isExit(p, here, at, way, ground.id === FALLEN) ? why : undefined;
    };
    if (way === 'side') {
      if (!rock || at.level >= 0) return no('mines.notRock');
      if (ctx.entities.structuresAt(at.x, at.y, at.level).length) return no('error.wayBlocked');
      // The face he works on: an open tile beside it, with nothing in between.
      if (!AROUND.some((d) => { const f = { ...offset(at, d), level: at.level }; return isOpen(ctx, f) && ctx.tiles.sight(p.pos, centre(f)) && ctx.canPerceive(p, centre(f)); })) return no('error.tooFar');
    } else {
      if (rock || !isOpen(ctx, at) || !ctx.canPerceive(p, centre(at)) || !ctx.tiles.sight(p.pos, centre(at))) return no('error.tooFar');
      const depth = way === 'down' ? at.level - 1 : at.level;
      if (depth < MIN_LEVEL) return no('mines.tooDeep');
      if (way === 'up' && at.level >= 0) return no('mines.noWayUp');
      if (occupied(ctx, at)) return no('error.wayBlocked');
      const why = veto();
      if (why) return no(why);
      if (unfit(way === 'down' ? at : { ...at, level: at.level + 1 })) return no('mines.noShaft');
      rock = content.grounds.need(stratumAt(Math.min(depth, -1)).rock).rock!;
    }
    const pick = toolOf(ctx, p, ground.id === FALLEN ? 'shovel' : 'pickaxe') ?? toolOf(ctx, p, 'pickaxe');
    const level = ctx.ask('skill', { player: p.id, skill: 'mining' }) ?? 0;
    const seam = way === 'side' && SEAMS.has(ctx.tiles.get(at.x, at.y, at.level)!.object);
    const needed = seam ? oreOf(store.at(at)?.ore ?? -1)?.tier ?? 1 : 1;
    if (seam && (pick?.def.tool!.kind !== 'pickaxe' ? 0 : (pick.def.tier ?? 1)) < needed) return no('mines.seamTier');
    const quick = pick && gatherSeconds({ seconds: rock!.seconds, tool: 'pickaxe', tier: rock!.tier }, pick.def.tier ?? 1, level);
    const seconds = quick ?? rock!.seconds * BARE_HANDS;
    const why = way === 'side' && veto();
    if (why) return no(why);
    return { seconds, ...(quick && pick && { tool: pick }) };
  };
  const owns = (at: Tile): boolean => [...ctx.zones.list()].some((z) => z.id === zoneIdAt(at.x, at.y));
  /** Ground no shaft opens in. The map shows it to everybody. */
  const unfit = (top: Tile): boolean => {
    const g = groundAt(ctx, top);
    return !!g && (!!g.water || (top.level === 0 && (!!g.solid || !!g.unbuildable)));
  };
  /** Something on the other side of a shaft stands in its way: also one that goes further, which the new one would close. */
  const barred = (at: Tile, way: 'down' | 'up'): boolean => {
    const other = { ...at, level: at.level + (way === 'down' ? -1 : 1) };
    const leads = way === 'down' ? 'up' : 'down';
    const object = objectAt(ctx, other);
    return ctx.entities.structuresAt(other.x, other.y, other.level).some((s) => defOf(s)?.solid || defOf(s)?.leads !== leads) || (!!object && !SEAMS.has(object.id) && object.leads !== leads);
  };
  /** Whoever is shut in digs his way out, on anybody's land: fallen rock, or a hole above his head. */
  const isExit = (p: Player, here: Tile, at: Tile, way: Way, fallen: boolean): boolean => {
    const above = way === 'up' && at.x === here.x && at.y === here.y;
    const pocket = fallen || above || way === 'side' ? shutIn(here) : undefined;
    if (!pocket || fallen || above) return !!pocket;
    // Under a base, nothing opens above him: he goes on through the full rock, and into no room of theirs. From his own side, it would be a way in.
    return !!mayDig(ctx, p, here) && pocket.every((t) => occupied(ctx, t) || unfit({ ...t, level: t.level + 1 }) || barred(t, 'up')) &&
      AROUND.every((d) => { const n = { ...offset(at, d), level: at.level }; return !isOpen(ctx, n) || pocket.some((t) => t.x === n.x && t.y === n.y); });
  };
  /** The tiles he can walk on, if none leads out. */
  const shutIn = (from: Tile): Tile[] | undefined => {
    const seen = new Set([`${from.x},${from.y}`]);
    const queue = [from];
    for (const t of queue) {
      if (objectAt(ctx, t)?.leads || ctx.entities.structuresAt(t.x, t.y, t.level).some((s) => defOf(s)?.leads || defOf(s)?.lift)) return undefined;
      if (queue.length > 400) return undefined;
      for (const d of AROUND) {
        const n = { ...offset(t, d), level: t.level };
        // Walls and closed doors somebody put around him shut him in as well as the rock does.
        if (seen.has(`${n.x},${n.y}`) || !isOpen(ctx, n) || ctx.entities.structuresAt(n.x, n.y, n.level).some((s) => defOf(s)?.solid && !s.comps.open)) continue;
        seen.add(`${n.x},${n.y}`);
        queue.push(n);
      }
    }
    return queue;
  };

  ctx.intent('dig.start', (p, { x, y, way }) => {
    const at = { x: wrapX(x), y, level: p.pos.level };
    const found = plan(p, at, way);
    stop(p.id);
    if ('refused' in found) return ctx.toast(p.id, 'warning', found.refused);
    const now = Math.round(ctx.clock.now());
    const job = { at, way, startedAt: now, endsAt: now + Math.round(found.seconds * 1000), blow: now + BLOW_MS };
    jobs.set(p.id, job);
    // What is there already must be known when the two levels meet.
    if (way !== 'side') ctx.zones.level(zoneIdAt(at.x, at.y), beyond(job)).catch((e: Error) => ctx.log('warn', 'a level did not wake', { error: e.message }));
    tell(p.id, job);
    swing(p, at);
  });
  const beyond = ({ at, way }: Job): number => at.level + (way === 'down' ? -1 : 1);
  ctx.intent('dig.stop', (p) => stop(p.id));
  for (const name of ['player.departed', 'player.left', 'player.died'] as const) ctx.events.on(name, ({ player }) => stop(player));

  const swing = (p: Player, at: Tile): void => {
    const c = centre(at);
    const dir = (Math.round((Math.atan2(c.y - p.pos.y, c.x - p.pos.x) / (2 * Math.PI)) * 256) + 256) % 256;
    ctx.entities.set(p, { act: { kind: 'swing', seq: ((p.comps.act?.seq ?? 0) + 1) % 256, dir } });
  };

  /** A change of the ground, and nothing else happened in between: the tile and its ore in the same tick. */
  const finish = (p: Player, { at, way }: Job): void => {
    const found = plan(p, at, way);
    if ('refused' in found) return ctx.toast(p.id, 'warning', found.refused);
    // Said at the end, after the work, and never what it is.
    if (way !== 'side' && barred(at, way)) return ctx.toast(p.id, 'warning', 'error.wayBlocked');
    const fallen = groundAt(ctx, at)?.id === FALLEN;
    const dug: Tile = way === 'down' ? { ...at, level: at.level - 1 } : at;
    const stratum = stratumAt(Math.min(way === 'up' && at.level < -1 ? at.level + 1 : dug.level, -1));
    const floor = content.grounds.need(stratum.floor).id;
    if (way === 'side') {
      if (!ctx.tiles.set({ ...at, ground: floor, object: 0 })) return ctx.toast(p.id, 'warning', 'error.acrossBorder');
    } else {
      const top = way === 'down' ? at : { ...at, level: at.level + 1 };
      const bottom = { ...top, level: top.level - 1 };
      // Notches all the way: the hole never closes behind the one who made it.
      if (!ctx.tiles.set({ ...bottom, ground: content.grounds.need(stratumAt(bottom.level).floor).id, object: FOOTHOLDS })) return ctx.toast(p.id, 'warning', 'error.acrossBorder');
      ctx.tiles.set({ ...top, ...(top.level < 0 && { ground: floor }), object: SHAFT });
      if (way === 'up') ctx.events.emit('tile.dug', { player: p.id, ground: stratum.rock, at: centre(top) });
    }
    const vein = store.at(dug);
    const gains: [number, number][] = [[stratum.rock === 'limestone-rock' ? LIMESTONE : STONE, 1]];
    if (vein && !fallen && way !== 'up' && found.tool && (found.tool.def.tier ?? 1) >= oreOf(vein.ore).tier) {
      const qty = Math.min(ctx.rng.int(1, 1 + Math.ceil(vein.richness / 2)), vein.remaining);
      gains.push([vein.ore, qty]);
      if (store.take(vein, qty)) ctx.events.emit('mine.exhausted', { ore: vein.ore, at: centre(dug) });
    }
    for (const [item, qty] of gains) {
      const left = ctx.inventory.give(p, { item, qty });
      if (left) ctx.inventory.drop(p.pos, [{ item, qty: left }]);
      ctx.events.emit('item.gained', { player: p.id, item: content.items.byId(item)!.key, qty, how: 'gather' });
    }
    if (found.tool) {
      wear(ctx, p, found.tool);
      ctx.events.emit('item.used', { player: p.id, item: found.tool.def.key });
    }
    ctx.effect(p.id, 'vitals', { fatigue: -FATIGUE });
    ctx.effect(p.id, 'xp', { skill: 'mining', amount: vein ? XP * 2 : XP });
    ctx.events.emit('tile.dug', { player: p.id, ground: fallen ? 'fallen-rock' : stratum.rock, at: centre(dug) });
    if (!fallen) open(dug, vein && oreOf(vein.ore).item === 'coal' ? COAL_GAS : stratum.gas, stratum.water);
    // A hole upwards also widens the gallery it comes out in.
    for (const t of way === 'up' && at.level < -1 ? [dug, { ...at, level: at.level + 1 }] : [dug]) {
      expose(t);
      test(t, p.id);
    }
  };
  /** What the rock was holding back. */
  const open = (at: Tile, gas: number, water: number): void => {
    if (ctx.rng.chance(gas)) store.spot(at, { gas: 100, at: ctx.clock.now() });
    else if (ctx.rng.chance(water)) {
      store.spot(at, { water: 0, at: ctx.clock.now() });
      ctx.sendNear(centre(at), HEARD, 'effect', { key: 'mine.spring', pos: centre(at), dir: 0, power: 128 });
    }
  };
  /** Ore shows in the walls of what is dug, and nowhere else. */
  const expose = (at: Tile): void => {
    for (const d of RING) {
      const t = { ...offset(at, d), level: at.level };
      const ground = groundAt(ctx, t);
      if (!ground?.solid || !ground.rock || ground.id === FALLEN || ctx.tiles.get(t.x, t.y, t.level)!.object) continue;
      const vein = store.at(t);
      if (vein) ctx.tiles.set({ ...t, object: content.objects.need(oreOf(vein.ore).seam).id });
    }
  };

  ctx.system(PHASE.world, (now) => {
    let left = A_TICK;
    for (const [id, job] of jobs) {
      const p = ctx.players.get(id);
      if (!p || p.frozen || !p.online || !reaches(p.pos, centre(job.at), REACH)) stop(id);
      else if (now >= job.endsAt && (job.way === 'side' || ctx.tiles.get(job.at.x, job.at.y, beyond(job))) && left-- > 0) {
        jobs.delete(id);
        finish(p, job);
        tell(id, undefined, job);
      } else if (now >= job.blow) {
        job.blow = now + BLOW_MS;
        swing(p, job.at);
      }
    }
  });

  // ---- Roof -------------------------------------------------------------------------------------------------------
  /** Tiles that hold no longer around a place, and the worst strain. What nature dug has found its balance: only the work of men falls. */
  const strained = (at: Tile, limit: number): { tiles: Tile[]; worst: number; where: Tile } => {
    const { span } = content.grounds.need(stratumAt(at.level).rock).rock!;
    const width = spans((x, y) => isOpen(ctx, { x: wrapX(x), y, level: at.level }), at.x, at.y, ROOF_REACH);
    const props = ctx.entities.near(centre(at), ROOF_REACH * 1.5 + 6, 'structure').flatMap((e) => (defOf(e)?.prop ? [{ ...tileAt(e.pos), span: defOf(e)!.prop!.span }] : []));
    const out = { tiles: [] as Tile[], worst: 0, where: at };
    // Beyond the border, the other process looks after its own.
    const mine = new Set([...ctx.zones.list()].map((z) => z.id));
    for (let y = at.y - ROOF_REACH; y <= at.y + ROOF_REACH; y++) for (let x = at.x - ROOF_REACH; x <= at.x + ROOF_REACH; x++) {
      const w = width(x, y);
      // A roof as wide as its rock bears needs no prop: most tiles stop here.
      if (w * 100 <= span * Math.min(limit, UNEASY)) continue;
      const t = { x: wrapX(x), y, level: at.level };
      if (!mine.has(zoneIdAt(t.x, t.y)) || !FLOORS.has(ctx.tiles.get(t.x, t.y, t.level)!.ground)) continue;
      const strain = roofStrain(w, span, Math.max(0, ...props.filter((prop) => propReaches(prop, t.x, t.y)).map((prop) => prop.span)));
      if (strain > out.worst) [out.worst, out.where] = [strain, t];
      if (strain > limit) out.tiles.push(t);
    }
    return out;
  };
  const warn = (at: Tile, sign: Sign): void => ctx.sendNear(centre(at), HEARD, 'mine.warning', { pos: centre(at), radius: 3, sign });
  const limitOf = (fall: Fall): number => (store.spots.get(tileKey(fall.at.x, fall.at.y, fall.at.level))?.roof ?? 100) > 100 ? 100 : UNEASY;
  /** Looks at the roof around a change. `shaken`: after a blast, what hardly held holds no more. `told`: by the other side of a border. */
  const test = (at: Tile, by?: number, shaken = false, told = false): void => {
    if (at.level >= 0 || !ctx.tiles.get(at.x, at.y, at.level)) return;
    const corners = [-ROOF_REACH, ROOF_REACH].flatMap((dx) => [-ROOF_REACH, ROOF_REACH].map((dy) => ({ x: wrapX(at.x + dx), y: at.y + dy, level: at.level })));
    if (!told && !corners.every(owns)) ctx.bus.send('all', 'mine.shaken', { at, shaken, ...(by !== undefined && { by }) });
    const { worst, where } = strained(at, 100);
    if (worst > (shaken ? UNEASY : 100)) {
      if ([...falls.values()].some((f) => f.at.level === where.level && distance(f.at, where) <= ROOF_REACH)) return;
      const fall: Fall = { at: where, since: ctx.clock.now(), sign: 'dust', ...(by !== undefined && { by }) };
      store.spot(where, { roof: worst });
      falls.set(tileKey(where.x, where.y, where.level), fall);
      warn(where, 'dust');
    } else if (worst >= UNEASY && !shaken) warn(where, 'dust');
  };
  // The change itself comes with the next frame of the neighbour, hence the wait.
  // shortcut: a neighbour with nobody near the border does not see our side, its roof waits for the next one who digs there.
  ctx.bus.on('mine.shaken', ({ at, by, shaken }) => void (owns(at) || setTimeout(() => test(at, by, shaken, true), 500)));
  /** False when nothing could come down. */
  const collapse = (fall: Fall, tiles: Tile[]): boolean => {
    const area = new Map(tiles.flatMap((t) => [t, ...RING.map((d) => ({ ...offset(t, d), level: t.level }))]).map((t) => [tileKey(wrapX(t.x), t.y, t.level), { ...t, x: wrapX(t.x) }]));
    const radius = Math.min(Math.ceil(Math.max(...tiles.map((t) => distance(t, fall.at)))) + 1, 12);
    const there = ctx.entities.near(centre(fall.at), radius + 2);
    const bodies = new Set(there.filter((e) => ['player', 'mob', 'animal', 'vehicle', 'npc'].includes(e.kind)).map((e) => tileKey(Math.floor(e.pos.x), Math.floor(e.pos.y), e.pos.level)));
    let fallen = false;
    for (const [key, t] of area) {
      const structures = ctx.entities.structuresAt(t.x, t.y, t.level);
      // A chest, a ladder, a body: the rock comes down around them and never on top.
      if (bodies.has(key) || structures.length || !isOpen(ctx, t) || objectAt(ctx, t)?.leads || !FLOORS.has(ctx.tiles.get(t.x, t.y, t.level)!.ground)) continue;
      if (ctx.tiles.set({ ...t, ground: FALLEN, object: RUBBLE })) fallen = true;
    }
    if (!fallen) return false;
    for (const e of there) {
      // Across a border, each side hurts its own.
      if (e.ghost || !area.has(tileKey(Math.floor(e.pos.x), Math.floor(e.pos.y), e.pos.level))) continue;
      // What holds goods is dented by nobody: a collapse never destroys a stored item.
      const hit: Effects['damage'] | undefined = ['player', 'mob', 'animal'].includes(e.kind) ? { amount: CRUSH, kind: 'crush' } : e.kind === 'structure' && !e.containers.length && !defOf(e)?.leads && !defOf(e)?.lift ? { amount: CRUSH * 2, kind: 'crush' } : undefined;
      if (hit) ctx.effect(e.id, 'damage', hit);
    }
    ctx.sendNear(centre(fall.at), HEARD, 'mine.collapse', { pos: centre(fall.at), radius });
    ctx.events.emit('roof.collapsed', { at: centre(fall.at), radius, ...(fall.by !== undefined && { player: fall.by }) });
    return true;
  };
  const LOOK_MS = 500;
  let looked = 0;
  ctx.system(PHASE.world + 1, (now) => {
    if (now - looked < LOOK_MS && now >= looked) return;
    looked = now;
    for (const [key, fall] of falls) {
      // The level sleeps, or has just been given back: it will creak again in front of somebody.
      if (!ctx.tiles.get(fall.at.x, fall.at.y, fall.at.level)) {
        fall.since = now;
        continue;
      }
      const sign = signAt(now - fall.since);
      const { tiles } = strained(fall.at, limitOf(fall));
      if (tiles.length && sign) {
        if (sign !== fall.sign) warn(fall.at, sign);
        fall.sign = sign;
        continue;
      }
      const fell = tiles.length > 0 && collapse(fall, tiles);
      falls.delete(key);
      store.spot(fall.at, { roof: 0 });
      if (fell) test(fall.at, fall.by);
    }
  });
  // A roof that was about to fall when its zone went to sleep starts its warnings again.
  ctx.zones.onLoad((zone) => {
    for (const s of store.spots.values()) if (s.zone === zone.id && s.roof) falls.set(s.key, { at: { x: s.x, y: s.y, level: s.level }, since: ctx.clock.now() - 1, sign: undefined });
  });
  ctx.zones.onUnload((zone) => { for (const k of falls.keys()) if (store.spots.get(k)?.zone === zone.id) falls.delete(k); });
  ctx.events.on('structure.removed', ({ structure, at }) => {
    if (content.structures.get(structure)?.prop) test(tileAt(at));
  });
  return { test, strained };
}

declare module '@bml/shared/registry' {
  interface ServerEvents {
    /** A vein has given its last ore. */
    'mine.exhausted': { ore: number; at: import('@bml/shared').Pos };
  }
  interface BusMessages {
    /** Somebody has changed what holds the roof near a border: whoever simulates the other side looks at his own. */
    'mine.shaken': { at: import('@bml/shared').Pos; by?: number; shaken: boolean };
  }
}
