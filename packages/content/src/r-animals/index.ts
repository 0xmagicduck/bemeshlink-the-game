import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('r-animals');

/** Provisional: enough to test riding. */
export const content: LotContent = {
  animals: [
    {
      id: id(1), key: 'horse', name: { fr: 'Cheval', en: 'Horse' }, hp: 200, speed: 3, grownDays: 30, lifeDays: 400, eats: ['fodder'], foodPerDay: 4, waterPerDay: 6,
      taming: { trust: 5, everyMinutes: 120 }, coats: 4, color: 0x8a6a4a,
      carrier: { speed: 11, terrain: { road: 1 }, elsewhere: 0.85, seats: 2, slots: 8, tows: true, trust: 60, stamina: 100 },
    },
  ],
};
