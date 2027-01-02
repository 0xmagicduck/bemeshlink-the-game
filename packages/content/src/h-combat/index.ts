import type { ItemDef, LotContent, RecipeDef } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('h-combat');

/** What is thrown. `range`: how far. Blast, fuse and what it does to walls: `THROWN` in `rules/h-combat`. */
const items: ItemDef[] = [
  {
    id: id(1), key: 'fire-bottle', name: { fr: 'Bouteille incendiaire', en: 'Fire bottle' }, tier: 2, stack: 10, value: 9, tags: ['weapon', 'explosive'],
    desc: { fr: 'Une mèche, un bon bras, et rien de sec derrière vous.', en: 'A wick, a good arm, and nothing dry behind you.' },
    weapon: { damage: 16, kind: 'fire', cooldownMs: 1500, range: 10, durability: 1 },
  },
  {
    id: id(2), key: 'nail-bomb', name: { fr: 'Boîte à clous', en: 'Nail tin' }, tier: 3, stack: 10, value: 14, tags: ['weapon', 'explosive'],
    desc: { fr: 'Comptez jusqu’à un. Certains comptaient jusqu’à trois.', en: 'Count to one. Some people counted to three.' },
    weapon: { damage: 60, kind: 'explosion', cooldownMs: 1800, range: 11, durability: 1 },
  },
  {
    id: id(3), key: 'demolition-charge', name: { fr: 'Charge de carrier', en: 'Quarry charge' }, tier: 4, stack: 5, value: 60, tags: ['weapon', 'explosive'],
    desc: { fr: 'Huit secondes pour changer d’avis, ou de trottoir.', en: 'Eight seconds to change your mind, or your pavement.' },
    weapon: { damage: 130, kind: 'explosion', cooldownMs: 2500, range: 3, durability: 1 },
  },
];
const made = (n: number, key: string, tier: RecipeDef['tier'], qty: number, seconds: number, level: number, station: string | undefined, input: Record<string, number>): RecipeDef => ({
  id: id(100 + n), key, name: items[n - 1]!.name, output: [{ item: key, qty }], input: Object.entries(input).map(([item, n]) => ({ item, qty: n })), seconds, ...(tier && { tier }), ...(station && { station }),
  // Nobody teaches them: the bench and the powder are the lesson.
  known: true, skill: { key: 'ranged', level, xp: 25 * (tier ?? 1) },
});

export const content: LotContent = {
  items,
  recipes: [
    made(1, 'fire-bottle', 2, 2, 12, 2, undefined, { 'stale-petrol': 1, rag: 1, glass: 1 }),
    made(2, 'nail-bomb', 3, 2, 25, 5, 'loading-bench', { gunpowder: 3, nails: 12, 'scrap-iron': 1, cord: 1 }),
    made(3, 'demolition-charge', 4, 1, 60, 9, 'loading-bench', { gunpowder: 12, 'steel-tube': 2, 'old-cable': 1, resin: 2 }),
  ],
};
