import { BIOME_KEYS, type Count, GEAR_SLOTS, type Localized, SKILL_KEYS, TOOL_KINDS } from '@bml/shared';
import { expect, test } from 'vitest';
import { LOT_CONTENT, content } from '../index.ts';
import { BUY_RATE, LABOUR, MAX_RESIST, SELL_RATE, absorbed, damageTaken, exposureDamage, feltCelsius, gatherSeconds, levelAt, merchantAsks, merchantPays, needsLost, repairCost, weaponDps } from './balance.ts';
import { BEHAVIORS, BIOME_MOBS, BOSSES } from './creatures.ts';
import { MODULE_EFFECTS } from './gear.ts';
import { matterOf } from './index.ts';
import { CONDITIONS } from './life.ts';
import { climb, reachable } from './progression.ts';
import { RADIO_PARTS, RADIO_STEPS } from './radio.ts';
import { FILLS, SOURCES } from './sources.ts';

/** These tests read the content of every lot: whoever adds an item has to say where it comes from and what it is for. */
const { items, recipes, structures, vehicles, loot, mobs, bosses, merchants, armorSets, skills, tiers } = content;
const keys = (list: readonly { key: string }[]): string[] => list.map((d) => d.key);
const all = reachable();
/** Money: lot N says how it is made. Until then merchants pay with it. */
const MONEY = 'charged-cell';

test('there is enough of everything', () => {
  expect(items.list.length).toBeGreaterThanOrEqual(250);
  expect(recipes.list.length).toBeGreaterThanOrEqual(180);
  expect(structures.list.filter((s) => s.workshop).length).toBeGreaterThanOrEqual(10);
  expect(tiers.list.map((t) => t.tier)).toEqual([1, 2, 3, 4, 5]);
  expect(armorSets.list.length).toBeGreaterThanOrEqual(12);
  expect(mobs.list.length).toBeGreaterThanOrEqual(30);
  expect(bosses.list.length).toBeGreaterThanOrEqual(5);
  expect(new Set(bosses.list.map((b) => b.behavior)).size).toBe(bosses.list.length);
  expect(keys(skills.list)).toEqual([...SKILL_KEYS]);
  expect(items.list.filter((i) => i.tags?.includes('dye')).length).toBeGreaterThanOrEqual(8);
  for (const kind of TOOL_KINDS) expect(items.list.some((i) => i.tool?.kind === kind), kind).toBe(true);
  for (const tier of [1, 2, 3, 4, 5]) expect(items.list.filter((i) => i.tier === tier).length, `tier ${tier}`).toBeGreaterThan(8);
});

test('everything can be had from nothing: no item, recipe, structure or vehicle waits for itself', () => {
  expect(keys(items.list).filter((k) => !all.items.has(k) && k !== MONEY)).toEqual([]);
  expect(keys(recipes.list).filter((k) => !all.recipes.has(k))).toEqual([]);
  expect(keys(structures.list).filter((k) => !all.structures.has(k))).toEqual([]);
  expect(keys(vehicles.list).filter((k) => !all.vehicles.has(k))).toEqual([]);
});

