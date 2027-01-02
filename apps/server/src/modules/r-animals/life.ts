import { content } from '@bml/content';
import { HERD, STRAYS } from '@bml/content/r-animals/index';
import { type AnimalDef, type BiomeKey, CHUNK_TILES, DAY_MS, type Pos, SEASONS, ZONE_CHUNKS, ZONE_TILES, clampY, distance, regionOf, seasonAt, tileKey, tileOf, wrapX, zoneIdAt, zoneOrigin } from '@bml/shared';
import { type AnimalState, CELL, CELL_GRASS, type Keep, WORN, ageOf, akin, appetite, fallsIll, grassAt, grazed, inherit, live, wildTraits } from '@bml/shared/rules/r-animals/index';
import type { Entity, ServerContext, Zone } from '../../core/api.ts';
import { type Farm, VOICE } from './farm.ts';

declare module '@bml/shared/registry' {
  interface BusMessages {
    /** To the owner of the racks and troughs across a border: what an animal lacks on its own side. */
    'animals.ask': { animal: number; def: number; yard: number[]; food: number; water: number; /** Animals that share it */ mouths: number };
    /** Taken from them, for this animal. Lost if nobody hears it: a few armfuls, never an animal. */
    'animals.ration': { animal: number; food: number; water: number };
  }
}

/** Game time between two looks at the same animal. Everything in between is computed. */
const LOOK_MS = 60_000;
/** Buckets in a trough, and what rain and dew bring to it in a game day. */
export const TROUGH_WATER = 40;
const RAIN_PER_DAY = 6;
/** Tiles to a pond or a stream. */
export const DRINK_TILES = 12;
const SPRING_MS = 10 * 60_000;
/** What an animal reaches from where it stands. */
const YARD_TILES = 16;
/** Real time: what a neighbour takes to tell its side of a border, and to answer. */
const MEET_MS = 1500;
const ANSWER_MS = 3000;
/** Loose animals in a zone of a landscape that has some, and the time before others come. */
const HERDS = 5;
const RESTOCK_MS = 3 * DAY_MS;
/** They do not appear under the eyes of somebody. */
const UNSEEN = 48;
/** Bare patches by square of pasture: enough to be read, not enough to ruin a garden. */
const BARE = 10;

type Cell = { left: number; at: number };
/** Private state of a zone: pasture by square, ground turned bare, last time strays came, letters on the way. */
export type Land = { grass: Record<number, Cell>; bare: Record<number, { ground: number; cell: number }>; stockedAt?: number; letters: { letter: number; loft: number; dueAt: number }[]; waiting: { letter: number; loft: number; to: number }[] };
export const landOf = (ctx: ServerContext, zone: Zone): Land => ctx.zones.data<Land>(zone, () => ({ grass: {}, bare: {}, letters: [], waiting: [] }));

const DIRT = content.grounds.need('dirt').id;
const grassy = (ground: number | undefined): boolean => ground !== undefined && content.grounds.byId(ground)?.step === 'grass';

