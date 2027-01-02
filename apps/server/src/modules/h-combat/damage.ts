import { content } from '@bml/content';
import { damageTaken } from '@bml/content/e-content/balance';
import { MODULE_EFFECTS } from '@bml/content/e-content/gear';
import { type Effects, type I18nText, type Shield, type Vec, type War, FLAG, MOVE_STEP_MS, afterAttack, deltaX, playerProtection, stepMovement } from '@bml/shared';
import { BEGINNER_MS, COMBAT_LOGOUT_MS, COMBAT_MS, RESPAWN_INVULNERABLE_MS } from '@bml/shared';
import { ARMOUR_SLOTS, BLOCK, LIMP, SURPRISE, WOUNDS, type Wound, armourShares, dirOf, raidProtection, resisted, sneaks, turnBetween, woundOf } from '@bml/shared/rules/h-combat/index';
import type { Entity, Player, ServerContext } from '../../core/api.ts';

/** Saved with the player. */
export type Fighter = Shield & { combatUntil: number; /** Next blow allowed */ ready: number; /** Next guard that may parry */ parry: number; wounds: Partial<Record<Wound, { until: number; next: number }>> };
/** Kept in memory: what a hand does right now. */
export type Stance = { /** Since when his guard is up; 0 when it came too soon after another to parry */ blocking?: number; reload?: { until: number; slot: number; item: number }; held?: number; told?: string; seq: number; /** Parts of a point of experience */ xp: number; last?: 'melee' | 'ranged' };
export type Damage = Effects['damage'];
/** What the creatures do with a blow: they live in another file. */
export type Creature = { calm(e: Entity): boolean; hurt(e: Entity, d: Damage, amount: number): void; died(e: Entity, d: Damage): void; weak(e: Entity): number; push(e: Entity): boolean; /** Too far from its lair for a boss to care, or to be hurt */ beyond(e: Entity, player: number): boolean };

const text = (key: string, params: I18nText['params'] = []): I18nText => ({ key, params });

