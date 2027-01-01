import type { BiomeKey, LootDef, SkillKey, Tier, ToolKind } from '@bml/shared';

/** What can come out at each roll: item, least, most, weight. */
export type Draw = readonly [item: string, min: number, max: number, weight: number];
/** Tiles walked between two of them, by landscape: only those where it is worth looking for it. */
export type Where = Partial<Record<BiomeKey, number>>;
/**
 * What is gathered, with the loot table of each. Lot A draws the commonest objects; those of `PLACED` are defined and placed
 * here, `apps/server/src/modules/e-content` scatters them by `every`. The simulation counts on these distances:
 * `tools/e-content/distances.test.ts` measures them in the generated world and refuses a wrong one.
 */
export type Source = { key: string; every: Where; tool?: ToolKind; tier?: Tier; seconds: number; hits: number; skill: SkillKey; /** Blocks of one outcrop, side by side */ together?: number; regrowMinutes?: number; rolls: readonly [number, number]; draws: Draw[] };

const TEMPERATE: BiomeKey[] = ['plain', 'forest', 'upland', 'farmland', 'heath', 'wetland', 'coast', 'town', 'industrial'];
export const SURFACE: BiomeKey[] = [...TEMPERATE, 'desert', 'snowfield'];
/** Game minutes, as `regrowMinutes`. */
const DAY = 1440;
/** Tiles seen across the way one walks: with `every`, it gives how many a landscape holds. */
export const VIEW = 24;
/** Blocks of ore in an outcrop, on average. */
const VEIN = 3;

const each = (every: number, biomes: readonly BiomeKey[]): Where => Object.fromEntries(biomes.map((b) => [b, every]));
const source = (key: string, every: Where, tool: readonly [ToolKind, Tier] | undefined, seconds: number, hits: number, skill: SkillKey, regrowMinutes: number | undefined, draws: Draw[], rolls: readonly [number, number] = [1, 1]): Source => ({
  key, every, ...(tool && { tool: tool[0], tier: tool[1] }), seconds, hits, skill, ...(key.startsWith('ore-') && { together: VEIN }), ...(regrowMinutes && { regrowMinutes }), rolls, draws,
});

