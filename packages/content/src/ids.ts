import { LOTS, type Lot } from '@bml/shared/lots';

/** Each lot owns 3072 ids, from 3072 * its rank, so that up to 21 lots fit in 16 bits: two lots adding content in parallel cannot collide. 0 means nothing. */
export const LOT_IDS = 3072;
export const firstId = (lot: Lot): number => LOTS.indexOf(lot) * LOT_IDS;
/**
 * Grounds and biomes are bytes, stored per tile and per chunk: first and last of each lot that adds some. 240 to 255 are free.
 * Biomes all belong to lot A.
 */
export const BYTE_RANGES: Partial<Record<Lot, readonly [number, number]>> = { 'a-world': [0, 127], 'p-mines': [128, 175], 'q-homes': [176, 239] };
/** `const id = lotIds('h-combat'); id(1)` */
export const lotIds = (lot: Lot) => (n: number): number => {
  if (!Number.isInteger(n) || n < 1 || n >= LOT_IDS) throw new Error(`${lot}: content ids go from 1 to ${LOT_IDS - 1}`);
  return firstId(lot) + n;
};
