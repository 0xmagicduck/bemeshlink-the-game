import { content, stackSize } from '@bml/content';
import { INSTRUMENTS, type Instrument } from '@bml/content/p-mines/rocks';
import { type Pos, type ServerMessages, advancePower, distance, hash, tileKey } from '@bml/shared';
import { type Vein, VEIN_REACH, drillRun, prospect, veinTiles } from '@bml/shared/rules/p-mines/index';
import { type Entity, PHASE, type ServerContext } from '../../core/api.ts';
import type { Store } from './store.ts';
import { type Carried, type Tile, carried, defOf, mayUse, tileAt, wear } from './tools.ts';

/** `power`: what fed it when somebody was there, to know how long it turned once everybody had left. */
type Work = { at: number; wear: number; power?: { chargeWh: number; capacityWh: number; load: Parameters<typeof advancePower>[1]; at: number } };
const WORK_MS = 5000;
/** Beyond that, the zone was asleep: the battery is computed, not read. */
const ASLEEP_MS = 60_000;
/** Wear one kit puts back, in points. */
const KIT = 50;
const KITS: Record<string, number> = { 'repair-kit': 3, 'machine-kit': 5 };
const LISTEN_MS = 3000;
export type Machines = ReturnType<typeof working>;

/** What turns in a mine: drills, pumps, fans, and the instruments that say where to put them. */
export function working(ctx: ServerContext, store: Store) {
  const known = new Set<number>();
  ctx.onReset(() => known.clear());
  const note = (e: Entity | undefined): void => {
    const def = e && defOf(e);
    if (def && (def.drill || def.pump || def.vent)) known.add(e.id);
  };
  ctx.zones.onLoad((zone) => { for (const e of ctx.zones.entities(zone)) note(e); });
  ctx.events.on('structure.built', ({ entity }) => {
    const e = ctx.entities.get(entity);
    const def = e && defOf(e);
    if (def?.category === 'mine' && def.power && !e!.comps.power) ctx.entities.set(e!, { power: { on: true, supplied: true } });
    if (def?.drill) {
      if (!ctx.inventory.of(e!, 'chest')) ctx.inventory.resize(e!, 'chest', def.slots!);
      workOf(e!);
      ctx.touch(e!);
    }
    note(e);
  });
  ctx.events.on('structure.removed', ({ entity }) => void known.delete(entity));
  const all = function* (): Generator<Entity> {
    for (const id of known) {
      const e = ctx.entities.get(id);
      if (!e) known.delete(id);
      else if (!e.ghost && !e.frozen) yield e;
    }
  };

  // ---- Power ----------------------------------------------------------------------------------------------------------
  const asked = (e: Entity) => ctx.ask('power', { entity: e.id });
  /** Switched on and fed. Without lot G nobody answers for the power, and everything turns. */
  const powered = (e: Entity): boolean => {
    if (e.comps.power?.on === false) return false;
    const p = asked(e);
    return !p || advancePower(p, p.load, ctx.clock.now(), e.pos.x, e.pos.y).supplied;
  };
  // What was computed since the last ore is kept: a drill that waited for a week must not be paid for it.
  ctx.zones.onUnload((zone) => {
    for (const e of ctx.zones.entities(zone)) if (known.delete(e.id) && run(e, ctx.clock.now())) ctx.touch(e);
  });
  ctx.use('build.toggle', 30, (p, { entity, on }) => {
    const e = ctx.entities.get(entity);
    const def = e && defOf(e);
    if (def?.category !== 'mine' || !def.power) return false;
    if (!mayUse(ctx, p, e)) return true;
    run(e!, ctx.clock.now());
    ctx.touch(e!);
    ctx.entities.set(e!, { power: { supplied: true, ...e!.comps.power, on } });
    ctx.events.emit('structure.changed', { entity });
    tellDrill(e!);
    return true;
  });

  // ---- Drills ---------------------------------------------------------------------------------------------------------
  const workOf = (e: Entity): Work => ctx.data<Work>(e, () => ({ at: ctx.clock.now(), wear: 0 }));
  const veinOf = (e: Entity): Vein | undefined => {
    const at = tileAt(e.pos);
    const { radius } = defOf(e)!.drill!;
    return store.near(e.pos, radius + VEIN_REACH + 1).filter((v) => veinTiles(v).some((t) => distance(t, at) <= radius)).toSorted((a, b) => a.id - b.id)[0];
  };
  /** Brings a drill up to now, in one computation: ten seconds or ten days. */
  const run = (e: Entity, now: number): ServerMessages['mine.drill'] | undefined => {
    const drill = defOf(e)?.drill;
    const bin = drill && ctx.inventory.of(e, 'chest');
    if (!drill || !bin) return undefined;
    const work = workOf(e);
    const asleep = now - work.at > ASLEEP_MS && work.power;
    const on = e.comps.power?.on === false ? 0 : asleep ? advancePower(asleep, asleep.load, now, e.pos.x, e.pos.y).on : powered(e) ? 1 : 0;
    const vein = veinOf(e);
    const pile = vein ? stackSize(vein.ore) : 1;
    const room = vein ? bin.slots.reduce((n, s) => n + (!s ? pile : s.item === vein.ore ? pile - s.qty : 0), 0) : 1;
    const r = drillRun({ at: work.at, now, on, oreMs: drill.secondsPerOre * 1000, wear: work.wear, wearPerOre: drill.wearPerOre, room, remaining: vein?.remaining ?? 0 });
    if (vein) for (let left = r.ores; left > 0; left -= pile) ctx.inventory.add(bin, { item: vein.ore, qty: Math.min(left, pile) });
    if (vein && r.ores && store.take(vein, r.ores)) ctx.events.emit('mine.exhausted', { ore: vein.ore, at: e.pos });
    const p = asked(e);
    Object.assign(work, { at: r.at, wear: r.wear });
    if (p) work.power = { chargeWh: p.chargeWh, capacityWh: p.capacityWh, load: p.load, at: p.at };
    else if (!asleep) delete work.power;
    // Saved at each ore, and when the reason to stop changes: a drill that waits writes nothing.
    if (r.ores) ctx.touch(e);
    const stored = bin.slots.reduce((n, s) => n + (s?.qty ?? 0), 0);
    const state = e.comps.power?.on === false ? 'off' : r.stop ?? (on ? 'running' : 'noPower');
    const turning = state === 'running';
    if ((e.comps.stage ?? 0) !== +turning) ctx.entities.set(e, { stage: +turning });
    return { entity: e.id, state, ...(vein && { ore: vein.ore }), startedAt: Math.round(r.at), ...(turning && { nextAt: Math.round(r.at) + drill.secondsPerOre * 1000 }), stored, capacity: stored + room, wear: Math.round(r.wear) };
  };
  /** Its plate, for whoever stands near. */
  const tellDrill = (e: Entity): boolean => {
    const state = run(e, ctx.clock.now());
    if (state) ctx.sendNear(e.pos, 8, 'mine.drill', state);
    return !!state;
  };
  let worked = 0;
  ctx.system(PHASE.world + 2, (now) => {
    if (now >= worked && now - worked < WORK_MS) return;
    worked = now;
    for (const e of all()) {
      if (!tellDrill(e) && (e.comps.stage ?? 0) !== +powered(e)) ctx.entities.set(e, { stage: +powered(e) });
    }
  });
  ctx.use('inv.useOn', 30, (p, { container, slot, entity }) => {
    const e = ctx.entities.get(entity);
    const c = ctx.inventory.container(container);
    const kit = content.items.byId(c?.slots[slot]?.item ?? 0);
    const def = e && defOf(e);
    if (!def?.drill || !kit || !(kit.key in KITS)) return false;
    if (!mayUse(ctx, p, e)) return true;
    run(e!, ctx.clock.now());
    const work = workOf(e!);
    if (KITS[kit.key]! < (def.tier ?? 1)) ctx.toast(p.id, 'warning', 'mines.kitTooSmall');
    else if (work.wear < 1) ctx.toast(p.id, 'info', 'mines.asNew');
    else if (ctx.inventory.takeSlot(c!, slot, 1)) {
      work.wear = Math.max(work.wear - KIT, 0);
      ctx.touch(e!);
      ctx.events.emit('item.used', { player: p.id, item: kit.key });
      ctx.toast(p.id, 'success', 'mines.mended');
    }
    return true;
  });

  // ---- Instruments ------------------------------------------------------------------------------------------------------
  const listened = new Map<number, number>();
  for (const name of ['player.left', 'player.departed'] as const) ctx.events.on(name, ({ player }) => void listened.delete(player));
  ctx.intent('prospect', (p) => {
    const now = ctx.clock.now();
    if (now - (listened.get(p.id) ?? -Infinity) < LISTEN_MS) return;
    const order = Object.keys(INSTRUMENTS) as Instrument[];
    const held = ctx.inventory.held(p)?.stack;
    const charge = (c: Carried): number => c.stack.load ?? (c.def.battery?.capacityWh ?? 0) * 10;
    const usable = [...carried(ctx, p)].filter((c) => c.def.key in INSTRUMENTS && (!INSTRUMENTS[c.def.key as Instrument].drainWh || charge(c) >= INSTRUMENTS[c.def.key as Instrument].drainWh * 10));
    const c = usable.find((u) => u.stack === held) ?? usable.toSorted((a, b) => order.indexOf(a.def.key as Instrument) - order.indexOf(b.def.key as Instrument))[0];
    if (!c) return ctx.toast(p.id, 'warning', 'mines.noInstrument');
    listened.set(p.id, now);
    const { range, levels, spread, drainWh } = INSTRUMENTS[c.def.key as Instrument];
    if (drainWh) ctx.inventory.patch(c.container, c.slot, { load: charge(c) - drainWh * 10 });
    else if (c.def.tool) wear(ctx, p, c);
    ctx.entities.set(p, { act: { kind: drainWh ? 'use' : 'swing', seq: ((p.comps.act?.seq ?? 0) + 1) % 256, dir: p.comps.act?.dir ?? 64 } });
    const here: Pos = p.pos;
    const found: Vein[] = [];
    for (let level = here.level + levels; level >= here.level - levels; level--) if (level < 0 && level >= -15) found.push(...store.near({ ...here, level }, range));
    const readings = found
      .toSorted((a, b) => distance(a, here) + Math.abs(a.level - here.level) * 12 - distance(b, here) - Math.abs(b.level - here.level) * 12)
      // The nearest: more would be a map, and nobody could read it.
      .slice(0, 4)
      .map((v) => prospect({ ...v, x: v.x + 0.5, y: v.y + 0.5 }, here, spread, (hash(v.id % 0x7fffffff, Math.floor(here.x / 8), Math.floor(here.y / 8)) % 2001) / 1000 - 1));
    ctx.send(p.id, 'prospect.result', { at: Math.round(now), readings });
  });

  const running = (kind: 'vent' | 'pump'): Entity[] => [...all()].filter((e) => defOf(e)?.[kind] && powered(e));
  return {
    run,
    powered,
    fans: ({ level, ...at }: Tile): (Tile & { radius: number })[] => running('vent').filter((e) => e.pos.level === level && distance(e.pos, at) < 160).map((e) => ({ ...tileAt(e.pos), radius: defOf(e)!.vent!.radius })),
    pumped: (tiles: Set<number>): number => running('pump').reduce((sum, e) => (tiles.has(tileKey(Math.floor(e.pos.x), Math.floor(e.pos.y), e.pos.level)) ? sum + defOf(e)!.pump!.litresPerMinute : sum), 0),
  };
}
