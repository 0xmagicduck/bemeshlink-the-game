import type { Sprites } from '../f-art/book.ts';
import { type Pic, dice } from '../f-art/draw.ts';
import { mast, piece } from '../f-art/scenery.ts';

/** A hut of planks under a sheet iron roof, its mast behind, and the board where the town used to read its news. */
const station = (g: Pic, on: boolean): void => {
  const roll = dice(41);
  const light = on ? 'lamp' : 'woad';
  // The mast stands behind, held by two stays; silent, its aerial hangs.
  g.l(78, 30, 94, 132, 1, 'steel', 2).l(78, 30, 52, 74, 1, 'steel', 2);
  mast(g, 78, 14, 134, 17, 'steel', 3);
  g.over((g) => g.l(78, 16, 78, 2, 2, 'steel', 5));
  if (on) g.over((g) => g.l(68, 8, 88, 8, 2, 'steel', 4).l(70, 4, 70, 12, 1.6, 'steel', 4).l(86, 4, 86, 12, 1.6, 'steel', 4));
  else g.over((g) => g.at(78, 18, 64, 1, (g) => g.l(0, 0, 20, 0, 2, 'steel', 3).l(5, -4, 5, 4, 1.6, 'steel', 3).l(17, -4, 17, 4, 1.6, 'steel', 3)));
  g.d(on ? 'radio' : 'coal', 2, [77, 0], [78, 0], [77, 1], [78, 1]);
  // Walls of planks, darker by the ground.
  g.over((g) => g.b(4, 84, 66, 50, 'wood', 3));
  for (let y = 90; y < 133; y += 7) {
    g.f(5, y, 64, 1, 'wood', 1);
    for (let n = 0; n < 4; n++) g.f(6 + roll(52), y - 4 + roll(3), 5 + roll(7), 1, 'wood', roll(2) ? 2 : 4);
  }
  g.f(5, 128, 64, 5, 'wood', 2);
  // Roof: iron sheets, one of them patched, rust running down.
  g.over((g) => g.p([[0, 88], [8, 62], [66, 62], [74, 88]], 'steel', 3));
  for (let i = 0; i < 9; i++) g.l(11 + i * 6.4, 64, 4 + i * 8.2, 87, 1, 'steel', i % 2 ? 2 : 4);
  g.p([[20, 66], [32, 66], [30, 80], [17, 80]], 'rust', 3, 0).p([[50, 74], [60, 74], [63, 87], [53, 87]], 'rust', 2, 0).f(1, 87, 72, 1, 'steel', 1);
  g.over((g) => g.b(54, 52, 6, 13, 'rust', 3).b(52, 50, 10, 3, 'coal', 3));
  // Door, its step, a bulb over it.
  g.over((g) => g.b(44, 98, 17, 36, 'verdi', 2)).f(46, 101, 13, 1, 'verdi', 4).f(46, 116, 13, 1, 'verdi', 1).d('lamp', 4, [57, 118]);
  g.over((g) => g.b(41, 132, 23, 4, 'stone', 4));
  g.over((g) => g.b(50, 92, 5, 3, on ? 'lamp' : 'coal', on ? 5 : 2));
  // The window: a lamp and a set behind it, or the night and a broken pane.
  g.over((g) => g.b(25, 97, 15, 15, 'wood', 4)).f(27, 99, 11, 11, light, on ? 4 : 0);
  if (on) g.f(27, 105, 11, 5, 'wood', 1).f(29, 102, 6, 4, 'coal', 1).f(30, 103, 3, 1, 'lamp', 5).f(32, 99, 1, 3, 'lamp', 2);
  else g.p([[27, 99], [33, 99], [30, 105], [27, 106]], 'woad', 2, 0).l(33, 99, 29, 109, 1, 'woad', 4);
  g.f(32, 99, 1, 11, 'wood', on ? 2 : 3);
  // The board: sheets, pinned anew or yellow and torn.
  g.over((g) => g.b(7, 98, 15, 19, 'wood', 2)).f(7, 97, 15, 2, 'wood', 5);
  const paper = on ? 5 : 3;
  g.f(9, 101, 5, 6, 'bone', paper).f(15, 102, 5, 5, 'bone', paper - 1).f(9, 109, 4, 5, 'bone', paper - 1);
  if (on) g.f(14, 109, 6, 6, 'bone', paper).f(15, 110, 4, 1, 'coal', 2).f(15, 112, 3, 1, 'coal', 2).f(10, 105, 3, 1, 'coal', 2);
  else g.p([[14, 109], [19, 109], [15, 114]], 'bone', 2, 0);
  g.f(10, 103, 3, 1, 'coal', 2).f(16, 104, 3, 1, 'coal', 2);
  // The cable from the mast, a crate, weeds where nobody walks.
  g.c([[70, 92], [74, 96], [77, 104]], 1.4, 'coal', on ? 3 : 2);
  g.over((g) => g.b(64, 122, 12, 13, 'bone', 2)).f(66, 125, 8, 2, 'bone', 4).f(66, 129, 8, 1, 'bone', 1).d(on ? 'leaf' : 'coal', on ? 5 : 1, [72, 132]);
  if (!on) for (const [x, h] of [[5, 8], [9, 5], [23, 7], [38, 5], [66, 6], [80, 9], [86, 6]] as const) g.l(x, 136, x - 2, 136 - h, 1, 'leaf', 3).l(x + 1, 136, x + 3, 137 - h, 1, 'leaf', 4);
};

export const SPRITES: Sprites = {
  'structures.city-station': piece(102, 143, (g) => void g.at(3, 3, 0, 1, (g) => station(g, false))),
  'structures.city-station.on.0': piece(102, 143, (g) => void g.at(3, 3, 0, 1, (g) => station(g, true))),
};
