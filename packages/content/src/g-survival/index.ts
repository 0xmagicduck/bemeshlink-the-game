import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('g-survival');

/** Provisional: one container and one cart, so that the core has something to open and to tow. */
export const content: LotContent = {
  structures: [{ id: id(1), key: 'crate', name: { fr: 'Caisse', en: 'Crate' }, category: 'storage', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 100, slots: 16, color: 0x8a6a3c }],
  vehicles: [{ id: id(2), key: 'handcart', name: { fr: 'Charrette', en: 'Cart' }, speed: 2, terrain: {}, elsewhere: 1, seats: 0, slots: 16, hp: 80, cost: [], color: 0x7a5a38 }],
};
