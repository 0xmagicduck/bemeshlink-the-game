import { BIOME_KEYS, type Count, GEAR_SLOTS, type Localized, SKILL_KEYS, TOOL_KINDS } from '@bml/shared';
import { expect, test } from 'vitest';
import { LOT_CONTENT, content } from '../index.ts';
import { BUY_RATE, LABOUR, MAX_RESIST, REPAIR_KITS, SELL_RATE, absorbed, damageTaken, exposureDamage, feltCelsius, gatherSeconds, kitsToRepair, levelAt, merchantAsks, merchantPays, needsLost, weaponDps } from './balance.ts';
import { BEHAVIORS, BIOME_MOBS, BOSSES } from './creatures.ts';
import { ARMOR, MODULE_EFFECTS, SET_CLOTH } from './gear.ts';
import { matterOf } from './index.ts';
import { CONDITIONS } from './life.ts';
import { climb, reachable } from './progression.ts';
import { LORA_EIRP, RADIO_PARTS, RADIO_STEPS } from './radio.ts';
import { EVERYWHERE, FILLS, INDOORS, PLACED, SOURCES } from './sources.ts';

/** These tests read the content of every lot: whoever adds an item has to say where it comes from and what it is for. */
const { items, recipes, structures, vehicles, loot, mobs, bosses, merchants, armorSets, skills, tiers } = content;
const keys = (list: readonly { key: string }[]): string[] => list.map((d) => d.key);
const all = reachable();
/** Objects that come with the map of lot A. Once its twelve landscapes are there, each of them has to exist. */
const LOT_A = new Set(['fallen-branch', 'bush', 'tree', 'herbs', 'nettle', 'mushroom', 'reeds', 'driftwood', 'pine', 'birch', 'dead-tree', 'hedge', 'berry-bush', 'wild-wheat', 'heather', 'shells', 'dry-scrub', 'boulder', 'ore-clay', 'ore-copper', 'ore-tin', 'ore-iron', 'ore-galena', 'ore-flint', 'ore-silver', 'ore-coal', 'ore-quartz', 'car-wreck', 'rubble', 'scrap-heap', 'lamp-post', 'barrel']);
/** Money: lot N says how it is made. */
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
  expect(keys(items.list).filter((k) => !all.items.has(k))).toEqual([]);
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
  // A thing one carries and puts down keeps its name and its line.
  const named = [items.list.filter((i) => !i.places || i.places !== i.key), structures.list, vehicles.list, mobs.list, bosses.list, content.animals.list, merchants.list, skills.list].flat() as { key: string; name: Localized; desc?: Localized }[];
  const twice = (list: string[]): string[] => list.filter((n, i) => list.indexOf(n) !== i);
  for (const lang of ['fr', 'en'] as const) {
    expect(twice(named.map((d) => d.name[lang].toLowerCase())), lang).toEqual([]);
    expect(twice(named.flatMap((d) => d.desc?.[lang] ?? [])), lang).toEqual([]);
    expect(twice(recipes.list.map((r) => r.name[lang].toLowerCase())), lang).toEqual([]);
  }
});

test('every item is for something', () => {
  const used = new Set([...content.grounds.list.flatMap((g) => (g.covering ? [{ item: g.covering, qty: 1 }] : [])), ...recipes.list.flatMap((r) => r.input), ...structures.list.flatMap((s) => [...s.cost, ...(s.claim?.upkeep ?? [])]), ...vehicles.list.flatMap((v) => v.cost)].map((c) => c.item));
  const direct = ['tool', 'weapon', 'ammo', 'armor', 'consume', 'battery', 'radio', 'teaches', 'plants', 'places', 'bagSlots', 'readouts', 'fuelWh'] as const;
  const eaten = new Set(content.animals.list.flatMap((a) => a.eats));
  const tagged = ['dye', 'money', 'tack', ...eaten];
  // Those without a field in `ItemDef` need a line in a table that says what they do.
  const told = new Set([RADIO_PARTS, MODULE_EFFECTS, REPAIR_KITS, FILLS].flatMap((t) => Object.keys(t)));
  const idle = items.list.filter((i) => !used.has(i.key) && !direct.some((k) => i[k] !== undefined) && !told.has(i.key) && !i.tags?.some((t) => tagged.includes(t)));
  expect(keys(idle)).toEqual([]);
  // A tool has work: something asks for its kind.
  const asked = new Set([...SOURCES.map((s) => s.tool), ...recipes.list.map((r) => r.tool)]);
  expect(TOOL_KINDS.filter((k) => !asked.has(k))).toEqual([]);
});

test('every made thing finds a buyer', () => {
  const bought = new Set(merchants.list.flatMap((m) => m.buys.tags));
  const made = new Set(LOT_CONTENT['e-content'].recipes!.flatMap((r) => r.output.map((o) => o.item)));
  // Fetched, drunk or burnt on the spot, or too common to be worth a stall.
  const kept = ['drink', 'vessel', 'stone'];
  const refused = items.list.filter((i) => LOT_CONTENT['e-content'].items!.includes(i) && made.has(i.key) && !i.tags?.some((t) => bought.has(t) || kept.includes(t)));
  expect(keys(refused)).toEqual([]);
});

