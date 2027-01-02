import type { BiomeKey, ItemDef, Range, RecipeDef, SkillKey, StructureDef, Tier, ToolKind } from '@bml/shared';
import { WALK_SPEED } from '@bml/shared';
import { content } from '../index.ts';
import { GATHER_XP, RECIPE_XP, SKILL_BASE, TOOL_USES, gatherSeconds, weaponDps } from './balance.ts';
import { BIOME_MOBS, BOSSES, BOSS_GROUP } from './creatures.ts';
import { RADIO_STEPS } from './radio.ts';
import { FILLS, SOURCES, VIEW, type Where } from './sources.ts';

/**
 * What can be had from nothing, and how long someone alone needs for it. Used by the tests and by `tools/e-content`. It reads
 * the content of every lot, so that a new item has to fit in.
 */
/** What one has to hold: a hunt asks for a weapon as a tree asks for an axe. */
type Held = ToolKind | 'weapon';
const kindOf = (i: ItemDef): Held | undefined => i.tool?.kind ?? (i.weapon && !i.weapon.ranged ? 'weapon' : undefined);
/** Those of each kind, the lowest tier first. */
const held = Map.groupBy(content.items.list.filter(kindOf).toSorted((a, b) => (a.tier ?? 1) - (b.tier ?? 1)), (i) => kindOf(i)!);
/** One thing to get in one landscape. */
type Supply = { key: string; kind: 'gather' | 'hunt' | 'boss'; biome: BiomeKey; /** Not for someone alone */ group?: true; /** Wear of the tool, `hits` by default */ blows?: number; tool?: Held; tier?: Tier; seconds: number; hits: number; skill?: SkillKey; every: number; regrowMinutes?: number; /** Found side by side */ together?: number; gives: Map<string, number> };

/** Average quantity of each item in one draw of a loot table. */
export function yieldOf(table: string): Map<string, number> {
  const { rolls, entries } = content.loot.need(table);
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  const out = new Map<string, number>();
  const mean = ([a, b]: Range): number => (a + b) / 2;
  for (const e of entries) if (e.item) out.set(e.item, (out.get(e.item) ?? 0) + (mean(rolls) * mean(e.qty) * e.weight) / total);
  return out;
}

/** Tiles between two animals worth a detour, whatever they are; and between two lairs. */
const MOB_EVERY = 60;
const LAIR_EVERY = 4000;
/** Someone alone hunts up to this level, and nothing that attacks together. */
const ALONE = 6;
const GANGS = new Set(['pack', 'swarm']);
const entries = (every: Where): [BiomeKey, number][] => Object.entries(every) as [BiomeKey, number][];
const supplies: Supply[] = [
  // The figures of the object on the map count. A test refuses a source without one, once lot A has drawn the landscapes.
  ...SOURCES.flatMap(({ tool, tier, every, ...s }): Supply[] => {
    const g = content.objects.get(s.key)?.gather ?? { ...s, ...(tool && { tool, tier: tier! }) };
    const gives = yieldOf(s.key);
    return entries(every).map(([biome, tiles]) => ({ ...s, biome, every: tiles, seconds: g.seconds, hits: g.hits, ...(g.tool && { tool: g.tool, tier: g.tier ?? 1 }), kind: 'gather', gives }));
  }),
  ...content.mobs.list.flatMap((m): Supply[] => {
    const share = (t: Record<string, number>): number => (t[m.key] ?? 0) / Object.values(t).reduce((a, b) => a + b, 1e-9);
    const gives = yieldOf(m.loot);
    return BIOME_MOBS.flatMap(({ biome, day = {}, night = {} }): Supply[] => {
      const both = (share(day) + share(night)) / 2;
      if (!both) return [];
      return [{ key: m.key, kind: 'hunt', biome, tool: 'weapon', tier: 1, ...((m.level > ALONE || GANGS.has(m.behavior)) && { group: true as const }), seconds: m.hp / weaponDps(1) + 5, hits: 1, blows: Math.ceil(m.hp / weaponDps(1)), every: MOB_EVERY / both, gives }];
    });
  }),
  ...BOSSES.flatMap((b) => b.biomes.map((biome): Supply => ({ key: b.def.key, kind: 'boss', biome, tool: 'weapon', tier: 3, seconds: b.def.hp / weaponDps(3) / BOSS_GROUP, hits: 1, blows: Math.ceil(b.def.hp / weaponDps(3) / BOSS_GROUP), every: LAIR_EVERY, gives: yieldOf(b.def.key) }))),
];

