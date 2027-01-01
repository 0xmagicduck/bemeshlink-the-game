import { LOTS, type Lot } from '@bml/shared/lots';

/** Each lot owns 4096 ids, from 4096 * (its rank + 1): two lots adding content in parallel cannot collide. */
export const LOT_IDS = 4096;
export const firstId = (lot: Lot): number => (LOTS.indexOf(lot) + 1) * LOT_IDS;
/** `const id = lotIds('h-combat'); id(1)` */
export const lotIds = (lot: Lot) => (n: number): number => firstId(lot) + n;