test('every reference leads somewhere', () => {
  const missing: string[] = [];
  const need = (from: string, where: { get(key: string): unknown }, key: string | undefined): void => void (key !== undefined && !where.get(key) && missing.push(`${from} -> ${key}`));
  const needAll = (from: string, list: readonly Count[]): void => {
    for (const c of list) {
      need(from, items, c.item);
      if (!Number.isInteger(c.qty) || c.qty < 1) missing.push(`${from} -> ${c.qty} ${c.item}`);
    }
  };
  const creatures = { get: (key: string) => mobs.get(key) ?? bosses.get(key) };
  for (const i of items.list) {
    need(i.key, structures, i.plants);
    need(i.key, items, i.consume?.leaves);
    need(i.key, armorSets, i.armor?.set);
    if (i.places !== undefined) need(i.key, { get: (k) => structures.get(k) ?? vehicles.get(k) }, i.places);
    for (const r of i.teaches ?? []) need(i.key, recipes, r);
    if (i.weapon?.ranged && !items.list.some((a) => a.ammo?.type === i.weapon!.ranged!.ammo)) missing.push(`${i.key} -> ammunition`);
    if (i.ammo && !items.list.some((w) => w.weapon?.ranged?.ammo === i.ammo!.type)) missing.push(`${i.key} -> weapon`);
  }
  for (const r of recipes.list) {
    needAll(r.key, [...r.input, ...r.output]);
    if (r.station !== undefined && !structures.get(r.station)?.workshop) missing.push(`${r.key} -> ${r.station}`);
    if (r.skill) need(r.key, skills, r.skill.key);
  }
  for (const s of structures.list) {
    needAll(s.key, [...s.cost, ...(s.claim?.upkeep ?? [])]);
    need(s.key, structures, s.upgrade);
    need(s.key, loot, s.crop?.loot);
  }
  for (const v of vehicles.list) needAll(v.key, v.cost);
  for (const l of loot.list) {
    for (const e of l.entries) {
      need(l.key, items, e.item);
      need(l.key, loot, e.table);
      if (e.weight <= 0 || e.qty[0] < 1 || e.qty[1] < e.qty[0]) missing.push(`${l.key} -> bad entry`);
    }
  }
  for (const o of content.objects.list) {
    need(o.key, loot, o.gather?.loot);
    need(o.key, content.objects, o.gather?.leaves);
  }
  for (const a of content.animals.list) need(a.key, loot, a.slaughter);
  for (const m of [...mobs.list, ...bosses.list]) need(m.key, loot, m.loot);
  for (const m of mobs.list) need(m.key, items, m.attack.projectile);
  for (const b of bosses.list) for (const p of b.phases) for (const s of p.summons ?? []) need(b.key, mobs, s.item);
  for (const t of BIOME_MOBS) for (const m of Object.keys({ ...t.day, ...t.night })) need(t.biome, creatures, m);
  for (const m of merchants.list) {
    for (const o of m.offers) needAll(m.key, [o.give, o.price]);
    for (const tag of m.buys.tags) if (!items.list.some((i) => i.tags?.includes(tag))) missing.push(`${m.key} buys ${tag}`);
  }
  for (const s of armorSets.list) {
    expect(s.pieces.map((p) => items.need(p).armor?.slot), s.key).toEqual(GEAR_SLOTS.slice(0, 5));
    for (const p of s.pieces) expect(items.need(p).armor?.set).toBe(s.key);
  }
  for (const s of skills.list) for (const list of Object.values(s.unlocks ?? {})) for (const r of list) need(s.key, recipes, r);
  for (const k of [...Object.keys(RADIO_PARTS), ...Object.keys(MODULE_EFFECTS), ...Object.keys(FILLS), ...Object.values(FILLS)]) need('table', items, k);
  for (const s of RADIO_STEPS) {
    need(s.key, items, s.item);
    need(s.key, structures, s.structure);
  }
  for (const i of items.list) for (const c of i.consume?.cures ?? []) if (!(CONDITIONS as readonly string[]).includes(c)) missing.push(`${i.key} cures ${c}`);
  for (const m of mobs.list) if (LOT_CONTENT['e-content'].mobs!.includes(m) && !(m.behavior in BEHAVIORS)) missing.push(`${m.key} -> ${m.behavior}`);
  expect(missing).toEqual([]);
});

