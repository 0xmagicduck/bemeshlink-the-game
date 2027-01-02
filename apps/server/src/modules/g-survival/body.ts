import { content } from '@bml/content';
import { REPAIR_KITS, STARVING, type Effort, exposureDamage, feltCelsius, kitsToRepair, needsLost } from '@bml/content/e-content/balance';
import { FILLS } from '@bml/content/e-content/sources';
import { FLAG, type ItemDef, type ItemStack, type Pos, WALK_SPEED, distance, reaches } from '@bml/shared';
import { ILLS, MOODS, REST_PER_MINUTE, feltOf, healPerMinute, settle, tiredSpeed, woundOf } from '@bml/shared/rules/g-survival/index';
import { type Entity, PHASE, type Player } from '../../core/api.ts';
import { REACH } from '../../core/inventory.ts';
import type { Rights } from './rights.ts';
import type { Skills } from './skills.ts';
import type { Survival } from './state.ts';

/** Real time between two looks at a body. */
const LOOK_MS = 1000;
/** Warmth of a fire is felt from this far. */
const FIRE_TILES = 4;
const START_BAG = 24;
const clamp = (v: number): number => Math.min(Math.max(v, 0), 100);

type Watch = { at: number; pos: Pos; told: string; buffs: string; /** Health lost by parts of a point, by kind */ debt: Partial<Record<'hunger' | 'thirst' | 'cold' | 'heat' | 'bleed' | 'poison', number>>; heal: number; /** What it lies on */ rest?: { bed?: number; warmth: number }; busyUntil: number; hp: number; blow?: { kind: string; amount: number; hp: number } };

