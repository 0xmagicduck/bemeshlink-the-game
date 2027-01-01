import type { Count, LotContent, StructureDef, VehicleDef } from '@bml/shared';
import { lotIds } from '../ids.ts';
import { GROUNDS, ORES } from './rocks.ts';

const id = lotIds('p-mines');
const counts = (of: Record<string, number>): Count[] => Object.entries(of).map(([item, qty]) => ({ item, qty }));
const structure = (n: number, key: string, fr: string, en: string, descFr: string, descEn: string, cost: Record<string, number>, rest: Omit<StructureDef, 'id' | 'key' | 'name' | 'desc' | 'cost' | 'category' | 'size'>): StructureDef => ({
  id: id(n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, category: 'mine', size: { w: 1, h: 1 }, cost: counts(cost), ...rest,
});
const CART: VehicleDef = {
  id: id(60), key: 'mine-cart', name: { fr: 'Wagonnet', en: 'Mine cart' }, desc: { fr: 'Poussez à deux : il part deux fois plus loin, et l’on se dispute deux fois moins.', en: 'Push it with two people: it goes twice as far, with half the arguing.' },
  speed: 5, terrain: {}, elsewhere: 1, seats: 0, slots: 24, rail: true, hp: 300, cost: counts({ 'iron-ingot': 6, plank: 6 }), color: 0x6c5a48,
};

export const content: LotContent = {
  grounds: GROUNDS,
  objects: [
    // Notches are cut on the way down: nobody digs his own grave.
    { id: id(1), key: 'shaft', name: { fr: 'Puits', en: 'Shaft' }, leads: 'down', color: 0x101c22 },
    { id: id(2), key: 'footholds', name: { fr: 'Encoches taillées', en: 'Cut footholds' }, leads: 'up', color: 0x8b9896 },
    { id: id(3), key: 'mine-mouth', name: { fr: 'Descenderie', en: 'Mine incline' }, leads: 'down', ramp: true, color: 0x6a5440 },
    { id: id(4), key: 'mine-exit', name: { fr: 'Descenderie vers le haut', en: 'Incline going up' }, leads: 'up', ramp: true, color: 0x8a7050 },
    { id: id(5), key: 'rotten-prop', name: { fr: 'Étai pourri', en: 'Rotten prop' }, color: 0x5a4838 },
    { id: id(6), key: 'glow-fungus', name: { fr: 'Armillaire luisant', en: 'Glowing honey fungus' }, light: 2.5, color: 0x9fd0b0 },
    { id: id(7), key: 'fallen-roof', name: { fr: 'Éboulis', en: 'Rubble' }, color: 0x7d8a88 },
    ...ORES.map((o, i) => ({ id: id(20 + i), key: o.seam, name: { fr: o.fr, en: o.en }, color: o.color })),
  ],
  items: [
    { id: id(101), key: 'bauxite', name: { fr: 'Bauxite', en: 'Bauxite ore' }, desc: { fr: 'De la terre rouge, lourde pour rien. Le four n’est pas de cet avis.', en: 'Red earth, heavy for no reason. The furnace disagrees.' }, tier: 3, stack: 50, value: 3, tags: ['ore'] },
    { id: id(102), key: 'spodumene', name: { fr: 'Spodumène', en: 'Spodumene ore' }, desc: { fr: 'Des lames vert pâle. Il y a une batterie là-dedans, bien cachée.', en: 'Pale green blades. There is a battery in there, well hidden.' }, tier: 4, stack: 50, value: 5, tags: ['ore', 'rare'] },
    { id: id(103), key: 'ilmenite', name: { fr: 'Ilménite', en: 'Ilmenite ore' }, desc: { fr: 'Noire, dense, un peu magnétique. Le titane y attend depuis le dévonien.', en: 'Black, dense, faintly magnetic. Titanium has been waiting in it since the Devonian.' }, tier: 5, stack: 50, value: 14, tags: ['ore', 'rare'] },
    { id: id(104), key: 'prospecting-hammer', name: { fr: 'Marteau de prospecteur', en: 'Prospecting hammer' }, desc: { fr: 'On frappe, on écoute. Le minerai sonne un peu plus clair que la roche.', en: 'You strike, you listen. Ore rings a little brighter than rock.' }, tier: 2, stack: 1, value: 9, tags: ['tool', 'instrument'], tool: { kind: 'hammer', speed: 1.5, durability: 200 } },
    { id: id(105), key: 'hand-auger', name: { fr: 'Tarière', en: 'Hand auger' }, desc: { fr: 'Un mètre de carotte dit ce que vingt mètres de galerie auraient dit.', en: 'One metre of core tells you what twenty metres of gallery would have.' }, tier: 2, stack: 1, value: 10, tags: ['tool', 'instrument'] },
    { id: id(106), key: 'ore-detector', name: { fr: 'Détecteur de filons', en: 'Vein detector' }, desc: { fr: 'Une bobine, un casque, beaucoup de silence. Puis une note qui monte.', en: 'A coil, a headset, a lot of silence. Then a note that climbs.' }, tier: 4, stack: 1, value: 50, tags: ['instrument', 'electronics'], battery: { capacityWh: 20 } },
    { id: id(107), key: 'safety-lamp', name: { fr: 'Lampe de sûreté', en: 'Safety lamp' }, desc: { fr: 'Sa flamme bleuit dans le grisou et baisse quand l’air manque. Regardez-la souvent.', en: 'Its flame turns blue in firedamp and sinks when the air runs out. Look at it often.' }, tier: 2, stack: 1, value: 6, tags: ['tool', 'instrument'], tool: { kind: 'torch', speed: 1, durability: 200 } },
    { id: id(108), key: 'mine-cart-kit', name: { fr: 'Wagonnet démonté', en: 'Mine cart in parts' }, desc: { fr: 'Quatre roues, une caisse, douze boulons dont deux de trop. À monter sur un rail.', en: 'Four wheels, a tub, twelve bolts of which two are spare. Assemble it on a rail.' }, tier: 2, stack: 5, value: 20, tags: ['vehicle'], places: 'mine-cart' },
  ],
  recipes: [
    { id: id(201), key: 'aluminium-from-bauxite', name: { fr: 'Aluminium de bauxite', en: 'Aluminium from bauxite' }, output: counts({ 'aluminium-ingot': 1 }), input: counts({ bauxite: 3, charcoal: 2 }), station: 'forge', seconds: 60, skill: { key: 'crafting', level: 6, xp: 60 }, known: true, tier: 3 },
    { id: id(202), key: 'lithium-from-spodumene', name: { fr: 'Élément de spodumène', en: 'Cell from spodumene' }, output: counts({ 'lithium-cell': 2 }), input: counts({ spodumene: 4, 'aluminium-ingot': 1, acid: 1 }), station: 'electronics-bench', seconds: 90, skill: { key: 'electronics', level: 10, xp: 140 }, known: true, tier: 4 },
    { id: id(203), key: 'titanium-from-ilmenite', name: { fr: 'Plaque d’ilménite', en: 'Plate from ilmenite' }, output: counts({ 'titanium-plate': 1 }), input: counts({ ilmenite: 4, charcoal: 3 }), station: 'machine-shop', seconds: 180, skill: { key: 'crafting', level: 14, xp: 300 }, known: true, tier: 5 },
    { id: id(204), key: 'prospecting-hammer', name: { fr: 'Marteau de prospecteur', en: 'Prospecting hammer' }, output: counts({ 'prospecting-hammer': 1 }), input: counts({ 'iron-ingot': 2, stick: 2 }), station: 'forge', seconds: 30, skill: { key: 'mining', level: 0, xp: 25 }, known: true, tier: 2 },
    { id: id(205), key: 'hand-auger', name: { fr: 'Tarière', en: 'Hand auger' }, output: counts({ 'hand-auger': 1 }), input: counts({ 'iron-ingot': 2, stick: 1, leather: 1 }), station: 'forge', seconds: 40, skill: { key: 'mining', level: 0, xp: 25 }, known: true, tier: 2 },
    { id: id(206), key: 'ore-detector', name: { fr: 'Détecteur de filons', en: 'Vein detector' }, output: counts({ 'ore-detector': 1 }), input: counts({ 'enamelled-wire': 8, microcontroller: 1, 'lithium-cell': 2, 'aluminium-ingot': 1, 'small-parts': 2 }), station: 'electronics-bench', seconds: 120, skill: { key: 'electronics', level: 10, xp: 140 }, known: true, tier: 4 },
    { id: id(207), key: 'safety-lamp', name: { fr: 'Lampe de sûreté', en: 'Safety lamp' }, output: counts({ 'safety-lamp': 1 }), input: counts({ 'copper-ingot': 1, glass: 1, cord: 1 }), station: 'workbench', seconds: 30, skill: { key: 'mining', level: 0, xp: 25 }, known: true, tier: 2 },
    { id: id(208), key: 'mine-cart-kit', name: { fr: 'Wagonnet démonté', en: 'Mine cart in parts' }, output: counts({ 'mine-cart-kit': 1 }), input: CART.cost, station: 'forge', seconds: 60, skill: { key: 'mining', level: 0, xp: 25 }, known: true, tier: 2 },
  ],
  structures: [
    structure(40, 'wooden-prop', 'Étai de bois', 'Wooden prop', 'Il craque avant de céder. C’est tout ce qu’on lui demande.', 'It creaks before it gives. That is all you ask of it.', { wood: 4 }, { tier: 1, solid: false, prop: { span: 3 }, hp: 120, color: 0x8a6a42 }),
    structure(41, 'steel-arch', 'Cintre d’acier', 'Steel arch', 'Une gare de métro tient sur les mêmes.', 'Underground stations stand on the same ones.', { 'steel-ingot': 3, screws: 4 }, { tier: 3, solid: false, prop: { span: 6 }, hp: 900, color: 0x74868a }),
    structure(42, 'mine-rail', 'Rail de mine', 'Mine rail', 'Une tonne y roule d’une seule main.', 'A ton rolls along it under one hand.', { 'iron-ingot': 1, wood: 1 }, { tier: 2, solid: false, rail: true, hp: 150, color: 0x8c8378 }),
    structure(43, 'rail-switch', 'Aiguillage', 'Rail switch', 'Un levier, un choix. Le wagonnet, lui, n’hésite pas.', 'One lever, one choice. The cart never hesitates.', { 'iron-ingot': 2, wood: 1, spring: 1 }, { tier: 2, solid: false, rail: true, hp: 150, color: 0xa09484 }),
    structure(44, 'ore-sorter', 'Trieur', 'Ore sorter', 'Il vide ce qui s’arrête et range par espèce dans les coffres voisins. Personne ne l’a jamais remercié.', 'It empties what stops and files it by kind in the chests beside it. Nobody has ever thanked it.', { 'iron-ingot': 4, plank: 4, 'small-parts': 1 }, { tier: 3, solid: false, rail: true, hp: 250, power: { drawW: 60 }, color: 0x7d8a72 }),
    structure(45, 'hand-hoist', 'Treuil à main', 'Hand hoist', 'Trente tours de manivelle pour un étage. Celui du bas ne doit pas lâcher la corde.', 'Thirty turns of the crank for one level. Whoever is below must not let go of the rope.', { wood: 8, rope: 2, 'iron-ingot': 1 }, { tier: 1, solid: false, lift: { depth: 1, seconds: 12, drawW: 0 }, hp: 160, color: 0x8a6e48 }),
    structure(46, 'mine-lift', 'Cage d’extraction', 'Pit cage', 'Cinq étages en quinze secondes. Gardez les coudes à l’intérieur.', 'Five levels in fifteen seconds. Keep your elbows inside.', { 'steel-ingot': 8, 'steel-cable': 4, 'electric-motor': 1, 'power-cable': 2 }, { tier: 3, solid: false, lift: { depth: 5, seconds: 3, drawW: 600 }, power: { drawW: 600 }, hp: 900, color: 0x66787c }),
    structure(47, 'mine-fan', 'Ventilateur de mine', 'Mine fan', 'On ne l’entend plus au bout d’une heure. On entend très bien quand il s’arrête.', 'After an hour you no longer hear it. You hear it stop, though.', { 'iron-ingot': 4, 'electric-motor': 1, 'power-cable': 1 }, { tier: 3, solid: false, vent: { radius: 24 }, power: { drawW: 150 }, hp: 300, color: 0x6f8f94 }),
    structure(48, 'mine-pump', 'Pompe d’exhaure', 'Mine pump', 'Elle boit sans soif, tant qu’on la nourrit.', 'It drinks without thirst, as long as you feed it.', { 'iron-ingot': 5, 'electric-motor': 1, leather: 2 }, { tier: 3, solid: false, pump: { litresPerMinute: 120 }, power: { drawW: 300 }, hp: 300, color: 0x4f7a82 }),
    structure(49, 'mine-drill', 'Foreuse', 'Mine drill', 'Elle creuse quand vous dormez, s’use quand vous l’oubliez, s’arrête quand la caisse est pleine.', 'It digs while you sleep, wears while you forget it, and stops when the bin is full.', { 'steel-ingot': 8, 'hand-auger': 1, 'electric-motor': 2, bearing: 2, 'power-cable': 2 }, { tier: 4, solid: true, slots: 12, drill: { secondsPerOre: 150, radius: 4, wearPerOre: 0.2 }, power: { drawW: 800 }, hp: 700, color: 0xa08a4a }),
  ],
  vehicles: [CART],
  loot: [
    { id: id(301), key: 'crate-mine', rolls: [2, 4], entries: [{ item: 'coal', qty: [2, 6], weight: 5 }, { item: 'wood', qty: [2, 4], weight: 3 }, { item: 'torch', qty: [1, 2], weight: 3 }, { item: 'rope', qty: [1, 1], weight: 1 }, { item: 'bauxite', qty: [1, 3], weight: 2 }, { item: 'spodumene', qty: [1, 2], weight: 1 }, { item: 'ilmenite', qty: [1, 1], weight: 0.6 }] },
    { id: id(302), key: 'the-hewer', rolls: [4, 6], entries: [{ item: 'ilmenite', qty: [4, 8], weight: 4 }, { item: 'spodumene', qty: [4, 8], weight: 4 }, { item: 'bearing', qty: [3, 6], weight: 3 }, { item: 'electric-motor', qty: [1, 2], weight: 3 }, { item: 'steel-cable', qty: [4, 8], weight: 2 }] },
  ],
  bosses: [
    {
      id: id(401), key: 'the-hewer', name: { fr: 'Le Haveur', en: 'The Shearer' }, desc: { fr: 'Une abatteuse de charbon que personne n’a pensé à éteindre. Elle suit la veine, et vous êtes devant. Faites-lui tomber le toit dessus.', en: 'A coal shearer nobody thought of switching off. It follows the seam, and you are in front of it. Bring the roof down on it.' },
      behavior: 'boss-shearer', faction: 'machine', level: 15, hp: 2600, speed: 4, sight: 18, radius: 1.5, resist: { pierce: 0.5, blade: 0.6, poison: 1, bleed: 1, suffocation: 1, crush: -0.5 }, color: 0x8a7440, loot: 'the-hewer', xp: 1500, arena: { radius: 8 }, respawnHours: 120,
      phases: [
        { below: 1, attacks: [{ key: 'shear', damage: 50, kind: 'blade', range: 3, windupMs: 1400, cooldownMs: 4500 }, { key: 'coal-dust', damage: 12, kind: 'suffocation', range: 8, windupMs: 1000, cooldownMs: 9000 }] },
        { below: 0.5, attacks: [{ key: 'seam-run', damage: 65, kind: 'crush', range: 14, windupMs: 1800, cooldownMs: 7000 }, { key: 'shear', damage: 50, kind: 'blade', range: 3, windupMs: 1000, cooldownMs: 3200 }], summons: [{ item: 'cave-bat', qty: 3 }] },
      ],
    },
  ],
  fragments: [
    {
      id: id(501), key: 'pit-log', chapter: 'register', name: { fr: 'Cahier du porion', en: 'The deputy’s log' }, desc: { fr: 'Un cahier à carreaux, taché d’huile, au fond d’une vieille mine.', en: 'A squared notebook, stained with oil, at the bottom of an old mine.' },
      place: { from: 'player', distance: [300, 6000], prefer: [{ poi: 'dungeon' }, { level: [-3, -1] }], radius: 6 },
      text: 'mines.fragment.pitLog',
    },
  ],
};
