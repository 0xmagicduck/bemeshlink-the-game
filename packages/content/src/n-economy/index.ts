import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('n-economy');

/**
 * Money is this item, and nothing else: no balance exists anywhere. An empty case costs ten minutes of metal and salt, its
 * charge costs 25 Wh for ten, and one case in ten dies of it. What a merchant asks for an empty one is more than a charged one
 * is worth, so that no way around a merchant makes money (`tools/n-economy/simulate.ts` looks for one).
 */
export const content: LotContent = {
  items: [
    { id: id(1), key: 'charged-cell', name: { fr: 'Pile chargée', en: 'Charged cell' }, desc: { fr: 'L’énergie des autres, dans la main. Elle paie, elle alimente.', en: 'Someone’s energy, in your hand. It pays, it powers.' }, stack: 100, value: 1, tags: ['money'] },
    { id: id(2), key: 'empty-cell', name: { fr: 'Pile vide', en: 'Empty cell' }, desc: { fr: 'Un étui, un charbon, du sel. Il ne lui manque que du courant.', en: 'A case, a rod, some salt. All it lacks is current.' }, tier: 2, stack: 100, value: 0.9, tags: ['electronics', 'salvage'] },
  ],
  recipes: [
    { id: id(1001), key: 'empty-cell', name: { fr: 'Étuis de piles', en: 'Cell cases' }, tier: 2, output: [{ item: 'empty-cell', qty: 10 }], input: [{ item: 'scrap-iron', qty: 1 }, { item: 'copper-wire', qty: 2 }, { item: 'salt', qty: 3 }, { item: 'charcoal', qty: 1 }, { item: 'paper', qty: 1 }], station: 'workbench', seconds: 90, skill: { key: 'electronics', level: 3, xp: 25 }, known: true },
    { id: id(1002), key: 'charged-cell', name: { fr: 'Charge de dix piles', en: 'Charging ten cells' }, tier: 2, output: [{ item: 'charged-cell', qty: 9 }], input: [{ item: 'empty-cell', qty: 10 }], station: 'cell-charger', seconds: 600, skill: { key: 'electronics', level: 3, xp: 25 }, known: true },
  ],
  structures: [
    { id: id(2001), key: 'market-stall', name: { fr: 'Étal', en: 'Market stall' }, desc: { fr: 'Deux tréteaux, une toile, des prix à la craie. Il vend pendant que vous dormez.', en: 'Two trestles, an awning, prices in chalk. It sells while you sleep.' }, category: 'stall', tier: 1, size: { w: 2, h: 1 }, solid: true, hp: 120, cost: [{ item: 'plank', qty: 8 }, { item: 'cord', qty: 4 }, { item: 'linen-cloth', qty: 2 }], slots: 16, stall: { offers: 8, takings: 8 }, decayDays: 30, color: 0xb37f53 },
    { id: id(2002), key: 'trading-post', name: { fr: 'Comptoir', en: 'Trading post' }, desc: { fr: 'Une balance juste, un toit, un registre. On vient de loin pour y signer.', en: 'A fair scale, a roof, a ledger. People come a long way to sign here.' }, category: 'stall', tier: 3, size: { w: 2, h: 2 }, solid: true, hp: 700, cost: [{ item: 'plank', qty: 16 }, { item: 'brick', qty: 12 }, { item: 'steel-ingot', qty: 2 }, { item: 'glass', qty: 4 }, { item: 'nails', qty: 20 }], slots: 32, stall: { offers: 16, takings: 16 }, light: 3, decayDays: 120, color: 0x43907f },
    { id: id(2003), key: 'cell-charger', name: { fr: 'Chargeur de piles', en: 'Cell charger' }, desc: { fr: 'Dix logements, dix voyants. C’est ici que l’on bat monnaie.', en: 'Ten slots, ten lamps. This is where money is struck.' }, category: 'workshop', tier: 2, size: { w: 1, h: 1 }, solid: true, hp: 250, cost: [{ item: 'plank', qty: 4 }, { item: 'copper-wire', qty: 12 }, { item: 'iron-ingot', qty: 2 }, { item: 'glass', qty: 1 }, { item: 'galena', qty: 2 }], workshop: { queue: 4, speed: 1, drawW: 150 }, light: 1, color: 0x5f7a80 },
  ],
};
