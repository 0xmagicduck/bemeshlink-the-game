import { content } from '@bml/content';
import { type AnimalDef, CHUNK_TILES, type ItemStack, type Pos, type Vec, distance, reaches } from '@bml/shared';
import { type AnimalState, type AnimalTraits, KEEPS, ageOf, isAdult } from '@bml/shared/rules/r-animals/index';
import type { Entity, Player, ServerContext, Spawn, TextParams } from '../../core/api.ts';

/** Same as in the core: what one handles. */
export const REACH = 3;
/** A rope, a voice, a whistle: nobody calls an animal from further. */
export const VOICE = 20;
/** Where a flock counts as one, without a claim. */
export const YARD = 24;

/** What an animal is about, in memory only: it may forget it. */
export type Brain = {
  goal?: Pos; /** Tiles per second */ pace: number; /** Runs there whatever is on the way */ fleeing?: boolean; /** Game time of its next idea */ until: number;
  /** When it barked last. */
  barkedAt?: number;
  /** Mob a dog is looking for. */
  trail?: { item: number; until: number };
  /** Somebody asks the keeper for the rope. */
  asked?: { by: number; until: number };
  /** Nearest drink, looked for from time to time. */
  spring?: { found: boolean; until: number };
  /** Where a mount was at the last look. */
  last?: Vec;
  stuck?: number;
  /** Since when nobody holds the other end of the rope. */
  alone?: number;
  /** Real time since which the other side of a border is known here. */
  met?: number;
  /** What it lacks here and was asked of the racks across the border, then what they gave. Real time. */
  order?: { food: number; water: number; came: boolean; until: number };
};
type Row = { id: number; species: number; keeper: number | undefined; name: string | undefined; born: number; mother: number | undefined; father: number | undefined; traits: AnimalTraits; goneAt: number | undefined; how: string | undefined };

