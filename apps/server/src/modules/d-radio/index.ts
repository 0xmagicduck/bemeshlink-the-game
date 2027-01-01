import { content } from '@bml/content';
import { RADIO_PARTS } from '@bml/content/e-content/radio';
import { type ItemStack, type RadioBand, type RadioDef, type StructureDef, advancePower, distance, reaches, zoneIdAt } from '@bml/shared';
import { LORA_KHZ } from '@bml/shared/rules/d-radio/lora';
import { siteAt } from '@bml/shared/rules/d-radio/site';
import { strikes } from '@bml/shared/rules/d-radio/sky';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import type { Container, Entity, Player, ServerModule } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import type { Station } from './air.ts';
import { mayUse } from './rights.ts';
import { rig, slotOf } from './rig.ts';
import { type Act, FORWARDED, radioService } from './service.ts';

declare module '../../core/api.ts' {
  interface Guards {
    /** A text is about to be transmitted: limits and blocks of lot L. `to`: clear, channel, contact or room. */
    'radio.send': [player: Player, text: string, to: string];
    'radio.callsign': [player: Player, callsign: string];
  }
}
declare module '@bml/shared/registry' {
  interface Effects {
    /** Test mode: builds, gives or destroys a station, in the process of the player. */
    'radio.test': { what: string; args: string[] };
  }
}

/** How a set is adjusted. `charge` in Wh, integrated up to `at`: an item only keeps tenths. */
type Setting = { id: number; on: boolean; freq: number; txPower?: number; azimuth?: number; listening?: boolean; jamming?: boolean; relay?: boolean; /** Mast a carried set is plugged in */ plug?: number; charge?: number; at: number; /** Lightning is known up to then */ sky?: number; /** It fell here, and his owner does not know yet */ struck?: boolean };
type PlayerData = { sets: Record<string, Setting>; /** First end of the cable he is laying */ cable?: { id: number; pos: Entity['pos'] } };
type StructureData = { set?: Setting; parts: ItemStack[] };
type Use = { set: Setting; radio: RadioDef; entity?: Entity };

const CALLING: Partial<Record<RadioBand, number>> = { vhf: 145_000, lora: LORA_KHZ, hf: 7100 };
const MAN = 1.5;
const ARRESTER = 'surge-arrester';
/** Parts lightning goes through. */
const FRAGILE = new Set(['preamplifier', 'filter']);
/** Tiles between a set and the mast that carries its antenna. */
const MAST_REACH = 6;
/** Longest antenna a walker can hold. */
const CARRIED_METRES = 3;
/** A cell on the back of a set: what it gives in full sun. */
const SOLAR_W: Record<string, number> = { 'solar-companion': 0.5 };
/** Real time. */
const LOOK_MS = 1000;
const REPEAT_MS = 5000;
const ENERGY_MS = 60_000;
const PACE = { every: 1500, burst: 5 };

