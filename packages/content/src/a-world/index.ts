import type { LotContent, ObjectDef, Tier } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('a-world');
type Gather = NonNullable<ObjectDef['gather']>;
/** Gathered objects give the loot table of their own key, written by lot E. */
const plant = (key: string, rest: Omit<Gather, 'loot'>): Pick<ObjectDef, 'gather'> => ({ gather: { loot: key, ...rest } });
/** Outcrop or vein: it does not grow back where it stood, the director opens another one elsewhere. */
const ore = (n: number, key: string, fr: string, en: string, tier: Tier, color: number): ObjectDef => ({ id: id(n), key, name: { fr, en }, solid: true, color, gather: { tool: 'pickaxe', tier, seconds: 3 + tier, hits: 4, loot: key, skill: 'mining' } });

/** Ground ids are bytes (`BYTE_RANGES`), 0 is never generated on the ground. `step: 'road'` is what vehicles look for. */
export const content: LotContent = {
  grounds: [
    { id: 0, key: 'void', name: { fr: 'Inconnu', en: 'Unknown' }, solid: true, opaque: true, color: 0x08212a },
    { id: 1, key: 'grass', name: { fr: 'Herbe', en: 'Grass' }, step: 'grass', color: 0x1f5a4c },
    { id: 2, key: 'meadow', name: { fr: 'Prairie', en: 'Meadow' }, step: 'grass', color: 0x2a6852 },
    { id: 3, key: 'dirt', name: { fr: 'Terre', en: 'Dirt' }, step: 'dirt', color: 0x4a5244 },
    { id: 4, key: 'sand', name: { fr: 'Sable', en: 'Sand' }, step: 'sand', speed: 0.85, color: 0x8a8a68 },
    { id: 5, key: 'rock', name: { fr: 'Roche', en: 'Rock' }, step: 'stone', color: 0x4a636a },
    { id: 6, key: 'water', name: { fr: 'Eau', en: 'Water' }, solid: true, water: 'fresh', unbuildable: true, color: 0x0b4463 },
    { id: 7, key: 'shallows', name: { fr: 'Gué', en: 'Shallows' }, step: 'water', speed: 0.5, water: 'fresh', unbuildable: true, color: 0x17607c },
    { id: 8, key: 'bedrock', name: { fr: 'Roche massive', en: 'Solid rock' }, solid: true, opaque: true, unbuildable: true, rock: { tier: 1, seconds: 8, span: 3, leaves: 'gallery' }, color: 0x0c2228 },
    { id: 9, key: 'gallery', name: { fr: 'Sol de galerie', en: 'Gallery floor' }, step: 'stone', color: 0x2a4046 },
    { id: 10, key: 'floorboards', name: { fr: 'Plancher', en: 'Floorboards' }, step: 'wood', cover: true, unbuildable: true, color: 0x5a4a3a },
    { id: 11, key: 'sea', name: { fr: 'Mer', en: 'Sea' }, solid: true, water: 'salt', unbuildable: true, color: 0x06324f },
    { id: 12, key: 'surf', name: { fr: 'Bord de mer', en: 'Surf' }, step: 'water', speed: 0.5, water: 'salt', unbuildable: true, color: 0x1b6f83 },
    { id: 13, key: 'litter', name: { fr: 'Sol de forêt', en: 'Forest floor' }, step: 'grass', color: 0x1a4038 },
    { id: 14, key: 'furrows', name: { fr: 'Labour', en: 'Ploughed field' }, step: 'dirt', speed: 0.9, color: 0x5c5540 },
    { id: 15, key: 'stubble', name: { fr: 'Chaume', en: 'Stubble' }, step: 'dirt', color: 0x77704a },
    { id: 16, key: 'heath', name: { fr: 'Lande', en: 'Heath' }, step: 'grass', speed: 0.95, color: 0x4b5557 },
    { id: 17, key: 'mud', name: { fr: 'Vase', en: 'Mud' }, step: 'mud', speed: 0.7, color: 0x33443a },
    { id: 18, key: 'scree', name: { fr: 'Éboulis', en: 'Scree' }, step: 'stone', speed: 0.8, color: 0x5f757a },
    { id: 19, key: 'snow', name: { fr: 'Neige', en: 'Snow' }, step: 'snow', speed: 0.75, color: 0xa9c3c6 },
    { id: 20, key: 'ice', name: { fr: 'Glace', en: 'Ice' }, step: 'snow', color: 0x7fa9b6 },
    { id: 21, key: 'dune', name: { fr: 'Dune', en: 'Dune' }, step: 'sand', speed: 0.75, color: 0x9c9468 },
    { id: 22, key: 'asphalt', name: { fr: 'Route', en: 'Road' }, step: 'road', color: 0x5b6a70 },
    { id: 23, key: 'pavement', name: { fr: 'Trottoir', en: 'Pavement' }, step: 'stone', color: 0x7a8682 },
    { id: 24, key: 'track', name: { fr: 'Chemin', en: 'Track' }, step: 'road', speed: 0.95, color: 0x7b7156 },
    { id: 25, key: 'rails', name: { fr: 'Voie ferrée', en: 'Railway' }, step: 'stone', unbuildable: true, color: 0x8c8378 },
    { id: 26, key: 'ballast', name: { fr: 'Ballast', en: 'Ballast' }, step: 'stone', speed: 0.9, color: 0x55595a },
    { id: 27, key: 'deck', name: { fr: 'Tablier de pont', en: 'Bridge deck' }, step: 'road', unbuildable: true, color: 0x848d86 },
    { id: 28, key: 'concrete', name: { fr: 'Dalle de béton', en: 'Concrete slab' }, step: 'stone', color: 0x66746f },
    { id: 29, key: 'gravel', name: { fr: 'Gravier', en: 'Gravel' }, step: 'stone', color: 0x505c56 },
    { id: 30, key: 'rubble-floor', name: { fr: 'Gravats', en: 'Rubble' }, step: 'stone', speed: 0.85, color: 0x5e5d52 },
    { id: 31, key: 'bunker-floor', name: { fr: 'Sol d’abri', en: 'Shelter floor' }, step: 'stone', color: 0x3c4f52 },
  ],
  objects: [
    { id: id(1), key: 'tree', name: { fr: 'Arbre', en: 'Tree' }, solid: true, opaque: true, color: 0x0f3a2c, ...plant('tree', { tool: 'axe', seconds: 4, hits: 4, skill: 'woodcutting', leaves: 'stump', regrowMinutes: 10_080 }) },
    { id: id(2), key: 'boulder', name: { fr: 'Rocher', en: 'Boulder' }, solid: true, color: 0x5c6f75, ...plant('boulder', { tool: 'pickaxe', seconds: 4, hits: 4, skill: 'mining', regrowMinutes: 20_160 }) },
    { id: id(3), key: 'bush', name: { fr: 'Buisson', en: 'Bush' }, color: 0x2f6b4a, ...plant('bush', { seconds: 2, hits: 2, skill: 'foraging', regrowMinutes: 2880 }) },
    { id: id(4), key: 'stair-down', name: { fr: 'Rampe qui descend', en: 'Ramp down' }, leads: 'down', ramp: true, color: 0x0a1a20 },
    { id: id(5), key: 'stair-up', name: { fr: 'Rampe qui monte', en: 'Ramp up' }, leads: 'up', ramp: true, color: 0x8fa39a },
    { id: id(6), key: 'house-wall', name: { fr: 'Mur', en: 'Wall' }, solid: true, opaque: true, encloses: true, color: 0x6b6a5c },
    { id: id(7), key: 'window', name: { fr: 'Fenêtre', en: 'Window' }, solid: true, encloses: true, color: 0x7fa6a8 },
    { id: id(8), key: 'door-closed', name: { fr: 'Porte fermée', en: 'Closed door' }, solid: true, opaque: true, encloses: true, toggles: 'door-open', color: 0x8a5a34 },
    { id: id(9), key: 'door-open', name: { fr: 'Porte ouverte', en: 'Open door' }, encloses: true, toggles: 'door-closed', color: 0x4a3322 },
    { id: id(10), key: 'steps-down', name: { fr: 'Escalier qui descend', en: 'Stairs down' }, leads: 'down', color: 0x0a1a20 },
    { id: id(11), key: 'steps-up', name: { fr: 'Escalier qui monte', en: 'Stairs up' }, leads: 'up', color: 0x8fa39a },

    { id: id(20), key: 'pine', name: { fr: 'Pin', en: 'Pine' }, solid: true, opaque: true, color: 0x12403a, ...plant('pine', { tool: 'axe', seconds: 4, hits: 4, skill: 'woodcutting', leaves: 'stump', regrowMinutes: 10_080 }) },
    { id: id(21), key: 'birch', name: { fr: 'Bouleau', en: 'Birch' }, solid: true, opaque: true, color: 0x3a6a48, ...plant('birch', { tool: 'axe', seconds: 3, hits: 3, skill: 'woodcutting', leaves: 'stump', regrowMinutes: 7200 }) },
    { id: id(22), key: 'dead-tree', name: { fr: 'Arbre mort', en: 'Dead tree' }, solid: true, color: 0x6c6355, ...plant('dead-tree', { tool: 'axe', seconds: 3, hits: 2, skill: 'woodcutting' }) },
    { id: id(23), key: 'stump', name: { fr: 'Souche', en: 'Stump' }, color: 0x6b4f38 },
    { id: id(24), key: 'fallen-branch', name: { fr: 'Branche tombée', en: 'Fallen branch' }, color: 0x7a5a40, ...plant('fallen-branch', { seconds: 1, hits: 1, skill: 'foraging', regrowMinutes: 1440 }) },
    { id: id(25), key: 'hedge', name: { fr: 'Haie', en: 'Hedge' }, solid: true, color: 0x265a3c, ...plant('hedge', { tool: 'axe', seconds: 2, hits: 2, skill: 'woodcutting', regrowMinutes: 4320 }) },
    { id: id(26), key: 'berry-bush', name: { fr: 'Mûrier', en: 'Bramble' }, color: 0x4a4a78, ...plant('berry-bush', { seconds: 2, hits: 2, skill: 'foraging', regrowMinutes: 2880 }) },
    { id: id(27), key: 'mushroom', name: { fr: 'Champignons', en: 'Mushrooms' }, color: 0xb08a62, ...plant('mushroom', { seconds: 1, hits: 1, skill: 'foraging', regrowMinutes: 1440 }) },
    { id: id(28), key: 'herbs', name: { fr: 'Herbes médicinales', en: 'Healing herbs' }, color: 0x7ba06a, ...plant('herbs', { seconds: 1, hits: 1, skill: 'foraging', regrowMinutes: 2880 }) },
    { id: id(29), key: 'nettle', name: { fr: 'Orties', en: 'Nettles' }, color: 0x3f7a50, ...plant('nettle', { seconds: 1, hits: 2, skill: 'foraging', regrowMinutes: 1440 }) },
    { id: id(30), key: 'wild-wheat', name: { fr: 'Blé redevenu sauvage', en: 'Wheat gone wild' }, color: 0xb59b58, ...plant('wild-wheat', { tool: 'sickle', seconds: 1, hits: 1, skill: 'farming', regrowMinutes: 4320 }) },
    { id: id(31), key: 'heather', name: { fr: 'Bruyère', en: 'Heather' }, color: 0x7d5f86, ...plant('heather', { seconds: 1, hits: 1, skill: 'foraging', regrowMinutes: 2880 }) },
    { id: id(32), key: 'reeds', name: { fr: 'Roseaux', en: 'Reeds' }, color: 0x7f8f56, ...plant('reeds', { tool: 'sickle', seconds: 1, hits: 2, skill: 'foraging', regrowMinutes: 2880 }) },
    { id: id(33), key: 'driftwood', name: { fr: 'Bois flotté', en: 'Driftwood' }, color: 0x9a8d78, ...plant('driftwood', { seconds: 1, hits: 2, skill: 'foraging', regrowMinutes: 1440 }) },
    { id: id(34), key: 'shells', name: { fr: 'Coquillages', en: 'Shells' }, color: 0xcbbfa6, ...plant('shells', { seconds: 1, hits: 1, skill: 'foraging', regrowMinutes: 1440 }) },
    { id: id(35), key: 'dry-scrub', name: { fr: 'Broussailles sèches', en: 'Dry scrub' }, color: 0x8a7a4c, ...plant('dry-scrub', { seconds: 1, hits: 2, skill: 'foraging', regrowMinutes: 4320 }) },

    { id: id(50), key: 'rubble', name: { fr: 'Tas de gravats', en: 'Heap of rubble' }, solid: true, color: 0x7a7466, ...plant('rubble', { tool: 'pickaxe', seconds: 3, hits: 3, skill: 'mining' }) },
    { id: id(51), key: 'scrap-heap', name: { fr: 'Ferraille', en: 'Scrap heap' }, solid: true, color: 0x80604c, ...plant('scrap-heap', { seconds: 4, hits: 3, skill: 'foraging' }) },
    { id: id(52), key: 'car-wreck', name: { fr: 'Épave de voiture', en: 'Car wreck' }, solid: true, color: 0x8a5a48, ...plant('car-wreck', { tool: 'wrench', seconds: 5, hits: 5, skill: 'electronics' }) },
    { id: id(53), key: 'lamp-post', name: { fr: 'Réverbère éteint', en: 'Dead street lamp' }, solid: true, color: 0x8fa0a0, ...plant('lamp-post', { tool: 'wrench', seconds: 5, hits: 2, skill: 'electronics' }) },
    { id: id(54), key: 'barrel', name: { fr: 'Fût', en: 'Barrel' }, solid: true, color: 0x6a7f86, ...plant('barrel', { seconds: 2, hits: 1, skill: 'foraging' }) },
    { id: id(55), key: 'old-mast', name: { fr: 'Vieux pylône', en: 'Old mast' }, solid: true, color: 0xa8b4b0 },

    // Nothing to see: what blocks the way on both sides of a car, which is drawn three tiles wide. See `isWide`.
    { id: id(56), key: 'car-end', name: { fr: 'Épave de voiture', en: 'Car wreck' }, solid: true, color: 0x8a5a48 },

    ore(70, 'ore-clay', 'Argile', 'Clay', 1, 0x9a7460),
    ore(71, 'ore-flint', 'Silex', 'Flint', 1, 0x8f9a96),
    ore(72, 'ore-coal', 'Charbon', 'Coal', 1, 0x2c3338),
    ore(73, 'ore-copper', 'Cuivre', 'Copper', 1, 0xb0764a),
    ore(74, 'ore-galena', 'Galène', 'Galena', 1, 0x9fb0c0),
    ore(75, 'ore-iron', 'Fer', 'Iron', 2, 0x9a6252),
    ore(76, 'ore-tin', 'Étain', 'Tin', 2, 0xa9b0a8),
    ore(77, 'ore-quartz', 'Quartz', 'Quartz', 2, 0xcfdcdc),
    ore(78, 'ore-silver', 'Argent', 'Silver', 3, 0xd6dfe2),
    { id: id(79), key: 'stalagmite', name: { fr: 'Stalagmite', en: 'Stalagmite' }, solid: true, color: 0x6a7c7c },
  ],
  structures: [
    { id: id(100), key: 'forgotten-crate', name: { fr: 'Caisse oubliée', en: 'Forgotten crate' }, category: 'storage', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 60, slots: 8, color: 0x8a6a3c },
  ],
  items: [
    { id: id(200), key: 'printed-atlas', name: { fr: 'Atlas imprimé', en: 'Printed atlas' }, desc: { fr: 'Les pays d’avant le Silence. Il ne dit pas où sont les gens.', en: 'The countries from before the Silence. It does not say where people are.' }, stack: 1, value: 12, readouts: ['sheets'] },
  ],
  // What a crate holds, by the place where it was left. Lot E balances it.
  loot: [
    { id: id(300), key: 'crate-house', rolls: [1, 3], entries: [{ item: 'biscuit', qty: [1, 3], weight: 4 }, { item: 'wood', qty: [1, 4], weight: 3 }, { item: 'stone', qty: [1, 3], weight: 1 }, { item: 'water-flask', qty: [1, 1], weight: 1 }, { item: 'printed-atlas', qty: [1, 1], weight: 1 }, { qty: [1, 1], weight: 2 }] },
    { id: id(301), key: 'crate-cave', rolls: [1, 3], entries: [{ item: 'stone', qty: [2, 6], weight: 4 }, { item: 'wood', qty: [1, 4], weight: 3 }, { item: 'biscuit', qty: [1, 2], weight: 2 }, { qty: [1, 1], weight: 1 }] },
    { id: id(302), key: 'crate-shelter', rolls: [2, 4], entries: [{ item: 'biscuit', qty: [2, 6], weight: 3 }, { item: 'charged-cell', qty: [1, 3], weight: 3 }, { item: 'watch', qty: [1, 1], weight: 1 }, { item: 'thermometer', qty: [1, 1], weight: 1 }, { item: 'printed-atlas', qty: [1, 1], weight: 1 }] },
  ],
  biomes: [
    { id: 1, key: 'plain', name: { fr: 'Plaine', en: 'Plain' }, celsius: 0, ground: { meadow: 3, grass: 2 }, objects: { tree: 1, bush: 4, herbs: 1, nettle: 1 }, radioLoss: 0, color: 0x2a6852 },
    { id: 2, key: 'forest', name: { fr: 'Forêt', en: 'Forest' }, celsius: -1, ground: { litter: 3, grass: 1 }, objects: { tree: 20, birch: 4, pine: 3, 'fallen-branch': 3, mushroom: 1, 'berry-bush': 1 }, radioLoss: 6, color: 0x1a4038 },
    { id: 3, key: 'upland', name: { fr: 'Hauteurs', en: 'Upland' }, celsius: -4, ground: { rock: 2, scree: 1, heath: 2 }, objects: { boulder: 3, pine: 2, heather: 1 }, radioLoss: 0, color: 0x4a636a },
    { id: 4, key: 'farmland', name: { fr: 'Campagne', en: 'Farmland' }, celsius: 0, ground: { furrows: 2, stubble: 1, meadow: 1 }, objects: { 'wild-wheat': 4, hedge: 2, nettle: 1 }, radioLoss: 0, color: 0x5c5540 },
    { id: 5, key: 'heath', name: { fr: 'Lande', en: 'Heath' }, celsius: -1, ground: { heath: 3, dirt: 1 }, objects: { heather: 6, bush: 2, birch: 1 }, radioLoss: 1, color: 0x4b5557 },
    { id: 6, key: 'wetland', name: { fr: 'Marais', en: 'Wetland' }, celsius: -1, ground: { mud: 2, shallows: 1, grass: 1 }, objects: { reeds: 8, 'dead-tree': 1 }, radioLoss: 1, color: 0x33443a },
    { id: 7, key: 'coast', name: { fr: 'Côte', en: 'Coast' }, celsius: 1, ground: { sand: 1 }, objects: { driftwood: 2, shells: 2 }, radioLoss: 0, color: 0x8a8a68 },
    { id: 8, key: 'town', name: { fr: 'Ville en ruine', en: 'Ruined town' }, celsius: 1, ground: { grass: 2, 'rubble-floor': 1, pavement: 1 }, objects: { rubble: 2, tree: 1, nettle: 2, bush: 2 }, radioLoss: 10, color: 0x7a8682 },
    { id: 9, key: 'industrial', name: { fr: 'Friche industrielle', en: 'Industrial waste' }, celsius: 1, ground: { gravel: 2, concrete: 2, dirt: 1 }, objects: { 'scrap-heap': 2, barrel: 1, nettle: 1 }, radioLoss: 8, color: 0x66746f },
    { id: 10, key: 'desert', name: { fr: 'Désert', en: 'Desert' }, celsius: 12, ground: { dune: 2, sand: 1, rock: 1 }, objects: { 'dry-scrub': 2, boulder: 1 }, radioLoss: 0, color: 0x9c9468 },
    { id: 11, key: 'snowfield', name: { fr: 'Neiges', en: 'Snowfield' }, celsius: -14, ground: { snow: 4, ice: 1 }, objects: { boulder: 1 }, radioLoss: 0, color: 0xa9c3c6 },
    { id: 12, key: 'underground', name: { fr: 'Sous-sol', en: 'Underground' }, celsius: 0, ground: { bedrock: 1 }, objects: { stalagmite: 1 }, color: 0x0c2228 },
  ],
};
