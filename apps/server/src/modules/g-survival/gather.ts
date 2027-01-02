import { content, isWide } from '@bml/content';
import { GATHER_XP, gatherSeconds } from '@bml/content/e-content/balance';
import { FLAG, type ObjectDef, type Pos, distance, reaches, tileKey, tileOf, zoneIdAt } from '@bml/shared';
import { GAME_MINUTE_MS } from '@bml/shared/rules/g-survival/index';
import { type Entity, PHASE, type Player, type Zone } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { rollLoot } from '../a-world/index.ts';
import type { Skills } from './skills.ts';
import { type Survival, toolOf, wearTool } from './state.ts';

/** Real time between two gestures, and between two looks at what has grown again. */
const BLOW_MS = 850;
const GROW_MS = 5000;
const HARVEST_SECONDS = 2;
type ZoneData = { /** What is left in an object already started, by tile */ left: Record<string, number>; /** What will stand there again: when, and what must still be there */ grow: Record<string, { at: number; on: number }> };
type Work = Pos & { object: number; crop?: number; from: Pos; startedAt: number; endsAt: number; blow: number };

/** Takes things from the map: by hand or with the right tool, blow after blow, until nothing is left. */
export function gather(s: Survival, skills: Skills, harvest: (p: Player, crop: Entity) => void, ripe: (crop: Entity) => boolean) {
  const { ctx } = s;
  const works = new Map<number, Work>();
  const zoneData = (z: Zone): ZoneData => ctx.zones.data<ZoneData>(z, () => ({ left: {}, grow: {} }));
  const zoneOf = (x: number, y: number): Zone | undefined => {
    const id = zoneIdAt(x, y);
    for (const z of ctx.zones.list()) if (z.id === id) return z;
    return undefined;
  };

  function begin(p: Player, x: number, y: number): boolean {
    const at = { x: x + 0.5, y: y + 0.5, level: p.pos.level };
    const refuse = (key: string, params?: Parameters<Survival['warn']>[2]): false => (s.warn(p, key, params), false);
    if (p.comps.ride) return refuse('error.notRiding');
    if (!reaches(p.pos, at, REACH) || !ctx.canPerceive(p, at) || !ctx.tiles.sight(p.pos, at)) return refuse('error.tooFar');
    const tile = ctx.tiles.get(x, y, at.level);
    const def = content.objects.byId(tile?.object ?? 0);
    const crop = def ? undefined : ctx.entities.structuresAt(x, y, at.level).find((e) => s.defOf(e)?.crop);
    if (!s.here(x, y)) return refuse('error.acrossBorder');
    if (!def?.gather && !crop) return refuse('error.gone');
    if (crop && !ripe(crop)) return refuse('gather.notRipe');
    const veto = ctx.allowed('tile.change', p, at);
    if (veto) return refuse(veto);
    let seconds: number | undefined = HARVEST_SECONDS / (1 + skills.bonus(p, 'farming', 'speed'));
    let held: number | undefined;
    if (def?.gather) {
      const { tool, tier = 1, skill } = def.gather;
      const used = tool && toolOf(ctx, p, tool);
      held = used?.def.id;
      seconds = gatherSeconds(def.gather, used ? (used.def.tier ?? 1) : undefined, skills.level(p, skill));
      if (tool && seconds === undefined) return refuse(used ? 'gather.weakTool' : 'gather.needTool', { tool: { t: 'key', v: `tool.${tool}` }, tier });
    }
    // Everybody sees what he works at, and with what: the tool may come from the bag.
    if (held) ctx.entities.set(p, { held });
    const now = s.now();
    works.set(p.id, { ...at, object: def?.id ?? 0, ...(crop && { crop: crop.id }), from: p.pos, startedAt: now, endsAt: now + seconds! * 1000, blow: works.get(p.id)?.blow ?? 0 });
    ctx.send(p.id, 'gather.state', { active: true, x, y, startedAt: now, endsAt: now + seconds! * 1000 });
    return true;
  }
  function stop(p: Player): void {
    const w = works.get(p.id);
    if (!w || !works.delete(p.id)) return;
    ctx.entities.set(p, { held: ctx.inventory.held(p)?.stack.item ?? 0 });
    ctx.send(p.id, 'gather.state', { active: false, x: Math.floor(w.x), y: Math.floor(w.y), startedAt: 0, endsAt: 0 });
  }
  /** One piece of work is done. True to go on with the same thing. */
  function finish(p: Player, w: Work): boolean {
    const [x, y] = [Math.floor(w.x), Math.floor(w.y)];
    if (w.crop !== undefined) {
      const crop = ctx.entities.get(w.crop);
      if (crop && ripe(crop)) harvest(p, crop);
      return false;
    }
    const def = content.objects.byId(w.object)!;
    const { tool, loot, skill, hits } = def.gather!;
    const used = tool && toolOf(ctx, p, tool);
    if (tool && !used) return s.warn(p, 'gather.needTool', { tool: { t: 'key', v: `tool.${tool}` }, tier: 1 }), false;
    const zone = zoneOf(x, y)!;
    const data = zoneData(zone);
    const key = String(tileKey(x, y, w.level));
    const left = (data.left[key] ?? hits) - 1;
    if (left > 0) data.left[key] = left;
    else {
      delete data.left[key];
      empty(data, def, x, y, w.level);
    }
    ctx.touch(zone);
    const found = rollLoot(loot, 16, ctx.rng).filter((x2) => x2 !== undefined);
    const extra = skills.bonus(p, skill, 'extraYield');
    for (const stack of found) {
      if (ctx.rng.chance(extra)) stack.qty++;
      ctx.events.emit('item.gained', { player: p.id, item: content.items.byId(stack.item)!.key, qty: stack.qty, how: 'gather' });
    }
    // More at once than the bag takes: at his feet, and one stops.
    const full = found.reduce((n, stack) => {
      const rest = ctx.inventory.give(p, stack);
      if (rest) ctx.inventory.drop(p.pos, [{ ...stack, qty: rest }]);
      return n + rest;
    }, 0);
    ctx.events.emit('object.gathered', { player: p.id, object: def.key, at: { x: w.x, y: w.y, level: w.level } });
    skills.learn(p, skill, GATHER_XP);
    if (full) return s.warn(p, 'error.bagFull'), false;
    if (used && !ctx.rng.chance(-skills.bonus(p, skill, 'toolWear')) && wearTool(s, p, used, 1)) return false;
    return left > 0;
  }
  /** Exhausted: what it leaves, and the day it grows again. */
  function empty(data: ZoneData, def: ObjectDef, x: number, y: number, level: number): void {
    const { leaves, regrowMinutes } = def.gather!;
    const on = leaves ? content.objects.need(leaves).id : 0;
    ctx.tiles.set({ x, y, level, object: on });
    // Three tiles wide: its ends go with it, and come back with it.
    for (const side of isWide(def.id) ? [x - 1, x + 1] : []) ctx.tiles.set({ x: side, y, level, object: 0 });
    if (regrowMinutes) for (const tx of isWide(def.id) ? [x, x - 1, x + 1] : [x]) data.grow[String(tileKey(tx, y, level))] = { at: s.now() + regrowMinutes * GAME_MINUTE_MS, on: tx === x ? on : 0 };
  }
  /** Somebody builds there: what grew comes back once the place is free again, in its time. */
  function cleared({ x, y, level }: Pos): void {
    const def = content.objects.byId(ctx.tiles.get(x, y, level)?.object ?? 0);
    const zone = zoneOf(x, y);
    if (!def || !zone) return;
    const { grow } = zoneData(zone);
    const key = String(tileKey(x, y, level));
    grow[key] = { at: grow[key]?.at ?? s.now() + (def.gather?.regrowMinutes ?? 0) * GAME_MINUTE_MS, on: 0 };
    ctx.tiles.set({ x, y, level, object: 0 });
    ctx.touch(zone);
  }
  function regrow(zone: Zone): void {
    const data = zoneData(zone);
    for (const [key, { at, on }] of Object.entries(data.grow)) {
      if (at > s.now()) continue;
      const t = tileOf(Number(key));
      const now = ctx.tiles.get(t.x, t.y, t.level);
      // That level is not there yet.
      if (!now) continue;
      const middle = { x: t.x + 0.5, y: t.y + 0.5, level: t.level };
      // Somebody has built, or stands there: later.
      if (now.object === on && (ctx.entities.structuresAt(t.x, t.y, t.level).length || ctx.entities.near(middle, 1).some((e) => e.kind !== 'item'))) continue;
      if (now.object === on && !ctx.tiles.restore(t.x, t.y, t.level)) continue;
      delete data.grow[key];
      ctx.touch(zone);
    }
  }

  ctx.intent('gather.start', (p, { x, y }) => {
    const w = works.get(p.id);
    if (w && Math.floor(w.x) === x && Math.floor(w.y) === y) return;
    stop(p);
    begin(p, x, y);
  });
  ctx.intent('gather.stop', stop);
  let grown = 0;
  ctx.system(PHASE.survival + 1, () => {
    const [t, now] = [performance.now(), s.now()];
    for (const [id, w] of works) {
      const p = ctx.players.get(id);
      if (!p || !p.online || p.frozen || (p.comps.flags ?? 0) & FLAG.dead) {
        works.delete(id);
        continue;
      }
      // He walks away, or somebody else took it.
      if (distance(p.pos, w.from) > 0.6 || p.pos.level !== w.level || (ctx.tiles.get(Math.floor(w.x), Math.floor(w.y), w.level)?.object ?? 0) !== w.object) {
        stop(p);
        continue;
      }
      if (t >= w.blow) {
        w.blow = t + BLOW_MS;
        ctx.entities.set(p, { dir: Math.round((Math.atan2(w.y - p.pos.y, w.x - p.pos.x) / (2 * Math.PI)) * 256) & 255 });
        s.act(p, 'gather');
      }
      if (now < w.endsAt) continue;
      if (!finish(p, w) || !begin(p, Math.floor(w.x), Math.floor(w.y))) stop(p);
    }
    if (t < grown) return;
    grown = t + GROW_MS;
    for (const z of ctx.zones.list()) regrow(z);
  });
  ctx.zones.onLoad(regrow);
  const forget = ({ player }: { player: number }): void => void works.delete(player);
  ctx.events.on('player.left', forget);
  ctx.events.on('player.departed', forget);
  ctx.onReset(() => works.clear());

  // ---- Crates of the map: what is taken from there for the first time is a find ---------------------------------------
  ctx.events.on('item.moved', ({ player, from, to, item, qty }) => {
    for (const [holder, sign] of [[to, 1], [from, -1]] as const) {
      const e = holder && ctx.entities.get(holder.entity);
      if (!e || e.ghost || e.kind !== 'structure' || e.comps.build?.owner !== undefined) continue;
      const data = ctx.data<{ put?: Record<string, number> }>(e, () => ({}));
      const before = data.put?.[item] ?? 0;
      if (sign < 0 && qty > before) ctx.events.emit('item.gained', { player, item, qty: qty - before, how: 'loot' });
      data.put = { ...data.put, [item]: Math.max(before + sign * qty, 0) };
      ctx.touch(e);
    }
  });
  return { busy: (p: Player): boolean => works.has(p.id), stop, cleared };
}
