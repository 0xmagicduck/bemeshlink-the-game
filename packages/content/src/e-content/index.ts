import { type Count, type ItemDef, type LotContent, type RecipeDef, SKILL_KEYS, type SkillKey, type Tier } from '@bml/shared';
import { content as world } from '../a-world/index.ts';
import { lotIds } from '../ids.ts';
import { LABOUR, MAX_LEVEL, RECIPE_LEVEL, RECIPE_XP, SKILL_BASE, mobXp } from './balance.ts';
import { BIOME_MOBS, BOSSES, MOBS } from './creatures.ts';
import { ARMOR, ARMOR_SETS, BAGS, DYES, MODULES, TOOLS, WEAPONS } from './gear.ts';
import { ENERGY, FOOD, INSTRUMENTS, LIFE_ALTS, MEDICINE, PLANS } from './life.ts';
import { MATERIALS, MATERIAL_ALTS } from './materials.ts';
import { MERCHANTS, SKILLS, TIERS } from './people.ts';
import { PARTS, RADIOS, RADIO_ALTS } from './radio.ts';
import type { AltRow, Row } from './rows.ts';
import { SOURCES, lootOf } from './sources.ts';
import { STRUCTURES, VEHICLES } from './structures.ts';

const id = lotIds('e-content');
const counts = (of: Record<string, number>): Count[] => Object.entries(of).map(([item, qty]) => ({ item, qty }));

const ROWS: Row[] = [...MATERIALS, ...TOOLS, ...WEAPONS, ...BAGS, ...DYES, ...MODULES, ...ARMOR, ...FOOD, ...MEDICINE, ...INSTRUMENTS, ...ENERGY, ...PLANS, ...RADIOS, ...PARTS];
const ALTS: AltRow[] = [...MATERIAL_ALTS, ...LIFE_ALTS, ...RADIO_ALTS];

/** What an item holds of gathered things, in cells, labour apart. Undefined when nothing of this lot tells. */
const matters = new Map<string, number | undefined>();
function matter(key: string): number | undefined {
  if (matters.has(key)) return matters.get(key);
  matters.set(key, undefined); // A cycle gives nothing.
  const row = ROWS.find((r) => r[1] === key);
  const made = row ? row[7] && { ...row[7], out: row[7].out ?? 1 } : ALTS.filter((a) => a[1] === key).map((a) => ({ ...a[6], out: a[5][key] ?? 1 }))[0];
  const parts = made && Object.entries(made.in).map(([item, qty]) => (matter(item) ?? Number.NaN) * qty);
  const found = row?.[6].value ?? (parts ? parts.reduce((a, b) => a + b, 0) / made!.out : undefined);
  matters.set(key, found);
  return found;
}
/** Matter of an item: what a proof about loops has to count (tests). */
export const matterOf = (key: string): number | undefined => matter(key);

