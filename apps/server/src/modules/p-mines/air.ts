import { content } from '@bml/content';
import { LAMPS, SPRING } from '@bml/content/p-mines/rocks';
import { type Pos, type ServerMessages, distance, hash, tileKey, wrapX } from '@bml/shared';
import { AIR, EXPLOSIVE, FULL, GAS_TILES, VAST, WATER, airBelow, airLoss, gasLeft, oxygenAt, waterAt } from '@bml/shared/rules/p-mines/index';
import { PHASE, type Player, type ServerContext } from '../../core/api.ts';
import type { Machines } from './machines.ts';
import type { Spot, Store } from './store.ts';
import { AROUND, type Carried, FLOORS, type Tile, carried, centre, defOf, isOpen, objectAt, offset, tileAt } from './tools.ts';

type Reading = ServerMessages['mine.air'];
const SURFACE: Reading = { oxygen: 100, gas: 0, water: 0, ventilated: true };
/** Oxygen a fan pushes at its own place: it is worth its radius in steps more. */
const FAN = 95;
const LOOK_MS = 1000;
const TURNS = 10;
const WATER_MS = 5000;
const GAS_MS = 15_000;
/** Largest gallery counted for a flood: beyond that, the water has somewhere to go. */
const LAKE = 3000;
const VENTILATED = 70;
const BLAST = { damage: 45, tiles: 5 };
type Lake = { tiles: Set<number>; drains: boolean };

/** Litres a minute of a spring: it is where it is, and does not change its mind. */
export const flowOf = (s: Tile): number => SPRING[0] + (hash(s.x, s.y, s.level) % (SPRING[1] - SPRING[0]));

