import type { BiomeKey, LootDef, SkillKey, Tier, ToolKind } from '@bml/shared';

/** What can come out at each roll: item, least, most, weight. */
export type Draw = readonly [item: string, min: number, max: number, weight: number];
/**
 * What is gathered, with the loot table of each. Lot A draws the commonest objects; those of `PLACED` are defined and placed
 * here. `every` is the distance walked between two of them in a landscape of the list, in tiles: the simulation counts on it
 * and `apps/server/src/modules/e-content` scatters them by it.
 */
export type Source = { key: string; biomes: readonly BiomeKey[]; tool?: ToolKind; tier?: Tier; seconds: number; hits: number; skill: SkillKey; every: number; regrowMinutes?: number; rolls: readonly [number, number]; draws: Draw[] };

const TEMPERATE: BiomeKey[] = ['plain', 'forest', 'upland', 'farmland', 'heath', 'wetland', 'coast', 'town', 'industrial'];
const SURFACE: BiomeKey[] = [...TEMPERATE, 'desert', 'snowfield'];
/** Game minutes, as `regrowMinutes`. */
const DAY = 1440;
const source = (key: string, biomes: readonly BiomeKey[], tool: readonly [ToolKind, Tier] | undefined, seconds: number, hits: number, skill: SkillKey, every: number, regrowMinutes: number | undefined, draws: Draw[], rolls: readonly [number, number] = [1, 1]): Source => ({
  key, biomes, ...(tool && { tool: tool[0], tier: tool[1] }), seconds, hits, skill, every, ...(regrowMinutes && { regrowMinutes }), rolls, draws,
});