export const SOURCES: Source[] = [
  // By hand, from the first minute, everywhere
  source('fallen-branch', { ...each(20, SURFACE), forest: 4, coast: 6 }, undefined, 3, 3, 'foraging', 2 * DAY, [['wood', 1, 2, 5], ['stick', 1, 3, 5]]),
  source('pebbles', each(20, SURFACE), undefined, 2, 3, 'foraging', 2 * DAY, [['stone', 1, 2, 6], ['flint', 1, 2, 4]]),
  source('bush', { ...each(12, SURFACE), plain: 8, forest: 3, heath: 6, town: 8, farmland: 7, industrial: 7, wetland: 8, coast: 4 }, undefined, 2, 2, 'foraging', 3 * DAY, [['berries', 2, 4, 4], ['stick', 1, 2, 2], ['plant-fibre', 1, 2, 4], ['resin', 1, 1, 1]]),
  source('tall-grass', each(8, TEMPERATE), undefined, 1.5, 2, 'foraging', DAY, [['plant-fibre', 1, 2, 6], ['hay', 1, 2, 3], ['flax-seed', 1, 1, 1]]),
  // Plants
  source('tree', { forest: 3, town: 8, wetland: 7, plain: 13, farmland: 17, coast: 39 }, ['axe', 1], 3, 6, 'woodcutting', 10 * DAY, [['wood', 1, 2, 8], ['stick', 1, 2, 3], ['resin', 1, 1, 2]]),
  source('willow', each(60, ['wetland', 'coast', 'plain']), ['knife', 1], 3, 4, 'foraging', 4 * DAY, [['willow-bark', 1, 2, 6], ['stick', 1, 2, 2]]),
  source('hazel', each(50, ['forest', 'farmland', 'heath']), undefined, 2, 3, 'foraging', 5 * DAY, [['hazelnut', 2, 4, 5], ['stick', 1, 2, 3]]),
  source('apple-tree', each(80, ['farmland', 'town', 'plain']), undefined, 2, 4, 'foraging', 5 * DAY, [['apple', 1, 3, 6], ['stick', 1, 1, 1]]),
  source('herbs', { plain: 17, farmland: 40, town: 75, wetland: 80 }, undefined, 2, 2, 'foraging', 3 * DAY, [['healing-herbs', 1, 2, 5], ['dye-plants', 1, 2, 3], ['nettle', 1, 2, 2]]),
  source('nettle', { farmland: 5, town: 9, industrial: 9, plain: 12, wetland: 20, coast: 30 }, undefined, 2, 2, 'foraging', 2 * DAY, [['nettle', 1, 3, 5], ['plant-fibre', 1, 3, 4]]),
  source('mushroom', { forest: 9 }, undefined, 1.5, 2, 'foraging', 2 * DAY, [['mushroom', 1, 3, 1]]),
  source('reeds', { wetland: 6, coast: 145 }, ['sickle', 1], 2, 3, 'foraging', 3 * DAY, [['reed', 2, 4, 1]]),
  source('flax-patch', each(60, ['farmland', 'plain']), ['sickle', 1], 2, 3, 'farming', 4 * DAY, [['flax-stem', 1, 3, 6], ['flax-seed', 1, 2, 3]]),
  source('feral-crops', each(50, ['farmland', 'plain']), undefined, 3, 3, 'farming', 4 * DAY, [['wheat', 1, 3, 4], ['potato', 1, 2, 3], ['leek', 1, 1, 2], ['broad-bean', 1, 3, 2], ['chicory-root', 1, 2, 2]]),
  source('cactus', each(25, ['desert']), ['knife', 1], 2, 3, 'foraging', 6 * DAY, [['plant-fibre', 1, 3, 5], ['berries', 1, 3, 3], ['healing-herbs', 1, 1, 2]]),
  source('wild-hive', each(150, ['forest', 'heath', 'farmland']), ['torch', 1], 4, 3, 'foraging', 6 * DAY, [['honey', 1, 2, 1], ['beeswax', 1, 2, 1]]),
  source('driftwood', { coast: 18 }, undefined, 2, 3, 'foraging', DAY, [['seaweed', 2, 4, 6], ['wood', 1, 1, 2], ['plastic-scrap', 1, 1, 2]]),
  source('fishing-spot', { ...each(70, ['wetland', 'coast']), plain: 100, snowfield: 170 }, ['rod', 1], 9, 4, 'foraging', DAY, [['raw-fish', 1, 1, 8], ['rag', 1, 1, 1], ['seaweed', 1, 1, 1]]),
  source('pine', { forest: 3, upland: 18 }, ['axe', 1], 4, 4, 'woodcutting', 7 * DAY, [['wood', 1, 2, 8], ['resin', 1, 2, 4], ['stick', 1, 2, 2]]),
  source('birch', { forest: 5, heath: 8, town: 27 }, ['axe', 1], 3, 3, 'woodcutting', 5 * DAY, [['wood', 1, 2, 7], ['stick', 1, 3, 4]]),
  source('dead-tree', { forest: 14 }, ['axe', 1], 3, 2, 'woodcutting', undefined, [['wood', 1, 2, 5], ['stick', 2, 3, 5]]),
  source('hedge', { farmland: 3 }, ['axe', 1], 2, 2, 'woodcutting', 3 * DAY, [['stick', 2, 3, 6], ['hazelnut', 1, 2, 2], ['berries', 1, 2, 2]]),
  source('berry-bush', { forest: 8, plain: 32, town: 38, farmland: 53 }, undefined, 2, 2, 'foraging', 2 * DAY, [['berries', 2, 4, 6], ['plant-fibre', 1, 2, 2]]),
  source('wild-wheat', { farmland: 3 }, ['sickle', 1], 1, 1, 'farming', 3 * DAY, [['wheat', 1, 2, 5], ['hay', 1, 2, 5]]),
  source('heather', { heath: 3, upland: 14 }, undefined, 1, 1, 'foraging', 2 * DAY, [['plant-fibre', 1, 2, 6], ['dye-plants', 1, 1, 3], ['healing-herbs', 1, 1, 1]]),
  // Lime, like the rock
  source('shells', { coast: 32 }, undefined, 1, 1, 'foraging', DAY, [['limestone', 1, 1, 5], ['quartz-sand', 1, 1, 3], ['salt', 1, 1, 2]]),
  source('dry-scrub', { desert: 4 }, undefined, 1, 2, 'foraging', 3 * DAY, [['stick', 1, 2, 6], ['plant-fibre', 1, 2, 4]]),
  // Ground and rock
  source('boulder', { upland: 8, snowfield: 8, desert: 11, plain: 54, coast: 110 }, ['pickaxe', 1], 3, 5, 'mining', undefined, [['stone', 2, 3, 8], ['flint', 1, 2, 2]]),
  source('ore-clay', { farmland: 215, plain: 235, wetland: 270, coast: 310, town: 400 }, ['shovel', 1], 3, 5, 'mining', 5 * DAY, [['clay', 2, 3, 1]]),
  source('sand-bank', each(40, ['coast', 'desert', 'heath', 'wetland']), ['shovel', 1], 3, 5, 'mining', 5 * DAY, [['quartz-sand', 2, 4, 1]]),
  source('salt-pan', each(60, ['coast', 'desert', 'underground']), ['shovel', 1], 3, 4, 'mining', 4 * DAY, [['salt', 1, 3, 1]]),
  source('limestone-face', each(60, ['upland', 'plain', 'coast', 'farmland', 'underground']), ['pickaxe', 1], 3, 6, 'mining', undefined, [['limestone', 1, 3, 1]]),
  source('ore-copper', { upland: 210, desert: 220, industrial: 285, underground: 20 }, ['pickaxe', 1], 5, 6, 'mining', undefined, [['copper-ore', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-tin', { heath: 245, upland: 270, town: 490, underground: 27 }, ['pickaxe', 1], 5, 5, 'mining', undefined, [['tin-ore', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-iron', { snowfield: 205, heath: 210, forest: 260, upland: 265, wetland: 490, underground: 15 }, ['pickaxe', 1], 5, 7, 'mining', undefined, [['iron-ore', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-galena', { upland: 205, town: 225, farmland: 345, forest: 345, heath: 350, desert: 350, industrial: 360, snowfield: 370, plain: 380, wetland: 460, underground: 18 }, ['pickaxe', 1], 5, 5, 'mining', undefined, [['galena', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-flint', { plain: 225, farmland: 235, coast: 275 }, ['pickaxe', 1], 4, 4, 'mining', undefined, [['flint', 2, 3, 7], ['stone', 1, 2, 3]]),
  source('ore-silver', { desert: 360, snowfield: 375, upland: 470, underground: 56 }, ['pickaxe', 3], 6, 4, 'mining', undefined, [['silver', 1, 2, 5], ['galena', 1, 3, 5]]),
  source('pyrite-vein', each(110, ['upland', 'forest', 'coast', 'industrial']), ['pickaxe', 1], 5, 5, 'mining', undefined, [['pyrite', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-coal', { industrial: 205, forest: 220, underground: 14 }, ['pickaxe', 1], 4, 7, 'mining', undefined, [['coal', 1, 3, 7], ['pyrite', 1, 2, 2]]),
  source('ore-quartz', { desert: 195, snowfield: 200, upland: 265, coast: 300, plain: 465, forest: 485, underground: 27 }, ['pickaxe', 2], 6, 5, 'mining', undefined, [['quartz', 1, 2, 6], ['quartz-sand', 1, 2, 3]]),
  source('cellar-wall', each(90, ['town', 'underground']), ['knife', 1], 4, 4, 'mining', 6 * DAY, [['saltpetre', 1, 2, 1]]),
  // Along the roads, everywhere: the first receiver is made of this
  source('fallen-pole', each(150, SURFACE), undefined, 4, 5, 'foraging', undefined, [['old-cable', 1, 2, 6], ['handset', 1, 1, 3], ['wood', 1, 2, 2], ['scrap-iron', 1, 2, 3]]),
  source('car-wreck', { ...each(125, SURFACE), town: 55, industrial: 60, plain: 70, upland: 66, forest: 86, coast: 80 }, undefined, 4, 6, 'foraging', undefined, [['scrap-iron', 1, 2, 6], ['old-tyre', 1, 1, 3], ['old-cable', 1, 1, 3], ['rag', 1, 2, 3], ['broken-glass', 1, 3, 2], ['razor-blade', 1, 1, 1.5], ['pencil', 1, 1, 1.5], ['paper', 1, 3, 1.5], ['spring', 1, 1, 1], ['lens', 1, 1, 0.7], ['dead-car-battery', 1, 1, 0.7]]),
  source('rubble', { town: 4, industrial: 10 }, undefined, 4, 5, 'foraging', undefined, [['scrap-iron', 1, 2, 5], ['broken-glass', 1, 3, 4], ['rag', 1, 2, 3], ['plastic-scrap', 1, 2, 4], ['paper', 1, 2, 2], ['spring', 1, 1, 1], ['razor-blade', 1, 1, 0.6], ['pencil', 1, 1, 0.6], ['old-cable', 1, 1, 1]]),
  source('scrap-heap', { industrial: 9 }, undefined, 4, 3, 'foraging', undefined, [['scrap-iron', 1, 3, 6], ['old-cable', 1, 2, 3], ['handset', 1, 1, 1.5], ['spring', 1, 1, 1], ['razor-blade', 1, 1, 1], ['pencil', 1, 1, 1], ['broken-glass', 1, 2, 2], ['plastic-scrap', 1, 2, 2]]),
  source('lamp-post', { town: 45 }, ['wrench', 1], 5, 2, 'electronics', undefined, [['old-cable', 1, 3, 6], ['broken-glass', 1, 2, 2], ['aluminium-scrap', 1, 1, 1]]),
  source('barrel', { industrial: 12 }, undefined, 2, 1, 'foraging', undefined, [['stale-petrol', 1, 1, 3], ['plastic-scrap', 1, 3, 4], ['scrap-iron', 1, 2, 3]]),
  // Houses and workshops
  source('kitchen-cupboard', { town: 90 }, undefined, 3, 3, 'foraging', undefined, [['tin-of-food', 1, 2, 5], ['salt', 1, 2, 4], ['rag', 1, 2, 2], ['plastic-scrap', 1, 2, 2]]),
  source('office-desk', { town: 90, industrial: 60 }, undefined, 3, 3, 'foraging', undefined, [['paper', 2, 5, 5], ['pencil', 1, 2, 3], ['dead-phone', 1, 1, 3], ['handset', 1, 1, 2], ['hard-drive', 1, 1, 0.5], ['plan-lithium', 1, 1, 0.15]]),
  source('medicine-cabinet', each(200, ['town']), undefined, 3, 2, 'foraging', undefined, [['old-antibiotic', 1, 2, 4], ['bandage', 1, 2, 4], ['razor-blade', 1, 2, 3]]),
  source('attic-trunk', { town: 220 }, undefined, 4, 3, 'foraging', undefined, [['vacuum-tube', 1, 2, 4], ['handset', 1, 1, 2], ['lens', 1, 1, 2], ['thread', 1, 3, 2], ['plan-coil-gun', 1, 1, 0.1]]),
  source('uniform-locker', { town: 250, industrial: 165 }, ['hammer', 2], 4, 3, 'foraging', undefined, [['aramid-cloth', 1, 2, 5], ['leather', 1, 1, 2], ['bandage', 1, 2, 2]]),
  source('street-cabinet', each(110, ['town', 'industrial']), ['hammer', 1], 4, 4, 'electronics', undefined, [['dead-board', 1, 2, 5], ['old-cable', 1, 3, 4], ['ferrite-core', 1, 2, 2], ['aluminium-scrap', 1, 1, 1]]),
  source('meter-cupboard', each(150, ['town']), ['wrench', 2], 5, 3, 'electronics', undefined, [['lora-chip', 1, 1, 2.5], ['microcontroller', 1, 1, 3], ['dead-board', 1, 1, 3], ['old-cable', 1, 2, 3]]),
  source('engine-block', each(150, ['town', 'industrial', 'farmland']), ['wrench', 2], 5, 4, 'crafting', undefined, [['bearing', 1, 2, 4], ['alternator', 1, 1, 2], ['stale-petrol', 1, 2, 3], ['scrap-iron', 1, 3, 4]]),
  source('electric-car', each(220, ['town', 'industrial']), ['wrench', 2], 5, 5, 'electronics', undefined, [['lithium-cell', 1, 3, 5], ['magnet', 1, 1, 1], ['microcontroller', 1, 1, 1], ['aluminium-scrap', 1, 2, 3], ['glass-fibre', 1, 2, 0.5]]),
  source('server-rack', { industrial: 150 }, ['wrench', 2], 5, 5, 'electronics', undefined, [['hard-drive', 1, 1, 2], ['dead-board', 1, 2, 5], ['microcontroller', 1, 1, 2], ['lithium-cell', 1, 2, 2], ['ferrite-core', 1, 2, 2], ['plan-room', 1, 1, 0.2]]),
  source('factory-machine', each(120, ['industrial']), ['wrench', 2], 5, 5, 'crafting', undefined, [['bearing', 1, 3, 4], ['scrap-iron', 2, 4, 4], ['magnet', 1, 1, 1], ['ferrite-core', 1, 1, 1]]),
  source('heat-exchanger', each(260, ['industrial']), ['wrench', 3], 6, 4, 'crafting', undefined, [['titanium-scrap', 1, 2, 3], ['aluminium-scrap', 1, 3, 4], ['bearing', 1, 1, 2]]),
  // Alone in a landscape: each of these is a reason to leave
  source('pylon', each(200, ['plain', 'farmland', 'forest', 'upland']), ['wrench', 2], 5, 6, 'crafting', undefined, [['aluminium-scrap', 1, 3, 6], ['scrap-iron', 1, 3, 4]]),
  source('solar-field', { ...each(260, ['farmland', 'plain', 'desert']), town: 400 }, ['wrench', 2], 4, 5, 'electronics', undefined, [['cracked-solar-cell', 1, 2, 6], ['aluminium-scrap', 1, 1, 2], ['old-cable', 1, 2, 3]]),
  source('boat-wreck', each(200, ['coast', 'wetland']), ['axe', 2], 4, 6, 'crafting', undefined, [['glass-fibre', 1, 2, 6], ['rope', 1, 2, 2], ['scrap-iron', 1, 1, 2], ['oilcloth', 1, 1, 1]]),
  source('wind-turbine', { ...each(350, ['coast', 'upland', 'snowfield']), ...each(450, ['plain', 'farmland']) }, ['wrench', 3], 6, 8, 'crafting', undefined, [['glass-fibre', 2, 3, 5], ['magnet', 1, 2, 3], ['bearing', 1, 2, 2], ['copper-wire', 2, 5, 2]]),
  source('transmitter-hall', { ...each(400, ['upland', 'heath']), ...each(800, ['plain', 'forest']) }, ['wrench', 2], 6, 5, 'radio', undefined, [['power-transistor', 1, 1, 2], ['vacuum-tube', 1, 1, 2], ['ferrite-core', 1, 2, 3], ['copper-wire', 2, 5, 3], ['plan-repeater', 1, 1, 0.8]]),
];

/**
 * Objects of the list that no other lot places: id, names, colour, and whether one walks around it. `INDOORS` stand against
 * the walls of houses, where nothing may shut a room: one walks over them. A lot that takes one over removes it from here.
 */
export const PLACED: Record<string, readonly [n: number, fr: string, en: string, color: number, solid?: true]> = {
  pebbles: [1, 'Cailloux', 'Loose stones', 0x8b9896],
  'tall-grass': [2, 'Hautes herbes', 'Tall grass', 0x5d8a54],
  willow: [3, 'Saule', 'Willow', 0x6f8f62, true],
  hazel: [4, 'Noisetier', 'Hazel', 0x4f7a42],
  'apple-tree': [5, 'Pommier', 'Apple tree', 0x6a8a3e, true],
  'flax-patch': [6, 'Lin sauvage', 'Wild flax', 0x6f8fb0],
  'feral-crops': [7, 'Potager oublié', 'Forgotten garden', 0x7c8a42],
  cactus: [8, 'Figuier de Barbarie', 'Prickly pear', 0x5a8a5c, true],
  'wild-hive': [9, 'Essaim', 'Wild hive', 0xc0913c],
  'fishing-spot': [10, 'Remous', 'Ripples', 0x4f8a9a],
  'sand-bank': [11, 'Banc de sable', 'Sand bank', 0xb5a878],
  'salt-pan': [12, 'Croûte de sel', 'Salt crust', 0xd8dcd4],
  'limestone-face': [13, 'Banc de calcaire', 'Limestone outcrop', 0xb9b6a2, true],
  'pyrite-vein': [14, 'Veine de pyrite', 'Pyrite vein', 0xa8954a, true],
  'cellar-wall': [15, 'Mur salpêtré', 'Saltpetre crust', 0xb8b8a8],
  'fallen-pole': [16, 'Poteau téléphonique tombé', 'Fallen telephone pole', 0x6f5640],
  'kitchen-cupboard': [17, 'Buffet de cuisine', 'Kitchen cupboard', 0x9c7a52],
  'office-desk': [18, 'Bureau', 'Office desk', 0x85694c],
  'medicine-cabinet': [19, 'Armoire à pharmacie', 'Medicine cabinet', 0xc4cfca],
  'attic-trunk': [20, 'Malle', 'Trunk', 0x6b4a32],
  'uniform-locker': [21, 'Vestiaire verrouillé', 'Locked locker', 0x5f7580],
  'street-cabinet': [22, 'Armoire de rue', 'Street cabinet', 0x8a978c, true],
  'meter-cupboard': [23, 'Placard à compteurs', 'Meter cupboard', 0x7f8d90],
  'engine-block': [24, 'Bloc moteur', 'Engine block', 0x5c605e],
  'electric-car': [25, 'Voiture électrique morte', 'Dead electric car', 0x7d98a0, true],
  'server-rack': [26, 'Baie de serveurs', 'Server rack', 0x3f5058],
  'factory-machine': [27, 'Machine d’usine', 'Factory machine', 0x6a7a62, true],
  'heat-exchanger': [28, 'Échangeur de chaleur', 'Heat exchanger', 0x98a6a8, true],
  pylon: [29, 'Pylône haute tension', 'High voltage pylon', 0xa3b0b0, true],
  'solar-field': [30, 'Panneaux fêlés', 'Cracked solar panels', 0x3a567a, true],
  'boat-wreck': [31, 'Épave de bateau', 'Boat wreck', 0x8c7458, true],
  'wind-turbine': [32, 'Éolienne arrêtée', 'Stopped wind turbine', 0xc4cfcf, true],
  'transmitter-hall': [33, 'Armoire d’émetteur', 'Transmitter cabinet', 0x7a8a8e, true],
};
export const INDOORS: ReadonlySet<string> = new Set(['cellar-wall', 'kitchen-cupboard', 'office-desk', 'medicine-cabinet', 'attic-trunk', 'uniform-locker', 'meter-cupboard', 'server-rack']);
/** Drawn by lot A in some landscapes only, and needed in all of them: the first hour starts anywhere. Tiles between two of those added. */
export const EVERYWHERE: Readonly<Record<string, number>> = { 'fallen-branch': 20, bush: 12, 'car-wreck': 130 };

/** Filled by hand at any fresh water, with `inv.useAt` (lot G): what the vessel becomes. Sea water does not fill one. */
export const FILLS: Record<string, string> = { 'empty-flask': 'raw-water-flask' };

/** Ids 2500 and up, in the order of the list: append only. */
export const lootOf = (n: number, key: string, rolls: readonly [number, number], draws: Draw[]): LootDef => ({ id: n, key, rolls, entries: draws.map(([item, min, max, weight]) => ({ item, qty: [min, max] as const, weight })) });
