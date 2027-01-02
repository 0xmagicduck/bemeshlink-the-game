import { content } from '@bml/content';
import { RECIPE_XP, REPAIR_KITS, kitsToRepair } from '@bml/content/e-content/balance';
import { type Count, DAY_MS, type ItemStack, type Pos, type StructureDef, type VehicleDef, distance, footprint, reaches, type Vec, seasonAt, wrapX } from '@bml/shared';
import { BUILD_REACH, MAX_CLAIMS, MAX_UPKEEP_WEEKS, WEEK_MS, cropStage, decayPercent, mendCost, placement, salvage } from '@bml/shared/rules/g-survival/index';
import { type Entity, PHASE, type Player } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import { rollLoot } from '../a-world/index.ts';
import { type Craft, OUTPUT_SLOTS } from './craft.ts';
import type { Power } from './power.ts';
import type { Rights } from './rights.ts';
import type { Skills } from './skills.ts';
import { type Built, type Survival, charged, energyIn, runsOnBatteries } from './state.ts';

/** Real time. */
const SLOW_MS = 5000;
const PLACE_MS = 80;
/** Widest two claims can be, side by side. */
const NEIGHBOUR_TILES = 50;
/** What is left without walls or roofs of its own wears out too, more slowly. */
const ARM_MS = 8000;
const BREATHES = new Set(['player', 'mob', 'npc', 'animal', 'vehicle']);

