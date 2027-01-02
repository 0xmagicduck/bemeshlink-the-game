import type { Count, GroundDef, ItemDef, Localized, LootDef, LotContent, RecipeDef, StructureDef, Tier } from '@bml/shared';
import { matterOf } from '../e-content/index.ts';
import { RECIPE_LEVEL, RECIPE_PACE, RECIPE_XP } from '../e-content/balance.ts';
import { BYTE_RANGES, lotIds } from '../ids.ts';
import { type Extra, FURNITURE, STYLES, type Style, type Use } from './furniture.ts';
import { FINDS, RUINS } from './ruins.ts';

const id = lotIds('q-homes');
const counts = (of: Record<string, number>): Count[] => Object.entries(of).map(([item, qty]) => ({ item, qty }));
/** What it holds of gathered things and nothing for the work: a made piece never sells for more than what went in. */
const worth = (of: Record<string, number>, out = 1): number => Math.max(Math.floor((Object.entries(of).reduce((n, [item, qty]) => n + (matterOf(item) ?? 0) * qty, 0) / out) * 10) / 10, 0.1);

/** Points a piece brings to its room, by what it is for. `rules/q-homes/comfort.ts` adds them up, and stops. */
const COMFORT: Record<Use, number> = { sleep: 10, sit: 5, store: 3, light: 4, heat: 9, grow: 4, play: 6, display: 4, write: 4, radio: 6 };
const COLOR: Record<Style, number> = { farm: 0x9c7a4c, salvage: 0x8a6a58, works: 0x62747a, parlour: 0x74485a, shore: 0x7c96a4, lodge: 0x7a5a3e, signals: 0x4c8274, glasshouse: 0x86905a };
const categoryOf = ({ use, rug, wall }: Extra): StructureDef['category'] => (rug ? 'floor' : wall ? 'decor' : use === 'sleep' ? 'bed' : use === 'light' ? 'light' : use === 'store' ? 'storage' : 'furniture');

const PER_STYLE = 20;
type Piece = { n: number; key: string; name: Localized; desc: Localized; style: Style; tier: Tier; made: Record<string, number>; extra: Extra };
const PIECES: Piece[] = (Object.keys(STYLES) as Style[]).flatMap((style, s) =>
  FURNITURE[style].map(([key, fr, en, descFr, descEn, tier, made, extra], i) => ({ n: s * PER_STYLE + i + 1, key, name: { fr, en }, desc: { fr: descFr, en: descEn }, style, tier, made, extra })));

/** Recipe of the same key as what it makes. */
const recipe = (n: number, key: string, name: Localized, tier: Tier, made: Record<string, number>, seconds: number, at: string | undefined, qty = 1): RecipeDef => ({
  id: id(400 + n), key, name, tier, output: [{ item: key, qty }], input: counts(made), seconds: Math.round(seconds * RECIPE_PACE[tier - 1]!), known: true,
  ...(at !== 'hand' && { station: at ?? 'workbench' }), skill: { key: 'crafting', level: RECIPE_LEVEL[tier - 1]!, xp: RECIPE_XP[tier - 1]! },
});
/** Placed, it is the thing itself: taken back, one has it again whole. */
const itself = (key: string): Count[] => [{ item: key, qty: 1 }];

const structureOf = ({ n, key, name, desc, style, tier, extra }: Piece): StructureDef => ({
  id: id(200 + n), key, name, desc, tier, category: categoryOf(extra), size: { w: extra.long ? 2 : 1, h: 1 }, solid: !extra.rug && !extra.wall, cost: itself(key),
  hp: 40 + tier * 40, color: COLOR[style],
  furniture: { style, use: extra.use, comfort: COMFORT[extra.use] + tier - 1, ...(extra.warmth && { celsius: extra.warmth }) },
  ...(extra.slots && { slots: extra.slots }), ...(extra.light && { light: extra.light }), ...(extra.warmth && { warmth: extra.warmth }), ...(extra.drawW && { power: { drawW: extra.drawW } }), ...(extra.radio && { radio: extra.radio }),
});

