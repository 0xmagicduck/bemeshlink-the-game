import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('e-content');

/** Provisional: a starting kit. Lot E replaces it. */
export const content: LotContent = {
  items: [
    { id: id(1), key: 'wood', name: { fr: 'Bois', en: 'Wood' }, stack: 50 },
    { id: id(2), key: 'stone', name: { fr: 'Pierre', en: 'Stone' }, stack: 50 },
    { id: id(3), key: 'water-flask', name: { fr: 'Gourde', en: 'Water flask' }, stack: 1 },
    { id: id(4), key: 'biscuit', name: { fr: 'Biscuit', en: 'Biscuit' }, stack: 20 },
    { id: id(5), key: 'watch', name: { fr: 'Montre', en: 'Watch' }, desc: { fr: 'Elle donne l’heure.', en: 'It tells the time.' }, stack: 1, readouts: ['clock'] },
    { id: id(6), key: 'thermometer', name: { fr: 'Thermomètre', en: 'Thermometer' }, desc: { fr: 'Il donne la température de l’air.', en: 'It gives the temperature of the air.' }, stack: 1, readouts: ['temperature'] },
  ],
};
