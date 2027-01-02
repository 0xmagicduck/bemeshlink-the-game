import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('i-clans');

export const content: LotContent = {
  structures: [
    {
      id: id(1),
      key: 'clan-treasury',
      name: { fr: 'Trésorerie', en: 'Treasury' },
      desc: { fr: 'Un coffre, une lampe, un registre. On compte mieux quand tout le monde regarde.', en: 'A chest, a lamp, a ledger. Counting goes better when everyone is watching.' },
      category: 'treasury',
      tier: 2,
      size: { w: 2, h: 1 },
      solid: true,
      cost: [{ item: 'plank', qty: 16 }, { item: 'iron-ingot', qty: 4 }, { item: 'nails', qty: 12 }, { item: 'candle', qty: 2 }],
      hp: 900,
      light: 4,
      color: 0x87593c,
    },
  ],
};
