import type { Sprites } from '../f-art/book.ts';
import type { Pic } from '../f-art/draw.ts';
import { piece } from '../f-art/scenery.ts';

/** The ledger of the clan, open, with its two columns and a ribbon. */
const book = (g: Pic, x: number, y: number): void => void g.over((g) => g.p([[x, y + 2], [x + 8, y], [x + 16, y + 2], [x + 16, y + 9], [x + 8, y + 7.5], [x, y + 9]], 'bone', 4)).f(x + 7.5, y + 1, 1, 7, 'bone', 2).f(x + 2, y + 3, 4, 1, 'bone', 2).f(x + 2, y + 5, 3, 1, 'bone', 2).f(x + 10, y + 3, 4, 1, 'bone', 2).f(x + 10, y + 5, 3, 1, 'bone', 2).l(x + 9, y + 1, x + 10, y + 11, 1.4, 'rust', 4);
const candle = (g: Pic, x: number, y: number): void => void g.over((g) => g.b(x - 1, y + 7, 6, 2, 'steel', 3)).over((g) => g.b(x, y, 4, 8, 'bone', 5)).over((g) => g.e(x + 2, y - 3, 1.8, 3.2, 'lamp', 4, 5), false);
const lock = (g: Pic, x: number, y: number): void => void g.over((g) => g.b(x, y, 9, 10, 'lamp', 3)).f(x + 4, y + 3, 1.5, 2, 'coal', 0).f(x + 4, y + 5, 1, 3, 'coal', 0);

export const SPRITES: Sprites = {
  'structures.clan-treasury': piece(64, 52, (g) => {
    // The guidon behind it: whose it is, before one reads the name.
    g.over((g) => g.b(52, 2, 2.5, 30, 'wood', 4)).over((g) => g.p([[52, 4], [33, 5], [37, 10], [33, 15], [52, 15]], 'straw', 4)).f(38, 12, 14, 2, 'straw', 2);
    g.over((g) => g.p([[3, 31], [7, 20], [57, 20], [61, 31]], 'wood', 4)).l(6, 25, 58, 25, 1, 'wood', 3);
    g.over((g) => g.b(3, 31, 58, 17, 'wood', 3)).f(4, 36, 56, 1, 'wood', 2).f(4, 42, 56, 1, 'wood', 2);
    for (const x of [9, 50]) g.p([[x + 1, 20], [x + 5, 20], [x + 5, 31], [x, 31]], 'coal', 3).b(x, 31, 5, 17, 'coal', 3).f(x + 2, 34, 1, 1, 'steel', 5).f(x + 2, 44, 1, 1, 'steel', 5);
    lock(g, 27.5, 28);
    book(g, 15, 15);
    candle(g, 39, 15);
  }),
  'structures.clan-treasury.r': piece(36, 76, (g) => {
    g.over((g) => g.b(27, 1, 2.5, 26, 'wood', 4)).over((g) => g.p([[27, 3], [9, 4], [13, 9], [9, 14], [27, 14]], 'straw', 4)).f(14, 11, 13, 2, 'straw', 2);
    g.over((g) => g.p([[4, 19], [32, 19], [32, 60], [4, 60]], 'wood', 4)).l(13, 20, 13, 59, 1, 'wood', 3).l(23, 20, 23, 59, 1, 'wood', 3);
    g.over((g) => g.b(4, 60, 28, 12, 'wood', 3)).f(5, 66, 26, 1, 'wood', 2);
    for (const y of [24, 52]) g.b(4, y, 28, 4, 'coal', 3).f(7, y + 1.5, 1, 1, 'steel', 5).f(28, y + 1.5, 1, 1, 'steel', 5);
    lock(g, 13.5, 57);
    book(g, 7, 38);
    candle(g, 24, 31);
  }),
};
