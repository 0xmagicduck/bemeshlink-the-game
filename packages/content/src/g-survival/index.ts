import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('g-survival');

/** The crates of the map, and the first thing that carries more than a back: wood, cord, no metal. */
export const content: LotContent = {
  structures: [{ id: id(1), key: 'crate', name: { fr: 'Caisse', en: 'Crate' }, category: 'storage', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 100, slots: 16, color: 0x8a6a3c }],
  vehicles: [{ id: id(2), key: 'handcart', name: { fr: 'Charrette', en: 'Cart' }, speed: 3, terrain: {}, elsewhere: 1, seats: 1, hands: true, slots: 16, hp: 80, cost: [{ item: 'plank', qty: 10 }, { item: 'stick', qty: 6 }, { item: 'cord', qty: 4 }], color: 0x7a5a38 }],
};
