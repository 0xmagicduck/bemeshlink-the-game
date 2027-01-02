import { content } from '@bml/content';
import { type ToolKind, DAY_MS, buildingProtection, reaches, warActive } from '@bml/shared';
import { type AnimalState, KEEPS, TRUSTS, harvestQty, isAdult, matchRefusal, nextTrust, ration, readyAt, trustGained, wildTraits } from '@bml/shared/rules/r-animals/index';
import type { Container, Entity, Player, TextParams, Veto } from '../../core/api.ts';
import { type Farm, GEAR_ITEM, REACH, VOICE } from './farm.ts';
import { DRINK_TILES, type Life, TROUGH_WATER } from './life.ts';
import type { Walk } from './walk.ts';

/** What one bucket brings to a trough. */
const BUCKET = 10;
/** Nobody defends an animal whose keeper is further than this: it is shielded, as his base is. */
const ATTENDED = 64;
const PAIR_TILES = 8;
const ASKING_MS = 60_000;
/** From a hand to another. */
const HANDOVER = 2 * REACH;

/** Everything a hand does to an animal: each of these checks that it is there, at hand, his, and ready. */
export function createHands(farm: Farm, life: Life, walk: Walk) {
  const { ctx, stateOf, defOf, atHand, tell } = farm;
  const no = (p: Player, key: string, params?: Parameters<Farm['tell']>[2]): void => tell(p.id, key, params, 'warning');
  const xp = (p: Player, amount: number): void => ctx.effect(p.id, 'xp', { skill: 'husbandry', amount });
  const bags = (p: Player): Container[] => [ctx.inventory.held(p)?.container, ctx.inventory.of(p, 'hotbar'), ctx.inventory.of(p, 'bag')].filter((c) => c !== undefined);
  /** The one in hand first, then the first that will do. */
  const find = (p: Player, fits: (item: number) => boolean): { container: Container; slot: number } | undefined => {
    const held = ctx.inventory.held(p);
    if (held && fits(held.stack.item)) return held;
    for (const container of bags(p)) {
      const slot = container.slots.findIndex((s) => s && fits(s.item));
      if (slot >= 0) return { container, slot };
    }
    return undefined;
  };
  /** Wears a tool by one use. False, and says so, when he has none. */
  const withTool = (p: Player, kind: ToolKind | undefined): boolean => {
    if (!kind) return true;
    const at = find(p, (i) => content.items.byId(i)?.tool?.kind === kind);
    if (!at) {
      no(p, 'animals.needsTool', { tool: { t: 'key', v: `animals.tool.${kind}` } });
      return false;
    }
    const stack = at.container.slots[at.slot]!;
    const left = (stack.wear ?? content.items.byId(stack.item)!.tool!.durability) - 1;
    if (left <= 0) ctx.inventory.takeSlot(at.container, at.slot, 1);
    else ctx.inventory.patch(at.container, at.slot, { wear: left });
    return true;
  };
  const give = (p: Player, item: string, qty: number): void => {
    const id = content.items.need(item).id;
    const left = ctx.inventory.give(p, { item: id, qty });
    if (left) ctx.inventory.drop(p.pos, [{ item: id, qty: left }]);
    ctx.events.emit('item.gained', { player: p.id, item, qty, how: 'gather' });
  };
  /** One of his own, or of his clan, as it is now: it may have gone back to the wild since the last look, or to sleep for good. */
  const own = (p: Player, id: number, reach?: number): { e: Entity; s: AnimalState } | undefined => {
    const e = atHand(p, id, reach);
    const s = stateOf(e);
    if (!e || !life.look(e)) return undefined;
    if (s && farm.mayHandle(p.id, s)) return { e, s };
    no(p, s?.keeper === undefined ? 'animals.wild' : 'animals.notYours');
    return undefined;
  };

  /** The war that lets this player at what stands on the ground of that clan. */
  const warWith = (player: number, clan: number | undefined) => {
    const mine = new Set([ctx.replica('member').get(player)?.clan, ...(ctx.replica('warSide').get(player) ?? []).map((w) => w.clan)]);
    for (const w of ctx.replica('war').values()) if (clan !== undefined && warActive(w, ctx.clock.now()) && ((mine.has(w.a) && w.b === clan) || (mine.has(w.b) && w.a === clan))) return w;
    return undefined;
  };
  /**
   * An animal is protected like the base it lives in; on the road, and on the land of others, like the one who rides or leads it;
   * and left alone in the wild while its keeper is away, it is under the same shield as he is. Left on the land of an enemy, it is
   * in the war of its keeper.
   */
  const protection = (attacker: { id: number; player?: number }, e: Entity): Veto => {
    const keeper = e.comps.animal?.keeper;
    if (attacker.player === undefined || keeper === undefined) return undefined;
    if (keeper === attacker.player) return 'animals.own';
    const clan = farm.clanOf(keeper);
    if (clan !== undefined && clan === farm.clanOf(attacker.player)) return 'protection.clan';
    const claim = ctx.ask('claim', e.pos);
    if (claim && (claim.owner === keeper || (clan !== undefined && claim.clan === clan))) return buildingProtection(warWith(attacker.player, claim.clan), ctx.clock.now());
    const near = ctx.entities.near(e.pos, ATTENDED, 'player');
    const holder = near.find((p) => p.id !== attacker.player && ((e.comps.carrier?.riders ?? []).includes(p.id) || p.id === e.comps.animal?.led)) ?? near.find((p) => p.id === keeper);
    if (holder) return ctx.allowed('attack', attacker, holder);
    const war = claim && warWith(attacker.player, clan);
    return war ? buildingProtection(war, ctx.clock.now()) : 'animals.keeperAway';
  };
  ctx.guard('attack', (attacker, target) => (target.kind === 'animal' ? protection(attacker, target) : undefined));
  const intoBags = (p: Player, e: Entity | undefined): Veto => {
    const s = e?.kind === 'animal' ? stateOf(e) : undefined;
    if (!e || !s) return undefined;
    if (!e.comps.animal?.gear.includes('bags')) return 'animals.noBags';
    return farm.mayHandle(p.id, s) ? undefined : protection({ id: p.id, player: p.id }, e);
  };
  ctx.guard('container.open', intoBags);
  // Bags that were opened stay open: the animal may have changed hands since, or the raid be over.
  ctx.guard('item.move', (p, from, to) => intoBags(p, ctx.entities.get(from.owner)) ?? (to && intoBags(p, ctx.entities.get(to.owner))));

  /** What its trust will open next, and the meals it takes. */
  const wants = (p: Player, e: Entity, s: AnimalState): TextParams | undefined => {
    const next = nextTrust(defOf(e), s, farm.husbandry(p.id));
    return next && { who: farm.nameOf(e), left: next.meals, minutes: defOf(e).taming.everyMinutes, goal: { t: 'key', v: `animals.opens.${next.opens}` } };
  };

  // ---- Food, drink, care -----------------------------------------------------------------------------------------------
  const meal = (p: Player, e: Entity, s: AnimalState): boolean => {
    const [def, now] = [defOf(e), ctx.clock.now()];
    const food = find(p, (i) => life.feeds(def, i));
    if (!food) {
      no(p, 'animals.noFood', { who: farm.nameOf(e), what: { t: 'key', v: `animals.eats.${def.eats[0]}` } });
      return false;
    }
    const gained = trustGained(def, s, now, farm.husbandry(p.id));
    const mine = farm.mayHandle(p.id, s);
    const soon = { who: farm.nameOf(e), minutes: Math.ceil((s.fedAt - now) / 60_000 + def.taming.everyMinutes) };
    if (s.food > 95 && !gained) {
      no(p, s.trust < 100 ? 'animals.fullUntil' : 'animals.full', soon);
      return false;
    }
    const taken = ctx.inventory.takeSlot(food.container, food.slot, 1)!;
    s.food = Math.min(100, s.food + (ration(def.foodPerDay) || 100));
    // Somebody else has to start again with one that had begun to trust a stranger.
    if (s.keeper === undefined && s.friend !== p.id) {
      s.trust = 0;
      s.friend = p.id;
    }
    const closed = nextTrust(def, s)?.opens;
    if (gained && (s.keeper === undefined || mine)) {
      s.trust = Math.min(100, s.trust + gained);
      s.fedAt = now;
      xp(p, 4);
    }
    farm.store(e, s);
    const next = wants(p, e, s);
    if (s.keeper !== undefined && !mine) tell(p.id, 'animals.fedTheirs', soon);
    else if (mine && !gained && s.trust < 100) tell(p.id, 'animals.tooSoon', soon);
    else if (mine && closed && closed !== nextTrust(def, s)?.opens) tell(p.id, `animals.opened.${closed}`, { who: farm.nameOf(e) }, 'success');
    else if (mine && next) tell(p.id, 'animals.next', next);
    walk.voice(e, 'eat');
    ctx.events.emit('item.used', { player: p.id, item: content.items.byId(taken.item)!.key });
    return true;
  };
  ctx.intent('animal.feed', (p, { entity }) => {
    const e = atHand(p, entity);
    if (!e) return;
    if (e.kind === 'mob') return void approach(p, e);
    const s = stateOf(e);
    if (!s || !life.look(e)) return;
    const ate = meal(p, e, s);
    if (farm.mayHandle(p.id, s)) return info(p, e);
    if (!ate) return;
    if (s.keeper === undefined && s.trust >= KEEPS) {
      farm.gained(e, s, p.id, 'tamed');
      xp(p, 40);
      tell(p.id, 'animals.tamed', { who: { t: 'animal', v: e.def } }, 'success');
    } else if (s.keeper === undefined) tell(p.id, 'animals.closer', wants(p, e, s));
  });
  /** A wild one takes what is held out to it, and stays: from now on it is a beast of ours, still without a keeper. */
  const approach = (p: Player, mob: Entity): void => {
    const key = content.mobs.byId(mob.def)?.key;
    const def = content.animals.list.find((a) => a.wild === key);
    if (!key || !def) return no(p, 'animals.cannotTame');
    if (mob.comps.mood === 'attacking' || mob.comps.mood === 'chasing' || mob.comps.mood === 'fleeing') return no(p, 'animals.tooNervous', { who: { t: 'mob', v: mob.def } });
    if (!find(p, (i) => life.feeds(def, i))) return no(p, 'animals.noFood', { who: { t: 'mob', v: mob.def }, what: { t: 'key', v: `animals.eats.${def.eats[0]}` } });
    const now = ctx.clock.now();
    const s = farm.fresh(mob.pos, wildTraits(def.coats, ctx.rng), now - def.grownDays * 1.5 * DAY_MS);
    const e = farm.spawn(def, mob.pos, s, { hp: def.hp * ((mob.comps.hp?.now ?? 1) / (mob.comps.hp?.max ?? 1)) });
    if (!e) return;
    ctx.entities.remove(mob);
    meal(p, e, s);
    tell(p.id, 'animals.closer', wants(p, e, s));
  };

  ctx.use('inv.useOn', 500, (p, { container, slot, entity }) => {
    const e = farm.seen(p, entity);
    const stack = ctx.inventory.container(container)?.slots[slot];
    const item = stack && content.items.byId(stack.item);
    if (!e || !item) return false;
    if (e.kind === 'structure') {
      if (content.structures.byId(e.def)?.animals?.trough !== 'water' || item.tool?.kind !== 'bucket') return false;
      const trough = atHand(p, entity);
      if (!trough) return true;
      const water = life.waterIn(trough);
      if (water.left > TROUGH_WATER - 1) no(p, 'animals.troughFull');
      else if (!life.wet(trough.pos, 2 * DRINK_TILES)) no(p, 'animals.noWater');
      else if (withTool(p, 'bucket')) {
        water.left = Math.min(TROUGH_WATER, water.left + BUCKET);
        life.showWater(trough);
        ctx.events.emit('item.used', { player: p.id, item: item.key });
      }
      return true;
    }
    if (e.kind !== 'animal' || !stateOf(e)) return false;
    const def = defOf(e);
    if (item.tags?.includes('medicine')) {
      const mine = own(p, entity);
      if (!mine) return true;
      const hurt = (e.comps.hp?.now ?? 0) < (e.comps.hp?.max ?? 0);
      if (!mine.s.ill && !hurt) no(p, 'animals.healthy', { who: farm.nameOf(e) });
      else {
        ctx.inventory.takeSlot(ctx.inventory.container(container)!, slot, 1);
        ctx.effect(e.id, 'heal', { amount: Math.max(4, Math.round(def.hp * 0.25)), ...(item.consume?.cures && { cures: item.consume.cures }) });
        delete mine.s.ill;
        mine.s.health = Math.max(mine.s.health, 40);
        farm.store(e, mine.s);
        xp(p, 10);
        ctx.events.emit('item.used', { player: p.id, item: item.key });
        tell(p.id, 'animals.cared', { who: farm.nameOf(e) }, 'success');
        info(p, e);
      }
      return true;
    }
    // Given something to smell, a dog looks for whoever leaves that behind.
    if (def.talent !== 'guard' || life.feeds(def, stack.item)) return false;
    const mine = own(p, entity);
    if (mine && walk.sniff(p, e, item.key)) ctx.events.emit('item.used', { player: p.id, item: item.key });
    return true;
  });

  // ---- Products ----------------------------------------------------------------------------------------------------------
  ctx.intent('animal.harvest', (p, { entity }) => {
    const a = own(p, entity);
    if (!a) return;
    const [def, now] = [defOf(a.e), ctx.clock.now()];
    if (!def.harvest) return no(p, 'animals.givesNothing', { who: farm.nameOf(a.e) });
    if (!isAdult(def, a.s, now)) return no(p, 'animals.tooYoung');
    if (a.s.trust < KEEPS) return no(p, 'animals.noTrust');
    const ready = def.harvest.filter((h) => readyAt(def, a.s, h) <= now);
    if (!ready.length) return no(p, 'animals.notYet', { who: farm.nameOf(a.e) });
    if (def.key === 'bees' && !ctx.entities.near(a.e.pos, 6, 'structure').some((h) => content.structures.byId(h.def)?.key === 'straw-skep')) return no(p, 'animals.noHive');
    // The bucket for milk is at hand, the shovel is not: what can be taken is taken.
    const best = ready.find((h) => !h.tool || find(p, (i) => content.items.byId(i)?.tool?.kind === h.tool)) ?? ready[0]!;
    if (!withTool(p, best.tool)) return;
    const qty = harvestQty(a.s, best, farm.husbandry(p.id));
    a.s.taken = { ...a.s.taken, [best.item]: now };
    farm.store(a.e, a.s);
    give(p, best.item, qty);
    xp(p, 8);
    info(p, a.e);
  });
  ctx.intent('animal.slaughter', (p, { entity }) => {
    const a = own(p, entity);
    if (!a) return;
    const def = defOf(a.e);
    if (!def.slaughter) return no(p, 'animals.noSlaughter');
    if (a.s.keeper !== p.id) return no(p, 'animals.notYours');
    if (!isAdult(def, a.s, ctx.clock.now())) return no(p, 'animals.tooYoung');
    if (!withTool(p, 'knife')) return;
    const { rolls, entries } = content.loot.need(def.slaughter);
    const weights = Object.fromEntries(entries.map((e, i) => [i, e.weight]));
    const stacks = new Map<number, number>();
    for (let n = ctx.rng.int(...(rolls as [number, number])); n > 0; n--) {
      const entry = entries[Number(ctx.rng.weighted(weights))];
      if (entry?.item) stacks.set(content.items.need(entry.item).id, (stacks.get(content.items.need(entry.item).id) ?? 0) + ctx.rng.int(...(entry.qty as [number, number])));
    }
    const at = a.e.pos;
    farm.goneFor(a.e, a.s, 'slaughtered');
    ctx.inventory.drop(at, [...stacks].map(([item, qty]) => ({ item, qty })));
    xp(p, 15);
  });
  ctx.intent('animal.breed', (p, { a: one, b: other }) => {
    const a = own(p, one);
    // A hand on one of them: the other comes by itself.
    const b = a && own(p, other, REACH + PAIR_TILES);
    if (!a || !b || a.e === b.e) return;
    if (a.e.def !== b.e.def) return no(p, 'animals.otherSpecies');
    if (farm.far(a.e.pos, b.e.pos) > PAIR_TILES) return no(p, 'animals.tooFarApart');
    const now = ctx.clock.now();
    const why = matchRefusal(defOf(a.e), a.s, b.s, now, farm.heads(a.e.pos, a.e.def));
    if (why) return no(p, why);
    a.s.dueAt = now + defOf(a.e).breeding!.days * DAY_MS;
    a.s.sire = { id: b.e.id, ...(b.e.comps.animal?.name && { name: b.e.comps.animal.name }), traits: b.s.traits, parents: b.s.parents };
    for (const { e, s } of [a, b]) {
      s.food -= 25;
      farm.store(e, s);
    }
    xp(p, 20);
    tell(p.id, 'animals.bred', { who: farm.nameOf(a.e) }, 'success');
    info(p, a.e);
  });

  // ---- Name, rope, gear ----------------------------------------------------------------------------------------------------
  ctx.intent('animal.name', (p, { entity, name }) => {
    const a = own(p, entity);
    if (!a) return;
    if (a.s.keeper !== p.id) return no(p, 'animals.notYours');
    const clean = ctx.cleanText(name).replace(/\s+/g, ' ').trim();
    if (!clean) return no(p, 'animals.noName');
    farm.show(a.e, { name: clean });
    farm.record(a.e, a.s);
    info(p, a.e);
  });
  const { rope } = farm;
  ctx.intent('animal.lead', (p, { entity, on, steal }) => {
    const e = atHand(p, entity);
    const s = stateOf(e);
    if (!e || !s) return;
    const held = e.comps.animal?.led;
    if (!on) {
      if (held !== p.id) return;
      const b = farm.brainOf(e);
      const heir = b.asked && b.asked.until > ctx.clock.now() ? ctx.players.get(b.asked.by) : undefined;
      // Answered: the next time the rope drops, it only drops.
      delete b.asked;
      // From hand to hand: both stand there, both want it.
      if (heir && s.keeper === p.id && reaches(heir.pos, e.pos, HANDOVER)) {
        s.trust /= 2;
        farm.gained(e, s, heir.id, 'tamed');
        rope(e, heir.id);
        tell(p.id, 'animals.given', { who: farm.nameOf(e), to: heir.name });
        return tell(heir.id, 'animals.received', { who: farm.nameOf(e), from: p.name }, 'success');
      }
      return rope(e, undefined);
    }
    if (p.comps.ride || e.comps.carrier?.riders.some(Boolean)) return no(p, 'animals.ridden');
    if (held === p.id) return;
    if (s.keeper === undefined) return no(p, 'animals.wild');
    const taken = held !== undefined && ctx.players.get(held) !== undefined;
    if (farm.mayHandle(p.id, s)) return taken ? no(p, 'animals.held') : rope(e, p.id);
    const keeper = ctx.players.get(s.keeper);
    const there = keeper && reaches(keeper.pos, e.pos, VOICE) && ctx.canPerceive(keeper, e) ? keeper : undefined;
    // A hand held out is a question. To take what belongs to somebody, one has to mean it.
    if (!steal) {
      if (!there || !reaches(there.pos, e.pos, HANDOVER)) return no(p, 'animals.notYours');
      farm.brainOf(e).asked = { by: p.id, until: ctx.clock.now() + ASKING_MS };
      tell(there.id, held === there.id ? 'animals.asksRope' : 'animals.asksForIt', { from: p.name, who: farm.nameOf(e) });
      return tell(p.id, 'animals.askedRope', { to: there.name });
    }
    if (taken) return no(p, 'animals.held');
    const why = protection({ id: p.id, player: p.id }, e);
    if (why) return no(p, why);
    const from = s.keeper;
    delete farm.brainOf(e).asked;
    farm.release(e, s, 'stolen');
    // Who did it is for the eyes of whoever stands there.
    tell(from, there ? 'animals.stolenBy' : 'animals.stolen', { who: farm.nameOf(e), by: p.name }, 'warning');
    s.trust = KEEPS;
    s.keeper = p.id;
    farm.store(e, s);
    farm.show(e, { keeper: p.id });
    farm.record(e, s);
    rope(e, p.id);
    tell(p.id, 'animals.stole', { who: farm.nameOf(e) });
  });
  ctx.intent('animal.gear', (p, { entity, gear, on }) => {
    const a = own(p, entity);
    if (!a) return;
    const { carrier } = defOf(a.e);
    const worn = a.e.comps.animal?.gear ?? [];
    if (on === worn.includes(gear)) return;
    const item = content.items.need(GEAR_ITEM[gear]).id;
    if (on) {
      if (!carrier || (gear === 'harness' && !carrier.tows)) return no(p, 'animals.cannotWear', { who: farm.nameOf(a.e) });
      if (!isAdult(defOf(a.e), a.s, ctx.clock.now())) return no(p, 'animals.tooYoung');
      if (a.s.trust < TRUSTS) return no(p, 'animals.noTrust');
      if (!ctx.inventory.take(p, [{ item, qty: 1 }])) return no(p, 'animals.noGear', { what: { t: 'item', v: item } });
      if (gear === 'bags') ctx.inventory.resize(a.e, 'vehicle', carrier.slots);
      return farm.show(a.e, { gear: [...worn, gear] });
    }
    if (gear === 'bags') {
      const box = ctx.inventory.of(a.e, 'vehicle');
      if (box?.slots.some(Boolean)) return no(p, 'animals.bagsFull');
      if (box) ctx.inventory.resize(a.e, 'vehicle', 0);
    }
    farm.show(a.e, { gear: worn.filter((g) => g !== gear) });
    const left = ctx.inventory.give(p, { item, qty: 1 });
    if (left) ctx.inventory.drop(p.pos, [{ item, qty: left }]);
  });

  // ---- What its keeper reads -------------------------------------------------------------------------------------------------
  const info = (p: Player, e: Entity): void => {
    if (!life.look(e)) return;
    const s = stateOf(e);
    if (!s || !farm.mayHandle(p.id, s)) return;
    const def = defOf(e);
    const n = (v: number): number => Math.round(Math.min(100, Math.max(0, v)));
    ctx.send(p.id, 'animal.info', {
      entity: e.id, trust: n(s.trust), needs: { food: n(s.food), water: n(s.water), warmth: n(s.warmth), health: s.ill ? Math.min(n(s.health), 49) : n(s.health) },
      traits: { hardiness: n(s.traits.hardiness), yield: n(s.traits.yield), temper: n(s.traits.temper) }, bornAt: Math.round(s.bornAt), parents: (s.names ?? []).slice(0, 2),
      ...(s.dueAt !== undefined && { dueAt: Math.round(s.dueAt) }), harvest: (def.harvest ?? []).map((h) => ({ item: content.items.need(h.item).id, readyAt: Math.round(readyAt(def, s, h)) })), ...(s.nest && { loft: s.nest.name }),
    });
  };
  ctx.intent('animal.info', (p, { entity }) => {
    const e = atHand(p, entity);
    const s = stateOf(e);
    // The sheet of somebody else's says so by itself, without an answer.
    if (!e || !s || !farm.mayHandle(p.id, s)) return;
    walk.hold(e);
    info(p, e);
  });
  return { info, protection, rope, own };
}
export type Hands = ReturnType<typeof createHands>;