export type Body = ReturnType<typeof body>;
/** Hunger, thirst, tiredness, warmth, wounds. Health only goes up here: what hurts is an effect `damage`, which lot H applies. */
export function body(s: Survival, skills: Skills, rights: Rights, working: (p: Player) => boolean) {
  const { ctx } = s;
  const watches = new Map<number, Watch>();
  const watch = (p: Player): Watch => {
    let w = watches.get(p.id);
    if (!w) watches.set(p.id, (w = { at: s.now(), pos: p.pos, told: '', buffs: '', debt: {}, heal: 0, busyUntil: 0, hp: p.comps.hp?.now ?? 100 }));
    return w;
  };
  const dead = (p: Entity): boolean => ((p.comps.flags ?? 0) & FLAG.dead) !== 0;

  // ---- What the air, the walls, the fire and the clothes do -----------------------------------------------------------
  const warm = (e: Entity): number => {
    const power = e.comps.power;
    return !power || (power.on && power.supplied) ? (s.defOf(e)?.warmth ?? 0) : 0;
  };
  function around(p: Player): { air: number; sheltered: boolean; wet: boolean; fire: number } {
    const weather = ctx.weather.at(p.pos);
    const biome = ctx.ask('biome', p.pos);
    const room = ctx.ask('room', p.pos);
    const sheltered = ctx.roomOf(p.pos) > 0;
    const fire = Math.max(0, ...ctx.entities.near(p.pos, FIRE_TILES, 'structure').filter((e) => s.defOf(e)?.warmth && ctx.canPerceive(p, e)).map(warm));
    const outside = weather.celsius + (biome ? (content.biomes.get(biome)?.celsius ?? 0) : 0);
    const ground = content.grounds.byId(ctx.tiles.get(Math.floor(p.pos.x), Math.floor(p.pos.y), p.pos.level)?.ground ?? 0);
    const roofed = sheltered || ground?.cover || ctx.entities.structuresAt(Math.floor(p.pos.x), Math.floor(p.pos.y), p.pos.level).some((e) => s.defOf(e)?.roof);
    const rain = ['rain', 'storm', 'snow'].includes(weather.kind) && !roofed && p.pos.level >= 0;
    // Walls take half of the cold and of the heat away. Lot Q says better for the rooms it knows, its stoves included.
    const inside = room ? Math.max(room.celsius, outside + fire) : sheltered ? outside + (16 - outside) / 2 + fire : outside + fire;
    return { air: inside - (sheltered ? 0 : Math.min(weather.wind / 4, 5)), sheltered, wet: rain || !!ground?.water, fire };
  }
  const clothes = (p: Player): number => {
    const worn = ctx.inventory.of(p, 'gear')?.slots.flatMap((x) => content.items.byId(x?.item ?? 0) ?? []) ?? [];
    const sets = content.armorSets.list.filter((set) => set.pieces.every((k) => worn.some((d) => d.key === k)));
    return worn.reduce((sum, d) => sum + (d.armor?.warmth ?? 0), 0) + sets.reduce((sum, set) => sum + (set.bonus.warmth ?? 0), 0);
  };

  // ---- Buffs and wounds ------------------------------------------------------------------------------------------------
  function buff(p: Player, key: string, seconds: number, level = 1): void {
    const data = s.mine(p);
    const until = Math.max(data.buffs.find((b) => b.key === key)?.until ?? 0, s.now() + seconds * 1000);
    data.buffs = [...data.buffs.filter((b) => b.key !== key), { key, until, level }];
    ctx.touch(p);
    tell(p);
  }
  const wound = (p: Player, key: string): void => {
    if (!s.mine(p).buffs.some((b) => b.key === key)) ctx.toast(p.id, 'warning', `ill.${key}.now`);
    buff(p, key, ILLS[key]!.seconds);
  };
  function cure(p: Player, cures: readonly string[]): void {
    const data = s.mine(p);
    const kept = data.buffs.filter((b) => !cures.includes(b.key));
    if (kept.length === data.buffs.length) return;
    data.buffs = kept;
    ctx.touch(p);
    tell(p);
  }
  function heal(e: Entity, amount: number): void {
    const hp = e.comps.hp;
    if (!hp || !(amount > 0) || dead(e) || hp.now <= 0) return;
    ctx.entities.set(e, { hp: { ...hp, now: Math.min(Math.round(hp.now + amount), hp.max) } });
  }
  ctx.onEffect('heal', (target, { amount, cures }) => {
    heal(target, amount);
    const p = ctx.players.get(target.id);
    if (p && cures) cure(p, cures);
  });
  ctx.onEffect('buff', (target, { key, seconds, level }) => {
    const p = ctx.players.get(target.id);
    if (p) buff(p, key, seconds, level);
  });
  function change(p: Player, by: { hunger?: number; thirst?: number; fatigue?: number; warmth?: number }): void {
    const data = s.mine(p);
    for (const k of ['hunger', 'thirst', 'fatigue', 'warmth'] as const) data[k] = clamp(data[k] + (by[k] ?? 0));
    ctx.touch(p);
    tell(p);
  }
  ctx.onEffect('vitals', (target, by) => {
    const p = ctx.players.get(target.id);
    if (p) change(p, by);
  });
  // Lot H alone judges a blow. Here one only remembers it, to look at the next tick whether it went through: the wound follows.
  ctx.onEffect('damage', (target, { kind, amount }) => {
    const p = ctx.players.get(target.id);
    if (p) watch(p).blow = { kind, amount, hp: p.comps.hp?.now ?? 0 };
  });

  // ---- Rest --------------------------------------------------------------------------------------------------------------
  function getUp(p: Player): void {
    const w = watch(p);
    if (!w.rest && !((p.comps.flags ?? 0) & FLAG.sleeping)) return;
    delete w.rest;
    ctx.entities.flag(p, 'sleeping', false);
  }
  ctx.intent('rest', (p, { on, entity }) => {
    if (!on) return getUp(p);
    const bed = entity === undefined ? undefined : s.seen(p, entity);
    if (entity !== undefined) {
      if (!bed || !(s.defOf(bed)?.category === 'bed' || s.defOf(bed)?.furniture?.use === 'sleep')) return s.warn(p, 'error.gone');
      if (bed.ghost) return s.warn(p, 'error.acrossBorder');
      if (!reaches(p.pos, bed.pos, REACH)) return s.warn(p, 'error.tooFar');
      const veto = ctx.allowed('structure.use', p, bed);
      if (veto) return s.warn(p, veto);
    }
    if (p.comps.ride) return s.warn(p, 'body.riding');
    watch(p).rest = { ...(bed && { bed: bed.id }), warmth: 0 };
    ctx.entities.flag(p, 'sleeping', true);
  });

  // ---- The passing of time ---------------------------------------------------------------------------------------------
  function tell(p: Player, always = false): void {
    const w = watch(p);
    const { hunger, thirst, fatigue, warmth, wet, buffs } = s.mine(p);
    const vitals = { hunger: Math.ceil(hunger), thirst: Math.ceil(thirst), fatigue: Math.ceil(fatigue), warmth: Math.round(warmth), wetness: Math.round(wet) };
    const key = JSON.stringify(vitals);
    if (always || key !== w.told) ctx.send(p.id, 'vitals', vitals);
    w.told = key;
    const list = buffs.map(({ key: k, until, level }) => ({ key: k, until, level }));
    const all = JSON.stringify(list);
    if (always || all !== w.buffs) ctx.send(p.id, 'buffs', { list: list.slice(0, 32) });
    w.buffs = all;
  }
  function hurt(p: Player, w: Watch, kind: keyof Watch['debt'], amount: number): void {
    const due = (w.debt[kind] ?? 0) + amount;
    const whole = Math.floor(due);
    w.debt[kind] = due - whole;
    if (whole > 0) ctx.effect(p.id, 'damage', { amount: whole, kind, direct: true });
  }
  function live(p: Player, w: Watch, ms: number): void {
    const data = s.mine(p);
    const now = s.now();
    const minutes = ms / 60_000;
    const moved = ms > 0 ? (distance(w.pos, p.pos) / ms) * 1000 : 0;
    w.pos = p.pos;
    const { air, wet, fire, sheltered } = around(p);
    data.wet = clamp(data.wet + (wet ? 25 : -(fire ? 40 : sheltered ? 12 : 8)) * minutes);
    const felt = feltCelsius(air, clothes(p), data.wet / 100);
    data.warmth = settle(data.warmth, felt, ms);

    const carrier = p.comps.ride && ctx.entities.get(p.comps.ride.carrier);
    const pulls = moved > 0 && carrier?.kind === 'vehicle' && s.vehicleOf(carrier)?.hands;
    const effort: Effort = !carrier && moved > WALK_SPEED * 1.15 ? 2 : pulls || working(p) ? 1.5 : 1;
    const moods = data.buffs.map((b) => MOODS[b.key]).filter((m) => m !== undefined);
    const share = (k: 'hunger' | 'fatigue' | 'heal'): number => moods.reduce((n, m) => n * (m[k] ?? 1), 1);
    const lost = needsLost(ms / 1000, effort, felt);
    data.hunger = clamp(data.hunger - lost.hunger * share('hunger'));
    data.thirst = clamp(data.thirst - lost.thirst);
    const bed = w.rest?.bed === undefined ? undefined : ctx.entities.get(w.rest.bed);
    if (w.rest?.bed !== undefined && !bed) getUp(p);
    data.fatigue = clamp(w.rest ? data.fatigue + REST_PER_MINUTE[bed ? (s.defOf(bed)?.tier ?? 1) : 0]! * minutes : data.fatigue - lost.fatigue * share('fatigue'));

    if (data.hunger <= 0) hurt(p, w, 'hunger', STARVING.hunger * minutes);
    if (data.thirst <= 0) hurt(p, w, 'thirst', STARVING.thirst * minutes);
    const exposed = exposureDamage(feltOf(data.warmth));
    if (exposed) {
      hurt(p, w, exposed.kind as 'cold' | 'heat', exposed.perMinute * minutes);
      if (data.warmth <= 8 && ctx.rng.chance(0.05 * minutes)) wound(p, 'frostbite');
      if (data.warmth >= 92 && ctx.rng.chance(0.1 * minutes)) wound(p, 'heatstroke');
    }
    let speed = tiredSpeed(data.fatigue);
    let sick = false;
    for (const b of data.buffs) {
      const ill = ILLS[b.key];
      if (!ill) continue;
      if (ill.perMinute && ill.kind) {
        hurt(p, w, ill.kind, ill.perMinute * minutes);
        sick = true;
      }
      speed *= ill.speed ?? 1;
      if (b.until <= now && ill.becomes && ctx.rng.chance(0.3)) wound(p, ill.becomes);
    }
    if (data.buffs.some((b) => b.until <= now)) data.buffs = data.buffs.filter((b) => b.until > now);
    ctx.entities.speed(p, 'body', speed);
    if (!sick && !exposed) {
      w.heal += healPerMinute(data, !!w.rest) * share('heal') * minutes;
      if (w.heal >= 1) heal(p, Math.floor(w.heal));
      w.heal %= 1;
    }
    ctx.touch(p);
    tell(p);
  }
  let next = 0;
  ctx.system(PHASE.survival, () => {
    const t = performance.now();
    const due = t >= next;
    if (due) next = t + LOOK_MS;
    for (const p of ctx.players.list()) {
      if (p.frozen) continue;
      const w = watch(p);
      const hp = p.comps.hp?.now ?? 0;
      if (w.blow) {
        const { kind, amount, hp: before } = w.blow;
        delete w.blow;
        const mark = hp < before && hp > 0 ? woundOf(kind, amount) : undefined;
        if (mark && ctx.rng.chance(mark.chance)) wound(p, mark.key);
      }
      // A blow wakes up; so does a wish to walk, which the client turns into `rest`.
      if (hp < w.hp) getUp(p);
      w.hp = hp;
      if (!due) continue;
      const now = s.now();
      // Nobody starves while his avatar only waits to be put away.
      if (p.online && !dead(p)) live(p, w, Math.min(now - w.at, 10 * 60_000));
      w.at = now;
      fitBag(p);
    }
  });
  ctx.events.on('player.connected', ({ player }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    // Asleep when he left: he gets up.
    if (!watch(p).rest) ctx.entities.flag(p, 'sleeping', false);
    tell(p, true);
  });
  const forget = ({ player }: { player: number }): void => void watches.delete(player);
  ctx.events.on('player.left', forget);
  ctx.events.on('player.departed', forget);
  ctx.onReset(() => watches.clear());

  // ---- The bag grows with what is on the back ------------------------------------------------------------------------
  const backSlots = (p: Player): number => content.items.byId(ctx.inventory.of(p, 'gear')?.slots[5]?.item ?? 0)?.bagSlots ?? 0;
  function fitBag(p: Player): void {
    const bag = ctx.inventory.of(p, 'bag');
    const size = START_BAG + backSlots(p);
    if (!bag || bag.slots.length === size) return;
    // Put away what is at the end before the end goes.
    for (let from = bag.slots.length - 1; from >= size; from--) {
      const stack = bag.slots[from];
      const to = bag.slots.findIndex((x, i) => i < size && !x);
      if (stack && to >= 0) ctx.inventory.move(bag, from, bag, to, stack.qty);
    }
    ctx.inventory.resize(p, 'bag', size);
  }
  ctx.guard('item.move', (p, from, _to, stack) => {
    if (from.owner !== p.id || from.kind !== 'gear' || !content.items.byId(stack.item)?.bagSlots) return undefined;
    return (ctx.inventory.of(p, 'bag')?.slots.filter((x) => x).length ?? 0) > START_BAG ? 'bag.tooFull' : undefined;
  });
  ctx.events.on('item.moved', ({ player }) => {
    const p = ctx.players.get(player);
    if (p && !p.frozen) fitBag(p);
  });

  // ---- Eating, drinking, bandaging, learning, mending ------------------------------------------------------------------
  function swallow(p: Player, container: number, slot: number, def: ItemDef): void {
    const w = watch(p);
    if (performance.now() < w.busyUntil) return;
    const c = def.consume!;
    const taken = ctx.inventory.takeSlot(ctx.inventory.container(container)!, slot, 1);
    if (!taken) return;
    w.busyUntil = performance.now() + Math.min(c.seconds * 1000, 3000);
    const { hunger, thirst, fatigue, warmth } = c;
    // A good cook wastes nothing of what he eats.
    change(p, { ...(hunger && { hunger: hunger * (1 + skills.bonus(p, 'cooking', 'nourishing')) }), ...(thirst && { thirst }), ...(fatigue && { fatigue }), ...(warmth && { warmth }) });
    if (c.health && c.health > 0) heal(p, c.health);
    if (c.health && c.health < 0) ctx.effect(p.id, 'damage', { amount: -c.health, kind: 'poison', direct: true });
    if (c.cures) cure(p, c.cures);
    if (c.buff) buff(p, c.buff.key, c.buff.seconds, c.buff.level);
    if (c.leaves) s.hand(p, [{ item: content.items.need(c.leaves).id, qty: 1 }]);
    s.act(p, 'eat');
    ctx.events.emit('item.used', { player: p.id, item: def.key });
  }
  /** Mends the most worn of what he holds and wears. */
  function mend(p: Player, container: number, slot: number, kit: ItemDef): void {
    const worth = (x: ItemStack | undefined): { def: ItemDef; full: number; gone: number } | undefined => {
      const def = content.items.byId(x?.item ?? 0);
      const full = def?.tool?.durability ?? def?.weapon?.durability ?? def?.armor?.durability;
      return def && full && x?.wear !== undefined && x.wear < full && (def.tier ?? 1) <= REPAIR_KITS[kit.key]!.tier ? { def, full, gone: 1 - x.wear / full } : undefined;
    };
    const worn = [ctx.inventory.held(p), ...p.containers.filter((c) => c.kind === 'gear').flatMap((c) => c.slots.map((stack, i) => ({ container: c, slot: i, stack })))]
      .flatMap((x) => {
        const w = worth(x?.stack);
        return x && w ? [{ ...x, ...w }] : [];
      }).toSorted((a, b) => b.gone - a.gone)[0];
    if (!worn) return s.warn(p, 'mend.nothing');
    const needed = Math.max(kitsToRepair(kit.key, worn.def, worn.gone) ?? 1, 1);
    const use = Math.min(needed, ctx.inventory.container(container)!.slots[slot]!.qty);
    ctx.inventory.takeSlot(ctx.inventory.container(container)!, slot, use);
    ctx.inventory.patch(worn.container, worn.slot, { wear: Math.min(Math.round(worn.stack!.wear! + (worn.full * worn.gone * use) / needed), worn.full) });
    s.act(p, 'craft');
    ctx.toast(p.id, 'success', 'mend.done', { item: { t: 'item', v: worn.def.id } });
    ctx.events.emit('item.used', { player: p.id, item: kit.key });
  }
  ctx.use('inv.use', 50, (p, { container, slot }) => {
    const def = content.items.byId(ctx.inventory.container(container)!.slots[slot]!.item)!;
    if (def.consume) return swallow(p, container, slot, def), true;
    if (def.teaches) {
      // One reads it, and lends it to the next one.
      const taught = skills.teach(p, def.teaches);
      ctx.toast(p.id, taught ? 'success' : 'info', taught ? 'plan.learned' : 'plan.known', { item: { t: 'item', v: def.id } });
      if (taught) ctx.events.emit('item.used', { player: p.id, item: def.key });
      return true;
    }
    if (REPAIR_KITS[def.key]) return mend(p, container, slot, def), true;
    return false;
  });
  /** A full flask from a river. */
  ctx.use('inv.useAt', 50, (p, { container, slot, x, y }) => {
    const box = ctx.inventory.container(container)!;
    const empty = content.items.byId(box.slots[slot]!.item)!;
    const full = FILLS[empty.key];
    if (!full) return false;
    const at = { x: x + 0.5, y: y + 0.5, level: p.pos.level };
    const water = content.grounds.byId(ctx.tiles.get(x, y, p.pos.level)?.ground ?? 0)?.water;
    if (!reaches(p.pos, at, REACH) || !ctx.canPerceive(p, at)) return s.warn(p, 'error.tooFar'), true;
    if (water !== 'fresh') return s.warn(p, water ? 'body.salt' : 'body.noWater'), true;
    const { qty } = box.slots[slot]!;
    ctx.inventory.takeSlot(box, slot, qty);
    s.hand(p, [{ item: content.items.need(full).id, qty }]);
    s.act(p, 'use');
    ctx.events.emit('item.used', { player: p.id, item: empty.key });
    return true;
  });
  /** Somebody else is hurt. */
  ctx.use('inv.useOn', 50, (p, { container, slot, entity }) => {
    const target = s.seen(p, entity);
    const def = content.items.byId(ctx.inventory.container(container)!.slots[slot]!.item)!;
    const c = def.consume;
    if (target?.kind !== 'player' || !c || (!c.cures && !(c.health && c.health > 0))) return false;
    if (!reaches(p.pos, target.pos, REACH)) return s.warn(p, 'error.tooFar'), true;
    ctx.inventory.takeSlot(ctx.inventory.container(container)!, slot, 1);
    ctx.effect(target.id, 'heal', { amount: Math.max(c.health ?? 0, 0), ...(c.cures && { cures: c.cures }) });
    s.act(p, 'use');
    ctx.events.emit('item.used', { player: p.id, item: def.key });
    return true;
  });
  return { heal, buff, cure, change, wound, dead, getUp, tell, rights };
}