test('every landscape has its creatures by day and by night, and every creature a landscape', () => {
  expect(BIOME_MOBS.map((b) => b.biome).toSorted()).toEqual([...BIOME_KEYS].toSorted());
  for (const b of BIOME_MOBS) expect(Object.keys(b.day ?? {}).length * Object.keys(b.night ?? {}).length, b.biome).toBeGreaterThan(0);
  const placed = new Set(BIOME_MOBS.flatMap((b) => Object.keys({ ...b.day, ...b.night })));
  expect(LOT_CONTENT['e-content'].mobs!.map((m) => m.key).filter((k) => !placed.has(k))).toEqual([]);
  // Whatever lot A has defined so far is already inhabited.
  for (const b of content.biomes.list) expect(Object.keys(b.day ?? {}).length, b.key).toBeGreaterThan(0);
  expect(BOSSES.every((b) => b.biomes.length)).toBe(true);
});

test('everything has a name and a line of its own in both languages', () => {
  const lot = LOT_CONTENT['e-content'];
  const things = [lot.items!, lot.structures!, lot.vehicles!, lot.mobs!, lot.bosses!, lot.merchants!, lot.skills!, lot.tiers!].flat() as { key: string; name: Localized; desc?: Localized }[];
  /** Same word in both languages, on purpose. */
  const SAME = new Set(['biscuit', 'quartz', 'pyrite', 'transistor', 'microphone', 'sabre', 'polar-parka', 'rat', 'lynx', 'scorpion', 'forge', 'radio']);
  for (const d of things) {
    expect(d.desc, d.key).toBeDefined();
    for (const lang of ['fr', 'en'] as const) {
      const [name, line] = [d.name[lang], d.desc![lang]];
      expect(name.trim() === name && name.length > 1 && name.length <= 40, `${d.key} ${lang}: ${name}`).toBe(true);
      expect(line.length > 12 && line.length <= 190 && /[.?!”»]$/.test(line), `${d.key} ${lang}: ${line}`).toBe(true);
      // One apostrophe in the whole game, and no exclamation (docs/DESIGN.md).
      expect(/['!]/.test(name + line), `${d.key} ${lang}: ${line}`).toBe(false);
    }
    expect(d.name.fr === d.name.en && !SAME.has(d.key), d.key).toBe(false);
    expect(d.desc!.fr === d.desc!.en, d.key).toBe(false);
  }
  const named = [items.list, structures.list, vehicles.list, mobs.list, bosses.list, content.animals.list, merchants.list, skills.list].flat() as { key: string; name: Localized; desc?: Localized }[];
  const twice = (list: string[]): string[] => list.filter((n, i) => list.indexOf(n) !== i);
  for (const lang of ['fr', 'en'] as const) {
    expect(twice(named.map((d) => d.name[lang].toLowerCase())), lang).toEqual([]);
    expect(twice(named.flatMap((d) => d.desc?.[lang] ?? [])), lang).toEqual([]);
    expect(twice(recipes.list.map((r) => r.name[lang].toLowerCase())), lang).toEqual([]);
  }
});

test('every item is for something', () => {
  const used = new Set([...recipes.list.flatMap((r) => r.input), ...structures.list.flatMap((s) => [...s.cost, ...(s.claim?.upkeep ?? [])]), ...vehicles.list.flatMap((v) => v.cost)].map((c) => c.item));
  const direct = ['tool', 'weapon', 'ammo', 'armor', 'consume', 'battery', 'radio', 'teaches', 'plants', 'places', 'bagSlots', 'readouts', 'fuelWh'] as const;
  const eaten = new Set(content.animals.list.flatMap((a) => a.eats));
  const tagged = ['dye', 'module', 'repair', 'vessel', 'money', ...eaten];
  const idle = items.list.filter((i) => !used.has(i.key) && !direct.some((k) => i[k] !== undefined) && !(i.key in RADIO_PARTS) && !i.tags?.some((t) => tagged.includes(t)));
  expect(keys(idle)).toEqual([]);
  // A module or a part says what it changes.
  for (const i of items.list.filter((i) => i.tags?.includes('module'))) expect(MODULE_EFFECTS[i.key], i.key).toBeDefined();
});

test('no loop makes value: whatever is made holds no more matter than what went in, and sells below its price', () => {
  // Matter never grows, whichever recipes follow each other.
  for (const r of recipes.list) {
    const sum = (list: Count[]): number => list.reduce((n, c) => n + (matterOf(c.item) ?? Number.NaN) * c.qty, 0);
    expect(sum(r.output), r.key).toBeLessThanOrEqual(sum(r.input) + 1e-9);
  }
  // Labour adds a bounded share, smaller than what separates the two prices of a merchant.
  expect(Math.max(...LABOUR) * BUY_RATE).toBeLessThan(SELL_RATE);
  for (const i of items.list) if (matterOf(i.key) !== undefined && i.value !== undefined) expect(i.value, i.key).toBeLessThanOrEqual(matterOf(i.key)! * Math.max(...LABOUR) + 1e-9);
  for (const m of merchants.list) {
    expect(m.buys.rate).toBeLessThanOrEqual(BUY_RATE);
    for (const o of m.offers) {
      expect(o.price.item).toBe(MONEY);
      const value = items.need(o.give.item).value!;
      expect(o.price.qty, `${m.key} ${o.give.item}: at least ${merchantAsks(value, o.give.qty)}`).toBeGreaterThanOrEqual(merchantAsks(value, o.give.qty));
      expect(o.price.qty, `${m.key} ${o.give.item}`).toBeLessThanOrEqual(2 * merchantAsks(value, o.give.qty));
      expect(merchantPays(value, o.give.qty, BUY_RATE)).toBeLessThan(o.price.qty);
    }
  }
  for (const i of LOT_CONTENT['e-content'].items!) expect(i.value, i.key).toBeGreaterThan(0);
});

test('the crystal receiver within the first hour anywhere, then no single landscape is enough', () => {
  for (const start of BIOME_KEYS.filter((b) => b !== 'underground')) {
    const here = reachable([start]);
    expect(here.items.has('crystal-receiver'), start).toBe(true);
    for (const s of RADIO_STEPS.slice(1)) expect(s.item ? here.items.has(s.item) : here.structures.has(s.structure!), `${s.key} from ${start}`).toBe(false);
    const steps = climb(start);
    expect(steps[0]!.hours, start).toBeLessThan(1);
    // Each step takes longer to reach than all before it took at first: 2 to 6 hours for a voice, then days of evenings.
    expect(steps[1]!.hours, start).toBeGreaterThan(2);
    expect(steps[1]!.hours, start).toBeLessThan(6);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!.hours - steps[i - 1]!.hours, `${steps[i]!.key} from ${start}`).toBeGreaterThan(1);
    expect(steps.at(-1)!.hours, start).toBeGreaterThan(12);
  }
});

test('the radio keeps to figures an amateur would accept', () => {
  const sets = [...items.list, ...structures.list].flatMap((d) => (d.radio ? [{ ...d.radio, key: d.key }] : []));
  const bands = { crystal: [150, 1600], vhf: [144_000, 146_000], lora: [869_400, 869_650], hf: [3500, 14_350] } as const;
  for (const r of sets) {
    expect(r.freq[0] >= bands[r.band][0] && r.freq[1] <= bands[r.band][1] && r.freq[0] < r.freq[1], r.key).toBe(true);
    expect(r.canTransmit, r.key).toBe(r.txPower > 0);
    // A transmitter draws more than it radiates.
    if (r.canTransmit) expect(r.txW, r.key).toBeGreaterThan(10 ** (r.txPower / 10) / 1000);
    expect(r.sensitivity, r.key).toBeGreaterThan(-135);
  }
  const jammers = new Set(items.list.filter((i) => i.tags?.includes('jammer')).map((i) => i.key));
  for (const r of sets.filter((r) => r.band === 'lora' && r.canTransmit && !jammers.has(r.key))) expect([r.dutyCycle, r.txPower <= 27], r.key).toEqual([10, true]);
  expect(sets.find((r) => r.key === 'crystal-receiver')).toMatchObject({ idleW: 0, canTransmit: false });
  expect(new Set(sets.map((r) => r.role))).toEqual(new Set(['handheld', 'companion', 'repeater', 'room', 'station', 'beacon']));
  expect(new Set(Object.values(RADIO_PARTS).map((p) => p.part)).size).toBe(6);
  // Losses grow with the frequency, and fall with the price.
  for (const p of Object.values(RADIO_PARTS)) if (p.part === 'feed-line') expect(p.loss.hf < p.loss.vhf && p.loss.vhf < p.loss.lora).toBe(true);
});

test('weapons, armour and tools follow the curve of their tier', () => {
  for (const i of items.list.filter((i) => i.weapon)) {
    const w = i.weapon!;
    const ammo = Math.max(0, ...items.list.filter((a) => a.ammo && a.ammo.type === w.ranged?.ammo).map((a) => a.ammo!.damage));
    const wait = w.cooldownMs + (w.ranged ? w.ranged.reloadMs / w.ranged.magazine : 0);
    const dps = ((w.damage + ammo) * (w.ranged?.pellets ?? 1) * 1000) / wait;
    const share = dps / weaponDps(i.tier!);
    expect(share > 0.5 && share < 1.35, `${i.key}: ${dps.toFixed(1)} against ${weaponDps(i.tier!).toFixed(1)}`).toBe(true);
  }
  for (const s of armorSets.list) {
    const pieces = s.pieces.map((p) => items.need(p).armor!);
    for (const kind of Object.keys(pieces[1]!.resist) as (keyof (typeof pieces)[0]['resist'])[]) {
      expect(absorbed([...pieces.map((p) => p.resist[kind] ?? 0), s.bonus.resist?.[kind] ?? 0]), `${s.key} ${kind}`).toBeLessThanOrEqual(MAX_RESIST);
    }
  }
});

test('balance functions', () => {
  const vein = { seconds: 6, tier: 2 as const };
  expect(gatherSeconds(vein, 1, 0)).toBeUndefined();
  expect(gatherSeconds(vein, undefined, 0)).toBeUndefined();
  expect(gatherSeconds(vein, 2, 0)).toBe(6);
  expect(gatherSeconds(vein, 4, 20)).toBeCloseTo(6 / ((3.2 / 1.5) * 1.4));
  expect(gatherSeconds({ seconds: 2 }, undefined, 0)).toBe(2);
  expect([levelAt(0), levelAt(89), levelAt(90), levelAt(1e9)]).toEqual([0, 2, 3, 20]);
  expect([repairCost(4, 1), repairCost(4, 0.1), repairCost(4, 0)]).toEqual([2, 1, 0]);
  expect([absorbed([0.5, 0.5]), absorbed([0.2, -0.1]), damageTaken(40, [0.9]), damageTaken(1, [0.7])]).toEqual([MAX_RESIST, 0.1, 10, 1]);
  expect([merchantPays(1, 1, 0.5), merchantPays(10, 1, 9), merchantAsks(0.5, 1)]).toEqual([0, 5, 1]);
  expect([feltCelsius(0, 10, 0), feltCelsius(0, 10, 1), feltCelsius(30, -9, 1)]).toEqual([10, 1, 17]);
  expect([exposureDamage(8), exposureDamage(3), exposureDamage(34)]).toEqual([undefined, undefined, undefined]);
  expect([exposureDamage(-7)?.kind, exposureDamage(40)?.kind]).toEqual(['cold', 'heat']);
  const calm = needsLost(3600, 1, 20);
  expect(calm).toEqual({ hunger: 12, thirst: 20, fatigue: 14 });
  expect(needsLost(3600, 1, -12).hunger).toBe(24);
  expect(needsLost(3600, 2, 39).thirst).toBe(80);
});

test('what the objects of the map should cost to gather is written for each, once', () => {
  expect(new Set(SOURCES.map((s) => s.key)).size).toBe(SOURCES.length);
  for (const s of SOURCES) expect(loot.get(s.key), s.key).toBeDefined();
});