export function createLife(farm: Farm) {
  const { ctx, stateOf, defOf } = farm;
  const zones = (): Map<number, Zone> => new Map([...ctx.zones.list()].map((z) => [z.id, z]));
  let here = new Map<number, Zone>();
  const landAt = (at: Pos): { zone: Zone; land: Land } | undefined => {
    const zone = here.get(zoneIdAt(at.x, at.y));
    return zone && { zone, land: landOf(ctx, zone) };
  };
  const cellOf = (at: Pos): number => Math.floor((at.y % ZONE_TILES) / CELL) * (ZONE_TILES / CELL) + Math.floor((at.x % ZONE_TILES) / CELL);
  const cellCentre = (zone: number, cell: number): Pos => {
    const o = zoneOrigin(zone);
    const wide = ZONE_TILES / CELL;
    return { x: o.x + (cell % wide) * CELL + CELL / 2, y: o.y + Math.floor(cell / wide) * CELL + CELL / 2, level: 0 };
  };

  // ---- What a place gives --------------------------------------------------------------------------------------------
  const gear = (at: Pos, kind: 'food' | 'water', across = false): Entity[] => ctx.entities.near(at, YARD_TILES, 'structure').filter((e) => {
    const a = content.structures.byId(e.def)?.animals;
    return e.ghost === across && !e.frozen && a?.trough === kind && distance(at, e.pos) <= (a.radius ?? YARD_TILES);
  });
  const feeds = (def: AnimalDef, item: number): boolean => !!content.items.byId(item)?.tags?.some((t) => def.eats.includes(t));
  const stock = (racks: Entity[], def: AnimalDef): number => racks.reduce((n, r) => n + r.containers.reduce((m, c) => m + c.slots.reduce((k, s) => k + (s && feeds(def, s.item) ? s.qty : 0), 0), 0), 0);
  /** Really eaten: it leaves the rack. */
  const empty = (racks: Entity[], def: AnimalDef, qty: number): void => {
    for (const rack of racks) for (const c of rack.containers) c.slots.forEach((s, i) => {
      if (qty > 0 && s && feeds(def, s.item)) qty -= ctx.inventory.takeSlot(c, i, Math.min(qty, s.qty))?.qty ?? 0;
    });
  };
  /** Water left in a trough: the rain of the absence counts at once. */
  const waterIn = (trough: Entity): { left: number; at: number } => {
    const now = ctx.clock.now();
    const w = ctx.data(trough, () => ({ left: 0, at: now }));
    const rain = trough.pos.level < 0 || ctx.weather.at(trough.pos).celsius < 0 ? 0 : ((now - w.at) / DAY_MS) * RAIN_PER_DAY;
    w.left = Math.min(TROUGH_WATER, w.left + rain);
    w.at = now;
    return w;
  };
  const showWater = (trough: Entity): void => {
    const stage = Math.ceil((waterIn(trough).left / TROUGH_WATER) * 3);
    if (trough.comps.stage !== stage) ctx.entities.set(trough, { stage });
    ctx.touch(trough);
  };
  /** Empties the troughs in turn. Returns what was really drunk. */
  const pour = (troughs: Entity[], qty: number): number => {
    let drunk = 0;
    for (const t of troughs) {
      const w = waterIn(t);
      const sip = Math.min(qty - drunk, Math.floor(w.left));
      w.left -= sip;
      drunk += sip;
      showWater(t);
    }
    return drunk;
  };
  const wet = (at: Pos, tiles: number): boolean => {
    for (let y = -tiles; y <= tiles; y += 2) for (let x = -tiles; x <= tiles; x += 2) {
      const t = ctx.tiles.get(wrapX(Math.floor(at.x) + x), clampY(Math.floor(at.y) + y), at.level);
      if (t && content.grounds.byId(t.ground)?.water) return true;
    }
    return false;
  };
  const spring = (e: Entity, now: number): boolean => {
    const b = farm.brainOf(e);
    if (!b.spring || b.spring.until < now) b.spring = { found: wet(e.pos, DRINK_TILES), until: now + SPRING_MS };
    return b.spring.found;
  };
  /** The nine squares around an animal that still have grass under them. */
  const pasture = (e: Entity, def: AnimalDef): { zone: Zone; land: Land; cells: number[] } | undefined => {
    if (e.pos.level !== 0 || !def.eats.includes('fodder')) return undefined;
    const spot = landAt(e.pos);
    if (!spot) return undefined;
    const cells = new Set<number>();
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      const at = { x: wrapX(e.pos.x + x * CELL), y: clampY(e.pos.y + y * CELL), level: 0 };
      if (zoneIdAt(at.x, at.y) !== spot.zone.id || ctx.roomOf(at)) continue;
      const cell = cellOf(at);
      const c = cellCentre(spot.zone.id, cell);
      // A square counts when grass shows at its centre or under the animal; what was worn bare was grass.
      const t = ctx.tiles.get(Math.floor(c.x), Math.floor(c.y), 0);
      if (grassy(t?.ground) || (!x && !y && grassy(ctx.tiles.get(Math.floor(e.pos.x), Math.floor(e.pos.y), 0)?.ground)) || spot.land.bare[tileKey(Math.floor(c.x), Math.floor(c.y), 0)]) cells.add(cell);
    }
    return { ...spot, cells: [...cells] };
  };
  const seasonOf = (at: Pos, now: number): number => SEASONS.indexOf(seasonAt(now, at.y));
  const graze = (where: NonNullable<ReturnType<typeof pasture>>, e: Entity, s: AnimalState, qty: number, now: number): void => {
    const season = seasonOf(e.pos, now);
    for (const cell of where.cells.toSorted((a, b) => grazed(where.land.grass[b], season, s.at, now) - grazed(where.land.grass[a], season, s.at, now))) {
      if (qty <= 0) break;
      const there = grazed(where.land.grass[cell], season, s.at, now);
      const taken = Math.min(qty, Math.floor(there));
      qty -= taken;
      where.land.grass[cell] = { left: there - taken, at: now };
      if (there - taken < CELL_GRASS * WORN) wear(where, cell);
    }
    ctx.touch(where.zone);
  };
  const wear = ({ zone, land }: { zone: Zone; land: Land }, cell: number): void => {
    if (Object.values(land.bare).filter((b) => b.cell === cell).length >= BARE) return;
    const c = cellCentre(zone.id, cell);
    const [x, y] = [Math.floor(c.x) - CELL / 2 + ctx.rng.int(0, CELL - 1), Math.floor(c.y) - CELL / 2 + ctx.rng.int(0, CELL - 1)];
    const t = ctx.tiles.get(x, y, 0);
    if (!t || t.object || !grassy(t.ground) || ctx.entities.structureAt(x, y, 0) || !ctx.tiles.set({ x, y, level: 0, ground: DIRT })) return;
    land.bare[tileKey(x, y, 0)] = { ground: t.ground, cell };
  };
  /** Grass comes back: the earth is green again, and squares that are full are forgotten. */
  const regrow = (zone: Zone, now: number): void => {
    const land = landOf(ctx, zone);
    let changed = false;
    for (const [key, { ground, cell }] of Object.entries(land.bare)) {
      const at = tileOf(Number(key));
      if (land.grass[cell] && grassAt(land.grass[cell], seasonOf(at, now), now) < CELL_GRASS * 0.6) continue;
      // Somebody may have dug, paved or built there meanwhile: it is no longer ours.
      if (ctx.tiles.get(at.x, at.y, 0)?.ground === DIRT) ctx.tiles.set({ x: at.x, y: at.y, level: 0, ground });
      delete land.bare[Number(key)];
      changed = true;
    }
    const worn = new Set(Object.values(land.bare).map((b) => b.cell));
    for (const [cell, c] of Object.entries(land.grass)) if (!worn.has(Number(cell)) && grassAt(c, seasonOf(cellCentre(zone.id, Number(cell)), now), now) >= CELL_GRASS) {
      delete land.grass[Number(cell)];
      changed = true;
    }
    if (changed) ctx.touch(zone);
  };
  /** 0 mild, 1 deadly. A roof, a stable, a hollow full of straw: what matters is the wind. */
  const coldAt = (e: Entity, s: AnimalState): number => {
    const room = ctx.ask('room', e.pos);
    const outside = ctx.weather.at(e.pos).celsius;
    const sheltered = ctx.roomOf(e.pos) > 0 || ctx.entities.near(e.pos, 14, 'structure').some((h) => {
      const a = content.structures.byId(h.def)?.animals;
      return !!a?.shelter && distance(h.pos, e.pos) <= (a.radius ?? 8);
    });
    const felt = Math.max(outside + (sheltered ? 12 : 0), room?.celsius ?? -99);
    return Math.min(1, Math.max(0, (-4 - s.traits.hardiness / 8 - felt) / 25));
  };

  // ---- Both sides of an edge --------------------------------------------------------------------------------------------
  /**
   * Is everything within its reach known here? A rack of a zone that sleeps next door would count as missing, and the animal starve
   * beside it. Whoever sees this animal keeps those zones awake, so it only waits while nobody does.
   */
  const around = (e: Entity): 'asleep' | 'ours' | 'shared' => {
    let shared = false;
    for (const y of [0, -YARD_TILES, YARD_TILES]) for (const x of [0, -YARD_TILES, YARD_TILES]) {
      const at = { x: wrapX(e.pos.x + x), y: clampY(e.pos.y + y) };
      if (!ctx.tiles.get(Math.floor(at.x), Math.floor(at.y), e.pos.level)) return 'asleep';
      shared ||= !here.has(zoneIdAt(at.x, at.y));
    }
    return shared ? 'shared' : 'ours';
  };
  /** What is missing here may stand on the other side: asked once, and waited for a moment. True while it waits. */
  const askAcross = (e: Entity, lacks: { food: number; water: number }, mouths: number): boolean => {
    const b = farm.brainOf(e);
    if (b.order) return !b.order.came && performance.now() < b.order.until;
    const yard = [...(lacks.food ? gear(e.pos, 'food', true) : []), ...(lacks.water ? gear(e.pos, 'water', true) : [])];
    // shortcut: one neighbour is asked, the one of the first rack; all of them when a farm stands where three processes meet.
    if (!yard.length) return false;
    b.order = { food: 0, water: 0, came: false, until: performance.now() + ANSWER_MS };
    ctx.bus.send({ owner: yard[0]!.id }, 'animals.ask', { animal: e.id, def: e.def, yard: yard.map((r) => r.id), ...lacks, mouths });
    return true;
  };
  ctx.bus.on('animals.ask', ({ animal, def, yard, food, water, mouths }, from) => {
    const eater = content.animals.byId(def);
    const own = yard.map((id) => ctx.entities.get(id)).filter((r) => r !== undefined && !r.ghost && !r.frozen) as Entity[];
    if (!eater) return;
    const kind = (k: 'food' | 'water'): Entity[] => own.filter((r) => content.structures.byId(r.def)?.animals?.trough === k);
    const [racks, troughs] = [kind('food'), kind('water')];
    const meal = Math.min(food, Math.ceil(stock(racks, eater) / mouths));
    empty(racks, eater, meal);
    const left = troughs.reduce((n, t) => n + Math.floor(waterIn(t).left), 0);
    ctx.bus.send({ process: from }, 'animals.ration', { animal, food: meal, water: pour(troughs, Math.min(water, Math.ceil(left / mouths))) });
  });
  ctx.bus.on('animals.ration', ({ animal, food, water }) => {
    const order = farm.brains.get(animal)?.order;
    if (order) Object.assign(order, { food, water, came: true });
  });

  // ---- A look at one animal -------------------------------------------------------------------------------------------
  /** Brings it to the present: hunger, thirst, cold, illness, age. False when it is no longer there. */
  const look = (e: Entity): boolean => {
    const s = stateOf(e);
    if (!s) return true;
    const [def, now, b] = [defOf(e), ctx.clock.now(), farm.brainOf(e)];
    const edge = around(e);
    if (edge === 'asleep') return void delete b.met, true;
    if (edge === 'shared' && performance.now() - (b.met ??= performance.now()) < MEET_MS) return true;
    const away = now - s.at;
    const wanted = appetite(def, s, now);
    const racks = wanted.food ? gear(e.pos, 'food') : [];
    const troughs = wanted.water ? gear(e.pos, 'water') : [];
    const field = wanted.food ? pasture(e, def) : undefined;
    // After an absence, those who share a rack have shared it all along: each in turn takes its part of what is left.
    const late = away > DAY_MS / 2 ? ctx.entities.near(e.pos, YARD_TILES, 'animal').filter((a) => (stateOf(a)?.at ?? now) < now - DAY_MS / 2) : [];
    const mouths = Math.max(1, late.length);
    const share = (n: number): number => Math.ceil(n / mouths);
    const rack = share(stock(racks, def));
    const grass = field ? field.cells.reduce((n, c) => n + grazed(field.land.grass[c], seasonOf(e.pos, now), s.at, now), 0) / mouths : 0;
    // Mice are not counted one by one.
    const prey = def.talent === 'ratter' ? wanted.food : 0;
    const drink = spring(e, now) ? Infinity : share(troughs.reduce((n, t) => n + Math.floor(waterIn(t).left), 0));
    const lacks = { food: Math.max(0, wanted.food - rack - Math.floor(grass) - prey), water: Math.max(0, wanted.water - drink) };
    if (edge === 'shared' && (lacks.food || lacks.water) && askAcross(e, lacks, Math.max(1, late.filter((a) => !farm.brains.get(a.id)?.order).length))) return true;
    const sent = b.order ?? { food: 0, water: 0 };
    delete b.order;
    // shortcut: the cold of an absence is the one of today, halved; the weather of the past when a player complains.
    const keep: Keep = { food: sent.food + rack + Math.floor(grass) + prey, water: sent.water + drink, cold: coldAt(e, s) * (away > DAY_MS ? 0.5 : 1) };
    const lived = live(def, s, now, keep);
    const eaten = Math.max(0, lived.eaten - sent.food);
    const fromRack = Math.min(rack, eaten);
    if (fromRack) empty(racks, def, fromRack);
    if (field && eaten > fromRack) graze(field, e, s, eaten - fromRack - Math.min(prey, eaten - fromRack), now);
    if (drink !== Infinity) pour(troughs, Math.max(0, lived.drunk - sent.water));
    const next = lived.state;
    if (s.keeper !== undefined && Math.floor(now / DAY_MS) !== Math.floor(s.at / DAY_MS)) {
      const crowd = farm.heads(e.pos, e.def) / (def.breeding?.perClaim ?? 20);
      if (fallsIll(s, crowd, ageOf(def, s, now) === 'old', ctx.rng.next())) next.ill = true;
    }
    Object.assign(s, next);
    farm.store(e, s);
    if (lived.leaves) {
      const { keeper } = s;
      if (keeper) farm.tell(keeper, 'animals.left', { who: farm.nameOf(e) }, 'warning');
      farm.release(e, s, 'left');
      return true;
    }
    const { hp, animal } = e.comps;
    const attended = s.keeper !== undefined && ctx.entities.near(e.pos, VOICE, 'player').some((p) => p.id === s.keeper);
    // Hurt by neglect, or mending: lot H and lot G hold the health of the body. Never to death.
    if (hp && s.keeper !== undefined && attended && s.health < 30 && hp.now > hp.max * 0.2) ctx.effect(e.id, 'damage', { amount: Math.max(1, Math.round(hp.max * 0.01)), kind: s.water <= 0 ? 'thirst' : 'hunger' });
    else if (hp && hp.now < hp.max && s.health > 70) ctx.effect(e.id, 'heal', { amount: Math.max(1, Math.round(hp.max * 0.01)) });
    const age = ageOf(def, s, now);
    if (animal && animal.age !== age) farm.show(e, { age });
    if (now - s.bornAt > def.lifeDays * DAY_MS && (s.keeper === undefined || attended)) {
      if (s.keeper) farm.tell(s.keeper, 'animals.oldAge', { who: farm.nameOf(e) });
      farm.goneFor(e, s, 'died');
      return false;
    }
    if (s.dueAt !== undefined && now >= s.dueAt) birth(e, s, def);
    return true;
  };

  const birth = (mother: Entity, s: AnimalState, def: AnimalDef): void => {
    const sire: NonNullable<AnimalState['sire']> = s.sire ?? { id: 0, traits: s.traits, parents: [] };
    const kin = akin({ id: mother.id, parents: s.parents }, sire);
    const [lo, hi] = def.breeding?.litter ?? [1, 1];
    const n = Math.max(1, Math.round(lo + (hi - lo) * ctx.rng.next() * (0.5 + s.traits.yield / 100)));
    const room = Math.max(1, (def.breeding?.perClaim ?? 99) - farm.heads(mother.pos, mother.def));
    const brood = Math.min(n, room);
    const born = s.dueAt ?? ctx.clock.now();
    delete s.dueAt;
    delete s.sire;
    farm.store(mother, s);
    for (let i = 0; i < brood; i++) {
      const young = { ...farm.fresh(mother.pos, inherit(s.traits, sire.traits, kin, def.coats, ctx.rng), born), trust: 25, food: 100, water: 100, parents: [mother.id, ...(sire.id ? [sire.id] : [])], names: [mother.comps.animal?.name, sire.name].filter((n) => n !== undefined), at: ctx.clock.now() };
      const e = farm.spawn(def, mother.pos, young);
      if (e && s.keeper) farm.gained(e, young, s.keeper, 'born');
    }
    if (s.keeper) farm.tell(s.keeper, brood > 1 ? 'animals.litter' : 'animals.born', { who: farm.nameOf(mother), count: brood }, 'success');
  };

  // ---- Strays ------------------------------------------------------------------------------------------------------------
  /** Herds that the farms let go. A zone gets some when it is first seen, and a few more after days without any. */
  const restock = (zone: Zone, biomes: Uint8Array): void => {
    const [land, now] = [landOf(ctx, zone), ctx.clock.now()];
    if (land.stockedAt !== undefined && now - land.stockedAt < RESTOCK_MS) return;
    const first = land.stockedAt === undefined;
    land.stockedAt = now;
    ctx.touch(zone);
    const loose = [...ctx.zones.entities(zone)].filter((e) => e.kind === 'animal' && !e.comps.animal?.keeper).length;
    const wildlife = ctx.replica('region').get(regionOf(zone.id))?.wildlife ?? 1;
    const herds = loose >= HERDS * 3 ? 0 : Math.round((first ? HERDS : 2) * Math.min(2, wildlife));
    const o = zoneOrigin(zone.id);
    for (let i = 0; i < herds; i++) {
      const at = { x: o.x + ctx.rng.int(12, ZONE_TILES - 12) + 0.5, y: o.y + ctx.rng.int(12, ZONE_TILES - 12) + 0.5, level: 0 };
      const biome = content.biomes.byId(biomes[Math.floor((at.y % ZONE_TILES) / CHUNK_TILES) * ZONE_CHUNKS + Math.floor((at.x % ZONE_TILES) / CHUNK_TILES)] ?? 0)?.key as BiomeKey | undefined;
      const key = biome && ctx.rng.weighted(STRAYS[biome] ?? {});
      if (key) herd(content.animals.need(key), at);
    }
  };
  /** Puts a few of them around a place where they can stand. Returns them. */
  const herd = (def: AnimalDef, at: Pos, count?: number): Entity[] => {
    const out: Entity[] = [];
    if (ctx.ask('claim', at) || ctx.entities.near(at, UNSEEN, 'player').length * Number(count === undefined)) return out;
    const n = count ?? ctx.rng.int(...((HERD[def.key] ?? [1, 2]) as [number, number]));
    for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) {
      const spot = { x: wrapX(at.x + ctx.rng.int(-6, 6)), y: clampY(at.y + ctx.rng.int(-6, 6)), level: at.level };
      if (ctx.tiles.blocked(Math.floor(spot.x), Math.floor(spot.y), spot.level) || ctx.roomOf(spot)) continue;
      const now = ctx.clock.now();
      const age = def.grownDays + ctx.rng.next() * (def.lifeDays * 0.5 - def.grownDays);
      const s = farm.fresh(spot, wildTraits(def.coats, ctx.rng), now - age * DAY_MS);
      const e = farm.spawn(def, spot, s);
      if (e) out.push(e);
      i++;
    }
    return out;
  };
  const landscapes = new Map<number, Uint8Array>();
  ctx.zones.onLoad((zone) => {
    here.set(zone.id, zone);
    for (const e of ctx.zones.entities(zone)) if (e.kind === 'animal' && e.comps.animal?.led) farm.rope(e, undefined);
  });
  ctx.zones.onLevel((zone, level, terrain) => {
    if (level !== 0) return;
    here.set(zone.id, zone);
    landscapes.set(zone.id, terrain.biomes);
    restock(zone, terrain.biomes);
    regrow(zone, ctx.clock.now());
    for (const e of ctx.zones.entities(zone)) if (e.kind === 'animal') look(e);
  });
  ctx.zones.onUnload(({ id }) => {
    here.delete(id);
    landscapes.delete(id);
  });
  ctx.onReset(() => {
    here.clear();
    landscapes.clear();
  });

  /** Mice: one visit an hour of the clock at the most, in stores of wood where something edible lies and no cat lives. */
  const mice = (): void => {
    for (const store of ctx.entities.owned('structure')) {
      const def = content.structures.byId(store.def);
      if (!def?.slots || def.category !== 'storage' || (def.tier ?? 1) > 1 || store.frozen || !ctx.rng.chance(1 / 8)) continue;
      const near = ctx.entities.near(store.pos, 16);
      if (near.some((a) => a.kind === 'animal' && content.animals.byId(a.def)?.talent === 'ratter' && a.comps.animal?.keeper)) continue;
      for (const c of store.containers) {
        const slot = c.slots.findIndex((s) => s && s.qty > 4 && content.items.byId(s.item)?.tags?.some((t) => t === 'food' || t === 'fodder' || t === 'seed'));
        if (slot < 0) continue;
        ctx.inventory.takeSlot(c, slot, Math.min(3, Math.ceil(c.slots[slot]!.qty * 0.03)));
        for (const p of near) if (p.kind === 'player' && ctx.canPerceive(p, store)) farm.tell(p.id, 'animals.mice', { store: { t: 'structure', v: store.def } });
      }
    }
  };

  let [nextMice, nextLand] = [0, 0];
  /** Called for a tenth of the animals at each tick. */
  const visit = (e: Entity, now: number): void => {
    const s = stateOf(e);
    if (s && (now - s.at >= LOOK_MS * (s.keeper === undefined ? 5 : 1) || (s.dueAt !== undefined && now >= s.dueAt))) look(e);
  };
  const hourly = (now: number): void => {
    if (now >= nextLand) {
      nextLand = now + 5 * LOOK_MS;
      here = zones();
      for (const zone of here.values()) {
        regrow(zone, now);
        const biomes = landscapes.get(zone.id);
        if (biomes) restock(zone, biomes);
      }
      for (const t of ctx.entities.owned('structure')) {
        const trough = content.structures.byId(t.def)?.animals?.trough;
        if (trough === 'water') showWater(t);
        // Full, or bare wood: seen from the other side of the field.
        const stage = trough === 'food' && !t.containers.some((c) => c.slots.some(Boolean)) ? 1 : 0;
        if (trough === 'food' && t.comps.stage !== stage) ctx.entities.set(t, { stage });
      }
    }
    if (now >= nextMice) {
      if (nextMice) mice();
      nextMice = now + 60 * 60_000;
    }
  };
  return { look, visit, hourly, herd, gear, feeds, waterIn, showWater, wet, landAt };
}
export type Life = ReturnType<typeof createLife>;