test('no loop makes value: whatever is made holds no more matter than what went in, and sells below its price', () => {
  // Matter never grows, whichever recipes follow each other.
  const sum = (list: Count[], of: (key: string) => number | undefined): number => list.reduce((n, c) => n + (of(c.item) ?? Number.NaN) * c.qty, 0);
  const value = (key: string): number | undefined => items.need(key).value;
  for (const r of recipes.list) {
    // `matterOf` knows nothing of the things of other lots: these must not be worth making from what a merchant sells, for a merchant who buys.
    if ([...r.output, ...r.input].every((c) => matterOf(c.item) !== undefined)) expect(sum(r.output, matterOf), r.key).toBeLessThanOrEqual(sum(r.input, matterOf) + 1e-9);
    else expect(sum(r.output, value) * BUY_RATE, r.key).toBeLessThan(sum(r.input, value) * SELL_RATE);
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
    // Hours for who knows everything: about 4 for a voice, 7 to be relayed, 10 to relay, 20 to cross a continent.
    for (const [n, least, most] of [[1, 3, 5], [2, 6, 8.5], [3, 8.5, 12], [5, 16, 24]] as const) {
      expect(steps[n]!.hours, `${steps[n]!.key} from ${start}`).toBeGreaterThan(least);
      expect(steps[n]!.hours, `${steps[n]!.key} from ${start}`).toBeLessThan(most);
    }
    for (let i = 1; i < steps.length; i++) expect(steps[i]!.hours - steps[i - 1]!.hours, `${steps[i]!.key} from ${start}`).toBeGreaterThan(1);
    // Up to the message room someone alone can do it; the notebook of the short waves is kept by a boss.
    expect(steps.map((s) => s.boss), start).toEqual([undefined, undefined, undefined, undefined, undefined, 'the-listener']);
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
  for (const r of sets.filter((r) => r.band === 'lora' && r.canTransmit && !jammers.has(r.key))) expect([r.dutyCycle, r.txPower + r.gain <= LORA_EIRP], r.key).toEqual([10, true]);
  // One antenna, counted once: whoever adds the station and its mast finds the right gain.
  for (const s of structures.list) if (s.radio && s.mast) expect(s.mast.gain, s.key).toBe(0);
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

test('mending costs less than making again, and little for a scratch', () => {
  for (const i of LOT_CONTENT['e-content'].items!.filter((i) => i.tool || i.weapon || i.armor)) {
    const price = (worn: number): number => Math.min(...Object.keys(REPAIR_KITS).map((k) => (kitsToRepair(k, i, worn) ?? Infinity) * items.need(k).value!));
    expect(price(1) / i.value!, `${i.key}, worn out`).toBeLessThan(0.8);
    expect(price(0.01) / i.value!, `${i.key}, a scratch`).toBeLessThan(0.5);
  }
});

test('the five pieces of a set take exactly what the set is said to cost', () => {
  for (const [set, cloth] of Object.entries(SET_CLOTH)) {
    const sum: Record<string, number> = {};
    for (const row of ARMOR.filter((r) => r[6].armor!.set === set)) for (const [item, qty] of Object.entries(row[7]!.in)) sum[item] = (sum[item] ?? 0) + qty;
    expect(sum, set).toEqual(cloth);
  }
});

test('a vessel comes back, and a field gives what it takes to sow it again', () => {
  for (const r of recipes.list.filter((r) => r.output[0]!.item !== 'water-flask' && r.input.some((c) => c.item === 'water-flask'))) expect(r.output, r.key).toContainEqual({ item: 'empty-flask', qty: 1 });
  expect(items.need('raw-water-flask').value!).toBeGreaterThanOrEqual(items.need('empty-flask').value!);
  for (const seed of items.list.filter((i) => i.plants)) {
    const { rolls, entries } = loot.need(structures.need(seed.plants!).crop!.loot);
    expect(rolls[0]).toBe(1);
    // Whatever is drawn is the seed, or gives it by hand.
    for (const e of entries) expect(e.item === seed.key || recipes.list.some((r) => !r.station && r.input.every((c) => c.item === e.item && c.qty < e.qty[0]) && r.output.some((o) => o.item === seed.key)), seed.key).toBe(true);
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
  // A kind of tool without a tier is a gate all the same, and a better tool is faster.
  const trunk = { seconds: 4, tool: 'axe' };
  expect([gatherSeconds(trunk, undefined, 0), gatherSeconds(trunk, 1, 0), gatherSeconds(trunk, 4, 0)]).toEqual([undefined, 4, 4 / 3.2]);
  expect([kitsToRepair('repair-kit', { tier: 2, value: 10 }, 1), kitsToRepair('repair-kit', { tier: 2, value: 10 }, 0.1), kitsToRepair('repair-kit', { value: 10 }, 0), kitsToRepair('repair-kit', { tier: 4, value: 10 }, 1), kitsToRepair('bread', {}, 1)]).toEqual([4, 1, 0, undefined, undefined]);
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
  // No source is wished for: an object carries it. Lot A brings the last ones with its landscapes.
  const waiting = SOURCES.filter((s) => !content.objects.get(s.key)?.gather).map((s) => s.key);
  const drawn = content.biomes.list.length === BIOME_KEYS.length;
  expect(waiting.filter((k) => drawn || !LOT_A.has(k))).toEqual([]);
  for (const k of INDOORS) expect(k in PLACED, k).toBe(true);
  for (const k of [...Object.keys(PLACED), ...Object.keys(EVERYWHERE)]) expect(SOURCES.some((s) => s.key === k), k).toBe(true);
});