/** What is fixed to the house, whatever its style. */
const FIXED: readonly (readonly [n: number, key: string, fr: string, en: string, descFr: string, descEn: string, tier: Tier, made: Record<string, number>, def: Partial<StructureDef> & Pick<StructureDef, 'category'>])[] = [
  [170, 'house-sign', 'Enseigne', 'House sign', 'Un nom, une flèche, une promesse. C’est vous qui écrivez.', 'A name, an arrow, a promise. You do the writing.', 1, { plank: 3, cord: 2, 'iron-black-dye': 1 }, { category: 'decor', solid: false, hp: 60, color: 0x9a7a50, furniture: { style: 'farm', use: 'display', comfort: 0 } }],
  [172, 'linen-curtains', 'Rideaux de lin', 'Linen curtains', 'Tirés, la lampe reste un secret. Écartés, elle devient une invitation.', 'Drawn, they keep the lamp a secret. Parted, they turn it into an invitation.', 1, { 'linen-cloth': 2, thread: 2, stick: 1 }, { category: 'decor', solid: false, opaque: true, hp: 30, color: 0xcfc4a4, furniture: { style: 'parlour', comfort: 2 } }],
  [171, 'cellar-hatch', 'Trappe de cave', 'Cellar hatch', 'On creuse la place d’une échelle et de quelques bocaux. Le reste est affaire de mineurs.', 'Room dug for a ladder and a few jars. The rest is work for miners.', 2, { plank: 8, 'iron-ingot': 1, rope: 1 }, { category: 'stair', solid: false, leads: 'down', hp: 200, color: 0x6a5038 }],
];

type Floor = readonly [key: string, fr: string, en: string, packFr: string, packEn: string, descFr: string, descEn: string, step: string, color: number, tier: Tier, made: Record<string, number>, at?: string];
/** Each lays eight tiles by recipe. Two grounds each: under the sky or the roof of a player, and under the roof of a building of the map (`cover`). */
const FLOORS: readonly Floor[] = [
  ['plank-floor', 'Plancher', 'Plank floor', 'Lames de plancher', 'Floor planks', 'Clouées de travers, pour que l’on entende rentrer.', 'Nailed slightly askew, so that you hear people come home.', 'wood', 0x7a5638, 1, { plank: 8, nails: 8 }],
  ['parquet', 'Parquet à chevrons', 'Herringbone parquet', 'Lames de parquet', 'Parquet blocks', 'Chaque lame connaît sa voisine.', 'Every block knows its neighbour.', 'wood', 0x94683f, 3, { plank: 12, 'bone-glue': 2 }],
  ['checker-tiles', 'Damier', 'Chequered tiles', 'Carreaux noirs et blancs', 'Black and white tiles', 'On finit toujours par sauter de noir en noir.', 'Sooner or later you hop from black to black.', 'stone', 0x8c938e, 2, { clay: 8, 'lime-white-dye': 1, 'iron-black-dye': 1 }, 'kiln'],
  ['terracotta-floor', 'Tomettes', 'Terracotta tiles', 'Tomettes', 'Terracotta tiles', 'Une patte de chat est cuite dans l’une d’elles.', 'One of them has a cat’s paw baked into it.', 'stone', 0xa0583e, 2, { clay: 10 }, 'kiln'],
  ['flagstones', 'Dalles de pierre', 'Flagstones', 'Dalles de pierre', 'Flagstones', 'Fraîches en août, franches en janvier.', 'Cool in August, blunt in January.', 'stone', 0x6c8080, 1, { stone: 16 }],
  ['linoleum', 'Linoléum', 'Linoleum', 'Rouleau de linoléum', 'Roll of linoleum', 'Le vert des écoles et des hôpitaux. On s’y attache.', 'The green of schools and hospitals. It grows on you.', 'wood', 0x3f7468, 2, { oilcloth: 3, resin: 2 }],
  ['cement-floor', 'Chape lissée', 'Smooth cement', 'Sac de chape', 'Bag of screed', 'Quelqu’un y a laissé une main et une date.', 'Somebody left a hand and a date in it.', 'stone', 0x707c78, 2, { mortar: 6, 'quartz-sand': 4 }],
  ['madder-carpet', 'Moquette garance', 'Madder carpet', 'Moquette garance', 'Madder carpet', 'On y marche comme dans une confidence.', 'Walking on it is like being told a secret.', 'grass', 0x84403a, 2, { 'wool-cloth': 6, 'madder-dye': 2 }, 'sewing-table'],
  ['woad-carpet', 'Moquette guède', 'Woad carpet', 'Moquette guède', 'Woad carpet', 'Le bleu d’avant la pluie.', 'The blue just before rain.', 'grass', 0x35587c, 2, { 'wool-cloth': 6, 'woad-dye': 2 }, 'sewing-table'],
  ['mosaic-floor', 'Mosaïque', 'Mosaic', 'Tesselles', 'Mosaic tesserae', 'De loin, une rose des vents. De près, des assiettes.', 'From afar, a compass rose. Up close, plates.', 'stone', 0x5c8a86, 3, { clay: 6, 'broken-glass': 6, mortar: 3 }, 'kiln'],
];
const PACK = 8;
const [GROUND] = BYTE_RANGES['q-homes']!;
const loot = (n: number, key: string, rolls: LootDef['rolls'], none: number, draws: readonly (readonly [string, number, number, number])[]): LootDef => ({
  id: id(n), key, rolls, entries: [...draws.map(([item, min, max, weight]) => ({ item, qty: [min, max] as const, weight })), ...(none ? [{ qty: [1, 1] as const, weight: none }] : [])],
});