const teachers = (recipe: string): string[] => content.items.list.filter((i) => i.teaches?.includes(recipe)).map((i) => i.key);
const unlocked = (r: RecipeDef): boolean => content.skills.list.some((s) => Object.values(s.unlocks ?? {}).some((keys) => keys.includes(r.key)));
const suppliers = content.structures.list.filter((s) => s.power?.supplyW !== undefined && s.category === 'power');

/** Everything someone can get with bare hands in these landscapes, without a merchant and without anybody's gift. */
export function reachable(biomes?: readonly BiomeKey[]): { items: Set<string>; recipes: Set<string>; structures: Set<string>; vehicles: Set<string> } {
  const here = supplies.filter((s) => !biomes || biomes.includes(s.biome));
  const [items, recipes, structures, vehicles] = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
  const holds = (kind: Held, tier: Tier): boolean => [...items].some((k) => {
    const t = content.items.get(k);
    return t && kindOf(t) === kind && (t.tier ?? 1) >= tier;
  });
  const owns = (list: { item: string }[]): boolean => list.every((c) => items.has(c.item));
  const size = (): number => items.size + recipes.size + structures.size + vehicles.size;
  for (let before = -1; before !== size(); ) {
    before = size();
    for (const s of here) if (!s.tool || holds(s.tool, s.tier ?? 1)) for (const item of s.gives.keys()) items.add(item);
    // Crates left in houses and caves are opened by hand.
    if (!biomes) for (const t of content.loot.list) if (t.key.startsWith('crate-')) for (const item of yieldOf(t.key).keys()) items.add(item);
    // Animals ask for a friend, not for a tool (lot R).
    if (!biomes) for (const a of content.animals.list) for (const item of [...(a.harvest ?? []).map((h) => h.item), ...(a.slaughter ? yieldOf(a.slaughter).keys() : [])]) items.add(item);
    for (const [empty, full] of Object.entries(FILLS)) if (items.has(empty)) items.add(full);
    for (const s of content.structures.list) {
      if (!owns(s.cost) || (s.workshop?.drawW && !suppliers.some((p) => structures.has(p.key)))) continue;
      structures.add(s.key);
      if (s.crop) for (const item of yieldOf(s.crop.loot).keys()) items.add(item);
    }
    for (const r of content.recipes.list) {
      const learned = r.known || unlocked(r) || teachers(r.key).some((k) => items.has(k));
      if (!learned || !owns(r.input) || (r.tool && !holds(r.tool, 1)) || (r.station && !structures.has(r.station))) continue;
      recipes.add(r.key);
      for (const { item } of r.output) items.add(item);
    }
    for (const v of content.vehicles.list) if (owns(v.cost)) vehicles.add(v.key);
  }
  return { items, recipes, structures, vehicles };
}

/** Tiles to walk, as the crow flies, from where one lives until one has seen so much ground of a landscape, in tiles. Infinite when there is not as much. */
export type Away = (biome: BiomeKey, ground: number) => number;
/** To any other landscape of the same climate, where nothing was measured: the average around the starting cities, which `tools/e-content` counts one by one. */
const JOURNEY = 1200;
/** Countries of another climate: nobody goes there for a stone, unless he wakes up in one. Underground, nobody goes alone for what the daylight also gives. */
const ABROAD: readonly BiomeKey[] = ['desert', 'snowfield', 'underground'];
const somewhere = (start: BiomeKey): Away => (biome) => (biome === start ? 0 : ABROAD.includes(biome) ? Infinity : JOURNEY);
/** Steps for each tile as the crow flies: around houses, walls and water. Measured between distant places of nine starting cities: 1.08 to 1.23. */
const DETOUR = 1.2;
const PACE = WALK_SPEED / DETOUR;
/** Nobody goes further for a first receiver, in tiles. */
const FIRST_WALK = 600;
/** How much is added to work by eating, drinking, sleeping, carrying, getting lost. */
const DAILY_LIFE = 1.5;