/** Air, gas and water of the galleries, and the lamps that burn there. */
export function breathing(ctx: ServerContext, store: Store, machines: Machines, shake: (at: Tile, by?: number, shaken?: boolean) => void) {
  const lakes = new Map<number, Lake>();
  const told = new Map<number, Reading>();
  const burnt = new Map<number, number>();
  const memo = new Map<number, number>();
  const stale = (): void => [lakes, memo].forEach((m) => m.clear());
  ctx.onReset(() => [lakes, told, burnt, memo].forEach((m) => m.clear()));
  ctx.events.on('tile.dug', ({ at }) => {
    memo.clear();
    const t = tileAt(at);
    for (const [spring, lake] of lakes) {
      const beside = AROUND.map((d) => ({ ...offset(t, d), level: t.level })).filter((n) => isOpen(ctx, n)).map((n) => lake.tiles.has(tileKey(wrapX(n.x), n.y, n.level)));
      // One more tile at the edge of the water. Two galleries that meet are counted again.
      if (beside.length && beside.every(Boolean) && !objectAt(ctx, t)?.leads) lake.tiles.add(tileKey(t.x, t.y, t.level));
      else if (beside.some(Boolean) || lake.tiles.has(tileKey(t.x, t.y, t.level))) lakes.delete(spring);
    }
  });
  for (const name of ['roof.collapsed', 'structure.built', 'structure.removed', 'structure.changed'] as const) ctx.events.on(name, stale);
  for (const name of ['player.left', 'player.departed'] as const) ctx.events.on(name, ({ player }) => [told, burnt].forEach((m) => m.delete(player)));
  ctx.events.on('player.connected', ({ player }) => void told.delete(player));

  // ---- Air ---------------------------------------------------------------------------------------------------------
  const isWayUp = (t: Tile): boolean => objectAt(ctx, t)?.leads === 'up' || ctx.entities.structuresAt(t.x, t.y, t.level).some((s) => defOf(s)?.leads === 'up' || (defOf(s)?.lift && ctx.entities.structuresAt(t.x, t.y, t.level + 1).some((u) => u.def === s.def)));
  const oxygen = (at: Tile): number => {
    if (at.level >= 0) return 100;
    const key = tileKey(at.x, at.y, at.level);
    const known = memo.get(key);
    if (known !== undefined) return known;
    const loss = airLoss(at.level);
    const fans = machines.fans(at);
    const fresh = (x: number, y: number): number | undefined => {
      const t = { x: wrapX(x), y, level: at.level };
      const fan = fans.find((f) => f.x === t.x && f.y === t.y);
      const up = { ...t, level: t.level + 1 };
      // The level above is asleep: nobody has just come from there, and what it usually has is enough.
      const way = isWayUp(t) ? airBelow(up.level === 0 || ctx.tiles.get(up.x, up.y, up.level) ? oxygen(up) : 100 + up.level * 12) : undefined;
      const nature = FLOORS.has(ctx.tiles.get(t.x, t.y, t.level)?.ground ?? 0) ? 0 : VAST;
      return Math.max(fan ? FAN + fan.radius * loss : 0, way ?? 0, nature);
    };
    const value = Math.min(oxygenAt((x, y) => isOpen(ctx, { x: wrapX(x), y, level: at.level }), fresh, at, loss), 100);
    memo.set(key, value);
    return value;
  };
  const gas = (pos: Pos, air: number): number => {
    let worst = 0;
    for (const s of store.spots.values()) {
      if (s.gas <= 0 || s.level !== pos.level) continue;
      const d = distance(centre(s), pos);
      if (d <= GAS_TILES && ctx.tiles.sight(centre(s), pos)) worst = Math.max(worst, gasLeft(s.gas, ctx.clock.now() - s.at, air > VENTILATED) * (1 - d / (GAS_TILES + 2)));
    }
    return Math.round(worst);
  };

  // ---- Water -------------------------------------------------------------------------------------------------------
  const springs = (): Spot[] => [...store.spots.values()].filter((s) => s.water !== undefined);
  const lakeOf = (s: Spot): Lake | undefined => {
    const known = lakes.get(s.key);
    if (known || !isOpen(ctx, s)) return known;
    // Two springs in one gallery: one body of water.
    for (const other of lakes.values()) if (other.tiles.has(s.key)) return lakes.set(s.key, other), other;
    const lake: Lake = { tiles: new Set([s.key]), drains: false };
    const queue: Tile[] = [s];
    for (const t of queue) {
      if (objectAt(ctx, t)?.leads === 'down' || lake.tiles.size > LAKE) {
        lake.drains = true;
        break;
      }
      for (const d of AROUND) {
        const n = { ...offset(t, d), level: t.level };
        n.x = wrapX(n.x);
        const key = tileKey(n.x, n.y, n.level);
        if (lake.tiles.has(key) || !isOpen(ctx, n)) continue;
        lake.tiles.add(key);
        queue.push(n);
      }
    }
    lakes.set(s.key, lake);
    return lake;
  };
  const levelOf = (s: Spot, now: number): number => {
    const lake = lakeOf(s);
    // Its level is asleep, or the spring is under a fall: nothing moves until somebody looks.
    if (!lake) return s.water!;
    return waterAt({ percent: s.water!, flow: flowOf(s), pumped: machines.pumped(lake.tiles), tiles: lake.tiles.size, drains: lake.drains }, now - s.at);
  };
  const water = (at: Tile): number => {
    const key = tileKey(at.x, at.y, at.level);
    return Math.min(Math.round(springs().reduce((sum, s) => (s.level === at.level && lakeOf(s)?.tiles.has(key) ? sum + levelOf(s, ctx.clock.now()) : sum), 0)), FULL);
  };

  const read = (pos: Pos): Reading => {
    if (pos.level >= 0) return SURFACE;
    const at = tileAt(pos);
    // Only an administrator stands inside the rock: there is no gallery to measure.
    if (!isOpen(ctx, at)) return SURFACE;
    const air = oxygen(at);
    const drowned = water(at);
    return { oxygen: Math.round(air * (1 - gas(pos, air) / 250)), gas: gas(pos, air), water: drowned, ventilated: air > VENTILATED };
  };
  ctx.answer('air', (pos) => {
    const { oxygen, gas, water } = read(pos);
    return { oxygen, gas, water };
  });

  // ---- Lamps ---------------------------------------------------------------------------------------------------------
  /** The lamp that burns: the one in his hand, or the best of his bags. */
  const lampOf = (p: Player): (Carried & { lamp: (typeof LAMPS)[string] }) | undefined => {
    let best: (Carried & { lamp: (typeof LAMPS)[string] }) | undefined;
    const held = ctx.inventory.held(p)?.stack;
    for (const c of carried(ctx, p)) {
      const lamp = LAMPS[c.def.key];
      if (!lamp || (c.stack.wear ?? 0) >= c.def.tool!.durability - 1) continue;
      if (c.stack === held) return { ...c, lamp };
      if (lamp.tiles > (best?.lamp.tiles ?? 0)) best = { ...c, lamp };
    }
    return best;
  };
  const burn = (p: Player, ms: number): void => {
    const c = lampOf(p);
    if (!c) return;
    const unit = (c.lamp.minutes * 60_000) / c.def.tool!.durability;
    const spent = (burnt.get(p.id) ?? 0) + ms;
    burnt.set(p.id, spent % unit);
    const units = Math.floor(spent / unit);
    if (!units) return;
    const full = c.def.tool!.durability - 1;
    const wear = Math.min((c.stack.wear ?? 0) + units, full);
    if (wear < full) return ctx.inventory.patch(c.container, c.slot, { wear });
    if (c.lamp.fuel && ctx.inventory.take(p, [{ item: content.items.need(c.lamp.fuel).id, qty: 1 }])) return ctx.inventory.patch(c.container, c.slot, { wear: 0 });
    if (c.lamp.fuel) ctx.inventory.patch(c.container, c.slot, { wear: full });
    else ctx.inventory.takeSlot(c.container, c.slot, 1);
    ctx.toast(p.id, 'warning', lampOf(p) ? 'mines.lampLast' : 'mines.lampOut', { item: { t: 'item', v: c.def.id } });
  };
  const blast = (s: Spot, by: Player): void => {
    store.spot(s, { gas: 0 });
    for (const e of ctx.entities.near(centre(s), BLAST.tiles)) if (['player', 'mob', 'animal'].includes(e.kind) && ctx.tiles.sight(centre(s), e.pos)) ctx.effect(e.id, 'damage', { amount: Math.round(BLAST.damage * (1 - distance(e.pos, centre(s)) / (BLAST.tiles + 2))), kind: 'explosion' });
    ctx.sendNear(centre(s), 32, 'effect', { key: 'mine.blast', pos: centre(s), dir: 0, power: 255 });
    shake(s, by.id, true);
  };

  // ---- What it does to people -----------------------------------------------------------------------------------------
  const feel = (p: Player, now: number): void => {
    if (p.pos.level >= 0) {
      if (told.delete(p.id)) {
        ctx.send(p.id, 'mine.air', SURFACE);
        ctx.entities.speed(p, 'mine', 1);
      }
      return;
    }
    const r = read(p.pos);
    const before = told.get(p.id);
    if (!before || before.ventilated !== r.ventilated || (['oxygen', 'gas', 'water'] as const).some((k) => Math.abs(before[k] - r[k]) >= 2)) {
      told.set(p.id, r);
      ctx.send(p.id, 'mine.air', r);
    }
    ctx.entities.speed(p, 'mine', (r.water >= WATER.swim ? 0.45 : r.water >= WATER.slow ? 0.7 : 1) * (r.oxygen < AIR.thin ? 0.85 : 1));
    burn(p, LOOK_MS);
    if (r.gas >= EXPLOSIVE && lampOf(p)?.lamp.naked) {
      const pocket = [...store.spots.values()].filter((s) => s.gas > 0 && s.level === p.pos.level).toSorted((a, b) => distance(a, p.pos) - distance(b, p.pos))[0];
      if (pocket) blast(pocket, p);
    }
    // Every three seconds: enough to worry, slow enough to walk out.
    if (Math.floor(now / LOOK_MS) % 3) return;
    if (r.oxygen < AIR.unbreathable) ctx.effect(p.id, 'damage', { amount: 1 + Math.floor((AIR.unbreathable - r.oxygen) / 6), kind: 'suffocation' });
    else if (r.oxygen < AIR.thin) ctx.effect(p.id, 'vitals', { fatigue: -0.5 });
    if (r.gas >= EXPLOSIVE) ctx.effect(p.id, 'damage', { amount: 2, kind: 'poison' });
    if (r.water >= WATER.swim) ctx.effect(p.id, 'vitals', { warmth: -2, fatigue: -1 });
  };
  let turn = 0;
  const last = { water: 0, gas: 0 };
  const due = (what: keyof typeof last, now: number, every: number): boolean => (now < last[what] || now - last[what] >= every) && ((last[what] = now), true);
  ctx.system(PHASE.survival, (now) => {
    // A tenth of them at each tick: each one once a second.
    turn = (turn + 1) % TURNS;
    for (const p of ctx.players.list()) if (p.id % TURNS === turn && !p.frozen) feel(p, now);
    if (due('water', now, WATER_MS)) for (const s of springs()) {
      const level = levelOf(s, now);
      if (!lakes.has(s.key)) continue;
      // Written down when it shows: a full gallery costs nothing.
      if (Math.abs(level - s.water!) >= 1) store.spot(s, { water: level, at: now });
    }
    if (due('gas', now, GAS_MS)) for (const s of store.spots.values()) if (s.gas > 0 && ctx.tiles.get(s.x, s.y, s.level)) store.spot(s, { gas: gasLeft(s.gas, now - s.at, oxygen(s) > VENTILATED), at: now });
  });
  // Going down by the notches of a shaft is work; a ladder makes it a step.
  ctx.events.on('level.changed', ({ player, level }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    const t = tileAt(p.pos);
    for (const at of [t, { ...t, level: level + 1 }, { ...t, level: level - 1 }]) if (objectAt(ctx, at)?.key === 'footholds' && !ctx.entities.structuresAt(at.x, at.y, at.level).some((s) => defOf(s)?.leads)) return ctx.effect(player, 'vitals', { fatigue: -3 });
  });
  ctx.gauge('mine_springs', () => springs().length);
  return { read };
}