export const module: ServerModule = {
  setup(ctx) {
    radioService(ctx);
    const radio = ctx.service('radio');
    const now = (): number => ctx.clock.now();
    const mine = (p: Player): PlayerData => ctx.data<PlayerData>(p, () => ({ sets: {} }));
    const own = (e: Entity): StructureData => ctx.data<StructureData>(e, () => ({ parts: [] }));
    const defOf = (e: Entity): StructureDef | undefined => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined);
    const fresh = (r: RadioDef, on = true): Setting => ({ id: ctx.newId(), on, freq: Math.min(Math.max(CALLING[r.band] ?? r.freq[0] + 300, r.freq[0]), r.freq[1]), at: now() });

    // ---- Woods and ruins around, by zone ----------------------------------------------------------------------------
    const clutter = new Map<number, number>();
    ctx.zones.onLevel(({ id }, level, { biomes }) => {
      if (level === 0) clutter.set(id, biomes.reduce((sum, b) => sum + (content.biomes.byId(b)?.radioLoss ?? 0), 0) / biomes.length);
    });
    ctx.zones.onUnload(({ id }) => void clutter.delete(id));
    const clutterAt = (x: number, y: number): number => Math.round(clutter.get(zoneIdAt(x, y)) ?? 0);

    // ---- From an object to a node -----------------------------------------------------------------------------------
    const load = (r: RadioDef, s: Setting, solarW = 0): Station['power']['load'] => ({ drawW: s.on ? r.idleW + (s.jamming ? r.txW : 0) : 0, supplyW: 0, solarW, windW: 0 });
    const common = (s: Setting, r: RadioDef): Pick<Station, 'id' | 'radio' | 'callsign' | 'freq' | 'on' | 'txPower' | 'listening' | 'jamming' | 'azimuth' | 'ownPower'> => ({
      id: s.id, radio: r, callsign: '', freq: s.freq, on: s.on, txPower: Math.min(s.txPower ?? r.txPower, r.txPower), listening: s.listening ?? true, jamming: s.jamming ?? false, azimuth: s.azimuth ?? 0, ownPower: true,
    });
    const found = (p: Player, item: number): { container: Container; slot: number; stack: ItemStack } | undefined => {
      for (const container of p.containers) {
        const slot = container.slots.findIndex((x) => x?.item === item);
        if (slot >= 0) return { container, slot, stack: container.slots[slot]! };
      }
      return undefined;
    };
    /** Every kind of set in his pockets has its own tuning, which waits for him when he puts it down. */
    function carried(p: Player): { key: string; radio: RadioDef; set: Setting; item: ReturnType<typeof found> }[] {
      const { sets } = mine(p);
      for (const c of p.containers) for (const s of c.slots) {
        const def = s && content.items.byId(s.item);
        if (!def?.radio || sets[def.key]) continue;
        sets[def.key] = fresh(def.radio);
        ctx.touch(p);
      }
      return Object.entries(sets).flatMap(([key, set]) => {
        const def = content.items.get(key);
        return def?.radio ? [{ key, radio: def.radio, set, item: found(p, def.id) }] : [];
      });
    }
    function carriedStation(p: Player, { key, radio: r, set, item }: ReturnType<typeof carried>[number]): Station {
      const capacityWh = r.batteryWh ?? 0;
      if (item && (set.charge === undefined || Math.round(set.charge * 10) !== (item.stack.load ?? capacityWh * 10))) Object.assign(set, { charge: (item.stack.load ?? capacityWh * 10) / 10, at: now() });
      const plugged = set.plug === undefined ? undefined : ctx.entities.get(set.plug);
      const mast = plugged && reaches(p.pos, plugged.pos, REACH + 1) ? plugged : undefined;
      // A beam in the bag serves only once it is aimed.
      const antennas = p.containers.flatMap((c) => c.slots).flatMap((s) => content.items.byId(s?.item ?? -1)?.key ?? []).filter((k) => {
        const part = RADIO_PARTS[k];
        return part?.part === 'antenna' && part.metres <= CARRIED_METRES && (!part.beam || set.azimuth !== undefined);
      });
      const fitted = rig(r, MAN, { ...(mast && { mast: defOf(mast)!.mast, metres: 0 }), parts: [...antennas, ...(mast && !mast.ghost ? partKeys(mast) : [])] });
      return {
        ...common(set, r), on: set.on && item !== undefined, jamming: (set.jamming ?? false) && item !== undefined, ...fitted, radio: { ...r, ...(fitted.beam && { beam: fitted.beam }) }, relay: false, entity: p.id, owner: p.id, pos: p.pos, clutter: clutterAt(p.pos.x, p.pos.y),
        equipment: content.items.need(key).id, power: { installation: set.id, chargeWh: set.charge ?? capacityWh, capacityWh, load: load(r, set, SOLAR_W[key]), at: set.at },
      };
    }
    const partKeys = (e: Entity): string[] => own(e).parts.flatMap((s) => content.items.byId(s.item)?.key ?? []);
    /** What each station loses if it falls. */
    const fitted = new Map<number, ItemStack[]>();
    /** What was not led to the ground goes through what is delicate, and the station goes dark until somebody comes. */
    function strike(at: Entity[], set: Setting): void {
      const keyOf = (s: ItemStack): string => content.items.byId(s.item)?.key ?? '';
      const holder = at.find((e) => partKeys(e).includes(ARRESTER));
      const arrester = RADIO_PARTS[ARRESTER] as { absorbs: number };
      if (holder) own(holder).parts = own(holder).parts.filter((s) => keyOf(s) !== ARRESTER);
      if (!holder || !ctx.rng.chance(arrester.absorbs)) {
        for (const e of at) own(e).parts = own(e).parts.filter((s) => !FRAGILE.has(RADIO_PARTS[keyOf(s)]?.part ?? ''));
        Object.assign(set, { on: false, struck: true });
      }
      for (const e of at) {
        fitted.set(e.id, own(e).parts);
        ctx.touch(e);
      }
    }
    function station(e: Entity): Station | undefined {
      const def = defOf(e);
      if (!def?.radio) return undefined;
      const data = own(e);
      if (!data.set) {
        data.set = { ...fresh(def.radio), id: e.id };
        ctx.touch(e);
      }
      const { set } = data;
      fitted.set(e.id, data.parts);
      const { owner, access = 'owner' } = e.comps.build ?? {};
      const mast = ctx.entities.near(e.pos, MAST_REACH, 'structure').filter((m) => m.id !== e.id && defOf(m)?.mast && !defOf(m)!.radio && m.comps.build?.owner === owner).toSorted((a, b) => defOf(b)!.mast!.height - defOf(a)!.mast!.height)[0];
      const near = mast && !mast.ghost ? [e, mast] : [e];
      const measure = (): ReturnType<typeof rig> => rig(def.radio!, def.mast?.height ?? 2, { ...(mast && { mast: defOf(mast)!.mast!, metres: Math.round(distance(e.pos, mast.pos)) * 3 }), parts: near.flatMap(partKeys) });
      // Built with one of its own, it is safe for good.
      const grounded = [def, mast && defOf(mast)].some((d) => d?.cost.some((c) => c.item === ARRESTER));
      if (set.on && !grounded) for (let n = strikes(e.id, measure().height, e.pos, set.sky ?? now(), now()); n > 0; n--) strike(near, set);
      set.sky = now();
      const fit = measure();
      const { source, supplyW = 0, capacityWh = 0 } = def.power ?? {};
      // shortcut: a station without its own panel is fed for nothing, until lot G answers `power`.
      const alone = { installation: e.id, chargeWh: set.charge ?? capacityWh, capacityWh, load: capacityWh ? load(def.radio, set, source === 'solar' ? supplyW : 0) : { drawW: 0, supplyW: 0, solarW: 0, windW: 0 }, at: set.at };
      const power = ctx.ask('power', { entity: e.id });
      const clan = owner === undefined || access === 'owner' ? undefined : ctx.replica('member').get(owner)?.clan;
      return {
        ...common(set, def.radio), ...fit, access, arrester: grounded || near.flatMap(partKeys).includes(ARRESTER), radio: { ...def.radio, ...(fit.beam && { beam: fit.beam }) }, relay: def.radio.role === 'repeater' && (set.relay ?? true), entity: e.id, ...(owner !== undefined && { owner }), ...(clan !== undefined && { clan }),
        pos: e.pos, clutter: clutterAt(e.pos.x, e.pos.y), equipment: e.def, power: power ?? alone, ownPower: !power,
      };
    }
    function declare(e: Entity): void {
      if (e.ghost) return;
      const def = defOf(e);
      if (def?.mast && !def.radio) {
        fitted.set(e.id, own(e).parts);
        for (const other of ctx.entities.near(e.pos, MAST_REACH, 'structure')) if (defOf(other)?.radio) declare(other);
      }
      const spec = station(e);
      if (!spec) return;
      const height = Math.min(Math.round(spec.height), 255);
      if (e.comps.node?.height !== height) ctx.entities.set(e, { node: { id: e.id, role: spec.radio.role, height } });
      radio.cast('node.set', spec);
    }
    const declareId = ({ entity }: { entity: number }): void => {
      const e = ctx.entities.get(entity);
      if (e) declare(e);
    };
    ctx.events.on('structure.built', declareId);
    ctx.events.on('structure.changed', declareId);
    ctx.events.on('structure.removed', ({ entity, at }) => {
      const parts = fitted.get(entity);
      fitted.delete(entity);
      if (parts?.length) ctx.inventory.drop(at, parts);
      radio.cast('node.remove', { id: entity });
      for (const other of ctx.entities.near(at, MAST_REACH, 'structure')) if (other.id !== entity && defOf(other)?.radio) declare(other);
    });
    ctx.zones.onLoad((zone) => {
      for (const e of ctx.zones.entities(zone)) if (defOf(e)?.radio || defOf(e)?.mast) declare(e);
    });
    ctx.zones.onUnload((zone) => {
      for (const e of ctx.zones.entities(zone)) fitted.delete(e.id);
    });

    // ---- Who is at which set ----------------------------------------------------------------------------------------
    const rights = (p: Player, e: Entity): boolean => {
      const { owner, access = 'owner' } = e.comps.build ?? {};
      return mayUse(ctx, p.id, owner, access);
    };
    const within = (p: Player, e: Entity): boolean => !e.ghost && reaches(p.pos, e.pos, REACH) && ctx.canPerceive(p, e);
    const stations = (p: Player): Entity[] => ctx.entities.near(p.pos, REACH, 'structure').filter((e) => defOf(e)?.radio && within(p, e) && rights(p, e) && !ctx.allowed('structure.use', p, e));
    const told = new Map<number, { key: string; at: number }>();
    /** Tells the service what he can operate. */
    function attend(p: Player): void {
      const sets = carried(p).map((c) => carriedStation(p, c));
      // In the order of the catalogue: that is how the client tells two receivers apart.
      const at = [...carried(p).filter((c) => c.item).toSorted((a, b) => content.items.need(a.key).id - content.items.need(b.key).id).map((c) => c.set.id), ...stations(p).map((e) => e.id)];
      // Radio only knows his cell and the kind of place he is in: inside, walking tells nothing new.
      // In a gallery, a few steps are enough to lose somebody.
      const below = p.pos.level < 0 && [p.pos.x >> 3, p.pos.y >> 3];
      for (const e of stations(p)) {
        const { set } = own(e);
        if (!set?.struck) continue;
        delete set.struck;
        ctx.touch(e);
        ctx.toast(p.id, 'warning', 'radio.struck');
      }
      const key = JSON.stringify([at, zoneIdAt(p.pos.x, p.pos.y), siteAt(p.pos.x, p.pos.y), p.pos.level, below, sets.map((s) => [s.on, s.freq, s.gain, s.height, s.azimuth, s.txPower, s.listening, s.jamming])]);
      const before = told.get(p.id);
      if (before?.key === key && performance.now() - before.at < REPEAT_MS) return;
      told.set(p.id, { key, at: performance.now() });
      radio.cast('attend', { player: p.id, sets, at });
    }
    /** Nobody at the set: it must not count as an ear, nor acknowledge what nobody reads. */
    function away(player: number): void {
      told.delete(player);
      radio.cast('attend', { player, sets: [], at: [] });
    }
    ctx.events.on('player.left', ({ player }) => away(player));
    let [look, energy] = [0, 0];
    ctx.system(900, () => {
      const t = performance.now();
      if (t < look) return;
      look = t + LOOK_MS;
      const due = t >= energy;
      if (due) energy = t + ENERGY_MS;
      for (const p of ctx.players.list()) {
        if (p.online) attend(p);
        else if (told.has(p.id)) away(p.id);
        if (due && p.online) for (const c of carried(p)) if (c.item && c.radio.batteryWh) void drain(p, c);
      }
      for (const id of told.keys()) if (!ctx.players.get(id)) told.delete(id);
      for (const [id, { at }] of pace) if (t - at > 60_000) pace.delete(id);
      if (due) for (const e of ctx.entities.owned('structure')) if (defOf(e)?.radio) {
        const before = own(e).set?.on;
        const spec = station(e);
        if (before !== spec?.on) declare(e);
        void drainStation(e);
      }
    });
    ctx.events.on('player.connected', ({ player }) => {
      const p = ctx.players.get(player);
      // His client may have started afresh before anybody saw him leave: everything is told again.
      away(player);
      if (p) attend(p);
    });
    ctx.onReset(() => {
      for (const m of [told, fitted, clutter, pace]) m.clear();
    });

    // ---- Energy: what the clock took, and what transmissions drew ----------------------------------------------------
    async function spend(s: Setting, power: Station['power'], x: number, y: number): Promise<void> {
      const { chargeWh } = advancePower(power, power.load, now(), x, y);
      Object.assign(s, { charge: chargeWh, at: now() });
      const { spentWh } = await radio.call('node.power', { ...power, chargeWh, at: now() });
      s.charge = Math.max((s.charge ?? 0) - spentWh, 0);
    }
    const unreachable = (e: Error): void => ctx.log('warn', 'radio service unreachable', { error: e.message });
    async function drain(p: Player, c: ReturnType<typeof carried>[number]): Promise<void> {
      await spend(c.set, carriedStation(p, c).power, p.pos.x, p.pos.y).catch(unreachable);
      const item = found(p, content.items.need(c.key).id);
      if (!item || p.frozen || ctx.players.get(p.id) !== p) return;
      const tenths = Math.round(c.set.charge! * 10);
      if ((item.stack.load ?? c.radio.batteryWh! * 10) !== tenths) ctx.inventory.patch(item.container, item.slot, { load: tenths });
      ctx.touch(p);
    }
    async function drainStation(e: Entity): Promise<void> {
      const spec = station(e);
      const { set } = own(e);
      if (!spec?.ownPower || !spec.power.capacityWh || !set) return;
      await spend(set, spec.power, e.pos.x, e.pos.y).catch(unreachable);
      if (ctx.entities.get(e.id) === e && !e.ghost) ctx.touch(e);
    }

    // ---- Intents ----------------------------------------------------------------------------------------------------
    /** His own id stands for the set he has in hand: the one that transmits, if he has one. */
    function use(p: Player, node: number): Use | undefined {
      const sets = carried(p).filter((c) => c.item);
      const c = node === p.id ? (sets.find((s) => s.radio.canTransmit && s.radio.band === 'vhf') ?? sets.find((s) => s.radio.canTransmit) ?? sets.find((s) => s.radio.band === 'vhf') ?? sets[0]) : sets.find((s) => s.set.id === node);
      if (c) return c;
      const entity = stations(p).find((e) => e.id === node);
      return entity && { set: (own(entity).set ??= { ...fresh(defOf(entity)!.radio!), id: entity.id }), radio: defOf(entity)!.radio!, entity };
    }
    const pace = new Map<number, { left: number; at: number }>();
    /** Real time: it protects the server, not the game. */
    function tooFast(player: number): boolean {
      const t = performance.now();
      const before = pace.get(player) ?? { left: PACE.burst, at: t };
      const left = Math.min(before.left + (t - before.at) / PACE.every, PACE.burst);
      pace.set(player, { left: left < 1 ? left : left - 1, at: t });
      return left < 1;
    }
    const warn = (p: Player, key: string): void => ctx.toast(p.id, 'warning', key);
    function adjust(p: Player, node: number, change: (u: Use) => string | void): void {
      const u = use(p, node);
      if (!u) return warn(p, 'radio.notHere');
      const wrong = change(u);
      if (wrong) return warn(p, wrong);
      if (!u.entity) {
        ctx.touch(p);
        return attend(p);
      }
      ctx.touch(u.entity);
      declare(u.entity);
      attend(p);
    }
    ctx.intent('radio.power', (p, { node, on }) => adjust(p, node, ({ set }) => void Object.assign(set, { on, ...(!on && { jamming: false }) })));
    ctx.intent('radio.listen', (p, { node, on }) => adjust(p, node, ({ set }) => void (set.listening = on)));
    ctx.intent('radio.tune', (p, { node, band, freq }) => adjust(p, node, ({ set, radio: r }) => (r.band !== band || freq < r.freq[0] || freq > r.freq[1] ? 'radio.cannotTune' : void (set.freq = freq))));
    ctx.intent('radio.jam', (p, { node, on }) => adjust(p, node, ({ set, radio: r, entity }) => {
      const tags = entity ? undefined : content.items.list.find((i) => i.radio === r)?.tags;
      if (on && !tags?.includes('jammer')) return 'radio.noJammer';
      set.jamming = on;
    }));
    ctx.intent('radio.configure', (p, { node, callsign, txPower, azimuth, relay }) => {
      const clean = ctx.cleanText(callsign);
      const veto = ctx.allowed('radio.callsign', p, clean);
      if (veto) return warn(p, veto);
      const id = use(p, node)?.set.id;
      adjust(p, node, ({ set }) => void Object.assign(set, { txPower, relay, ...(azimuth !== undefined && { azimuth }) }));
      if (id !== undefined) radio.cast('act', { player: p.id, act: { name: 'callsign', data: { node: id, callsign: clean } } });
    });
    for (const name of FORWARDED) {
      ctx.intent(name, (p, data) => {
        if (name !== 'radio.map' && tooFast(p.id)) return warn(p, 'radio.tooFast');
        const act = { name, data: { ...data } } as Act;
        if ('node' in act.data) {
          const u = use(p, act.data.node);
          if (!u) return warn(p, name === 'radio.send' ? 'radio.noTransmitter' : 'radio.notHere');
          act.data.node = u.set.id;
        }
        if (act.name === 'radio.send') {
          act.data.text = ctx.cleanText(act.data.text).trim();
          if (!act.data.text) return;
          const veto = ctx.allowed('radio.send', p, act.data.text, act.data.to.t);
          if (veto) return warn(p, veto);
        }
        attend(p);
        radio.cast('act', { player: p.id, act });
      });
    }

    // ---- Parts, cables, batteries -----------------------------------------------------------------------------------
    ctx.use('inv.useOn', 40, (p, { container: id, slot, entity }) => {
      const container = ctx.inventory.container(id)!;
      const stack = container.slots[slot]!;
      const item = content.items.byId(stack.item)!;
      const target = ctx.entities.get(entity);
      const def = target && defOf(target);
      if ((!RADIO_PARTS[item.key] && !item.radio) || !target || !(def?.radio || def?.mast)) return false;
      const refuse = (key: string): true => (warn(p, key), true);
      if (!within(p, target)) return refuse('error.tooFar');
      if (!rights(p, target) || ctx.allowed('structure.use', p, target)) return refuse('radio.notYours');
      if (RADIO_PARTS[item.key]?.part === 'cable') return lay(p, target, item.id, item.key), true;
      if (item.radio) {
        const set = carried(p).find((c) => c.key === item.key)?.set;
        if (!def.mast || def.radio || !set) return refuse('radio.part.wrong');
        set.plug = set.plug === target.id ? undefined : target.id;
        ctx.touch(p);
        ctx.toast(p.id, 'success', set.plug ? 'radio.plugged' : 'radio.unplugged');
        attend(p);
        return true;
      }
      const kind = slotOf(item.key, def.radio);
      if (!kind) return refuse('radio.part.wrong');
      const taken = ctx.inventory.takeSlot(container, slot, 1)!;
      const data = own(target);
      const old = data.parts.find((s) => slotOf(content.items.byId(s.item)?.key ?? '') === kind);
      data.parts = [...data.parts.filter((s) => s !== old), taken];
      ctx.touch(target);
      const left = old && ctx.inventory.give(p, old);
      if (left) ctx.inventory.drop(p.pos, [{ ...old, qty: left }]);
      ctx.toast(p.id, 'success', 'radio.part.fitted', { item: { t: 'item', v: item.id } });
      ctx.events.emit('item.used', { player: p.id, item: item.key });
      declare(target);
      return true;
    });
    function lay(p: Player, target: Entity, item: number, key: string): void {
      if (!defOf(target)?.radio) return warn(p, 'radio.part.wrong');
      const data = mine(p);
      const from = data.cable;
      const start = (): void => {
        data.cable = { id: target.id, pos: target.pos };
        ctx.touch(p);
        ctx.toast(p.id, 'info', 'radio.cable.from');
      };
      if (!from || from.id === target.id) return start();
      const part = RADIO_PARTS[key]!;
      const metres = metresBetween(from.pos, target.pos) + Math.abs(from.pos.level - target.pos.level) * 3;
      const qty = Math.ceil(metres / (part.part === 'cable' ? part.metres : 1));
      if (!ctx.inventory.take(p, [{ item, qty }])) {
        ctx.toast(p.id, 'warning', 'radio.cable.short', { n: qty });
        return start();
      }
      delete data.cable;
      ctx.touch(p);
      // By mail, in the same save as the rolls: the service joins the two ends, or sends the rolls back.
      ctx.mail({ service: 'radio' }, 'radio.cable', { a: from.id, b: target.id, player: p.id, stacks: [{ item, qty }] });
      ctx.events.emit('item.used', { player: p.id, item: key });
    }
    ctx.use('inv.use', 40, (p, { container: id, slot }) => {
      const container = ctx.inventory.container(id)!;
      const stack = container.slots[slot]!;
      const item = content.items.byId(stack.item)!;
      if (!item.battery || !item.tags?.includes('battery')) return false;
      const room = ({ radio: r, set }: ReturnType<typeof carried>[number]): number => (r.batteryWh ?? 0) - (set.charge ?? 0);
      for (const c of carried(p)) if (c.item) carriedStation(p, c);
      const empty = carried(p).filter((c) => c.item && room(c) > 0.5).toSorted((a, b) => a.set.charge! / a.radio.batteryWh! - b.set.charge! / b.radio.batteryWh!)[0];
      if (!empty) return false;
      const holds = (stack.load ?? item.battery.capacityWh * 10) / 10;
      const poured = Math.min(holds, room(empty));
      if (poured < 0.1) return warn(p, 'radio.battery.flat'), true;
      // A salt pile only works once. The others can be charged again.
      if (item.key === 'voltaic-pile') ctx.inventory.takeSlot(container, slot, 1);
      else ctx.inventory.patch(container, slot, { load: Math.round((holds - poured) * 10) });
      const at = found(p, content.items.need(empty.key).id)!;
      const tenths = Math.round((empty.set.charge! + poured) * 10);
      ctx.inventory.patch(at.container, at.slot, { load: tenths });
      Object.assign(empty.set, { charge: tenths / 10, at: now() });
      ctx.touch(p);
      radio.cast('node.power', carriedStation(p, { ...empty, item: at }).power);
      ctx.events.emit('item.used', { player: p.id, item: item.key });
      ctx.toast(p.id, 'success', 'radio.battery.filled');
      return true;
    });

    // ---- From the service to the events of the game -------------------------------------------------------------------
    ctx.onEffect('radio.fact', ({ id: player }, fact) => {
      if ('received' in fact) ctx.events.emit('radio.received', { player, ...fact.received });
      else ctx.events.emit('radio.delivered', { player, ...fact.delivered });
    });
    ctx.onEffect('radio.contact', ({ id: player }, { first }) => ctx.events.emit('radio.contact', { player, first }));

    // ---- Tests: lot G builds for real ---------------------------------------------------------------------------------
    /** `radio.test strike <entity>` lets lightning fall on it.
     * `radio.test place <structure> [<dx> <dy>]`, `radio.test give <entity> <player>`, `radio.test destroy <entity>`, `radio.test charge <tenths of Wh>` */
    ctx.command('radio.test', { test: true }, (session, [what = '', ...args]) => {
      if (session.player !== undefined) ctx.effect(session.player, 'radio.test', { what, args });
    });
    ctx.onEffect('radio.test', (target, { what, args }) => {
      const p = ctx.players.get(target.id);
      if (!p || !ctx.config.testMode) return;
      if (what === 'place') {
        const def = content.structures.need(args[0]!);
        const pos = { x: Math.floor(p.pos.x) + Number(args[1] ?? 1) + 0.5, y: Math.floor(p.pos.y) + Number(args[2] ?? 0) + 0.5, level: p.pos.level };
        const e = ctx.entities.spawn({ kind: 'structure', def: def.id, pos, comps: { build: { rot: 0, tier: def.tier ?? 0, decay: 0, owner: p.id, access: 'owner' } } });
        if (e) ctx.events.emit('structure.built', { entity: e.id, structure: def.key, by: p.id });
      }
      const e = ctx.entities.get(Number(args[0]));
      if (what === 'give' && e) {
        ctx.entities.set(e, { build: { ...e.comps.build!, owner: Number(args[1]) } });
        ctx.events.emit('structure.changed', { entity: e.id });
      }
      if (what === 'strike' && e) {
        strike([e], own(e).set!);
        declare(e);
      }
      if (what === 'destroy' && e) {
        ctx.events.emit('structure.removed', { entity: e.id, structure: defOf(e)!.key, destroyed: true, at: e.pos });
        ctx.entities.remove(e);
      }
      if (what === 'charge') for (const c of carried(p)) if (c.item) ctx.inventory.patch(c.item.container, c.item.slot, { load: Number(args[0]) });
    });
  },
};
