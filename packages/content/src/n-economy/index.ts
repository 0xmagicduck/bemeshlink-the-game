import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('n-economy');

/** Money is this item, and nothing else: no balance exists anywhere. Lot N sets its charge, its recipe and its sinks. */
export const content: LotContent = {
  items: [{ id: id(1), key: 'charged-cell', name: { fr: 'Pile chargée', en: 'Charged cell' }, desc: { fr: 'L’énergie des autres, dans la main. Elle paie, elle alimente.', en: 'Someone’s energy, in your hand. It pays, it powers.' }, stack: 100, tags: ['money'] }],
};