export type Fighting = ReturnType<typeof fighting>;
/** Who may be hurt, by how much, and what follows. The only place that lowers `hp`. */
export function fighting(ctx: ServerContext, creature: Creature) {
  const now = (): number => ctx.clock.now();
  const [members, pacts, wars, sides] = [ctx.replica('member'), ctx.replica('pact'), ctx.replica('war'), ctx.replica('warSide')];
  const stances = new Map<number, Stance>();
  ctx.onReset(() => stances.clear());
  const stance = (p: Entity): Stance => stances.get(p.id) ?? stances.set(p.id, { seq: p.comps.act?.seq ?? 0, xp: 0 }).get(p.id)!;
  const fighter = (p: Entity): Fighter => ctx.data<Fighter>(p, () => ({ beginnerUntil: 0, invulnerableUntil: 0, combatUntil: 0, ready: 0, parry: 0, wounds: {} }));

  // ---- Protections ------------------------------------------------------------------------------------------------
  const clanOf = (player: number | undefined): number | undefined => (player === undefined ? undefined : members.get(player)?.clan);
  /** Clans he fights for: his own, and those of the wars he was in when he left. */
  const fightsFor = (player: number): number[] => [clanOf(player), ...(sides.get(player) ?? []).map((s) => s.clan)].filter((c) => c !== undefined);
  const show = (p: Player): void => {
    const f = fighter(p);
    const t = now();
    ctx.entities.flag(p, 'protected', t < f.beginnerUntil);
    ctx.entities.flag(p, 'invulnerable', t < f.invulnerableUntil);
    ctx.entities.flag(p, 'inCombat', t < f.combatUntil);
    ctx.touch(p);
  };
  const tell = (p: Player): void => {
    const { beginnerUntil, invulnerableUntil, combatUntil } = fighter(p);
    show(p);
    ctx.send(p.id, 'protection', { beginnerUntil, invulnerableUntil, combatUntil });
  };
  const inCombat = (p: Player): void => {
    const f = fighter(p);
    const t = now();
    const fresh = t >= f.combatUntil;
    f.combatUntil = t + COMBAT_MS;
    p.lingerUntil = Math.max(p.lingerUntil, t + COMBAT_LOGOUT_MS);
    // The date moves at each blow: told when a fight begins, then every ten seconds.
    if (fresh || f.combatUntil - (shown.get(p.id) ?? 0) > 10_000) {
      shown.set(p.id, f.combatUntil);
      tell(p);
    }
  };
  const shown = new Map<number, number>();
  ctx.onReset(() => shown.clear());

  const building = (player: number, e: Entity): string | undefined => {
    const claim = ctx.ask('claim', e.pos);
    const owner = e.comps.build?.owner ?? e.comps.animal?.keeper ?? claim?.owner;
    if (owner === player) return 'combat.own';
    const owners = [claim?.clan, ...(owner !== undefined ? fightsFor(owner) : [])].filter((c) => c !== undefined);
    return raidProtection(wars.values() as Iterable<War>, fightsFor(player), owners, now());
  };
  /** Why this blow does nothing. A wild animal belongs to nobody. */
  function refusal(e: Entity, d: Damage): string | undefined {
    const person = (p: Entity): string | undefined => {
      if (d.source !== undefined && now() < fighter(p).invulnerableUntil) return 'protection.invulnerable';
      if (d.player === undefined || d.player === p.id) return undefined;
      const [mine, his] = [clanOf(d.player), clanOf(p.id)];
      const pact = mine !== undefined && his !== undefined && mine !== his ? pacts.get(`${Math.min(mine, his)}:${Math.max(mine, his)}`) : undefined;
      return playerProtection(fighter(p), now(), mine !== undefined && mine === his, !!pact && now() < (pact.until ?? Infinity));
    };
    let why: string | undefined;
    if (e.kind === 'player') why = person(e);
    else if (e.kind === 'mob') why = d.player !== undefined && creature.beyond(e, d.player) ? 'combat.beyond' : undefined;
    else if (d.player !== undefined) {
      const aboard = (e.comps.carrier?.riders ?? []).flatMap((id) => ctx.players.get(id) ?? []);
      if (aboard.length) why = aboard.map(person).find((w) => w);
      else if (e.kind !== 'animal' || e.comps.animal?.keeper !== undefined) why = building(d.player, e);
    }
    return why ?? (d.source === undefined ? undefined : ctx.allowed('attack', { id: d.source, ...(d.player !== undefined && { player: d.player }) }, e));
  }

  // ---- Armour -----------------------------------------------------------------------------------------------------
  function armour(p: Entity, d: Damage, amount: number): number {
    const gear = ctx.inventory.of(p, 'gear');
    const stacks = ARMOUR_SLOTS.map((_, i) => gear?.slots[i]);
    const worn = stacks.map((s) => (s ? content.items.byId(s.item) : undefined));
    // A module is sewn in: the piece keeps its number.
    const sewn = stacks.map((s) => MODULE_EFFECTS[content.items.byId(s?.ref ?? 0)?.key ?? '']?.resist?.[d.kind] ?? 0);
    const shares = [...armourShares(worn, content.armorSets.list, d.kind), ...sewn];
    const met = worn.flatMap((w, i) => (w?.armor?.resist[d.kind] ? [i] : []));
    if (gear && met.length && amount >= 3) wear(p, gear, ctx.rng.pick(met), worn);
    return damageTaken(amount, shares);
  }
  function wear(p: Entity, gear: NonNullable<ReturnType<typeof ctx.inventory.of>>, slot: number, worn: (ReturnType<typeof content.items.byId>)[]): void {
    const left = (gear.slots[slot]!.wear ?? worn[slot]!.armor!.durability) - 1;
    if (left > 0) return ctx.inventory.patch(gear, slot, { wear: left });
    ctx.inventory.takeSlot(gear, slot, 1);
    ctx.toast(p.id, 'warning', 'combat.broken', { item: { t: 'item', v: worn[slot]!.id } });
  }

  // ---- Damage ------------------------------------------------------------------------------------------------------
  const MAXIMA = { mob: undefined, structure: content.structures, vehicle: content.vehicles, animal: content.animals } as const;
  function health(e: Entity): { now: number; max: number } | undefined {
    if (e.comps.hp) return e.comps.hp;
    const max = MAXIMA[e.kind as keyof typeof MAXIMA]?.byId(e.def)?.hp;
    return max === undefined ? undefined : { now: max, max };
  }
  ctx.onEffect('damage', (e, d) => void take(e, d));
  // What comes with a blow comes only if it has landed: nobody is pushed who cannot be hurt.
  ctx.onEffect('h-combat.blow', (e, { damage, push, wound }) => {
    if (!take(e, damage)) return;
    const p = wound && ctx.players.get(e.id);
    if (p && p.comps.hp?.now) hurt(p, wound);
    if (push) shove(e, push);
  });
  /** True when something went through. */
  function take(e: Entity, d: Damage): boolean {
    const hp = health(e);
    if (!hp || hp.now <= 0 || (e.comps.flags ?? 0) & FLAG.dead || !(d.amount > 0)) return false;
    const answer = (amount: number, more: { critical?: boolean; lethal?: boolean; refused?: I18nText } = {}): false => {
      if (d.player !== undefined && d.player !== e.id) ctx.effect(d.player, 'attack.result', { target: e.id, amount, kind: d.kind, critical: !!more.critical, lethal: !!more.lethal, ...(more.refused && { refused: more.refused }) });
      return false;
    };
    const why = refusal(e, d);
    if (why) return answer(0, { refused: text(why) });

    const from = d.source === undefined || d.source === e.id ? undefined : ctx.entities.get(d.source);
    let amount = d.amount;
    let critical = !!d.critical;
    // Nobody saw him come: a creature at rest, a player who turns his back.
    if (from && !d.direct && !critical && sneaks(from.comps) && (e.kind === 'mob' ? creature.calm(e) : e.kind === 'player' && turnBetween(e.comps.dir ?? 0, dirOf(e.pos, from.pos)) > 96)) critical = true;
    if (critical) amount *= SURPRISE;
    if (e.kind === 'mob') amount *= creature.weak(e);
    const guardUp = e.kind === 'player' ? stances.get(e.id)?.blocking : undefined;
    if (guardUp !== undefined && from && !d.direct && turnBetween(e.comps.dir ?? 0, dirOf(e.pos, from.pos)) <= BLOCK.arc) {
      const parried = now() - guardUp <= BLOCK.parryMs;
      if (from.kind === 'mob' && parried) ctx.effect(from.id, 'h-combat.stagger', { ms: 1200 });
      ctx.sendNear(e.pos, 24, 'effect', { key: parried ? 'parry' : 'block', pos: e.pos, dir: e.comps.dir ?? 0, power: 128 });
      if (parried) return answer(0);
      amount *= 1 - BLOCK.share;
    }
    if (e.kind === 'player') amount = d.direct ? Math.round(amount) : armour(e, d, amount);
    else {
      const def = e.kind === 'mob' ? (content.mobs.byId(e.def) ?? content.bosses.byId(e.def)) : e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
      amount = resisted(amount, def?.resist, d.kind);
    }
    if (amount <= 0) return answer(0);
    const left = Math.max(hp.now - amount, 0);
    ctx.entities.set(e, { hp: { now: left, max: hp.max } });
    if (e.persistent || e.kind === 'player') ctx.touch(e);
    // What it had left, not what the blow was worth.
    answer(Math.min(amount, hp.now), { critical, lethal: left === 0 });
    if (d.source !== undefined) ctx.events.emit('attack.made', { attacker: d.source, target: e.id });

    if (e.kind === 'player') {
      const p = e as Player;
      ctx.send(p.id, 'combat.hit', { target: p.id, amount: Math.min(amount, 65_535), kind: d.kind, critical, lethal: left === 0 });
      if (d.source !== undefined && d.source !== p.id) inCombat(p);
      const wound = d.direct ? undefined : woundOf(d.kind, amount);
      if (wound && left) hurt(p, wound);
    }
    if (e.kind === 'mob') creature.hurt(e, d, amount);
    if (left === 0) end(e, d);
    return true;
  }

  const killerName = (d: Damage): I18nText => {
    const from = d.source === undefined ? undefined : ctx.entities.get(d.source);
    if (from?.kind === 'mob') return text('death.mob', [{ key: 'mob', value: { t: 'mob', v: from.def } }]);
    if (d.player !== undefined && from?.comps.name) return text('death.player', [{ key: 'name', value: { t: 'text', v: from.comps.name } }]);
    return text(`death.${d.kind}`);
  };
  function end(e: Entity, d: Damage): void {
    const killer = d.player !== undefined && { killer: d.player };
    if (e.kind === 'player') {
      fighter(e).wounds = {};
      ctx.entities.speed(e, 'wound', 1);
      api.lower(e as Player);
      ctx.events.emit('player.died', { player: e.id, ...(killer || (d.source !== undefined && { killer: d.source })), cause: killerName(d) });
      if (d.player !== undefined && d.player !== e.id) score(d.player, fightsFor(e.id), 5, 'kill');
    } else if (e.kind === 'mob') creature.died(e, d);
    else if (e.kind === 'structure') {
      ctx.events.emit('structure.destroyed', { entity: e.id, structure: content.structures.byId(e.def)?.key ?? '', ...(d.player !== undefined && { by: d.player }) });
      if (d.player !== undefined) score(d.player, [ctx.ask('claim', e.pos)?.clan, clanOf(e.comps.build?.owner)].filter((c) => c !== undefined), 10, 'structure');
    } else if (e.kind === 'vehicle') ctx.events.emit('vehicle.destroyed', { entity: e.id, vehicle: content.vehicles.byId(e.def)?.key ?? '', ...(d.player !== undefined && { by: d.player }) });
    else if (e.kind === 'animal') ctx.events.emit('animal.killed', { entity: e.id, animal: content.animals.byId(e.def)?.key ?? '', ...killer });
  }
  function score(by: number, against: number[], points: number, reason: string): void {
    for (const w of wars.values()) for (const [a, b] of [[w.a, w.b], [w.b, w.a]] as const) if (fightsFor(by).includes(a) && against.includes(b)) return ctx.service('clans').cast('war.score', { by: a, against: b, points, reason });
  }

  // ---- Wounds ------------------------------------------------------------------------------------------------------
  /** What a wound takes is counted here. Lot G shows the state and gives the remedies (`buff`, then `heal` with `cures`). */
  function hurt(p: Player, wound: Wound): void {
    const { ms, everyMs } = WOUNDS[wound];
    const f = fighter(p);
    f.wounds[wound] = { until: now() + ms, next: f.wounds[wound]?.next ?? now() + everyMs };
    limp(p);
    if (wound !== 'lame') ctx.effect(p.id, 'buff', { key: wound, seconds: ms / 1000, level: 1 });
  }
  const limp = (p: Entity): void => ctx.entities.speed(p, 'wound', fighter(p).wounds.fracture || fighter(p).wounds.lame ? LIMP : 1);
  ctx.onEffect('heal', (e, { cures }) => {
    if (e.kind !== 'player' || !cures) return;
    const f = fighter(e);
    for (const c of cures) delete f.wounds[c as Wound];
    limp(e);
  });
  function bleed(p: Player, t: number): void {
    const f = fighter(p);
    for (const [key, w] of Object.entries(f.wounds) as [Wound, { until: number; next: number }][]) {
      const { everyMs, damage, kind } = WOUNDS[key];
      if (t >= w.until) {
        delete f.wounds[key];
        limp(p);
      } else if (everyMs && t >= w.next) {
        w.next = t + everyMs;
        ctx.effect(p.id, 'damage', { amount: damage, kind, direct: true });
      }
    }
  }

  ctx.onEffect('knockback', shove);
  function shove(e: Entity, v: Vec): void {
    if (e.comps.ride || (e.kind === 'mob' && !creature.push(e)) || !['player', 'mob', 'animal'].includes(e.kind)) return;
    // By steps of a third of a tile: nobody goes through a wall.
    const far = Math.min(Math.hypot(v.x, v.y), 10);
    let to = e.pos;
    for (let gone = 0; gone < far; gone += 1 / 3) to = stepMovement(to, { dx: (v.x / Math.hypot(v.x, v.y)) * 127, dy: (v.y / Math.hypot(v.x, v.y)) * 127, run: false }, 1000 / MOVE_STEP_MS / 3, (x, y) => ctx.tiles.blocked(x, y, e.pos.level));
    ctx.entities.move(e, to);
  }

  // ---- The answer to the one who struck ----------------------------------------------------------------------------
  ctx.onEffect('attack.result', (e, r) => {
    const p = ctx.players.get(e.id);
    if (!p) return;
    if (r.refused) return void ctx.send(p.id, 'combat.refused', { target: r.target, text: r.refused });
    ctx.send(p.id, 'combat.hit', { target: r.target, amount: Math.min(r.amount, 65_535), kind: r.kind, critical: r.critical, lethal: r.lethal });
    const target = ctx.entities.get(r.target);
    if (!target) return;
    // A wall, a car or a kept animal is somebody's: nobody raids from behind his own protections.
    const theirs = target.kind !== 'mob' && (target.kind !== 'animal' || target.comps.animal?.keeper !== undefined);
    const f = fighter(p);
    const lost = theirs && now() < f.beginnerUntil ? 'combat.protectionLost' : now() < f.invulnerableUntil ? 'combat.untouchableLost' : undefined;
    if (lost) {
      // Whoever has just come back and strikes, even a beast, is in the fight again.
      Object.assign(f, afterAttack(f, now()), !theirs && { beginnerUntil: f.beginnerUntil });
      ctx.toast(p.id, 'warning', lost);
      tell(p);
    }
    if (theirs || target.kind === 'mob') inCombat(p);
    const def = target.kind === 'mob' ? (content.mobs.byId(target.def) ?? content.bosses.byId(target.def)) : undefined;
    const s = stance(p);
    if (!def || !s.last) return;
    // To each his share of the health he took. Lot G counts whole points.
    s.xp += (def.xp * r.amount) / def.hp;
    const amount = Math.floor(s.xp);
    s.xp -= amount;
    if (amount) ctx.effect(p.id, 'xp', { skill: s.last, amount });
  });

  // ---- Comings and goings ------------------------------------------------------------------------------------------
  ctx.events.on('player.entered', ({ player, firstTime }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    const f = fighter(p);
    if (firstTime) f.beginnerUntil = now() + BEGINNER_MS;
    // The avatar was there until now: what the fight promised still holds.
    limp(p);
    show(p);
  });
  ctx.events.on('player.connected', ({ player }) => {
    const p = ctx.players.get(player);
    if (p) tell(p);
    const s = stances.get(player);
    if (s) s.told = undefined;
  });
  ctx.events.on('player.respawned', ({ player }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    Object.assign(fighter(p), { invulnerableUntil: now() + RESPAWN_INVULNERABLE_MS, combatUntil: 0, wounds: {} });
    p.lingerUntil = now();
    ctx.entities.speed(p, 'wound', 1);
    tell(p);
  });
  const gone = ({ player }: { player: number }): void => {
    stances.delete(player);
    shown.delete(player);
  };
  ctx.events.on('player.left', gone);
  ctx.events.on('player.departed', gone);

  const api = { now, stance, fighter, tell, show, inCombat, bleed, building, hp: health, /** His guard goes down. By `attacks`, which raises it */ lower: (_p: Player): void => undefined };
  return api;
}
export const towards = (from: Vec, to: Vec, tiles: number): Vec => {
  const [x, y] = [deltaX(from.x, to.x), to.y - from.y];
  const far = Math.hypot(x, y) || 1;
  return { x: (x / far) * tiles, y: (y / far) * tiles };
};
declare module '@bml/shared/registry' {
  interface Effects {
    /** Parried, or run into a wall: open to blows for a moment. */
    'h-combat.stagger': { ms: number };
    /** A blow, and what comes with it if it lands. */
    'h-combat.blow': { damage: Damage; push?: Vec; wound?: Wound };
  }
}
