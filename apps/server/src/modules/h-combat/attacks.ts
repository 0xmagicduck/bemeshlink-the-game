import { content } from '@bml/content';
import { type DamageKind, FLAG, type ItemDef, type Pos, type Vec, type WeaponDef, clampY, deltaX, distance, lineClear, reaches, wrapX, zoneIdAt } from '@bml/shared';
import { BLOCK, SHOT_CHARGE, SNEAK_SPEED, THROWN, ahead, blast, capacityOf, dirOf, inCone, loadedIn, nextBlow, offLane, roundsIn, sneaks, unit, weaponOf } from '@bml/shared/rules/h-combat/index';
import type { Container, Entity, Player, ServerContext } from '../../core/api.ts';
import type { Fighting } from './damage.ts';

type Shot = { at: Pos; dir: number; left: number; speed: number; damage: number; kind: DamageKind; source: number; player?: number; /** Found again one time out of two */ item?: number; push: number };
type Bomb = { entity: number; at: Pos; from: Pos; to: Pos; start: number; land: number; boom: number; item: ItemDef; player: number };
type Fire = { at: Pos; radius: number; until: number; next: number; player: number };
const LIVING = ['player', 'mob', 'animal'] as const;
const BUILT = ['structure', 'vehicle'] as const;
const bodyOf = (e: Entity): number => (e.kind === 'mob' ? ((content.mobs.byId(e.def) ?? content.bosses.byId(e.def))?.radius ?? 0.35) : e.kind === 'vehicle' ? 0.9 : 0.35);