export const SOURCES: Source[] = [
  // By hand, from the first minute, everywhere
  source('fallen-branch', SURFACE, undefined, 3, 3, 'foraging', 20, 2 * DAY, [['wood', 1, 2, 5], ['stick', 1, 3, 5]]),
  source('pebbles', SURFACE, undefined, 2, 3, 'foraging', 20, 2 * DAY, [['stone', 1, 2, 6], ['flint', 1, 2, 4]]),
  source('bush', SURFACE, undefined, 2, 2, 'foraging', 12, 3 * DAY, [['berries', 2, 4, 4], ['stick', 1, 2, 2], ['plant-fibre', 1, 2, 4], ['resin', 1, 1, 1]]),
  source('tall-grass', TEMPERATE, undefined, 1.5, 2, 'foraging', 8, DAY, [['plant-fibre', 1, 2, 6], ['hay', 1, 2, 3], ['flax-seed', 1, 1, 1]]),
  // Plants
  source('tree', [...TEMPERATE, 'snowfield'], ['axe', 1], 3, 6, 'woodcutting', 8, 10 * DAY, [['wood', 1, 2, 8], ['stick', 1, 2, 3], ['resin', 1, 1, 2]]),
  source('willow', ['wetland', 'coast', 'plain'], ['knife', 1], 3, 4, 'foraging', 60, 4 * DAY, [['willow-bark', 1, 2, 6], ['stick', 1, 2, 2]]),
  source('hazel', ['forest', 'farmland', 'heath'], undefined, 2, 3, 'foraging', 50, 5 * DAY, [['hazelnut', 2, 4, 5], ['stick', 1, 2, 3]]),
  source('apple-tree', ['farmland', 'town', 'plain'], undefined, 2, 4, 'foraging', 80, 5 * DAY, [['apple', 1, 3, 6], ['stick', 1, 1, 1]]),
  source('herbs', ['plain', 'forest', 'upland', 'heath', 'wetland', 'snowfield'], undefined, 2, 2, 'foraging', 35, 3 * DAY, [['healing-herbs', 1, 2, 5], ['dye-plants', 1, 2, 3], ['nettle', 1, 2, 2]]),
  source('nettle', ['town', 'farmland', 'forest', 'industrial'], undefined, 2, 2, 'foraging', 25, 2 * DAY, [['nettle', 1, 3, 5], ['plant-fibre', 1, 3, 4]]),
  source('mushroom', ['forest', 'heath', 'underground'], undefined, 1.5, 2, 'foraging', 35, 2 * DAY, [['mushroom', 1, 3, 1]]),
  source('reeds', ['wetland', 'coast'], ['sickle', 1], 2, 3, 'foraging', 10, 3 * DAY, [['reed', 2, 4, 1]]),
  source('flax-patch', ['farmland', 'plain'], ['sickle', 1], 2, 3, 'farming', 60, 4 * DAY, [['flax-stem', 1, 3, 6], ['flax-seed', 1, 2, 3]]),
  source('feral-crops', ['farmland', 'plain'], undefined, 3, 3, 'farming', 50, 4 * DAY, [['wheat', 1, 3, 4], ['potato', 1, 2, 3], ['leek', 1, 1, 2], ['broad-bean', 1, 3, 2], ['chicory-root', 1, 2, 2]]),
  source('cactus', ['desert'], ['knife', 1], 2, 3, 'foraging', 25, 6 * DAY, [['plant-fibre', 1, 3, 5], ['berries', 1, 3, 3], ['healing-herbs', 1, 1, 2]]),
  source('wild-hive', ['forest', 'heath', 'farmland'], ['torch', 1], 4, 3, 'foraging', 150, 6 * DAY, [['honey', 1, 2, 1], ['beeswax', 1, 2, 1]]),
  source('driftwood', ['coast'], undefined, 2, 3, 'foraging', 20, DAY, [['seaweed', 2, 4, 6], ['wood', 1, 1, 2], ['plastic-scrap', 1, 1, 2]]),
  source('fishing-spot', ['wetland', 'coast', 'plain', 'snowfield'], ['rod', 1], 9, 4, 'foraging', 60, DAY, [['raw-fish', 1, 1, 8], ['rag', 1, 1, 1], ['seaweed', 1, 1, 1]]),
  source('pine', ['forest', 'upland', 'snowfield'], ['axe', 1], 4, 4, 'woodcutting', 12, 7 * DAY, [['wood', 1, 2, 8], ['resin', 1, 2, 4], ['stick', 1, 2, 2]]),
  source('birch', ['forest', 'heath', 'town'], ['axe', 1], 3, 3, 'woodcutting', 30, 5 * DAY, [['wood', 1, 2, 7], ['stick', 1, 3, 4]]),
  source('dead-tree', ['forest', 'wetland', 'upland'], ['axe', 1], 3, 2, 'woodcutting', 60, undefined, [['wood', 1, 2, 5], ['stick', 2, 3, 5]]),
  source('hedge', ['farmland'], ['axe', 1], 2, 2, 'woodcutting', 30, 3 * DAY, [['stick', 2, 3, 6], ['hazelnut', 1, 2, 2], ['berries', 1, 2, 2]]),
  source('berry-bush', ['forest', 'town'], undefined, 2, 2, 'foraging', 40, 2 * DAY, [['berries', 2, 4, 6], ['plant-fibre', 1, 2, 2]]),
  source('wild-wheat', ['farmland'], ['sickle', 1], 1, 1, 'farming', 10, 3 * DAY, [['wheat', 1, 2, 5], ['hay', 1, 2, 5]]),
  source('heather', ['heath', 'upland'], undefined, 1, 1, 'foraging', 12, 2 * DAY, [['plant-fibre', 1, 2, 6], ['dye-plants', 1, 1, 3], ['healing-herbs', 1, 1, 1]]),
  // Lime, like the rock
  source('shells', ['coast'], undefined, 1, 1, 'foraging', 25, DAY, [['limestone', 1, 1, 5], ['quartz-sand', 1, 1, 3], ['salt', 1, 1, 2]]),
  source('dry-scrub', ['desert', 'coast'], undefined, 1, 2, 'foraging', 20, 3 * DAY, [['stick', 1, 2, 6], ['plant-fibre', 1, 2, 4]]),
  // Ground and rock
  source('boulder', SURFACE, ['pickaxe', 1], 3, 5, 'mining', 25, undefined, [['stone', 2, 3, 8], ['flint', 1, 2, 2]]),
  source('ore-clay', ['plain', 'farmland', 'wetland', 'coast', 'town'], ['shovel', 1], 3, 5, 'mining', 50, 5 * DAY, [['clay', 2, 3, 1]]),
  source('sand-bank', ['coast', 'desert', 'heath', 'wetland'], ['shovel', 1], 3, 5, 'mining', 40, 5 * DAY, [['quartz-sand', 2, 4, 1]]),
  source('salt-pan', ['coast', 'desert', 'underground'], ['shovel', 1], 3, 4, 'mining', 60, 4 * DAY, [['salt', 1, 3, 1]]),
  source('limestone-face', ['upland', 'plain', 'coast', 'farmland', 'underground'], ['pickaxe', 1], 3, 6, 'mining', 60, undefined, [['limestone', 1, 3, 1]]),
  source('ore-copper', ['plain', 'forest', 'upland', 'industrial', 'desert', 'underground'], ['pickaxe', 1], 5, 6, 'mining', 100, undefined, [['copper-ore', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-tin', ['upland', 'heath', 'underground'], ['pickaxe', 1], 5, 5, 'mining', 120, undefined, [['tin-ore', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-iron', ['forest', 'upland', 'heath', 'wetland', 'industrial', 'snowfield', 'underground'], ['pickaxe', 1], 5, 7, 'mining', 90, undefined, [['iron-ore', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-galena', ['plain', 'forest', 'upland', 'farmland', 'heath', 'coast', 'town', 'desert', 'snowfield', 'underground'], ['pickaxe', 1], 5, 5, 'mining', 200, undefined, [['galena', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-flint', ['plain', 'forest', 'farmland', 'heath', 'coast', 'town'], ['pickaxe', 1], 4, 4, 'mining', 100, undefined, [['flint', 2, 3, 7], ['stone', 1, 2, 3]]),
  source('ore-silver', ['upland', 'desert', 'snowfield', 'underground'], ['pickaxe', 3], 6, 4, 'mining', 250, undefined, [['silver', 1, 2, 5], ['galena', 1, 3, 5]]),
  source('pyrite-vein', ['upland', 'forest', 'coast', 'industrial', 'underground'], ['pickaxe', 1], 5, 5, 'mining', 110, undefined, [['pyrite', 1, 2, 7], ['stone', 1, 2, 2]]),
  source('ore-coal', ['forest', 'wetland', 'industrial', 'underground'], ['pickaxe', 1], 4, 7, 'mining', 90, undefined, [['coal', 1, 3, 7], ['pyrite', 1, 2, 2]]),
  source('ore-quartz', ['upland', 'coast', 'desert', 'snowfield', 'underground'], ['pickaxe', 2], 6, 5, 'mining', 140, undefined, [['quartz', 1, 2, 6], ['quartz-sand', 1, 2, 3]]),
  source('cellar-wall', ['town', 'farmland', 'underground'], ['knife', 1], 4, 4, 'mining', 90, 6 * DAY, [['saltpetre', 1, 2, 1]]),
  // Along the roads, everywhere: the first receiver is made of this
  source('fallen-pole', SURFACE, undefined, 4, 5, 'foraging', 150, undefined, [['old-cable', 1, 2, 6], ['handset', 1, 1, 3], ['wood', 1, 2, 2], ['scrap-iron', 1, 2, 3]]),
  source('car-wreck', SURFACE, undefined, 4, 6, 'foraging', 130, undefined, [['scrap-iron', 1, 2, 6], ['old-tyre', 1, 1, 3], ['old-cable', 1, 1, 3], ['rag', 1, 2, 3], ['broken-glass', 1, 3, 2], ['razor-blade', 1, 1, 1.5], ['pencil', 1, 1, 1.5], ['paper', 1, 3, 1.5], ['spring', 1, 1, 1], ['lens', 1, 1, 0.7], ['dead-car-battery', 1, 1, 0.7]]),
  source('rubble', ['town', 'industrial', 'farmland', 'plain', 'coast'], undefined, 4, 5, 'foraging', 30, undefined, [['scrap-iron', 1, 2, 5], ['broken-glass', 1, 3, 4], ['rag', 1, 2, 3], ['plastic-scrap', 1, 2, 4], ['paper', 1, 2, 2], ['spring', 1, 1, 1], ['razor-blade', 1, 1, 0.6], ['pencil', 1, 1, 0.6], ['old-cable', 1, 1, 1]]),
  source('scrap-heap', ['town', 'industrial', 'farmland'], undefined, 4, 3, 'foraging', 90, undefined, [['scrap-iron', 1, 3, 6], ['old-cable', 1, 2, 3], ['handset', 1, 1, 1.5], ['spring', 1, 1, 1], ['razor-blade', 1, 1, 1], ['pencil', 1, 1, 1], ['broken-glass', 1, 2, 2], ['plastic-scrap', 1, 2, 2]]),
  source('lamp-post', ['town'], ['wrench', 1], 5, 2, 'electronics', 60, undefined, [['old-cable', 1, 3, 6], ['broken-glass', 1, 2, 2], ['aluminium-scrap', 1, 1, 1]]),
  source('barrel', ['industrial', 'town'], undefined, 2, 1, 'foraging', 90, undefined, [['stale-petrol', 1, 1, 3], ['plastic-scrap', 1, 3, 4], ['scrap-iron', 1, 2, 3]]),
  // Houses and workshops
  source('kitchen-cupboard', ['town', 'farmland'], undefined, 3, 3, 'foraging', 90, undefined, [['tin-of-food', 1, 2, 5], ['salt', 1, 2, 4], ['rag', 1, 2, 2], ['plastic-scrap', 1, 2, 2]]),
  source('office-desk', ['town', 'industrial'], undefined, 3, 3, 'foraging', 90, undefined, [['paper', 2, 5, 5], ['pencil', 1, 2, 3], ['dead-phone', 1, 1, 3], ['handset', 1, 1, 2], ['plan-lithium', 1, 1, 0.15]]),
  source('medicine-cabinet', ['town'], undefined, 3, 2, 'foraging', 200, undefined, [['old-antibiotic', 1, 2, 4], ['bandage', 1, 2, 4], ['razor-blade', 1, 2, 3]]),
  source('attic-trunk', ['town', 'farmland'], undefined, 4, 3, 'foraging', 220, undefined, [['vacuum-tube', 1, 2, 4], ['handset', 1, 1, 2], ['lens', 1, 1, 2], ['thread', 1, 3, 2], ['plan-coil-gun', 1, 1, 0.1]]),
  source('uniform-locker', ['town', 'industrial'], ['hammer', 2], 4, 3, 'foraging', 250, undefined, [['aramid-cloth', 1, 2, 5], ['leather', 1, 1, 2], ['bandage', 1, 2, 2]]),
  source('street-cabinet', ['town', 'industrial'], ['hammer', 1], 4, 4, 'electronics', 110, undefined, [['dead-board', 1, 2, 5], ['old-cable', 1, 3, 4], ['ferrite-core', 1, 2, 2], ['aluminium-scrap', 1, 1, 1]]),
  source('meter-cupboard', ['town'], ['wrench', 2], 5, 3, 'electronics', 150, undefined, [['lora-chip', 1, 1, 2.5], ['microcontroller', 1, 1, 3], ['dead-board', 1, 1, 3], ['old-cable', 1, 2, 3]]),
  source('engine-block', ['town', 'industrial', 'farmland'], ['wrench', 2], 5, 4, 'crafting', 150, undefined, [['bearing', 1, 2, 4], ['alternator', 1, 1, 2], ['stale-petrol', 1, 2, 3], ['scrap-iron', 1, 3, 4]]),
  source('electric-car', ['town', 'industrial'], ['wrench', 2], 5, 5, 'electronics', 220, undefined, [['lithium-cell', 1, 3, 5], ['magnet', 1, 1, 1], ['microcontroller', 1, 1, 1], ['aluminium-scrap', 1, 2, 3]]),
  source('server-rack', ['industrial'], ['wrench', 2], 5, 5, 'electronics', 220, undefined, [['hard-drive', 1, 1, 2], ['dead-board', 1, 2, 5], ['microcontroller', 1, 1, 2], ['lithium-cell', 1, 2, 2], ['ferrite-core', 1, 2, 2], ['plan-room', 1, 1, 0.2]]),
  source('factory-machine', ['industrial'], ['wrench', 2], 5, 5, 'crafting', 120, undefined, [['bearing', 1, 3, 4], ['scrap-iron', 2, 4, 4], ['magnet', 1, 1, 1], ['ferrite-core', 1, 1, 1]]),
  source('heat-exchanger', ['industrial'], ['wrench', 3], 6, 4, 'crafting', 260, undefined, [['titanium-scrap', 1, 2, 3], ['aluminium-scrap', 1, 3, 4], ['bearing', 1, 1, 2]]),
  // Alone in a landscape: each of these is a reason to leave
  source('pylon', ['plain', 'farmland', 'forest', 'upland'], ['wrench', 2], 5, 6, 'crafting', 200, undefined, [['aluminium-scrap', 1, 3, 6], ['scrap-iron', 1, 3, 4]]),
  source('solar-field', ['farmland', 'plain', 'desert'], ['wrench', 2], 4, 5, 'electronics', 260, undefined, [['cracked-solar-cell', 1, 2, 6], ['aluminium-scrap', 1, 1, 2], ['old-cable', 1, 2, 3]]),
  source('boat-wreck', ['coast', 'wetland'], ['axe', 2], 4, 6, 'crafting', 200, undefined, [['glass-fibre', 1, 2, 6], ['rope', 1, 2, 2], ['scrap-iron', 1, 1, 2], ['oilcloth', 1, 1, 1]]),
  source('wind-turbine', ['coast', 'upland', 'snowfield'], ['wrench', 3], 6, 8, 'crafting', 350, undefined, [['glass-fibre', 2, 3, 5], ['magnet', 1, 2, 3], ['bearing', 1, 2, 2], ['copper-wire', 2, 5, 2]]),
  source('transmitter-hall', ['upland', 'heath'], ['wrench', 2], 6, 5, 'radio', 400, undefined, [['power-transistor', 1, 1, 2], ['vacuum-tube', 1, 1, 2], ['ferrite-core', 1, 2, 3], ['copper-wire', 2, 5, 3], ['plan-repeater', 1, 1, 0.8]]),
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
/** Drawn by lot A in some landscapes only, and needed in all of them: the first hour starts anywhere. */
export const EVERYWHERE: readonly string[] = ['fallen-branch', 'bush', 'car-wreck'];

/** Filled by hand at any fresh water, with `inv.useAt` (lot G): what the vessel becomes. Sea water does not fill one. */
export const FILLS: Record<string, string> = { 'empty-flask': 'raw-water-flask' };

/** Ids 2500 and up, in the order of the list: append only. */
export const lootOf = (n: number, key: string, rolls: readonly [number, number], draws: Draw[]): LootDef => ({ id: n, key, rolls, entries: draws.map(([item, min, max, weight]) => ({ item, qty: [min, max] as const, weight })) });