export type Claims = { changed(claim: Entity): void; gone(id: number): void; count(player: number): Promise<number>; /** End of the upkeep of a claim that covers this place from a zone asleep, or simulated elsewhere */ afar(at: Vec): number | undefined };
/** `cleared`: what grew on a tile makes way for what is built. */
export function build(s: Survival, deps: { skills: Skills; rights: Rights; craft: Craft; power: Power; claims: Claims; cleared: (at: Pos) => void }) {
  const { ctx } = s;
  const { skills, rights, craft, power, claims, cleared } = deps;
  const slow = new Map<number, Entity>();
  const traps = new Map<number, Entity>();
  const pieceOf = (key: string) => content.items.list.find((i) => i.places === key || i.plants === key);
  const costOf = (def: { key: string; cost: Count[] }): Count[] => {
    const piece = pieceOf(def.key);
    return piece ? [{ item: piece.key, qty: 1 }] : def.cost;
  };

  // ---- Placing ----------------------------------------------------------------------------------------------------------
  /** Everything but the cost. */
  function refusal(p: Player, def: StructureDef, x: number, y: number, rot: number): string | undefined {
    const level = p.pos.level;
    const centre = { x: x + (rot % 2 ? def.size.h : def.size.w) / 2, y: y + (rot % 2 ? def.size.w : def.size.h) / 2, level };
    if (!reaches(p.pos, centre, BUILD_REACH)) return 'error.tooFar';
    const tiles = footprint(x, y, def.size, rot);
    if (!tiles.every((t) => s.here(t.x, t.y))) return 'error.acrossBorder';
    const house = ctx.ask('placing', { player: p.id, structure: def.id, at: { x, y, level }, rot });
    if (house) return house.why;
    if (!ctx.canPerceive(p, { x: x + 0.5, y: y + 0.5, level })) return 'error.tooFar';
    const why = placement(def, x, y, rot, {
      tile: (tx, ty) => {
        const t = ctx.tiles.get(wrapX(tx), ty, level);
        return t && { ground: content.grounds.byId(t.ground), object: content.objects.byId(t.object) };
      },
      structures: (tx, ty) => ctx.entities.structuresAt(wrapX(tx), ty, level).flatMap((e) => s.defOf(e) ?? []),
      occupied: (tx, ty) => ctx.entities.near({ x: tx + 0.5, y: ty + 0.5, level }, 1.2).some((e) => BREATHES.has(e.kind) && Math.abs(e.pos.x - tx - 0.5) < 0.8 && Math.abs(e.pos.y - ty - 0.5) < 0.8),
      level, season: seasonAt(s.now(), y),
    });
    if (why) return why.key;
    for (const t of tiles) {
      const veto = ctx.allowed('tile.change', p, { x: t.x + 0.5, y: t.y + 0.5, level });
      if (veto) return veto;
    }
    if (!def.claim) return undefined;
    if (!s.mine(p).warned) return 'claim.warnFirst';
    const close = ctx.entities.near(centre, NEIGHBOUR_TILES, 'structure').some((e) => {
      const other = s.defOf(e)?.claim;
      return other && distance(e.pos, centre) < other.radius + def.claim!.radius;
    });
    return close ? 'claim.tooClose' : undefined;
  }
  const waiting = new Set<number>();
  /** What building this teaches. */
  const lesson = (def: StructureDef | VehicleDef): [skill: string, xp: number] => (!('category' in def) ? ['crafting', 30] : def.crop ? ['farming', 2] : ['building', RECIPE_XP[(def.tier ?? 1) - 1]! / 2]);
  /** Doing the same wall twice teaches once: what was taken down is owed. */
  function practise(p: Player, def: StructureDef | VehicleDef): void {
    const [skill, xp] = lesson(def);
    const data = s.mine(p);
    const owed = Math.min(data.owed?.[skill] ?? 0, xp);
    if (owed) data.owed![skill]! -= owed;
    ctx.touch(p);
    skills.learn(p, skill, xp - owed);
  }
  function unlearn(p: Player, e: Entity, def: StructureDef | VehicleDef): void {
    // He who built it, if he is here: two friends would otherwise teach each other for ever.
    const who = ctx.players.get(e.comps.build?.owner ?? 0) ?? p;
    const [skill, xp] = lesson(def);
    const data = s.mine(who);
    data.owed = { ...data.owed, [skill]: (data.owed?.[skill] ?? 0) + xp };
    ctx.touch(who);
  }
  ctx.intent('build.place', async (p, { structure, x, y, rot }) => {
    const def = content.structures.byId(structure);
    const vehicle = content.vehicles.byId(structure);
    if (vehicle && !vehicle.rail) return roll(p, vehicle, x, y);
    // Lots N, I and R may refuse or finish theirs: they listen to `structure.built`.
    if (!def || !costOf(def).length) return s.warn(p, 'error.gone');
    if (!s.once(p, PLACE_MS)) return;
    let why = refusal(p, def, x, y, rot);
    if (why) return s.warn(p, why);
    if (def.claim) {
      if (waiting.has(p.id)) return;
      waiting.add(p.id);
      const n = await claims.count(p.id).finally(() => waiting.delete(p.id));
      // The question took a moment: everything is looked at again.
      if (p.frozen || ctx.players.get(p.id) !== p) return;
      why = n >= MAX_CLAIMS ? 'claim.tooMany' : refusal(p, def, x, y, rot);
      if (why) return s.warn(p, why);
    }
    place(p, def, { x, y, level: p.pos.level }, rot);
  });
  function place(p: Player, def: StructureDef, { x, y, level }: Pos, rot: number): Entity | undefined {
    const used = s.pay(p, costOf(def));
    if (!used) return undefined;
    for (const t of footprint(x, y, def.size, rot)) cleared({ ...t, level });
    const bank = def.power?.capacityWh;
    const e = spawn(p, def, { x: x + 0.5, y: y + 0.5, level }, rot % 4, { ...(bank && { chargeWh: Math.min(energyIn(s.stacks(costOf(def), used)), bank) }), ...(used.length && { parts: used }) });
    s.act(p, 'build');
    return e;
  }
  ctx.answer('structure.place', ({ player, structure, at, rot }) => {
    const [p, def] = [ctx.players.get(player), content.structures.byId(structure)];
    if (!p || !def || !costOf(def).length) return { why: 'error.gone' };
    if (s.missing(p, costOf(def))) return { why: 'home.no.planShort' };
    return { entity: place(p, def, at, rot)!.id };
  });
  const boxes = (def: StructureDef): { kind: 'station' | 'chest'; slots: number }[] => [...(def.workshop ? [{ kind: 'station' as const, slots: OUTPUT_SLOTS }] : []), ...(def.slots && def.category !== 'stall' && def.category !== 'treasury' ? [{ kind: 'chest' as const, slots: def.slots }] : [])];
  function spawn(p: Player, def: StructureDef, pos: Pos, rot: number, from?: Partial<Built>): Entity {
    const now = s.now();
    const solid = 1 + skills.bonus(p, 'building', 'durability');
    const max = Math.round(def.hp * solid);
    const data: Built = { ...from, at: from?.at ?? now, by: from?.by ?? p.name, ...(def.crop && { plantedAt: now }), ...(def.trap && { rearmAt: now + ARM_MS }) };
    if (def.claim) data.claim = from?.claim ?? { upkeepUntil: now + WEEK_MS, shared: [], label: '', defendedAt: now };
    // Lots I and N give theirs their containers.
    const e = ctx.entities.spawn({
      kind: 'structure', def: def.id, pos, data, containers: boxes(def),
      comps: { hp: { now: max, max }, build: { rot, tier: def.tier ?? 1, decay: 0, owner: p.id, access: 'clan' }, ...(def.opens && { open: false }), ...(def.trap && { open: false }), ...(def.crop && { stage: 0 }) },
    })!;
    keep(e);
    power.first(e);
    ctx.touch(e);
    practise(p, def);
    ctx.events.emit('structure.built', { entity: e.id, structure: def.key, by: p.id });
    if (def.claim) claims.changed(e);
    return e;
  }
  function roll(p: Player, def: VehicleDef, x: number, y: number): void {
    if (!s.once(p, PLACE_MS)) return;
    const why = refusal(p, { category: 'decor', size: { w: 1, h: 1 }, solid: true } as StructureDef, x, y, 0);
    if (why) return s.warn(p, why);
    const used = def.cost.length ? s.pay(p, costOf(def)) : undefined;
    if (!used) return;
    cleared({ x, y, level: p.pos.level });
    const tankWh = def.engine && runsOnBatteries(def) ? Math.min(energyIn(s.stacks(costOf(def), used)), def.engine.tankWh) : 0;
    ctx.entities.spawn({
      kind: 'vehicle', def: def.id, pos: { x: x + 0.5, y: y + 0.5, level: p.pos.level }, data: { at: s.now(), by: p.name, tankWh, ...(used.length && { parts: used }) } satisfies Built,
      ...(def.slots && { containers: [{ kind: 'vehicle' as const, slots: def.slots }] }),
      comps: { hp: { now: def.hp, max: def.hp }, carrier: { riders: [], energy: def.engine ? 0 : 100 }, build: { rot: 0, tier: 1, decay: 0, owner: p.id, access: 'clan' } },
    });
    practise(p, def);
    s.act(p, 'build');
  }
  /** Sowing: the seed is the cost of its crop. */
  ctx.use('inv.useAt', 51, (p, { container, slot, x, y }) => {
    const seed = content.items.byId(ctx.inventory.container(container)!.slots[slot]!.item)!;
    const key = seed.plants ?? seed.places;
    const def = key ? content.structures.get(key) : undefined;
    if (!def) return false;
    if (!s.once(p, PLACE_MS)) return true;
    const why = refusal(p, def, x, y, 0);
    if (why) s.warn(p, why);
    else if (place(p, def, { x, y, level: p.pos.level }, 0)) ctx.events.emit('item.used', { player: p.id, item: seed.key });
    return true;
  });

  // ---- What is kept an eye on ------------------------------------------------------------------------------------------
  function keep(e: Entity): void {
    const def = s.defOf(e);
    if (!def || !s.built(e)) return;
    craft.add(e);
    power.add(e);
    if (def.trap) traps.set(e.id, e);
    if (def.claim) rights.posts.set(e.id, e);
    if (def.crop || def.claim || def.decayDays) slow.set(e.id, e);
  }
  function drop(id: number): void {
    craft.drop(id);
    for (const map of [slow, traps, rights.posts]) map.delete(id);
  }
  ctx.zones.onLoad((zone, elapsed) => {
    const ids = new Set<number>();
    for (const e of ctx.zones.entities(zone)) if (e.kind === 'structure' && s.built(e)) {
      keep(e);
      ids.add(e.id);
    }
    // Nothing falls here: what protects it may still be on its way.
    for (const id of ids) if (slow.has(id)) age(slow.get(id)!, false);
    power.catchUp(ids, elapsed);
  });
  ctx.zones.onUnload((zone) => {
    const ids = new Set([...ctx.zones.entities(zone)].map((e) => e.id));
    power.sleep(ids);
    for (const id of ids) drop(id);
  });
  ctx.onReset(() => {
    slow.clear();
    traps.clear();
    waiting.clear();
    round = { list: [], done: 0, at: 0 };
  });

  // ---- Taking down -----------------------------------------------------------------------------------------------------
  /** Its content, what was being made, then the thing itself. */
  function fall(e: Entity, how: { by?: number | undefined; destroyed: boolean }, extra: ItemStack[] = []): void {
    const def = s.defOf(e);
    const inside = e.containers.flatMap((c) => c.slots.flatMap((stack, i) => (stack ? [ctx.inventory.takeSlot(c, i, stack.qty)!] : [])));
    const data = s.built(e);
    const all = [...inside, ...craft.back(data?.jobs ?? []), ...extra];
    if (data) data.jobs = [];
    const { pos } = e;
    drop(e.id);
    power.drop(e.id);
    ctx.entities.remove(e);
    if (all.length) ctx.inventory.drop(pos, all);
    if (!def) return;
    if (def.claim) claims.gone(e.id);
    ctx.events.emit('structure.removed', { entity: e.id, structure: def.key, destroyed: how.destroyed, at: pos, ...(how.by !== undefined && { by: how.by }) });
  }
  ctx.events.on('structure.destroyed', ({ entity, by }) => {
    const e = ctx.entities.get(entity);
    if (e && !e.ghost) fall(e, { by, destroyed: true });
  }, 'last');
  ctx.events.on('vehicle.destroyed', ({ entity }) => {
    const e = ctx.entities.get(entity);
    if (!e || e.ghost) return;
    for (const id of e.comps.carrier?.riders ?? []) {
      const rider = ctx.players.get(id);
      if (rider) ctx.riding.dismount(rider);
    }
    fall(e, { destroyed: true });
  }, 'last');
  /** Reached, and his to change. Says why not. */
  function mine(p: Player, id: number, what: 'build' | 'demolish' = 'build'): Entity | undefined {
    const e = s.seen(p, id);
    const why = !e || (e.kind !== 'structure' && e.kind !== 'vehicle') ? 'error.gone'
      : e.ghost ? 'error.acrossBorder'
      : !reaches(p.pos, e.pos, REACH + 1) ? 'error.tooFar'
      : (!s.built(e) && e.comps.build?.owner !== undefined) || !rights.mayChange(p.id, e, what) ? 'build.notYours' : undefined;
    if (why) return s.warn(p, why), undefined;
    return e;
  }
  /** What it gives back: in one piece if it was one, its batteries with the charge it held. */
  function remains(e: Entity, def: StructureDef | VehicleDef, wh = s.built(e)?.chargeWh ?? s.built(e)?.tankWh ?? 0): ItemStack[] {
    const list = s.stacks(pieceOf(def.key) ? costOf(def) : salvage(def.cost, health(e)), s.built(e)?.parts);
    return ('category' in def ? def.power?.capacityWh : def.engine && runsOnBatteries(def)) ? charged(list, wh) : list;
  }
  const health = (e: Entity): number => Math.min((e.comps.hp?.now ?? 1) / (e.comps.hp?.max || 1), 1 - (e.comps.build?.decay ?? 0) / 100);
  ctx.intent('build.remove', (p, { entity }) => {
    const e = mine(p, entity, 'demolish');
    if (!e) return;
    const carrier = e.comps.carrier;
    if (carrier && (carrier.riders.some(Boolean) || carrier.tows || carrier.towedBy)) return s.warn(p, 'build.inUse');
    if (e.containers.some((c) => c.slots.some(Boolean))) return s.warn(p, 'build.notEmpty');
    const veto = ctx.allowed('structure.remove', p, e);
    if (veto) return s.warn(p, veto);
    takeDown(p, e);
  });
  ctx.answer('structure.take', ({ player, entity }) => {
    const [p, e] = [ctx.players.get(player), ctx.entities.get(entity)];
    if (!p || !e || !s.built(e)) return { why: 'error.gone' };
    takeDown(p, e);
    return undefined;
  });
  function takeDown(p: Player, e: Entity): void {
    const def = s.defOf(e) ?? s.vehicleOf(e)!;
    // What was sown is lost: one digs up a field, not a seed.
    const sown = 'crop' in def && def.crop;
    // He paid nothing for what nobody owns.
    const paid = !sown && e.comps.build?.owner !== undefined;
    const gone = paid ? remains(e, def) : [];
    if (paid) unlearn(p, e, def);
    s.act(p, 'build');
    fall(e, { by: p.id, destroyed: false });
    s.hand(p, gone);
  }
  ctx.intent('build.repair', (p, { entity }) => {
    const e = mine(p, entity);
    if (!e || !s.once(p, PLACE_MS)) return;
    const def = s.defOf(e);
    const { hp, build: b } = e.comps;
    const data = s.built(e)!;
    if (def?.claim && health(e) >= 1) {
      // A claim is mended with a week of care.
      const until = Math.max(data.claim!.upkeepUntil, s.now());
      if (until + WEEK_MS > s.now() + MAX_UPKEEP_WEEKS * WEEK_MS) return s.warn(p, 'claim.paidAhead');
      if (!s.pay(p, def.claim.upkeep)) return;
      data.claim!.upkeepUntil = until + WEEK_MS;
      claims.changed(e);
      tellClaim(p, e);
    } else {
      if (health(e) >= 1) return s.warn(p, 'mend.nothing');
      if (!s.pay(p, mendCost((def ?? s.vehicleOf(e)!).cost, 1 - health(e)))) return;
      if (hp) ctx.entities.set(e, { hp: { ...hp, now: hp.max } });
      if (b) ctx.entities.set(e, { build: { ...b, decay: 0 } });
      delete data.since;
      data.kept = s.now();
    }
    ctx.touch(e);
    s.act(p, 'build');
  });
  /** A kit does for an engine what it does for a tool. */
  ctx.use('inv.useOn', 51, (p, { container, slot, entity }) => {
    const box = ctx.inventory.container(container)!;
    const kit = content.items.byId(box.slots[slot]!.item)!;
    if (!REPAIR_KITS[kit.key] || ctx.entities.get(entity)?.kind !== 'vehicle') return false;
    const e = mine(p, entity);
    const hp = e?.comps.hp;
    if (!e || !hp) return true;
    if (hp.now >= hp.max) return s.warn(p, 'mend.nothing'), true;
    const needed = Math.max(kitsToRepair(kit.key, { tier: REPAIR_KITS[kit.key]!.tier, value: hp.max / 10 }, 1 - hp.now / hp.max) ?? 1, 1);
    const used = Math.min(needed, box.slots[slot]!.qty);
    ctx.inventory.takeSlot(box, slot, used);
    ctx.entities.set(e, { hp: { ...hp, now: Math.min(Math.round(hp.now + ((hp.max - hp.now) * used) / needed), hp.max) } });
    s.act(p, 'build');
    ctx.events.emit('item.used', { player: p.id, item: kit.key });
    return true;
  });
  ctx.intent('build.upgrade', (p, { entity }) => {
    const e = mine(p, entity);
    if (!e || !s.once(p, PLACE_MS)) return;
    const def = s.defOf(e);
    const next = def?.upgrade ? content.structures.get(def.upgrade) : undefined;
    if (!def || !next) return s.warn(p, 'build.noBetter');
    if (def.claim && ctx.entities.near(e.pos, NEIGHBOUR_TILES, 'structure').some((o) => o !== e && s.defOf(o)?.claim && distance(o.pos, e.pos) < s.defOf(o)!.claim!.radius + next.claim!.radius)) return s.warn(p, 'claim.tooClose');
    const used = s.pay(p, next.cost);
    if (!used) return;
    const data = structuredClone(s.built(e)!);
    // The charge goes along, with that of the new batteries. What is too much stays in the old ones.
    const has = (data.chargeWh ?? 0) + energyIn(s.stacks(next.cost, used));
    const holds = next.power?.capacityWh;
    const old = remains(e, def, holds ? Math.max(has - holds, 0) : undefined);
    if (holds) data.chargeWh = Math.min(has, holds);
    data.parts = used;
    unlearn(p, e, def);
    const { build: b, label, open } = e.comps;
    const links = data.links ?? [];
    delete data.links;
    delete data.since;
    data.kept = s.now();
    const jobs = data.jobs ?? [];
    data.jobs = [];
    s.built(e)!.jobs = [];
    const { pos } = e;
    // What it holds changes walls, never place: the old one goes once it is empty.
    const goods = e.containers.flatMap((c) => c.slots.flatMap((stack, i) => (stack ? [{ kind: c.kind, stack: ctx.inventory.takeSlot(c, i, stack.qty)! }] : [])));
    fall(e, { by: p.id, destroyed: false });
    const made = spawn(p, next, pos, b?.rot ?? 0, { ...data, jobs });
    ctx.entities.set(made, { build: { ...made.comps.build!, owner: b!.owner, access: b!.access }, ...(label && { label }), ...(open && { open }) });
    for (const { kind, stack } of goods) {
      const box = ctx.inventory.of(made, kind);
      const left = box ? ctx.inventory.add(box, stack) : stack.qty;
      if (left) ctx.inventory.drop(pos, [{ ...stack, qty: left }]);
    }
    power.relink(made, links);
    // What the old one was made of is not lost.
    s.hand(p, old);
    moved.forEach((tell) => tell(entity, made));
    s.act(p, 'build');
    ctx.events.emit('structure.changed', { entity: made.id });
  });
  /** Who remembers a structure by its id: a better one has another. */
  const moved: ((from: number, to: Entity) => void)[] = [];

  // ---- Doors, lamps, traps ---------------------------------------------------------------------------------------------
  ctx.use('build.toggle', 50, (p, { entity, on }) => {
    const e = s.seen(p, entity);
    const def = e && s.defOf(e);
    if (!e || !def || !(def.opens || def.trap || def.power || def.workshop?.drawW) || def.category === 'mine') return false;
    const refuse = (key: string): true => (s.warn(p, key), true);
    if (e.ghost) return refuse('error.acrossBorder');
    if (!reaches(p.pos, e.pos, REACH) || (def.opens && !seesDoor(p, e))) return refuse('error.tooFar');
    const veto = ctx.allowed('structure.use', p, e);
    if (veto) return refuse(veto);
    if (def.opens) {
      if (!!e.comps.open === on) return true;
      const inTheWay = !on && footprint(e.pos.x, e.pos.y, def.size, e.comps.build?.rot ?? 0).some((t) => ctx.entities.near({ x: t.x + 0.5, y: t.y + 0.5, level: e.pos.level }, 1.2).some((o) => BREATHES.has(o.kind) && Math.abs(o.pos.x - t.x - 0.5) < 0.8 && Math.abs(o.pos.y - t.y - 0.5) < 0.8));
      if (inTheWay) return refuse('error.wayBlocked');
      ctx.entities.set(e, { open: on });
    } else if (def.trap && !def.power) {
      s.built(e)!.rearmAt = on ? s.now() + 1000 : Number.MAX_SAFE_INTEGER;
      ctx.entities.set(e, { open: false });
      ctx.touch(e);
    } else {
      ctx.entities.set(e, { power: { supplied: false, ...e.comps.power, on } });
      if (s.built(e)) power.changed(e.id);
    }
    ctx.events.emit('structure.changed', { entity: e.id });
    return true;
  });
  /** From one side or the other of its threshold. */
  const seesDoor = (p: Player, e: Entity): boolean => ctx.canPerceive(p, e) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const side = { x: wrapX(e.pos.x + dx!), y: e.pos.y + dy!, level: e.pos.level };
    return ctx.canPerceive(p, side) && ctx.tiles.sight(p.pos, side);
  });
  function spring(): void {
    const now = s.now();
    for (const e of traps.values()) {
      const def = s.defOf(e)!;
      const data = s.built(e)!;
      if (def.power && !(e.comps.power?.on && e.comps.power.supplied)) continue;
      if (!e.comps.open) {
        if (now >= (data.rearmAt ?? 0)) ctx.entities.set(e, { open: true });
        continue;
      }
      // One falls in a pit; a live fence is enough to touch.
      const reach = def.solid ? 1.05 : 0.55;
      const caught = ctx.entities.near(e.pos, reach).filter((o) => o.kind === 'player' || o.kind === 'mob' || o.kind === 'animal');
      if (!caught.length) continue;
      const owner = e.comps.build?.owner;
      for (const o of caught) ctx.effect(o.id, 'damage', { amount: def.trap!.damage, kind: def.trap!.kind, source: e.id, ...(owner !== undefined && owner !== o.id && { player: owner }) });
      ctx.entities.set(e, { open: false });
      data.rearmAt = now + def.trap!.rearmSeconds * 1000;
      ctx.touch(e);
    }
  }

  // ---- Name, access, claims --------------------------------------------------------------------------------------------
  const owned = (p: Player, id: number): Entity | undefined => {
    const e = mine(p, id);
    if (e && e.comps.build?.owner !== p.id) return s.warn(p, 'build.notYours'), undefined;
    return e;
  };
  ctx.intent('build.access', (p, { entity, access }) => {
    const e = owned(p, entity);
    if (!e) return;
    ctx.entities.set(e, { build: { ...e.comps.build!, access } });
    ctx.events.emit('structure.changed', { entity: e.id });
  });
  ctx.intent('build.label', (p, { entity, label }) => {
    const e = mine(p, entity);
    if (!e) return;
    const clean = ctx.cleanText(label).trim();
    ctx.entities.set(e, { label: clean });
    const data = s.built(e)!;
    if (data.claim) {
      data.claim.label = clean;
      ctx.touch(e);
      claims.changed(e);
    }
    ctx.events.emit('structure.changed', { entity: e.id });
  });
  ctx.intent('claim.acknowledge', (p) => {
    s.mine(p).warned = true;
    ctx.touch(p);
  });
  function tellClaim(p: Player, e: Entity): void {
    const { claim, by } = s.built(e)!;
    const builds = rights.mayBuild(p.id, e.pos);
    // When it lapses is nobody else's business: one would wait for the day.
    ctx.send(p.id, 'claim.info', { entity: e.id, owner: by ?? '', radius: s.defOf(e)!.claim!.radius, upkeepUntil: builds ? claim!.upkeepUntil : 0, shared: rights.athome(p.id, e) ? claim!.shared.slice(0, 32) : [], shielded: rights.shielded(e), mine: e.comps.build?.owner === p.id, builds });
  }
  ctx.intent('claim.info', (p, { entity }) => {
    // From as far as one sees the post: who builds wants to know whose land it is before he is refused.
    const e = s.seen(p, entity);
    if (e && !e.ghost && s.built(e)?.claim) tellClaim(p, e);
  });
  ctx.intent('claim.share', (p, { entity, player, on }) => {
    const e = owned(p, entity);
    const claim = e && s.built(e)?.claim;
    if (!e || !claim) return;
    const before = claim.shared.filter((x) => x.id !== player);
    if (on) {
      // Given in person: one has to be there.
      const friend = s.seen(p, player);
      if (friend?.kind !== 'player' || player === p.id || !reaches(p.pos, friend.pos, REACH * 2)) return s.warn(p, 'claim.comeHere');
      if (before.length >= 32) return s.warn(p, 'claim.tooManyFriends');
      before.push({ id: player, name: friend.comps.name ?? '' });
    }
    claim.shared = before;
    ctx.touch(e);
    claims.changed(e);
    tellClaim(p, e);
    for (const near of ctx.entities.near(e.pos, s.defOf(e)!.claim!.radius, 'structure')) if (!near.ghost && s.defOf(near)?.radio) ctx.events.emit('structure.changed', { entity: near.id });
  });

  // ---- Crops, wear -------------------------------------------------------------------------------------------------------
  const ripe = (e: Entity): boolean => {
    const crop = s.defOf(e)?.crop;
    return !!crop && cropStage(crop, s.now() - (s.built(e)?.plantedAt ?? 0)) >= crop.stages;
  };
  function harvest(p: Player, e: Entity): void {
    const def = s.defOf(e)!;
    const extra = skills.bonus(p, 'farming', 'extraYield');
    for (const stack of rollLoot(def.crop!.loot, 16, ctx.rng)) {
      if (!stack) continue;
      if (ctx.rng.chance(extra)) stack.qty++;
      ctx.events.emit('item.gained', { player: p.id, item: content.items.byId(stack.item)!.key, qty: stack.qty, how: 'gather' });
      s.hand(p, [stack]);
    }
    skills.learn(p, 'farming', 8);
    ctx.events.emit('object.gathered', { player: p.id, object: def.key, at: e.pos });
    fall(e, { by: p.id, destroyed: false });
  }
  /** Crops grow, claims are kept, walls that nobody keeps wear out. */
  function age(e: Entity, mayFall = true): void {
    const def = s.defOf(e)!;
    const data = s.built(e)!;
    const now = s.now();
    if (def.crop) {
      const stage = cropStage(def.crop, now - (data.plantedAt ?? now));
      // The last one is ripe: its drawing is the plain one.
      if (e.comps.stage !== stage) ctx.entities.set(e, { stage });
      return;
    }
    if (data.claim) {
      const near = ctx.entities.near(e.pos, def.claim!.radius, 'player');
      if (near.some((x) => !!ctx.players.get(x.id)?.online && rights.athome(x.id, e))) {
        if (now - data.claim.defendedAt > 60_000) {
          data.claim.defendedAt = now;
          ctx.touch(e);
          claims.changed(e);
        }
      }
    }
    const days = def.decayDays ?? (def.claim ? 30 : undefined);
    if (!days || !e.comps.build) return;
    const claim = data.claim ? e : rights.claimAt(e.pos);
    const until = (claim && !claim.ghost ? s.built(claim)?.claim?.upkeepUntil : (claims.afar(e.pos) ?? (claim && now))) ?? 0;
    if (until >= now) {
      if (data.kept === until && data.since === undefined) return;
      data.kept = until;
      delete data.since;
      return ctx.touch(e);
    }
    if (data.since === undefined) {
      // From the last day it was looked after, and from where its wear already is.
      data.since = Math.min(Math.max(data.kept ?? data.at, until), now) - (e.comps.build.decay / 100) * days * DAY_MS;
      ctx.touch(e);
    }
    const decay = decayPercent(now - data.since, days, DAY_MS);
    if (decay >= 100 && mayFall) return fall(e, { destroyed: true });
    if (decay > e.comps.build.decay) ctx.entities.set(e, { build: { ...e.comps.build, decay: Math.min(decay, 99) } });
  }
  /** Everything is looked at once in each round, a few at each tick: a town in one go would hold the whole process. */
  let round: { list: Entity[]; done: number; at: number } = { list: [], done: 0, at: 0 };
  ctx.system(PHASE.survival + 4, () => {
    const t = performance.now();
    // At each tick: who runs is over a pit in less than two.
    spring();
    if (round.done >= round.list.length && t >= round.at + SLOW_MS) round = { list: [...slow.values()], done: 0, at: t };
    for (const due = Math.ceil((round.list.length * (t - round.at + 100)) / SLOW_MS); round.done < Math.min(due, round.list.length); round.done++) {
      const e = round.list[round.done]!;
      if (slow.get(e.id) === e) age(e);
    }
  });
  return { ripe, harvest, moved };
}