/** What the parts of the lot share: the state of an animal, its register, and who may do what with it. */
export function createFarm(ctx: ServerContext) {
  const brains = new Map<number, Brain>();
  let register = new Map<number, Row>();

  ctx.persist({
    copy() {
      if (!register.size) return undefined;
      const rows = [...register.values()];
      register = new Map();
      return rows;
    },
    async write(tx, rows) {
      for (const r of rows) {
        await tx.query(
          `INSERT INTO animals (id, species, keeper_id, name, born_at, mother_id, father_id, traits, gone_at, gone_how) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET keeper_id = $3, name = $4, traits = $8, gone_at = $9, gone_how = $10`,
          [r.id, r.species, r.keeper, r.name, Math.round(r.born), r.mother, r.father, JSON.stringify(r.traits), r.goneAt && Math.round(r.goneAt), r.how],
        );
      }
    },
  });
  ctx.onReset(() => {
    brains.clear();
    register.clear();
  });

  const defOf = (e: Entity): AnimalDef => content.animals.byId(e.def)!;
  /** Undefined on a ghost, on one that is changing process, and on one nobody gave a life to (core tests, other lots): docile, and left alone. */
  const stateOf = (e: Entity | undefined): AnimalState | undefined => {
    if (!e || e.kind !== 'animal' || e.ghost || e.frozen) return undefined;
    const s = ctx.data<Partial<AnimalState>>(e, () => ({}));
    return s.traits ? (s as AnimalState) : undefined;
  };
  const brainOf = (e: Entity): Brain => {
    let b = brains.get(e.id);
    if (!b) brains.set(e.id, (b = { pace: 0, until: 0 }));
    return b;
  };
  const store = (e: Entity, s: AnimalState): AnimalState => {
    Object.assign(ctx.data<Partial<AnimalState>>(e, () => ({})), s);
    ctx.touch(e);
    return s;
  };
  const show = (e: Entity, change: Partial<NonNullable<Entity['comps']['animal']>>): void => {
    const now = e.comps.animal ?? { coat: 0, age: 'adult' as const, gear: [] };
    ctx.entities.set(e, { animal: { ...now, ...change } });
  };
  const record = (e: Entity, s: AnimalState, how?: string): void => {
    register.set(e.id, { id: e.id, species: e.def, keeper: s.keeper, name: e.comps.animal?.name, born: s.bornAt, mother: s.parents[0], father: s.parents[1], traits: s.traits, goneAt: how ? ctx.clock.now() : undefined, how });
  };
  const fresh = (pos: Pos, traits: AnimalTraits, bornAt: number): AnimalState => {
    const now = ctx.clock.now();
    return { trust: 0, food: 80, water: 80, warmth: 100, health: 100, at: now, bornAt, fedAt: 0, taken: {}, parents: [], traits, home: { x: pos.x, y: pos.y, level: pos.level }, stamina: 100, restedAt: now };
  };
  const spawn = (def: AnimalDef, pos: Pos, s: AnimalState, extra: { name?: string | undefined; hp?: number } = {}): Entity | undefined => {
    const what: Spawn = {
      kind: 'animal', def: def.id, pos, data: s,
      comps: { dir: ctx.rng.int(0, 255), hp: { now: Math.max(1, Math.round(extra.hp ?? def.hp)), max: def.hp }, mood: 'calm', animal: { coat: s.traits.coat, age: ageOf(def, s, ctx.clock.now()), gear: [], ...(s.keeper && { keeper: s.keeper }), ...(extra.name && { name: extra.name }) } },
    };
    return ctx.entities.spawn(what);
  };

  const clanOf = (player: number): number | undefined => ctx.replica('member').get(player)?.clan;
  /** Its keeper, or somebody of his clan. */
  const mayHandle = (player: number, s: AnimalState): boolean => s.keeper !== undefined && (s.keeper === player || (clanOf(s.keeper) !== undefined && clanOf(s.keeper) === clanOf(player)));
  const tell = (player: number, key: string, params?: TextParams, level: 'info' | 'success' | 'warning' = 'info'): void => ctx.toast(player, level, key, params);
  /** Its name, or its species. */
  const nameOf = (e: Entity): TextParams[string] => e.comps.animal?.name ?? { t: 'animal', v: e.def };
  /** What he has before his eyes. Anything else answers like an id that does not exist: trying ids must find nobody. */
  const seen = (p: Player, id: number): Entity | undefined => {
    const e = ctx.entities.get(id);
    return e && reaches(p.pos, e.pos, CHUNK_TILES) && ctx.canPerceive(p, e) ? e : undefined;
  };
  /** At hand of this player, and simulated here; he is told otherwise. */
  const atHand = (p: Player, id: number, reach = REACH): Entity | undefined => {
    const e = seen(p, id);
    const why = !e ? 'error.gone' : !reaches(p.pos, e.pos, reach) ? 'error.tooFar' : e.ghost || e.frozen ? 'error.acrossBorder' : undefined;
    if (why) tell(p.id, why, undefined, 'warning');
    return why ? undefined : e;
  };
  /** Somebody takes the rope, or nobody: where it is let go is its home. */
  const rope = (e: Entity, by: number | undefined): void => {
    show(e, { led: by });
    const s = stateOf(e);
    if (s) store(e, { ...s, home: { ...e.pos } });
  };
  /** Everything it carries falls where it stands. */
  const unload = (e: Entity): void => {
    const stacks: ItemStack[] = [];
    for (const c of e.containers) c.slots.forEach((slot, i) => {
      const taken = slot && ctx.inventory.takeSlot(c, i, slot.qty);
      if (taken) stacks.push(taken);
    });
    for (const g of e.comps.animal?.gear ?? []) stacks.push({ item: content.items.need(GEAR_ITEM[g]).id, qty: 1 });
    show(e, { gear: [], led: undefined });
    if (stacks.length) ctx.inventory.drop(e.pos, stacks);
  };
  const unseat = (e: Entity): void => {
    for (const id of e.comps.carrier?.riders ?? []) {
      const rider = id ? ctx.players.get(id) : undefined;
      if (rider) ctx.riding.dismount(rider);
    }
    const tows = e.comps.carrier?.tows;
    const cart = tows ? ctx.entities.get(tows) : undefined;
    if (cart && !cart.ghost && cart.comps.carrier) ctx.entities.set(cart, { carrier: { ...cart.comps.carrier, towedBy: undefined } });
    if (e.comps.carrier?.tows) ctx.entities.set(e, { carrier: { ...e.comps.carrier, tows: undefined } });
  };
  /** Gone for good: nothing of what it carried goes with it. */
  const goneFor = (e: Entity, s: AnimalState | undefined, how: 'died' | 'slaughtered'): void => {
    unseat(e);
    unload(e);
    if (s?.keeper) {
      record(e, s, how);
      ctx.events.emit('animal.lost', { player: s.keeper, animal: defOf(e).key, entity: e.id, how });
    }
    brains.delete(e.id);
    ctx.entities.remove(e);
  };
  /** Back to the wild, on the spot, with everything it was wearing left on the grass. */
  const release = (e: Entity, s: AnimalState, how: 'left' | 'stolen'): void => {
    const { keeper } = s;
    if (how === 'left') {
      unseat(e);
      unload(e);
    }
    s.trust = Math.min(s.trust, KEEPS / 2);
    s.health = Math.max(s.health, 40);
    delete s.keeper;
    delete s.friend;
    s.home = { ...e.pos };
    store(e, s);
    show(e, { keeper: undefined });
    record(e, s, how);
    if (keeper) ctx.events.emit('animal.lost', { player: keeper, animal: defOf(e).key, entity: e.id, how });
  };
  const gained = (e: Entity, s: AnimalState, keeper: number, how: 'tamed' | 'born'): void => {
    s.keeper = keeper;
    delete s.friend;
    s.home = { ...e.pos };
    store(e, s);
    show(e, { keeper });
    record(e, s);
    ctx.events.emit('animal.gained', { player: keeper, animal: defOf(e).key, entity: e.id, how });
  };
  /** Heads of a species around, with a keeper: what a claim can hold. */
  const heads = (pos: Pos, def: number): number => ctx.entities.near(pos, YARD, 'animal').filter((a) => a.def === def && a.comps.animal?.keeper).length;
  const husbandry = (player: number): number => ctx.ask('skill', { player, skill: 'husbandry' }) ?? 0;

  ctx.answer('animal', ({ player, entity }) => {
    const s = stateOf(ctx.entities.get(entity));
    return { ...(s?.keeper !== undefined && { keeper: mayHandle(player, s) ? player : s.keeper }), trust: s?.trust ?? 0 };
  });

  return { ctx, brains, brainOf, defOf, stateOf, store, show, record, fresh, spawn, clanOf, mayHandle, tell, nameOf, seen, atHand, rope, unload, unseat, goneFor, release, gained, heads, husbandry, adult: (e: Entity, s: AnimalState) => isAdult(defOf(e), s, ctx.clock.now()), far: (a: Vec, b: Vec) => distance(a, b) };
}
export type Farm = ReturnType<typeof createFarm>;

export const GEAR_ITEM = { saddle: 'saddle', harness: 'harness', bags: 'pack-bags' } as const;