export type Attacks = ReturnType<typeof attacks>;
export function attacks(ctx: ServerContext, fight: Fighting, noise: (at: Pos, tiles: number, by?: number) => void) {
  const { now, stance, fighter } = fight;
  const shots: Shot[] = [];
  const bombs: Bomb[] = [];
  const fires: Fire[] = [];
  ctx.onReset(() => void (shots.length = bombs.length = fires.length = 0));

  const able = (p: Player): boolean => p.comps.hp?.now !== 0 && !((p.comps.flags ?? 0) & (FLAG.dead | FLAG.stunned | FLAG.sleeping)) && p.comps.ride?.seat !== 0;
  const held = (p: Player): { def: ItemDef; container: Container; slot: number; load?: number; ref?: number; wear?: number } | undefined => {
    const h = ctx.inventory.held(p);
    return h && { ...h.stack, def: content.items.byId(h.stack.item)!, container: h.container, slot: h.slot };
  };
  const skill = (p: Player, key: 'melee' | 'ranged'): number => ctx.ask('skill', { player: p.id, skill: key }) ?? 0;
  const play = (p: Player, kind: 'swing' | 'shoot' | 'reload' | 'cast', dir: number): void => {
    const s = stance(p);
    s.seq = (s.seq + 1) & 255;
    ctx.entities.set(p, { dir, act: { kind, seq: s.seq, dir } });
  };
  const opaque = (at: Pos): boolean => {
    const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
    const t = ctx.tiles.get(x, y, at.level);
    if (!t || content.grounds.byId(t.ground)?.opaque || content.objects.byId(t.object)?.opaque) return true;
    return ctx.entities.structuresAt(x, y, at.level).some((s) => content.structures.byId(s.def)?.opaque && !s.comps.open);
  };
  /** One blow less for what he holds. */
  function wear(p: Player, key: 'melee' | 'ranged'): void {
    const h = held(p);
    const full = h?.def.weapon?.durability ?? h?.def.tool?.durability;
    if (!h || !full || ctx.rng.chance(0.02 * skill(p, key))) return;
    const left = (h.wear ?? full) - 1;
    if (left > 0) return ctx.inventory.patch(h.container, h.slot, { wear: left });
    const broken = ctx.inventory.takeSlot(h.container, h.slot, 1)!;
    for (const rounds of roundsIn(h.def, broken)) {
      const over = ctx.inventory.give(p, rounds);
      if (over) ctx.inventory.drop(p.pos, [{ ...rounds, qty: over }]);
    }
    ctx.toast(p.id, 'warning', 'combat.broken', { item: { t: 'item', v: h.def.id } });
  }
  /** Cooldown, state: false when the blow must be forgotten. */
  function ready(p: Player, weapon: WeaponDef): boolean {
    if (!able(p)) return false;
    const f = fighter(p);
    const next = nextBlow(f.ready, now(), weapon.cooldownMs);
    if (next === undefined) return false;
    f.ready = next;
    if (stance(p).blocking !== undefined) block(p, false);
    return true;
  }

  // ---- By hand ------------------------------------------------------------------------------------------------------
  ctx.intent('attack.melee', (p, { dir }) => {
    const h = held(p);
    const weapon = h?.def.weapon?.ranged || (h && THROWN[h.def.key]) ? weaponOf(undefined) : weaponOf(h?.def);
    if (!ready(p, weapon)) return;
    play(p, 'swing', dir);
    const s = stance(p);
    s.last = 'melee';
    delete s.reload;
    let amount = weapon.damage * (1 + 0.01 * skill(p, 'melee'));
    let { kind } = weapon;
    const cost = h?.def.battery && SHOT_CHARGE[h.def.key];
    // A flat battery leaves a stick.
    if (cost && !loadedIn(h.def, h)) [amount, kind] = [8, 'blunt'];
    /** Nothing that stops a body stands between them: one does not strike through a window. */
    const open = (e: Entity): boolean => lineClear(p.pos, e.pos, (x, y, level) => ctx.tiles.blocked(x, y, level) && ctx.entities.structureAt(x, y, level)?.id !== e.id);
    const before = (e: Entity): boolean => e.id !== p.id && e.id !== p.comps.ride?.carrier && inCone(p.pos, dir, e.pos, weapon.range, weapon.arc ?? 30, bodyOf(e));
    let hit = ctx.entities.near(p.pos, weapon.range + 2.2).filter((e) => (LIVING as readonly string[]).includes(e.kind) && e.comps.hp?.now !== 0 && before(e) && ctx.canPerceive(p, e) && open(e));
    // Walls and cars only when nobody alive is there: one does not wreck a door by missing a rat.
    if (!hit.length) hit = ctx.entities.near(p.pos, weapon.range + 2.2).filter((e) => (BUILT as readonly string[]).includes(e.kind) && (e.kind === 'vehicle' || e.comps.build?.owner !== undefined) && before(e) && open(e)).toSorted((a, b) => distance(p.pos, a.pos) - distance(p.pos, b.pos)).slice(0, 1);
    if (!hit.length) return;
    for (const e of hit) strike(e, { amount, kind, source: p.id, player: p.id }, weapon.knockback ?? 0, p.pos);
    wear(p, 'melee');
    if (cost && h && loadedIn(h.def, h)) ctx.inventory.patch(h.container, h.slot, { load: (h.load ?? h.def.battery!.capacityWh * 10) - cost });
  });
  function strike(e: Entity, damage: Parameters<typeof ctx.effect<'damage'>>[2], push: number, from: Vec): void {
    const u = unit(dirOf(from, e.pos));
    // Between players, only a blast pushes: one would strike somebody out of one's own reach.
    const moves = push && (e.kind === 'mob' || e.kind === 'animal' || (e.kind === 'player' && damage.player === undefined));
    ctx.effect(e.id, 'h-combat.blow', { damage, ...(moves && { push: { x: u.x * push, y: u.y * push } }) });
  }
  function block(p: Player, on: boolean): void {
    const [s, f, t] = [stance(p), fighter(p), now()];
    if (on) {
      const h = held(p);
      // Said again while it is up, it changes nothing.
      if (s.blocking !== undefined || !able(p) || !(h?.def.weapon || h?.def.tool) || h.def.weapon?.ranged || t < f.ready - 300) return;
      s.blocking = t >= f.parry ? t : 0;
      f.parry = t + BLOCK.againMs;
    } else s.blocking = undefined;
    ctx.entities.flag(p, 'guarding', on);
    ctx.entities.speed(p, 'block', on ? BLOCK.speed : 1);
  }
  fight.lower = (p) => block(p, false);
  ctx.intent('attack.block', (p, { on }) => block(p, on));
  const bend = (p: Player): void => ctx.entities.speed(p, 'sneak', (p.comps.flags ?? 0) & FLAG.sneaking ? SNEAK_SPEED : 1);
  ctx.intent('sneak', (p, { on }) => {
    ctx.entities.flag(p, 'sneaking', on);
    bend(p);
  });
  // The flags are saved and travel; what the hands did stays behind, and so does the pace after a disconnection.
  for (const back of ['player.arrived', 'player.entered'] as const) ctx.events.on(back, ({ player }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    block(p, false);
    bend(p);
  });

  // ---- From afar -----------------------------------------------------------------------------------------------------
  /** First stack of his that fits this weapon: the order of his bag is his choice. */
  function round(p: Player, type: string, only?: number): { container: Container; slot: number; def: ItemDef } | undefined {
    for (const kind of ['hotbar', 'bag'] as const) {
      const container = ctx.inventory.of(p, kind);
      for (const [slot, s] of (container?.slots ?? []).entries()) {
        const def = s && content.items.byId(s.item);
        if (container && def?.ammo?.type === type && (only === undefined || only === def.id)) return { container, slot, def };
      }
    }
    return undefined;
  }
  const reserve = (p: Player, type: string): number => content.items.list.filter((i) => i.ammo?.type === type).reduce((n, i) => n + ctx.inventory.count(p, i.id), 0);
  function ammo(p: Player): void {
    const h = held(p);
    const s = stance(p);
    const ranged = h?.def.weapon?.ranged;
    const data = ranged || (h?.def.battery && SHOT_CHARGE[h.def.key])
      ? { loaded: loadedIn(h!.def, h!), capacity: capacityOf(h!.def), reserve: ranged ? reserve(p, ranged.ammo) : 0, reloadUntil: s.reload?.until ?? 0 }
      : { loaded: 0, capacity: 0, reserve: h && THROWN[h.def.key] ? ctx.inventory.count(p, h.def.id) : 0, reloadUntil: 0 };
    const told = JSON.stringify(data);
    if (told === s.told || (s.told === undefined && !data.capacity && !data.reserve)) return;
    s.told = told;
    ctx.send(p.id, 'combat.ammo', data);
  }
  const say = (p: Player, key: string): void => void ctx.send(p.id, 'combat.refused', { text: { key, params: [] } });
  const RECHARGE_MS = 2500;
  function reload(p: Player, asked: boolean): void {
    const h = held(p);
    const s = stance(p);
    if (!h || !able(p) || s.reload) return;
    const { ranged } = h.def.weapon ?? {};
    if (h.def.battery && SHOT_CHARGE[h.def.key]) {
      if (loadedIn(h.def, h) >= capacityOf(h.def) || (!asked && loadedIn(h.def, h))) return;
      if (!spare(p)) return asked ? say(p, 'combat.noBattery') : undefined;
      s.reload = { until: now() + RECHARGE_MS, slot: h.slot, item: h.def.id };
    } else if (ranged) {
      const loaded = loadedIn(h.def, h);
      if (loaded >= ranged.magazine) return;
      if (!round(p, ranged.ammo, loaded ? h.ref : undefined)) return asked ? say(p, 'combat.noAmmo') : undefined;
      s.reload = { until: now() + ranged.reloadMs, slot: h.slot, item: h.def.id };
    } else return;
    play(p, 'reload', p.comps.dir ?? 64);
    ammo(p);
  }
  /** A battery of the bag that still holds something. */
  function spare(p: Player): { container: Container; slot: number; load: number } | undefined {
    for (const kind of ['hotbar', 'bag'] as const) {
      const container = ctx.inventory.of(p, kind);
      for (const [slot, s] of (container?.slots ?? []).entries()) {
        const def = s && content.items.byId(s.item);
        const load = s?.load ?? (def?.battery?.capacityWh ?? 0) * 10;
        if (container && def?.battery && def.tags?.includes('battery') && load > 0) return { container, slot, load };
      }
    }
    return undefined;
  }
  function reloaded(p: Player): void {
    const s = stance(p);
    const h = held(p);
    delete s.reload;
    if (!h) return;
    const { ranged } = h.def.weapon ?? {};
    if (h.def.battery && SHOT_CHARGE[h.def.key]) {
      const from = spare(p);
      const has = h.load ?? h.def.battery.capacityWh * 10;
      if (!from) return;
      const poured = Math.min(from.load, h.def.battery.capacityWh * 10 - has);
      const pile = content.items.byId(from.container.slots[from.slot]!.item)!;
      // A salt pile only works once, like for the radios.
      if (pile.key === 'voltaic-pile') ctx.inventory.takeSlot(from.container, from.slot, 1);
      else ctx.inventory.patch(from.container, from.slot, { load: from.load - poured });
      ctx.inventory.patch(h.container, h.slot, { load: has + poured });
    } else if (ranged) {
      let loaded = loadedIn(h.def, h);
      let ref = loaded ? h.ref : undefined;
      for (let from = round(p, ranged.ammo, ref); from && loaded < ranged.magazine; from = round(p, ranged.ammo, ref)) {
        const got = ctx.inventory.takeSlot(from.container, from.slot, Math.min(ranged.magazine - loaded, from.container.slots[from.slot]!.qty))!;
        [loaded, ref] = [loaded + got.qty, got.item];
      }
      if (ref !== undefined) ctx.inventory.patch(h.container, h.slot, { load: loaded, ref });
    }
  }
  ctx.intent('reload', (p) => reload(p, true));

  ctx.intent('attack.ranged', (p, { dir }) => {
    const h = held(p);
    const ranged = h?.def.weapon?.ranged;
    if (!h || !ranged || !able(p)) return;
    const s = stance(p);
    if (s.reload) return;
    const electric = SHOT_CHARGE[h.def.key];
    const loose = electric ? round(p, ranged.ammo) : undefined;
    if (!loadedIn(h.def, h) || (electric && !loose)) return electric && !loose ? say(p, 'combat.noAmmo') : reload(p, true);
    if (!ready(p, h.def.weapon!)) return;
    const bullet = loose?.def ?? content.items.byId(h.ref ?? 0) ?? content.items.list.find((i) => i.ammo?.type === ranged.ammo)!;
    if (electric) {
      ctx.inventory.takeSlot(loose!.container, loose!.slot, 1);
      ctx.inventory.patch(h.container, h.slot, { load: (h.load ?? h.def.battery!.capacityWh * 10) - electric });
    } else ctx.inventory.patch(h.container, h.slot, { load: h.load! - 1, ...(h.load === 1 && { ref: undefined }) });
    s.last = 'ranged';
    play(p, 'shoot', dir);
    const level = skill(p, 'ranged');
    const spread = ranged.spread * (1 - 0.02 * level) * (sneaks(p.comps) ? 0.6 : 1);
    const damage = (h.def.weapon!.damage + (bullet.ammo?.damage ?? 0)) * (1 + 0.01 * level);
    for (let n = ranged.pellets ?? 1; n > 0; n--) fire({ at: p.pos, dir: dir + (ctx.rng.next() * 2 - 1) * spread, left: h.def.weapon!.range, speed: ranged.speed, damage, kind: h.def.weapon!.kind, source: p.id, player: p.id, push: ranged.pellets ? 0.3 : 0.5, ...(['arrow', 'bolt'].includes(ranged.ammo) && { item: bullet.id }) }, bullet.key);
    wear(p, 'ranged');
    // Cord and air make no noise.
    if (['shell', 'rifle-round', 'flare'].includes(ranged.ammo)) noise(p.pos, ranged.ammo === 'flare' ? 20 : 36, p.id);
    if (h.load === 1 && !electric) reload(p, false);
    ammo(p);
  });
  /** The client draws it from here: direction and speed are all there is to know. */
  function fire(shot: Shot, looks: string): void {
    shots.push(shot);
    ctx.sendNear(shot.at, 48, 'effect', { key: `shot.${looks}`.slice(0, 32), pos: shot.at, dir: Math.round(shot.dir) & 255, power: Math.min(Math.round(shot.left * 4), 255) });
  }
  const ours = (at: Vec): boolean => [...ctx.zones.list()].some((z) => z.id === zoneIdAt(at.x, at.y));
  function fly(s: Shot, dt: number): boolean {
    const go = Math.min((s.speed * dt) / 1000, s.left);
    let end = s.at;
    let gone = 0;
    let wall = false;
    for (; gone < go && !wall; ) {
      gone = Math.min(gone + 0.3, go);
      end = { ...ahead(s.at, s.dir, gone), level: s.at.level };
      wall = opaque(end);
    }
    const along = (e: Entity): number => deltaX(s.at.x, e.pos.x) * unit(s.dir).x + (e.pos.y - s.at.y) * unit(s.dir).y;
    const [hit] = ctx.entities.near(s.at, gone + 2.2)
      .filter((e) => e.id !== s.source && e.comps.hp?.now !== 0 && (e.kind === 'player' || (s.player !== undefined && (e.kind === 'mob' || e.kind === 'animal' || e.kind === 'vehicle'))) && along(e) > -0.2 && offLane(s.at, s.dir, gone, e.pos) <= bodyOf(e) && ctx.players.get(s.source)?.comps.ride?.carrier !== e.id)
      .toSorted((a, b) => along(a) - along(b));
    if (hit) strike(hit, { amount: s.damage, kind: s.kind, source: s.source, ...(s.player !== undefined && { player: s.player }) }, s.push, s.at);
    else if (wall && s.player !== undefined) {
      const built = ctx.entities.structureAt(Math.floor(end.x), Math.floor(end.y), end.level);
      if (built?.comps.build?.owner !== undefined) ctx.effect(built.id, 'damage', { amount: s.damage, kind: s.kind, source: s.source, player: s.player });
    }
    s.at = end;
    s.left -= gone;
    if (!hit && !wall && s.left > 0.01) return true;
    if (s.item && ctx.rng.chance(0.5)) {
      // shortcut: nothing can be put down in the ground of another process, it is found on this side of the border; a message to the owner if that is ever noticed.
      let back = wall && !hit ? 0.6 : 0;
      const fell = (): Pos => ({ ...ahead(hit ? hit.pos : end, s.dir + 128, back), level: end.level });
      while (!ours(fell()) && back < 40) back += 0.5;
      if (ours(fell())) ctx.inventory.drop(fell(), [{ item: s.item, qty: 1 }]);
    }
    if (wall) ctx.sendNear(end, 24, 'effect', { key: 'impact', pos: end, dir: Math.round(s.dir) & 255, power: 90 });
    return false;
  }

  // ---- Thrown ---------------------------------------------------------------------------------------------------------
  ctx.use('inv.useAt', 50, (p, { container: id, slot, x, y }) => {
    const container = ctx.inventory.container(id)!;
    const def = content.items.byId(container.slots[slot]!.item)!;
    const how = THROWN[def.key];
    if (!how) return false;
    const aim = { x: x + 0.5, y: y + 0.5, level: p.pos.level };
    if (!reaches(p.pos, aim, def.weapon!.range + 0.8)) return say(p, 'error.tooFar'), true;
    if (!ready(p, def.weapon!)) return true;
    // From the bag first: the hand stays full until the last one.
    const bag = ctx.inventory.of(p, 'bag');
    const spare = bag?.slots.findIndex((s) => s?.item === def.id) ?? -1;
    if (bag && spare >= 0) ctx.inventory.takeSlot(bag, spare, 1);
    else ctx.inventory.takeSlot(container, slot, 1);
    const dir = dirOf(p.pos, aim);
    play(p, 'cast', dir);
    // It stops at the first wall: nothing is thrown through one.
    const far = distance(p.pos, aim);
    let to = p.pos;
    for (let d = 0.3; d <= far; d += 0.3) {
      const next = { ...ahead(p.pos, dir, d), level: p.pos.level };
      if (opaque(next)) break;
      to = next;
    }
    const t = now();
    const land = t + (distance(p.pos, to) / how.speed) * 1000;
    const e = ctx.entities.spawn({ kind: 'projectile', def: def.id, pos: p.pos, comps: { velocity: { x: unit(dir).x * how.speed, y: unit(dir).y * how.speed } } });
    bombs.push({ entity: e?.id ?? 0, at: p.pos, from: p.pos, to, start: t, land, boom: land + how.fuseMs, item: def, player: p.id });
    ctx.events.emit('item.used', { player: p.id, item: def.key });
    return true;
  });
  function bomb(b: Bomb, t: number): boolean {
    const e = ctx.entities.get(b.entity);
    if (t < b.land || distance(b.at, b.to) > 0.05) {
      const share = Math.min((t - b.start) / Math.max(b.land - b.start, 1), 1);
      b.at = { x: wrapX(b.from.x + deltaX(b.from.x, b.to.x) * share), y: clampY(b.from.y + (b.to.y - b.from.y) * share), level: b.from.level };
      if (e) ctx.entities.move(e, b.at);
      if (share === 1 && e) ctx.entities.set(e, { velocity: { x: 0, y: 0 } });
    }
    if (t < b.boom) return true;
    if (e) ctx.entities.remove(e);
    const how = THROWN[b.item.key]!;
    const { damage, kind } = b.item.weapon!;
    const by = { source: b.player, player: b.player };
    for (const near of ctx.entities.near(b.to, how.radius + 2)) {
      const away = Math.max(distance(b.to, near.pos) - bodyOf(near), 0);
      const amount = blast(damage, how.radius, away);
      if (!amount) continue;
      if ((LIVING as readonly string[]).includes(near.kind)) {
        if (!ctx.canPerceive(b.to, near) || !ctx.tiles.sight(b.to, near.pos)) continue;
        const u = unit(dirOf(b.to, near.pos));
        ctx.effect(near.id, 'h-combat.blow', { damage: { amount, kind, ...by }, ...(!how.burnMs && { push: { x: u.x * 2, y: u.y * 2 } }) });
      } else if ((near.kind === 'vehicle' || (near.kind === 'structure' && near.comps.build?.owner !== undefined)) && ctx.tiles.sight(b.to, near.pos)) ctx.effect(near.id, 'damage', { amount: amount * how.breaks, kind, ...by });
    }
    if (how.burnMs) fires.push({ at: b.to, radius: how.radius, until: t + how.burnMs, next: t + 1000, player: b.player });
    ctx.sendNear(b.to, 64, 'effect', { key: `boom.${b.item.key}`.slice(0, 32), pos: b.to, dir: 0, power: 255 });
    noise(b.to, how.burnMs ? 14 : 44, b.player);
    return false;
  }
  function burn(f: Fire, t: number): boolean {
    if (t >= f.next) {
      f.next += 1000;
      for (const e of ctx.entities.near(f.at, f.radius + 1)) if ((LIVING as readonly string[]).includes(e.kind) && distance(f.at, e.pos) <= f.radius && ctx.canPerceive(f.at, e) && ctx.tiles.sight(f.at, e.pos)) ctx.effect(e.id, 'damage', { amount: 5, kind: 'fire', source: f.player, player: f.player });
    }
    return t < f.until;
  }

  /** One at a time: a shot that fails does not take the others with it. What it sets off waits for the next tick. */
  function each<T>(list: T[], goesOn: (x: T) => boolean): void {
    for (const x of list.splice(0)) {
      try {
        if (goesOn(x)) list.push(x);
      } catch (error) {
        ctx.log('error', 'a shot failed', { error: String(error) });
      }
    }
  }

  return {
    fire,
    opaque,
    tick(t: number, dt: number): void {
      each(shots, (x) => fly(x, dt));
      each(bombs, (x) => bomb(x, t));
      each(fires, (x) => burn(x, t));
      for (const p of ctx.players.list()) {
        const st = stance(p);
        const h = ctx.inventory.held(p);
        if (st.reload && (h?.slot !== st.reload.slot || h.stack.item !== st.reload.item)) delete st.reload;
        if (st.reload && t >= st.reload.until) {
          reloaded(p);
          ammo(p);
        }
        if (st.held !== (h?.stack.item ?? 0)) {
          st.held = h?.stack.item ?? 0;
          if (st.blocking !== undefined) block(p, false);
          ammo(p);
        }
        fight.bleed(p, t);
      }
    },
    /** Once in a while: what the bag holds may have changed. */
    counts(): void {
      for (const p of ctx.players.list()) ammo(p);
    },
  };
}
