import type { LotContent } from '@bml/shared';
import { lotIds } from '../ids.ts';

const id = lotIds('g-survival');

/** Provisional: one container, so that the core inventory path has something to open. */
export const content: LotContent = {
  structures: [{ id: id(1), key: 'crate', name: { fr: 'Caisse', en: 'Crate' }, category: 'storage', size: { w: 1, h: 1 }, solid: true, cost: [], hp: 100, slots: 16, color: 0x8a6a3c }],
};