const WEARS = ['tool', 'weapon', 'armor', 'battery', 'radio', 'bagSlots'] as const;
const items: ItemDef[] = ROWS.map(([n, key, fr, en, descFr, descEn, rest, craft]) => {
  const tier = rest.tier ?? 1;
  return {
    id: id(n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, ...rest, tier,
    stack: rest.stack ?? (WEARS.some((k) => rest[k] !== undefined) ? 1 : 50),
    // To the tenth: a tenth of a cell is nothing, an exact figure is unreadable.
    value: rest.value ?? Math.floor(matter(key)! * (craft ? LABOUR[tier - 1]! : 1) * 10) / 10,
  };
});

const recipe = (n: number, key: string, fr: string, en: string, tier: Tier, output: Count[], craft: AltRow[6]): RecipeDef => {
  const level = RECIPE_LEVEL[tier - 1]!;
  return {
    id: id(n), key, name: { fr, en }, tier, output, input: counts(craft.in), seconds: craft.s,
    ...(craft.tool && { tool: craft.tool }), ...(craft.at && { station: craft.at }),
    skill: { key: craft.skill ?? 'crafting', level, xp: RECIPE_XP[tier - 1]! },
    ...(level === 0 && !craft.plan && { known: true }),
  };
};
/** Recipes 1001 to 1999 follow the number of their item; the other ways start at 2000. */
const recipes: RecipeDef[] = [
  ...ROWS.flatMap(([n, key, fr, en, , , rest, craft]) => (craft ? [recipe(1000 + n, key, fr, en, rest.tier ?? 1, [{ item: key, qty: craft.out ?? 1 }], craft)] : [])),
  ...ALTS.map(([n, key, fr, en, tier, out, craft]) => recipe(2000 + n, key, fr, en, tier, counts(out), craft)),
];
const taught = new Set(items.flatMap((i) => i.teaches ?? []));
/** Skill and level at which a recipe is found without anybody's help. */
const unlocks = (skill: SkillKey): Record<number, string[]> => {
  const found: Record<number, string[]> = {};
  for (const r of recipes) if (r.skill?.key === skill && !r.known && !taught.has(r.key)) (found[r.skill.level] ??= []).push(r.key);
  return found;
};

/** What a grown field gives: the seed comes back, and more. */
const HARVEST: Record<string, [string, number, number][]> = {
  'wheat-crop': [['wheat', 3, 5]],
  'potato-crop': [['potato', 3, 6]],
  'leek-crop': [['leek', 2, 3]],
  'bean-crop': [['broad-bean', 2, 5]],
  'chicory-crop': [['chicory-root', 2, 4]],
  'flax-crop': [['flax-stem', 3, 5], ['flax-seed', 1, 3]],
};

export const content: LotContent = {
  items,
  recipes,
  tiers: TIERS.map(([tier, key, fr, en, descFr, descEn, color]) => ({ id: id(2870 + tier), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, tier, color })),
  structures: STRUCTURES.map(({ n, ...def }) => ({ id: id(n), ...def })),
  vehicles: VEHICLES.map(([n, key, fr, en, descFr, descEn, cost, rest]) => ({ id: id(2350 + n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, cost: counts(cost), ...rest })),
  armorSets: ARMOR_SETS.map(({ n, ...def }) => ({ id: id(n), ...def })),
  mobs: MOBS.map(({ n, def }) => ({ id: id(n), ...def })),
  bosses: BOSSES.map(({ n, def }) => ({ id: id(2450 + n), ...def, loot: def.key, xp: mobXp(def.level) * 10 })),
  // `populate` refuses a biome that does not exist yet: lot A adds the rest of `BIOME_KEYS`, and they fill up by themselves.
  biomeMobs: BIOME_MOBS.filter(({ biome }) => world.biomes?.some((b) => b.key === biome)),
  loot: [
    ...SOURCES.map((s, i) => lootOf(id(2500 + i), s.key, s.rolls, s.draws)),
    ...MOBS.map((m) => lootOf(id(m.n + 200), m.def.key, m.rolls, m.draws)),
    ...BOSSES.map((b) => lootOf(id(2690 + b.n), b.def.key, [4, 6], b.draws)),
    ...Object.entries(HARVEST).map(([key, gives], i) => lootOf(id(2700 + i), key, [gives.length, gives.length], gives.map(([item, min, max]) => [item, min, max, 1]))),
  ],
  merchants: MERCHANTS.map(({ n, key, name, desc, offers, buys: [tags, rate], frequency }) => ({
    id: id(2800 + n), key, name, desc, ...(frequency && { frequency }), buys: { tags, rate },
    offers: offers.map(([item, qty, price, stock, restockHours]) => ({ give: { item, qty }, price: { item: 'charged-cell', qty: price }, stock, restockHours })),
  })),
  skills: SKILL_KEYS.map((key, i) => {
    const { fr, en, descFr, descEn, perLevel } = SKILLS[key];
    return { id: id(2850 + i), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, maxLevel: MAX_LEVEL, base: SKILL_BASE, perLevel, unlocks: unlocks(key) };
  }),
};
