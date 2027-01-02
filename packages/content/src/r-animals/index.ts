import type { Count, ItemDef, LotContent, RecipeDef, StructureDef, ToolKind } from '@bml/shared';
import { lotIds } from '../ids.ts';
import { animals, loot } from './species.ts';

export { HERD, STRAYS } from './species.ts';

const id = lotIds('r-animals');
const counts = (of: Record<string, number>): Count[] => Object.entries(of).map(([item, qty]) => ({ item, qty }));

const items: ItemDef[] = (
  [
    [100, 'egg', 'Œuf', 'Egg', 'Encore tiède. Quelqu’un proteste derrière vous.', 'Still warm. Somebody objects behind you.', { value: 1, tags: ['food'], consume: { seconds: 1, hunger: 6 } }],
    [101, 'milk', 'Lait', 'Milk', 'Il ne fera pas la semaine. Il ne fera pas la journée.', 'It will not last the week. It will not last the day.', { value: 1, stack: 20, tags: ['food', 'drink'], consume: { seconds: 2, hunger: 8, thirst: 14 } }],
    [102, 'manure', 'Fumier', 'Manure', 'La seule chose que l’hiver ne fait pas monter de prix.', 'The one thing winter does not make dearer.', { value: 0.5, fuelWh: 30, tags: ['fuel'] }],
    [103, 'tomme', 'Tomme', 'Farmhouse cheese', 'La croûte se mange. On en débat encore.', 'The rind is edible. The debate continues.', { value: 5.5, stack: 20, tags: ['food'], consume: { seconds: 3, hunger: 30, fatigue: 2 } }],
    [104, 'waffle', 'Gaufre', 'Waffle', 'Le fer a traversé deux guerres et une fin du monde.', 'The iron has been through two wars and one end of the world.', { value: 2, stack: 20, tags: ['food'], consume: { seconds: 3, hunger: 28, warmth: 6, fatigue: 4 } }],
    [110, 'saddle', 'Selle', 'Saddle', 'À la taille du cheval. Le vôtre s’y fera.', 'Made to fit the horse. You will adapt.', { stack: 1, tags: ['tack'] }],
    [111, 'harness', 'Harnais', 'Harness', 'Le poids passe dans les épaules, pas dans le cou.', 'The weight goes to the shoulders, not the neck.', { stack: 1, tags: ['tack'] }],
    [112, 'pack-bags', 'Sacoches', 'Saddlebags', 'Une de chaque côté, sinon tout le monde marche en rond.', 'One on each side, or everyone walks in circles.', { stack: 1, tags: ['tack'] }],
  ] as [number, string, string, string, string, string, Partial<ItemDef>][]
).map(([n, key, fr, en, descFr, descEn, rest]) => ({ id: id(n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, tier: 1, stack: 50, value: 9, ...rest }));

type Craft = { in: Record<string, number>; out?: number; s: number; at?: string; tool?: ToolKind; skill: 'crafting' | 'cooking' | 'husbandry' };
const recipes: RecipeDef[] = (
  [
    [200, 'saddle', 'Selle de cuir', 'Leather saddle', 'saddle', { in: { leather: 2, wood: 1, thread: 3 }, s: 40, at: 'sewing-table', skill: 'crafting' }],
    // Nothing has to die for a saddle.
    [201, 'felt-saddle', 'Selle de feutre', 'Felt saddle', 'saddle', { in: { 'raw-wool': 4, wood: 2, cord: 1 }, s: 60, skill: 'crafting' }],
    [202, 'harness', 'Harnais', 'Harness', 'harness', { in: { rope: 2, 'raw-wool': 2, plank: 1 }, s: 40, skill: 'crafting' }],
    [203, 'pack-bags', 'Sacoches', 'Saddlebags', 'pack-bags', { in: { reed: 10, rope: 2 }, s: 40, skill: 'crafting' }],
    [204, 'tomme', 'Mouler une tomme', 'Press a cheese', 'tomme', { in: { milk: 5, salt: 1 }, s: 60, skill: 'cooking' }],
    [205, 'waffle', 'Cuire des gaufres', 'Bake waffles', 'waffle', { in: { flour: 2, egg: 2, milk: 2 }, out: 3, s: 20, at: 'campfire', skill: 'cooking' }],
    [206, 'amadou', 'Battre l’amadou', 'Beat amadou', 'raw-hide', { in: { mushroom: 8 }, s: 180, tool: 'hammer', skill: 'crafting' }],
    [207, 'hazel-fat', 'Presser les noisettes', 'Press hazelnuts', 'tallow', { in: { hazelnut: 2 }, s: 15, skill: 'cooking' }],
    [208, 'nettle-sinew', 'Retordre l’ortie', 'Twist nettle yarn', 'sinew', { in: { nettle: 2 }, s: 20, skill: 'crafting' }],
    [209, 'nitre-bed', 'Lessiver le fumier', 'Leach manure', 'saltpetre', { in: { manure: 6 }, s: 90, tool: 'bucket', skill: 'husbandry' }],
  ] as [number, string, string, string, string, Craft][]
).map(([n, key, fr, en, item, { in: input, out = 1, s, at, tool, skill }]) => ({
  id: id(n), key, name: { fr, en }, tier: 1, output: [{ item, qty: out }], input: counts(input), seconds: s, ...(at && { station: at }), ...(tool && { tool }), skill: { key: skill, level: 0, xp: 12 }, known: true,
}));

const structures: StructureDef[] = (
  [
    [300, 'hay-rack', 'Mangeoire', 'Hay rack', 'Remplie le soir, vide le matin. On a des preuves.', 'Full at night, empty by morning. There is evidence.', { w: 2, h: 1 }, { plank: 6, stick: 4 }, { slots: 6, animals: { trough: 'food', radius: 16 }, color: 0x8a6a42 }],
    [301, 'water-trough', 'Abreuvoir', 'Water trough', 'Une baignoire, pour qui se souvient des baignoires.', 'A bathtub, to those who remember bathtubs.', { w: 2, h: 1 }, { plank: 6, clay: 4 }, { animals: { trough: 'water', radius: 16 }, color: 0x4f6f78 }],
    [302, 'field-shelter', 'Abri de pré', 'Field shelter', 'Trois murs et un toit. Le quatrième mur est une vue.', 'Three walls and a roof. The fourth wall is a view.', { w: 3, h: 2 }, { wood: 10, plank: 12, reed: 12 }, { animals: { shelter: 8, radius: 14 }, hp: 200, color: 0x7a6242 }],
    [303, 'straw-skep', 'Ruche de paille', 'Straw skep', 'Frappez avant. Elles aiment qu’on frappe.', 'Knock first. They like people who knock.', { w: 1, h: 1 }, { hay: 12, cord: 2 }, { animals: { shelter: 1, radius: 6 }, hp: 30, color: 0xb8934e }],
    [304, 'kennel', 'Niche', 'Kennel', 'Le nom est peint au-dessus de la porte. Il manque une lettre.', 'The name is painted above the door. One letter is missing.', { w: 1, h: 1 }, { plank: 8, nails: 4 }, { animals: { shelter: 2, radius: 8 }, color: 0x8a5a3c }],
    [305, 'pigeon-loft', 'Pigeonnier', 'Pigeon loft', 'La seule adresse que personne ne peut brouiller.', 'The only address nobody can jam.', { w: 2, h: 2 }, { wood: 12, plank: 16, nails: 10 }, { animals: { loft: 8, shelter: 8, radius: 10 }, hp: 200, color: 0x9a8a72 }],
  ] as [number, string, string, string, string, string, StructureDef['size'], Record<string, number>, Partial<StructureDef>][]
).map(([n, key, fr, en, descFr, descEn, size, cost, rest]) => ({ id: id(n), key, name: { fr, en }, desc: { fr: descFr, en: descEn }, category: 'animal', tier: 1, size, solid: true, hp: 100, cost: counts(cost), color: 0x8a6a42, ...rest }));

export const content: LotContent = { items, recipes, structures, animals, loot };
