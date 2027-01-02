import { content, stackSize } from '@bml/content';
import { type Pos, distance, wrapX } from '@bml/shared';
import { MAX_PUSH, PUSH_TILES } from '@bml/shared/rules/p-mines/index';
import { type Entity, PHASE, type Player, type ServerContext } from '../../core/api.ts';
import type { Machines } from './machines.ts';
import { AROUND, REACH, type Tile, centre, defOf, isOpen, mayUse, objectAt, offset, seen, tileAt } from './tools.ts';

/** `top`: on a landing, the winding gear it hangs from. `level`: where the cage is. */
type Lift = { top?: number; level?: number; to?: number; arrivesAt?: number };
/** A cart in motion. It follows the cart from one process to the next. */
type Cart = { dir: number; left: number };
const CAGE_TILES = 1.3;
/** East, west, south, north: index of `AROUND`. */
const dirOf = (turn: number): number => [0, 2, 1, 3][Math.round(turn / 64) % 4]!;
const back = (dir: number): number => dir ^ 1;
const SIGHT = 16;

/** Cages, hoists, rails, carts and sorters: what carries the ore back to the light. */
export function hauling(ctx: ServerContext, machines: Machines) {
  // ---- Lifts ------------------------------------------------------------------------------------------------------------
  const moving = new Set<number>();
  const liftOf = (e: Entity): Lift => ctx.data<Lift>(e, () => ({}));
  const topOf = (e: Entity): Entity | undefined => { const { top } = liftOf(e); return top === undefined ? e : ctx.entities.get(top); };
  const liftAt = (t: Tile): Entity | undefined => ctx.entities.structuresAt(t.x, t.y, t.level).find((e) => defOf(e)?.lift && !e.ghost);
  const landings = (top: Entity): Entity[] => {
    const t = tileAt(top.pos);
    const out = [top];
    for (let n = 1; n <= defOf(top)!.lift!.depth; n++) {
      const e = liftAt({ ...t, level: t.level - n });
      if (!e || liftOf(e).top !== top.id) break;
      out.push(e);
    }
    return out;
  };
  /** Hangs the cage one level lower for each open tile under the gear. */
  const lower = (top: Entity): void => {
    const def = defOf(top)!;
    const t = tileAt(top.pos);
    for (let level = t.level - landings(top).length; level >= t.level - def.lift!.depth; level--) {
      const at = { ...t, level };
      if (!isOpen(ctx, at) || objectAt(ctx, at) || ctx.entities.structuresAt(at.x, at.y, level).length) return;
      const e = ctx.entities.spawn({ kind: 'structure', def: def.id, pos: centre(at), comps: { ...(top.comps.hp && { hp: top.comps.hp }), ...(top.comps.build && { build: top.comps.build }), stage: 0 }, data: { top: top.id } });
      if (!e) return;
    }
  };
  const show = (top: Entity): void => {
    const { level = top.pos.level, to, arrivesAt = 0 } = liftOf(top);
    const all = landings(top);
    for (const [n, e] of all.entries()) {
      // 0: an empty shaft and a rope. Otherwise the cage is here, and goes both ways (1), down (2), up (3) or nowhere yet (4).
      const ways = n === 0 ? (all.length > 1 ? 2 : 4) : n < all.length - 1 ? 1 : 3;
      ctx.entities.set(e, { stage: e.pos.level === level && to === undefined ? ways : 0 });
      ctx.sendNear(e.pos, SIGHT, 'lift.state', { entity: e.id, level, ...(to !== undefined && { to }), arrivesAt });
    }
  };
  ctx.events.on('structure.built', ({ entity }) => {
    const e = ctx.entities.get(entity);
    if (!e || !defOf(e)?.lift || liftOf(e).top !== undefined) return;
    liftOf(e).level = e.pos.level;
    ctx.touch(e);
    lower(e);
    show(e);
  });
  ctx.events.on('tile.dug', ({ at }) => {
    // The gear may hang several levels up: its depth says how far to look.
    for (let level = at.level + 1; level <= Math.min(at.level + 5, 0); level++) {
      const e = liftAt({ ...tileAt(at), level });
      const top = e && topOf(e);
      if (top) return lower(top), show(top);
    }
  });
  // Built while the level under it slept: the cage is hung when somebody first goes there.
  ctx.zones.onLevel((zone, level) => {
    if (level >= 0) return;
    for (const e of ctx.zones.entities(zone)) if (defOf(e)?.lift && liftOf(e).top === undefined && e.pos.level > level && e.pos.level - level <= defOf(e)!.lift!.depth) {
      lower(e);
      show(e);
    }
  });
  ctx.events.on('structure.removed', ({ structure, at }) => {
    const depth = content.structures.get(structure)?.lift?.depth;
    if (!depth) return;
    for (let n = 1; n <= depth; n++) {
      const e = liftAt({ ...tileAt(at), level: at.level - n });
      const top = e && liftOf(e).top;
      if (e && top !== undefined && !ctx.entities.get(top)) ctx.entities.remove(e);
    }
  });
  ctx.guard('structure.remove', (_p, e) => (defOf(e)?.lift && !e.ghost && liftOf(e).top !== undefined ? 'mines.liftFromTop' : undefined));
  ctx.intent('lift.go', (p, { entity, level: asked }) => {
    const e = seen(ctx, p, entity);
    if (!e || !defOf(e)?.lift) return ctx.toast(p.id, 'warning', 'error.gone');
    if (!mayUse(ctx, p, e)) return;
    const top = topOf(e);
    if (!top) return ctx.toast(p.id, 'warning', 'error.gone');
    const lift = liftOf(top);
    const now = Math.round(ctx.clock.now());
    const here = lift.level ?? top.pos.level;
    const floors = landings(top).map((l) => l.pos.level);
    // "All the way down" is asked without knowing how far that is.
    const level = Math.min(Math.max(asked, Math.min(...floors)), Math.max(...floors));
    if (lift.to !== undefined) return ctx.toast(p.id, 'info', 'mines.liftBusy');
    if (level === here && level === p.pos.level) return ctx.toast(p.id, 'warning', 'mines.liftNowhere');
    if (!machines.powered(top)) return ctx.toast(p.id, 'warning', 'mines.noPower');
    Object.assign(lift, { to: level, arrivesAt: now + Math.abs(level - here) * defOf(top)!.lift!.seconds * 1000 });
    ctx.touch(top);
    moving.add(top.id);
    show(top);
  });
  ctx.zones.onLoad((zone) => { for (const e of ctx.zones.entities(zone)) if (defOf(e)?.lift && liftOf(e).to !== undefined) moving.add(e.id); });
  ctx.onReset(() => moving.clear());
  const arrive = async (top: Entity): Promise<void> => {
    const lift = liftOf(top);
    const [from, to] = [lift.level ?? top.pos.level, lift.to!];
    Object.assign(lift, { level: to });
    delete lift.to;
    delete lift.arrivesAt;
    ctx.touch(top);
    const at: Pos = { ...top.pos, level: from };
    // Whoever stands in the cage, and what was pushed in with him. A rider goes with his mount.
    const inside = ctx.entities.near(at, CAGE_TILES).filter((e) => !e.ghost && !e.frozen && (e.kind === 'player' || e.kind === 'vehicle' || e.kind === 'animal') && !e.comps.ride);
    for (const e of inside) if (!(await ctx.entities.changeLevel(e, to)) && e.kind === 'player') ctx.toast(e.id, 'warning', 'error.wayBlocked');
    if (!top.ghost) show(top);
  };

  // ---- Rails --------------------------------------------------------------------------------------------------------------
  const railAt = (t: Tile): Entity | undefined => ctx.entities.structuresAt(t.x, t.y, t.level).find((e) => defOf(e)?.rail);
  const CART = content.vehicles.need('mine-cart');
  const cartOf = (e: Entity): Cart => ctx.data<Cart>(e, () => ({ dir: 0, left: 0 }));
  ctx.use('inv.useAt', 30, (p, { container, slot, x, y }) => {
    const c = ctx.inventory.container(container);
    const item = content.items.byId(c?.slots[slot]?.item ?? 0);
    if (!c || item?.places !== CART.key) return false;
    const at = { x: wrapX(x), y, level: p.pos.level };
    const rail = railAt(at);
    if (!rail) return ctx.toast(p.id, 'warning', 'mines.needsRail'), true;
    if (!mayUse(ctx, p, rail)) return true;
    if (ctx.entities.near(centre(at), 0.8, 'vehicle').length) return ctx.toast(p.id, 'warning', 'error.wayBlocked'), true;
    const cart = ctx.entities.spawn({ kind: 'vehicle', def: CART.id, pos: centre(at), comps: { hp: { now: CART.hp, max: CART.hp } }, containers: [{ kind: 'vehicle', slots: CART.slots }] });
    if (!cart) return ctx.toast(p.id, 'warning', 'error.acrossBorder'), true;
    ctx.inventory.takeSlot(c, slot, 1);
    ctx.events.emit('item.used', { player: p.id, item: item.key });
    return true;
  });
  const near = (p: Player, e: Entity | undefined): e is Entity => !!e && !e.ghost && !e.frozen && e.pos.level === p.pos.level && distance(e.pos, p.pos) <= REACH && ctx.canPerceive(p, e);
  ctx.intent('cart.push', (p, { entity, dir }) => {
    const e = ctx.entities.get(entity);
    if (!near(p, e) || e.def !== CART.id) return ctx.toast(p.id, 'warning', 'error.tooFar');
    const cart = cartOf(e);
    const way = dirOf(dir);
    // A push against it stops it; one more shoulder behind it takes it further.
    const left = cart.left > 0 && cart.dir === back(way) ? 0 : Math.min((cart.left > 0 ? cart.left : 0) + PUSH_TILES, MAX_PUSH);
    Object.assign(cart, { dir: way, left });
    ctx.touch(e);
    ctx.effect(p.id, 'vitals', { fatigue: -0.3 });
    ctx.entities.set(p, { act: { kind: 'use', seq: ((p.comps.act?.seq ?? 0) + 1) % 256, dir } });
  });
  ctx.intent('rail.switch', (p, { entity, dir }) => {
    const e = seen(ctx, p, entity);
    if (!e || defOf(e)?.key !== 'rail-switch') return ctx.toast(p.id, 'warning', 'error.gone');
    if (mayUse(ctx, p, e)) ctx.entities.set(e, { stage: dirOf(dir) });
  });
  const next = (at: Tile, dir: number): Tile => { const n = offset(at, AROUND[dir]!); return { x: wrapX(n.x), y: n.y, level: at.level }; };
  const goes = (t: Tile): boolean => !!railAt(t) && isOpen(ctx, t) && !ctx.entities.structuresAt(t.x, t.y, t.level).some((e) => defOf(e)?.solid && !e.comps.open);
  /** Where it goes from this tile: what the switch says, straight on, or round the only bend. */
  const steer = (at: Tile, dir: number): number | undefined => {
    const rail = railAt(at);
    const told = rail && defOf(rail)!.key === 'rail-switch' ? rail.comps.stage : undefined;
    if (told !== undefined && told !== back(dir) && goes(next(at, told))) return told;
    if (goes(next(at, dir))) return dir;
    const bends = [0, 1, 2, 3].filter((d) => d !== dir && d !== back(dir) && goes(next(at, d)));
    return bends.length === 1 ? bends[0] : undefined;
  };
  const roll = (e: Entity, dt: number): void => {
    const cart = cartOf(e);
    let step = Math.min((CART.speed * dt) / 1000, cart.left, 1);
    cart.left -= step;
    while (step > 0.001) {
      const t = tileAt(e.pos);
      const c = centre(t);
      const [dx, dy] = AROUND[cart.dir]!;
      // Distance left before the middle of the tile; negative once it is past.
      const toMiddle = dx ? (c.x - e.pos.x) * dx : (c.y - e.pos.y) * dy;
      if (toMiddle > 0.001) {
        const s = Math.min(step, toMiddle);
        ctx.entities.move(e, { x: wrapX(e.pos.x + dx * s), y: e.pos.y + dy * s });
        step -= s;
        continue;
      }
      if (toMiddle > -0.01) {
        if (sort(e, t)) return halt(e, cart);
        const way = steer(t, cart.dir);
        const ahead = way === undefined ? undefined : centre(next(t, way));
        if (way === undefined || ctx.entities.near(ahead!, 0.7, 'vehicle').some((v) => v.id !== e.id)) return halt(e, cart);
        cart.dir = way;
      }
      const [nx, ny] = AROUND[cart.dir]!;
      if (!ctx.entities.move(e, { x: wrapX(e.pos.x + nx * step), y: e.pos.y + ny * step })) return halt(e, cart);
      step = 0;
    }
    if (cart.left <= 0) halt(e, cart);
  };
  const halt = (e: Entity, cart: Cart): void => {
    cart.left = 0;
    if (e.ghost) return;
    // Its push may end there as well as go through.
    sort(e, tileAt(e.pos));
    ctx.touch(e);
  };
  /** On a sorter that turns, empties the cart in the chests beside it: with their like first, then wherever there is room. True when something moved. */
  const sort = (cart: Entity, t: Tile): boolean => {
    const sorter = railAt(t);
    if (!sorter || defOf(sorter)!.key !== 'ore-sorter' || !machines.powered(sorter)) return false;
    const from = ctx.inventory.of(cart, 'vehicle');
    const owner = sorter.comps.build?.owner;
    const chests = AROUND.flatMap((d) => ctx.entities.structuresAt(wrapX(t.x + d[0]), t.y + d[1], t.level)).filter((e) => !e.ghost && !e.frozen && e.comps.build?.owner === owner).flatMap((e) => ctx.inventory.of(e, 'chest') ?? []);
    let moved = false;
    for (const [slot, stack] of from?.slots.entries() ?? []) {
      if (!stack) continue;
      const liking = chests.filter((c) => c.slots.some((s) => s?.item === stack.item));
      const empty = chests.filter((c) => !liking.includes(c) && c.slots.every((s) => !s));
      for (const to of [...liking, ...empty, ...chests]) {
        for (let n = 0; n < to.slots.length && from!.slots[slot]; n++) {
          const there = to.slots[n];
          const room = there ? (there.item === stack.item ? stackSize(stack.item) - there.qty : 0) : stackSize(stack.item);
          if (room > 0 && ctx.inventory.move(from!, slot, to, n, Math.min(room, from!.slots[slot]!.qty))) moved = true;
        }
      }
    }
    return moved;
  };
  ctx.system(PHASE.world + 3, (now, dt) => {
    for (const id of moving) {
      const top = ctx.entities.get(id);
      if (!top || top.ghost) moving.delete(id);
      else if (now >= (liftOf(top).arrivesAt ?? 0)) {
        moving.delete(id);
        void arrive(top).catch((e: Error) => ctx.log('warn', 'a cage did not arrive', { error: e.message }));
      }
    }
    for (const e of ctx.entities.owned('vehicle')) if (e.def === CART.id && !e.frozen && cartOf(e).left > 0) roll(e, dt);
  });
}