const items: ItemDef[] = [
  ...PIECES.map(({ n, key, name, desc, tier, made, extra }): ItemDef => ({ id: id(n), key, name, desc, tier, stack: extra.long ? 2 : 4, value: worth(made), tags: ['furniture'], places: key })),
  ...FIXED.map(([n, key, fr, en, descFr, descEn, tier, made]): ItemDef => ({ id: id(n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, tier, stack: 4, value: worth(made), tags: ['furniture'], places: key })),
  ...FLOORS.map(([key, , , fr, en, descFr, descEn, , , tier, made], i): ItemDef => ({ id: id(180 + i), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, tier, stack: 50, value: worth(made, PACK), tags: ['furniture', 'covering'] })),
];

export const content: LotContent = {
  items,
  structures: [
    ...PIECES.map(structureOf),
    ...FIXED.map(([n, key, fr, en, descFr, descEn, tier, , def]): StructureDef => ({ id: id(200 + n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, tier, size: { w: 1, h: 1 }, solid: false, hp: 100, cost: itself(key), color: 0, ...def })),
    { id: id(399), key: 'old-trunk', name: { fr: 'Malle cachée', en: 'Hidden trunk' }, desc: { fr: 'Tirée sous le lit, derrière le charbon, là où personne ne regarde.', en: 'Pushed under the bed, behind the coal, where nobody looks.' }, category: 'storage', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 80, slots: 8, color: 0x6a4a34 },
  ],
  recipes: [
    ...PIECES.map(({ n, key, name, tier, made, extra }) => recipe(n, key, name, tier, made, extra.long ? 30 : 20, extra.at)),
    ...FIXED.map(([n, key, fr, en, , , tier, made]) => recipe(n, key, { fr, en }, tier, made, 15, undefined)),
    ...FLOORS.map(([key, , , fr, en, , , , , tier, made, at], i) => recipe(180 + i, key, { fr, en }, tier, made, 15, at, PACK)),
  ],
  grounds: FLOORS.flatMap(([key, fr, en, , , , , step, color], i): GroundDef[] => [
    { id: GROUND + i * 2, key, name: { fr, en }, step, covering: key, color },
    { id: GROUND + i * 2 + 1, key: `${key}-in`, name: { fr, en }, step, covering: key, cover: true, unbuildable: true, color },
  ]),
  objects: RUINS.map(([key, fr, en, color, seconds, hits], i) => ({ id: id(600 + i), key, name: { fr, en }, solid: true, color, gather: { seconds, hits, skill: 'foraging', loot: key } })),
  loot: [...RUINS.map(([key, , , , , , none, draws], i) => loot(700 + i, key, [1, 1], none, draws)), ...FINDS.map(([key, rolls, draws], i) => loot(800 + i, key, rolls, 0, draws))],
};

/** People eat and talk around these. */
export const TABLES: ReadonlySet<string> = new Set(PIECES.filter((p) => p.extra.table).map((p) => p.key));
/** What a planter gives again, by its key. */
export const YIELDS: ReadonlyMap<string, { item: string; qty: number; hours: number }> = new Map(PIECES.flatMap(({ key, extra: { yields } }) => (yields ? [[key, { item: yields[0], qty: yields[1], hours: yields[2] }] as const] : [])));
