import { content } from '@bml/content';
import { advancePower, autonomy, distance, reaches, supplyAt } from '@bml/shared';
import { MAX_WIRES, type Member, WIRE_TILES, joined, loadOf } from '@bml/shared/rules/g-survival/index';
import { type Entity, PHASE, type Player } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import type { Craft } from './craft.ts';
import type { Built, Survival } from './state.ts';

const HOUR = 3_600_000;
/** Real time between two looks at the machines, and between two words to the radio. */
const LOOK_MS = 1000;
const REPORT_MS = 60_000;
/** A turn of the crank lasts so long. */
const TURN_MS = 2500;
/** An open fire burns so many watts: a log lasts ten minutes, a shovel of coal fifty. */
const FIRE_W = 240;
const FIRE_MAX_MS = 4 * HOUR;
/** A bank is built with what its batteries held. */
const FIRST_CHARGE = 0.3;

export type Power = ReturnType<typeof power>;
/** What makes current, what keeps it, what drinks it, and the lines between them. Everything is counted from dates. */
export function power(s: Survival, craft: Craft) {
  const { ctx } = s;
  const radio = ctx.service('radio');
  /** What needs looking at: machines, batteries, fires. */
  const things = new Map<number, Entity>();
  const at = new Map<number, number>();
  let groups: number[][] | undefined;
  const electric = (e: Entity): boolean => !!s.defOf(e)?.power || !!s.defOf(e)?.workshop?.drawW;
  const isFire = (e: Entity): boolean => !!s.defOf(e)?.warmth && !electric(e);
  const on = (e: Entity): boolean => e.comps.power?.on ?? true;
  const draws = (e: Entity): number => {
    const def = s.defOf(e)!;
    return def.power?.drawW ?? (s.built(e)?.jobs?.length ? (def.workshop?.drawW ?? 0) : 0);
  };
  const linksOf = (id: number): number[] | undefined => {
    const e = things.get(id);
    return e && electric(e) ? (s.built(e)!.links ?? []) : undefined;
  };
  /** Installations, each named after its oldest member: it lasts as long as he does. */
  function all(): number[][] {
    if (groups) return groups;
    const known = new Set<number>();
    groups = [];
    for (const [id, e] of things) {
      if (known.has(id) || !electric(e)) continue;
      const members = joined(id, linksOf).toSorted((a, b) => a - b);
      for (const m of members) known.add(m);
      groups.push(members);
    }
    return groups;
  }
  const groupOf = (id: number): Entity[] => (all().find((g) => g.includes(id)) ?? []).map((m) => things.get(m)!);

  // ---- Fuel ------------------------------------------------------------------------------------------------------------
  const fuelIn = (e: Entity): { slot: number; wh: number; qty: number }[] => (ctx.inventory.of(e, 'chest')?.slots ?? []).flatMap((x, slot) => {
    const wh = content.items.byId(x?.item ?? 0)?.fuelWh;
    return wh ? [{ slot, wh, qty: x!.qty }] : [];
  });
  /** Takes from its own tank what it burnt up to now. */
  function burn(e: Entity, from: number, now: number): void {
    const { supplyW, source } = s.defOf(e)!.power ?? {};
    const data = s.built(e)!;
    if (source !== 'fuel' || !on(e)) return;
    while ((data.until ?? 0) <= now) {
      const next = fuelIn(e)[0];
      if (!next) return;
      ctx.inventory.takeSlot(ctx.inventory.of(e, 'chest')!, next.slot, 1);
      data.until = Math.max(data.until ?? 0, from) + (next.wh / supplyW!) * HOUR;
      ctx.touch(e);
    }
  }
  const member = (e: Entity, whole: boolean): Member => {
    const def = s.defOf(e)!;
    const data = s.built(e)!;
    const { supplyW, source, capacityWh } = def.power ?? {};
    const until = source === 'fuel' && whole && data.until !== undefined ? data.until + (fuelIn(e).reduce((wh, f) => wh + f.wh * f.qty, 0) / supplyW!) * HOUR : data.until;
    return { on: on(e), drawW: draws(e), ...(supplyW !== undefined && { supplyW }), ...(source && { source }), ...(capacityWh && { capacityWh }), ...(until !== undefined && { until }) };
  };
  const charge = (members: readonly Entity[]): number => members.reduce((wh, e) => wh + (s.built(e)!.chargeWh ?? 0), 0);
  function store(members: readonly Entity[], wh: number): void {
    const capacity = members.reduce((sum, e) => sum + (s.defOf(e)!.power?.capacityWh ?? 0), 0);
    for (const e of members) {
      const own = s.defOf(e)!.power?.capacityWh;
      if (own) s.built(e)!.chargeWh = (wh * own) / capacity;
    }
  }
  /** What an installation is worth at this moment, for the radio too. */
  function reading(members: readonly Entity[], whole = true) {
    const { capacityWh, ...load } = loadOf(members.map((e) => member(e, whole)));
    return { installation: members[0]!.id, chargeWh: charge(members), capacityWh, load, at: at.get(members[0]!.id) ?? s.now() };
  }
  /** Brings an installation to now: batteries, lamps, workshops. */
  function advance(members: Entity[], from?: number): void {
    const id = members[0]!.id;
    const now = s.now();
    const since = from ?? at.get(id) ?? now;
    for (const e of members) burn(e, since, now);
    const before = reading(members, false);
    const { x, y } = members[0]!.pos;
    const after = advancePower({ chargeWh: before.chargeWh, capacityWh: before.capacityWh, at: since }, before.load, now, x, y);
    at.set(id, now);
    store(members, after.chargeWh);
    const percent = after.capacityWh ? Math.round((after.chargeWh / after.capacityWh) * 100) : undefined;
    for (const e of members) {
      const producing = !draws(e) && (s.defOf(e)!.power?.supplyW ?? 0) > 0;
      const { source } = s.defOf(e)!.power ?? {};
      const supplied = producing && (source === 'fuel' || source === 'crank') ? (s.built(e)!.until ?? 0) > now : after.supplied;
      const shown = { on: on(e), supplied, ...(s.defOf(e)!.power?.capacityWh && percent !== undefined && { charge: percent }) };
      if (JSON.stringify(shown) !== JSON.stringify(e.comps.power)) ctx.entities.set(e, { power: shown });
      if (s.defOf(e)!.workshop) craft.advance(e, draws(e) ? Math.round((1 - after.on) * (now - since)) : 0);
      if (since !== now) ctx.touch(e);
    }
  }
  /** Tells the radio, which goes on alone while nobody is here, and takes off what the antennas drank. */
  async function report(members: Entity[]): Promise<void> {
    if (!members.some((e) => s.defOf(e)?.radio)) return;
    const id = members[0]!.id;
    try {
      const { spentWh } = await radio.call('node.power', reading(members));
      const still = groupOf(id);
      if (spentWh > 0 && still.length) store(still, Math.max(charge(still) - spentWh, 0));
    } catch (e) {
      ctx.log('warn', 'radio service unreachable', { error: (e as Error).message });
    }
  }
  /** Something was joined, cut, switched, filled. */
  function changed(...ids: number[]): void {
    const seen = new Set<number>();
    for (const id of ids) {
      const members = groupOf(id);
      if (!members.length || seen.has(members[0]!.id)) continue;
      seen.add(members[0]!.id);
      advance(members);
      void report(members);
    }
  }

  // ---- Lines -----------------------------------------------------------------------------------------------------------
  const join = (a: Entity, b: Entity, linked: boolean): void => {
    for (const [e, other] of [[a, b], [b, a]] as const) {
      const data = s.built(e)!;
      data.links = [...(data.links ?? []).filter((x) => x !== other.id), ...(linked ? [other.id] : [])];
      ctx.touch(e);
    }
    groups = undefined;
  };
  const room = (e: Entity): boolean => (s.built(e)?.links?.length ?? 0) < MAX_WIRES;
  /** Just built: it joins the nearest thing of the same owner which has current. */
  function plug(e: Entity): void {
    if (!electric(e)) return;
    const near = ctx.entities.near(e.pos, WIRE_TILES, 'structure').filter((o) => o.id !== e.id && things.has(o.id) && electric(o) && o.comps.build?.owner === e.comps.build?.owner && room(o));
    const best = near.toSorted((a, b) => distance(a.pos, e.pos) - distance(b.pos, e.pos))[0];
    if (best) join(e, best, true);
  }
  ctx.intent('power.link', (p, { from, to, on: linked }) => {
    const [a, b] = [ctx.entities.get(from), ctx.entities.get(to)];
    if (!a || !b || a === b) return s.warn(p, 'error.gone');
    if (a.ghost || b.ghost) return s.warn(p, 'error.acrossBorder');
    if (!things.has(a.id) || !things.has(b.id) || !electric(a) || !electric(b)) return s.warn(p, 'power.notElectric');
    if (!reaches(p.pos, a.pos, REACH) && !reaches(p.pos, b.pos, REACH)) return s.warn(p, 'error.tooFar');
    const veto = ctx.allowed('structure.use', p, a) ?? ctx.allowed('structure.use', p, b);
    if (veto) return s.warn(p, veto);
    if (linked && !reaches(a.pos, b.pos, WIRE_TILES)) return s.warn(p, 'power.tooLong', { n: WIRE_TILES });
    if (linked && !s.built(a)!.links?.includes(b.id) && (!room(a) || !room(b))) return s.warn(p, 'power.tooMany');
    advance(groupOf(a.id));
    advance(groupOf(b.id));
    join(a, b, linked);
    changed(a.id, b.id);
    for (const e of [a, b]) ctx.events.emit('structure.changed', { entity: e.id });
    info(p, a);
  });
  function info(p: Player, e: Entity): void {
    const members = groupOf(e.id);
    if (!members.length) return;
    const r = reading(members, false);
    const supplyW = supplyAt(r.load, s.now(), e.pos.x, e.pos.y);
    const left = r.capacityWh ? autonomy(r.chargeWh, r.load.drawW, supplyW) : undefined;
    ctx.send(p.id, 'power.info', { entity: e.id, supplyW, drawW: r.load.drawW, chargeWh: r.chargeWh, capacityWh: r.capacityWh, ...(left !== undefined && { autonomy: left }), links: (s.built(e)!.links ?? []).slice(0, 32) });
  }
  ctx.intent('power.info', (p, { entity }) => {
    const e = things.get(entity);
    if (e && electric(e) && reaches(p.pos, e.pos, REACH + 1) && ctx.canPerceive(p, e) && !ctx.allowed('structure.use', p, e)) info(p, e);
  });
  const cranks = new Map<number, number>();
  ctx.intent('power.crank', (p, { entity, on: turning }) => {
    if (!turning) return void cranks.delete(p.id);
    const e = ctx.entities.get(entity);
    if (!e || !things.has(e.id) || s.defOf(e)?.power?.source !== 'crank') return s.warn(p, 'error.gone');
    if (!reaches(p.pos, e.pos, REACH) || !ctx.canPerceive(p, e)) return s.warn(p, 'error.tooFar');
    const veto = ctx.allowed('structure.use', p, e);
    if (veto) return s.warn(p, veto);
    cranks.set(p.id, e.id);
  });
  function turn(): void {
    for (const [player, id] of cranks) {
      const [p, e] = [ctx.players.get(player), things.get(id)];
      if (!p?.online || p.frozen || !e || !reaches(p.pos, e.pos, REACH) || s.mine(p).fatigue <= 0) {
        cranks.delete(player);
        continue;
      }
      const data = s.built(e)!;
      const idle = (data.until ?? 0) < s.now();
      data.until = s.now() + TURN_MS;
      s.act(p, 'use');
      if (idle) changed(e.id);
    }
  }

  // ---- Fires ------------------------------------------------------------------------------------------------------------
  function flame(e: Entity): void {
    const data = s.built(e)!;
    const lit = (data.until ?? 0) > s.now() || !!data.jobs?.length;
    if (e.comps.power?.supplied !== lit || !e.comps.power.on) ctx.entities.set(e, { power: { on: true, supplied: lit } });
    if (s.defOf(e)!.workshop) craft.advance(e);
  }
  /** Fuel on a fire or in a generator, a battery on a bank, a can in a tank. */
  ctx.use('inv.useOn', 50, (p, { container, slot, entity }) => {
    const box = ctx.inventory.container(container)!;
    const stack = box.slots[slot]!;
    const item = content.items.byId(stack.item)!;
    const e = ctx.entities.get(entity);
    if (!e || (e.kind !== 'structure' && e.kind !== 'vehicle')) return false;
    const def = s.defOf(e);
    const engine = s.vehicleOf(e)?.engine;
    const holdsWh = item.battery?.capacityWh ?? item.radio?.batteryWh;
    const bank = def?.power?.capacityWh;
    const electricCar = engine && s.vehicleOf(e)!.cost.some((c) => c.item === 'electric-motor');
    const fuels = item.fuelWh !== undefined && (isFireDef(def) || def?.power?.source === 'fuel' || (engine && !electricCar && item.fuelWh >= 1000));
    const charges = holdsWh !== undefined && (bank || electricCar);
    if (!fuels && !charges) return false;
    const refuse = (key: string): true => (s.warn(p, key), true);
    if (e.ghost) return refuse('error.acrossBorder');
    if (!s.built(e)) return false;
    if (!reaches(p.pos, e.pos, REACH) || !ctx.canPerceive(p, e)) return refuse('error.tooFar');
    const veto = e.kind === 'vehicle' ? ctx.allowed('ride.mount', p, e) : ctx.allowed('structure.use', p, e);
    if (veto) return refuse(veto);
    const data = s.built(e)!;
    if (engine && (fuels || charges)) {
      const load = charges ? (stack.load ?? holdsWh! * 10) / 10 : item.fuelWh!;
      const free = engine.tankWh - (data.tankWh ?? 0);
      if (free < 1 || load < 0.1) return refuse(free < 1 ? 'power.full' : 'power.flat');
      const poured = Math.min(load, free);
      if (charges) ctx.inventory.patch(box, slot, { load: Math.round((load - poured) * 10) });
      else ctx.inventory.takeSlot(box, slot, 1);
      data.tankWh = (data.tankWh ?? 0) + poured;
      gaugeOf(e);
    } else if (charges) {
      const members = groupOf(e.id);
      advance(members);
      const [has, free] = [(stack.load ?? holdsWh! * 10) / 10, holdsWh! - (stack.load ?? holdsWh! * 10) / 10];
      const stored = charge(members);
      const space = loadOf(members.map((m) => member(m, false))).capacityWh - stored;
      // An empty one is filled, a full one is poured in.
      const wh = free > 0.1 && stored > 0.1 ? -Math.min(free, stored) : Math.min(has, space);
      if (Math.abs(wh) < 0.1) return refuse(has < 0.1 ? 'power.flat' : 'power.full');
      ctx.inventory.patch(box, slot, { load: Math.round((has - wh) * 10) });
      store(members, stored + wh);
      changed(e.id);
      ctx.toast(p.id, 'success', wh < 0 ? 'power.charged' : 'power.poured', { item: { t: 'item', v: item.id } });
    } else if (def?.power?.source === 'fuel') {
      const tank = ctx.inventory.of(e, 'chest')!;
      const left = ctx.inventory.add(tank, { ...stack });
      if (left === stack.qty) return refuse('power.full');
      ctx.inventory.takeSlot(box, slot, stack.qty - left);
      changed(e.id);
    } else {
      const now = s.now();
      const from = Math.max(data.until ?? 0, now);
      if (from - now + (item.fuelWh! / FIRE_W) * HOUR > FIRE_MAX_MS) return refuse('power.full');
      ctx.inventory.takeSlot(box, slot, 1);
      data.until = from + (item.fuelWh! / FIRE_W) * HOUR;
      flame(e);
    }
    ctx.touch(e);
    s.act(p, 'use');
    ctx.events.emit('item.used', { player: p.id, item: item.key });
    return true;
  });
  const isFireDef = (def: ReturnType<Survival['defOf']>): boolean => !!def?.warmth && !def.power && !def.workshop?.drawW;

  // ---- Engines ----------------------------------------------------------------------------------------------------------
  const before = new Map<number, Entity['pos']>();
  function gaugeOf(e: Entity): void {
    const engine = s.vehicleOf(e)?.engine;
    if (!engine) return;
    const energy = Math.min(Math.ceil(((s.built(e)?.tankWh ?? 0) / engine.tankWh) * 100), 100);
    const carrier = e.comps.carrier ?? { riders: [], energy: 0 };
    if (carrier.energy !== energy) ctx.entities.set(e, { carrier: { ...carrier, energy } });
    ctx.entities.speed(e, 'fuel', energy ? 1 : 0.15);
  }
  function drive(): void {
    for (const e of ctx.entities.owned('vehicle')) {
      const engine = s.vehicleOf(e)?.engine;
      const data = engine && s.built(e);
      if (!engine || !data) continue;
      const from = before.get(e.id);
      before.set(e.id, e.pos);
      const tiles = from && from.level === e.pos.level ? distance(from, e.pos) : 0;
      if (tiles > 0 && tiles < 40) {
        data.tankWh = Math.max((data.tankWh ?? 0) - tiles * engine.whPerTile, 0);
        ctx.touch(e);
      }
      gaugeOf(e);
    }
  }

  let [look, due] = [0, 0];
  ctx.system(PHASE.survival + 2, () => {
    const t = performance.now();
    if (t < look) return;
    look = t + LOOK_MS;
    turn();
    drive();
    const late = t >= due;
    if (late) due = t + REPORT_MS;
    for (const g of all()) {
      const members = g.map((id) => things.get(id)!);
      advance(members);
      if (late) void report(members);
    }
    for (const e of things.values()) if (isFire(e)) flame(e);
    for (const e of craft.stations.values()) if (!things.has(e.id)) craft.advance(e);
  });
  ctx.answer('power', ({ entity }) => {
    const members = groupOf(entity);
    return members.length ? reading(members) : undefined;
  });
  ctx.onReset(() => {
    things.clear();
    at.clear();
    cranks.clear();
    before.clear();
    groups = undefined;
  });
  function add(e: Entity): void {
    if (!s.built(e) || !(electric(e) || isFire(e))) return;
    things.set(e.id, e);
    groups = undefined;
  }
  return {
    add, changed,
    /** He turns a crank: it tires like any work. */
    busy: (p: Player): boolean => cranks.has(p.id),
    /** A better one takes the place of another: same lines. */
    relink(e: Entity, links: readonly number[]): void {
      if (!electric(e)) return;
      for (const id of links) {
        const other = things.get(id);
        if (other && !s.built(e)!.links?.includes(id)) join(e, other, true);
      }
      changed(e.id);
    },
    /** Just built: what it holds to begin with. */
    first(e: Entity, data: Built): void {
      const def = s.defOf(e)!;
      if (def.power?.capacityWh) data.chargeWh = def.power.capacityWh * FIRST_CHARGE;
      if (isFire(e)) data.until = s.now() + HOUR / 2;
      add(e);
      plug(e);
      if (isFire(e)) flame(e);
      else if (electric(e)) changed(e.id);
    },
    /** The zone is back after a while: everything catches up at once. */
    catchUp(ids: ReadonlySet<number>, elapsed: number): void {
      for (const g of all()) if (g.some((id) => ids.has(id))) {
        const members = g.map((id) => things.get(id)!);
        advance(members, s.now() - elapsed);
        void report(members);
      }
      for (const id of ids) {
        const e = things.get(id) ?? craft.stations.get(id);
        if (!e || electric(e)) continue;
        if (isFire(e)) flame(e);
        else craft.advance(e);
      }
    },
    drop(id: number): void {
      const e = things.get(id);
      if (!e) return;
      const links = e.ghost ? [] : (s.built(e)?.links ?? []);
      things.delete(id);
      at.delete(id);
      groups = undefined;
      for (const other of links) {
        const o = things.get(other);
        if (!o) continue;
        const data = s.built(o)!;
        data.links = data.links?.filter((x) => x !== id);
        ctx.touch(o);
      }
      if (links.length) changed(...links.filter((x) => things.has(x)));
    },
    /** The zone goes to sleep: the radio keeps the last word. */
    forget(id: number): void {
      things.delete(id);
      at.delete(id);
      groups = undefined;
    },
  };
}