export type Step = { key: string; goal: string; hours: number; gatherHours: number; craftHours: number; practiceHours: number; travelHours: number; biomes: BiomeKey[]; /** Boss on the way: out of reach of someone alone, counted for `BOSS_GROUP` people who each bring a weapon */ boss: string | undefined };

/**
 * Someone alone climbs the steps of the radio, starting with nothing in one landscape. Averages, no luck: each thing comes
 * from its quickest source, left-overs are kept, tools and weapons wear, workshops with a motor are fed by hand with the
 * dynamo. Wounds, armour and the size of the bag are left out: these times are a floor.
 */
export function climb(start: BiomeKey, away: Away = somewhere(start)): Step[] {
  const bag = new Map<string, number>();
  const built = new Set<string>();
  const known = new Set<string>();
  const wear = new Map<Held, number>();
  const tools = new Map<Held, Tier>();
  /** Experience by skill, then by tier of the work that gave it. */
  const xp = new Map<string, number[]>();
  let seen: BiomeKey[] = [start];
  let [gather, craft, practice] = [0, 0, 0];
  /** Landscapes walked through for this step, and how far in each. */
  let places = new Map<BiomeKey, number>();
  /** Objects emptied for good. */
  const emptied = new Map<Supply, number>();
  let boss: string | undefined;
  let leash = Infinity;

  const side = (s: Supply, n: number): number => Math.ceil(n / (s.together ?? 1)) * (s.together ?? 1);
  /** How far one goes in its landscape to find so many more. */
  const reach = (s: Supply, n: number): number => away(s.biome, side(s, (emptied.get(s) ?? 0) + n) * s.every * VIEW);
  const usable = (s: Supply): boolean => !s.group && reach(s, 1) < leash;
  /** A boss is fought for its notebook, never for the metal it is made of. */
  const given = (s: Supply, item: string): boolean => s.gives.has(item) && (s.kind !== 'boss' || !!content.items.need(item).teaches);
  const blows = (s: Supply): number => s.hits * (gatherSeconds({ seconds: s.seconds, ...(s.tier && { tier: s.tier }) }, s.tool && ((tools.get(s.tool) ?? 1) >= s.tier! ? tools.get(s.tool) ?? s.tier : s.tier), 0) ?? s.seconds);
  const perObject = (s: Supply): number => (s.every / PACE + blows(s)) * (s.kind === 'boss' ? BOSS_GROUP : 1);
  /** Objects that hold so many of an item, and the seconds it takes: one walks to a whole outcrop, whatever one takes of it. */
  const fetching = (s: Supply, item: string, qty: number): { n: number; seconds: number } => {
    const n = Math.ceil(qty / (s.gives.get(item)! * s.hits) - 1e-9);
    return { n, seconds: (side(s, n) * s.every) / PACE + n * blows(s) };
  };
  /** Tools and workshops being made: nothing that needs one of them can go into it. */
  const busy = new Set<string>();
  const ready = (kind: Held | undefined, tier: Tier): boolean => !kind || (tools.get(kind) ?? 0) >= tier || ![...Array(tier).keys()].some((t) => busy.has(`${kind} ${t + 1}`));
  /** The tool for it is owned, or can be made. */
  const workable = (s: Supply): boolean => !s.tool || (tools.get(s.tool) ?? 0) >= s.tier! || (ready(s.tool, s.tier!) && held.get(s.tool)!.some((i) => (i.tier ?? 1) >= s.tier! && unit.has(i.key)));
  /** Seconds for one of each item, everything already learned and built: only to choose the quickest way. */
  let unit = new Map<string, number>();
  const price = (): void => {
    unit = new Map();
    for (let changed = true; changed; ) {
      changed = false;
      const offer = (item: string, seconds: number): void => {
        if (seconds < (unit.get(item) ?? Infinity) - 1e-6) {
          unit.set(item, seconds);
          changed = true;
        }
      };
      for (const s of supplies) if (usable(s) && workable(s)) for (const [item, n] of s.gives) if (given(s, item)) offer(item, perObject(s) / (n * s.hits));
      for (const [empty, full] of Object.entries(FILLS)) offer(full, (unit.get(empty) ?? Infinity) + 20);
      for (const r of content.recipes.list) if (ready(r.tool, 1) && !busy.has(r.station ?? '')) for (const o of r.output) offer(o.item, recipeCost(r) / o.qty);
    }
  };
  const recipeCost = (r: RecipeDef): number => r.input.reduce((sum, c) => sum + (unit.get(c.item) ?? Infinity) * c.qty, r.seconds);

  const learn = (skill: string, tier: Tier, amount: number): void => {
    const all = xp.get(skill) ?? [0, 0, 0, 0, 0];
    all[tier - 1]! += amount;
    xp.set(skill, all);
  };
  const needTool = (kind: Held, tier: Tier): void => {
    if ((tools.get(kind) ?? 0) >= tier) return;
    busy.add(`${kind} ${tier}`);
    price();
    const best = held.get(kind)!.find((i) => (i.tier ?? 1) >= tier)!;
    obtain(best.key, 1);
    busy.delete(`${kind} ${tier}`);
    price();
    bag.set(best.key, bag.get(best.key)! - 1);
    tools.set(kind, best.tier ?? 1);
    wear.set(kind, 0);
  };
  const use = (kind: Held, times: number): void => {
    const tier = tools.get(kind)!;
    const worn = (wear.get(kind) ?? 0) + times;
    wear.set(kind, worn % TOOL_USES[tier - 1]!);
    for (let i = 0; i < Math.floor(worn / TOOL_USES[tier - 1]!); i++) {
      tools.delete(kind);
      needTool(kind, tier);
    }
  };
  const build = (s: StructureDef): void => {
    if (built.has(s.key)) return;
    busy.add(s.key);
    price();
    for (const c of s.cost) obtain(c.item, c.qty);
    for (const c of s.cost) bag.set(c.item, bag.get(c.item)! - c.qty);
    craft += 20;
    busy.delete(s.key);
    price();
    built.add(s.key);
  };
  const work = (r: RecipeDef, times: number): void => {
    if (!r.known) for (const book of teachers(r.key).slice(0, 1)) {
      if (known.has(book)) continue;
      known.add(book);
      obtain(book, 1);
    }
    const { key, level } = r.skill!;
    const tier = r.tier ?? 1;
    // Practice: the easiest work of the tier below, until the level is there.
    const missing = SKILL_BASE * level * level - (xp.get(key) ?? []).slice(0, tier - 1).reduce((a, b) => a + b, 0);
    if (missing > 0) {
      const easier = content.recipes.list.filter((e) => e.skill?.key === key && (e.tier ?? 1) === tier - 1 && Number.isFinite(recipeCost(e))).toSorted((a, b) => recipeCost(a) - recipeCost(b))[0];
      const below = (easier?.tier ?? tier) as Tier;
      const n = Math.ceil(missing / RECIPE_XP[below - 1]!);
      if (easier) practice += n * recipeCost(easier);
      learn(key, Math.max(tier - 1, 1) as Tier, missing);
    }
    if (r.tool) {
      needTool(r.tool, 1);
      use(r.tool, times);
    }
    const station = r.station && content.structures.need(r.station);
    if (station) {
      build(station);
      const watts = station.workshop?.drawW ?? 0;
      if (watts) {
        build(content.structures.need('hand-dynamo'));
        if (watts > 60) build(content.structures.need('lead-bank'));
        craft += (watts * r.seconds * times) / 60;
      }
    }
    for (const c of r.input) obtain(c.item, c.qty * times);
    for (const c of r.input) bag.set(c.item, bag.get(c.item)! - c.qty * times);
    for (const o of r.output) bag.set(o.item, (bag.get(o.item) ?? 0) + o.qty * times);
    craft += r.seconds * times;
    learn(key, tier, RECIPE_XP[tier - 1]! * times);
  };
  /** Seconds to add for a tool or a workshop not owned yet: roughly what it takes, for it is not worth a forge to save a nail. */
  const fetch = (kind: Held | undefined, tier: Tier): number => (!kind || (tools.get(kind) ?? 0) >= tier ? 0 : 120 * tier ** 3);
  const fit = (station: string | undefined): number => (!station || built.has(station) ? 0 : 120 * (content.structures.need(station).tier ?? 1) ** 3);
  /** Puts at least `qty` of an item in the bag. */
  function obtain(item: string, qty: number): void {
    for (let guard = 0; (bag.get(item) ?? 0) < qty - 1e-9; guard++) {
      if (guard > 200) throw new Error(`no way to get ${item}`);
      const missing = qty - (bag.get(item) ?? 0);
      const empty = Object.entries(FILLS).find(([, full]) => full === item)?.[0];
      if (empty) {
        obtain(empty, missing);
        bag.set(empty, bag.get(empty)! - missing);
        bag.set(item, (bag.get(item) ?? 0) + missing);
        gather += 20 * missing;
        continue;
      }
      const from = supplies.filter((s) => usable(s) && given(s, item) && workable(s)).map((s) => ({ s, cost: (fetching(s, item, missing).seconds + fetch(s.tool, s.tier ?? 1) + (2 * Math.max(reach(s, fetching(s, item, missing).n) - (places.get(s.biome) ?? 0), 0)) / PACE) * (s.kind === 'boss' ? BOSS_GROUP : 1) / missing })).filter(({ cost }) => Number.isFinite(cost)).toSorted((a, b) => a.cost - b.cost)[0];
      const made = content.recipes.list.filter((r) => r.output.some((o) => o.item === item) && ready(r.tool, 1) && !busy.has(r.station ?? '')).map((r) => ({ r, out: r.output.find((o) => o.item === item)!.qty })).map((m) => ({ ...m, cost: recipeCost(m.r) / m.out + (fetch(m.r.tool, 1) + fit(m.r.station)) / missing })).filter((m) => Number.isFinite(m.cost)).toSorted((a, b) => a.cost - b.cost)[0];
      if (!from && !made) throw new Error(`no way to get ${item} while making ${[...busy].join(", ")}`);
      if (made && made.cost < (from?.cost ?? Infinity)) {
        work(made.r, Math.ceil(missing / made.out - 1e-9));
        continue;
      }
      const { s } = from!;
      if (s.tool) needTool(s.tool, s.tier!);
      const { n, seconds } = fetching(s, item, missing);
      if (s.tool) use(s.tool, n * (s.blows ?? s.hits));
      if (s.kind === 'boss') boss = s.key;
      gather += seconds;
      if (s.skill) learn(s.skill, 1, n * s.hits * GATHER_XP);
      places.set(s.biome, Math.max(places.get(s.biome) ?? 0, reach(s, n)));
      if (s.kind === 'gather' && !s.regrowMinutes) emptied.set(s, (emptied.get(s) ?? 0) + n);
      for (const [other, per] of s.gives) bag.set(other, (bag.get(other) ?? 0) + n * s.hits * per);
    }
  }

  const steps: Step[] = [];
  let total = 0;
  for (const step of RADIO_STEPS) {
    [gather, craft, practice] = [0, 0, 0];
    places = new Map();
    // The first hour is spent around where one wakes up.
    leash = steps.length ? Infinity : FIRST_WALK;
    boss = undefined;
    price();
    if (step.structure) build(content.structures.need(step.structure));
    else {
      obtain(step.item!, 1);
      // A radio one carries is kept; what comes next is made of new parts.
      bag.set(step.item!, bag.get(step.item!)! - 1);
    }
    // Each landscape is a journey there and back from where one lives, those already known included, once for each step.
    const fresh = [...places.keys()].filter((b) => !seen.includes(b));
    const travel = (2 * [...places.values()].reduce((a, b) => a + b, 0)) / PACE;
    seen = [...seen, ...fresh];
    const hours = (s: number): number => (s * DAILY_LIFE) / 3600;
    total += hours(gather + craft + practice + travel);
    steps.push({ key: step.key, goal: step.item ?? step.structure!, hours: total, gatherHours: hours(gather), craftHours: hours(craft), practiceHours: hours(practice), travelHours: hours(travel), biomes: fresh, boss });
  }
  return steps;
}
