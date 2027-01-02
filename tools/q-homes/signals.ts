import type { Pic } from '../f-art/draw.ts';
import { type Scenery, piece } from '../f-art/scenery.ts';
import { bed, both, box, candle, endOn, hung, leaves, legs, lit, rug, side, turned } from './parts.ts';

const dial = (g: Pic, x: number, y: number, r: number, on = true, turn = 0): Pic => g.over((g) => g.e(x, y, r, r, 'steel', 2, 5)).e(x, y, r * 0.7, r * 0.7, on ? 'lamp' : 'bone', on ? 4 : 3, 5).l(x, y + 1, x + (turn - 1) * r * 0.5, y - r * 0.5, 1, 'coal', 0);
const valve = (g: Pic, x: number, y: number, on: boolean): Pic => g.over((g) => g.p([[x - 3, y], [x - 3, y - 9], [x, y - 13], [x + 3, y - 9], [x + 3, y]], on ? 'lamp' : 'verdi', on ? 3 : 2)).f(x - 1, y - 8, 2, 6, on ? 'lamp' : 'coal', on ? 5 : 2).d('bone', 5, [x - 2, y - 8]).d('steel', 5, [x - 1, y - 12]).over((g) => g.b(x - 3.5, y - 1, 7, 3, 'coal', 3));

/** Walnut, Bakelite, glass valves and the amber of a dial. */
export const SIGNALS: Scenery = {
  ...both('camp-cot', bed({
    frame: ['steel', 4], sheet: ['leaf', 3], blanket: ['leaf', 2], head: 12, foot: 6, mark: (g, w, h) => void g.f(0, 4, w, 2, 'bone', 4).f(w / 2 - 4, h - 8, 8, 5, 'bone', 4).f(w / 2 - 2.5, h - 6.6, 5, 1, 'coal', 2),
    rim: (g) => { for (const x of [14, 46]) g.l(x - 6, 43, x + 6, 36, 1.8, 'steel', 3).l(x - 6, 36, x + 6, 43, 1.8, 'steel', 4); },
  })),
  ...both('operator-chair', [
    piece(32, 46, (g) => {
      for (const [x, t] of [[5, 4], [27, 2], [16, 3]] as const) g.over((g) => g.l(16, 33, x, 40, 2.4, 'coal', t)).over((g) => g.e(x, 41.6, 2, 2, 'steel', 2, 4)); g.over((g) => g.l(16, 26, 16, 35, 3, 'steel', 4));
      g.over((g) => g.p([[8, 3], [24, 3], [26, 7], [24, 19], [8, 19], [6, 7]], 'wood', 3)).p([[10, 6], [22, 6], [23, 8], [21, 16], [11, 16], [9, 8]], 'rust', 3).d('lamp', 4, [12, 8], [19, 8], [12, 14], [19, 14]);
      g.over((g) => g.b(4, 16, 3, 9, 'wood', 4)).over((g) => g.b(25, 16, 3, 9, 'wood', 3)).over((g) => g.b(5, 22, 22, 5, 'rust', 4)).f(6, 26, 20, 1, 'rust', 2);
    }),
    piece(32, 46, (g) => {
      for (const [x, t] of [[6, 4], [27, 2], [17, 3]] as const) g.over((g) => g.l(17, 33, x, 40, 2.4, 'coal', t)).over((g) => g.e(x, 41.6, 2, 2, 'steel', 2, 4)); g.over((g) => g.l(17, 26, 17, 35, 3, 'steel', 4));
      g.over((g) => g.p([[6, 3], [10, 3], [12, 22], [7, 22]], 'wood', 3)).over((g) => g.p([[10, 6], [12, 6], [14, 20], [11, 20]], 'rust', 4)).over((g) => g.b(8, 22, 20, 5, 'rust', 4)).f(9, 26, 18, 1, 'rust', 2).over((g) => g.b(11, 14, 15, 3, 'wood', 4));
    }),
  ]),
  ...both('switchboard-bench', [
    piece(66, 50, (g) => {
      box(g, 4, 2, 58, 3, 26, ['wood', 2], (g) => { g.f(7, 7, 52, 11, 'coal', 1); for (let j = 0; j < 3; j++) for (let i = 0; i < 16; i++) g.d((i * 7 + j * 3) % 9 === 0 ? 'lamp' : 'steel', (i * 7 + j * 3) % 9 === 0 ? 5 : 3, [9 + i * 3, 9 + j * 3]); });
      for (const [a, b, r] of [[14, 30, 'rust'], [26, 20, 'woad'], [39, 54, 'lamp']] as const) g.c([[a, 9], [a + 1, 21], [(a + b) / 2, 25], [b - 1, 21], [b, 12]], 1.4, r, 4);
      legs(g, [8, 54], 38, 9, ['wood', 2], 4); g.over((g) => g.b(3, 29, 60, 9, 'rust', 2)).over((g) => g.b(3, 27, 60, 6, 'rust', 3)).f(5, 28, 56, 1, 'rust', 4); for (const x of [18, 32.5, 47]) g.f(x, 28, 1, 9, 'rust', 1); for (let x = 6; x < 62; x += 5) g.d('lamp', 4, [x, 36]);
    }),
    piece(34, 72, (g) => { box(g, 4, 2, 11, 42, 22, ['wood', 2]); g.over((g) => g.b(14, 20, 16, 30, 'rust', 3).b(14, 50, 16, 5, 'rust', 2)).f(15, 30, 14, 1, 'rust', 1).f(15, 40, 14, 1, 'rust', 1); legs(g, [15, 26], 55, 12, ['wood', 2]); for (let y = 23; y < 48; y += 5) g.d('lamp', 4, [28, y]); g.c([[12, 12], [18, 15], [16, 24]], 1.3, 'woad', 4); }),
  ]),
  ...both('plotting-table', [
    piece(66, 44, (g) => {
      for (const x of [8, 55]) g.over((g) => g.b(x, 24, 3, 17, 'steel', 3)); g.over((g) => g.b(8, 34, 50, 2, 'steel', 2)).over((g) => g.p([[6, 5], [60, 5], [64, 22], [2, 22]], 'wood', 4)).over((g) => g.b(2, 22, 62, 4, 'wood', 2));
      g.p([[10, 7], [56, 7], [59, 20], [7, 20]], 'bone', 4, 0).p([[10, 12], [20, 9], [30, 12], [26, 17], [12, 18]], 'verdi', 4, 0).p([[40, 15], [50, 11], [57, 14], [56, 19], [42, 20]], 'verdi', 4, 0); for (const x of [20, 33, 46]) g.l(x, 7, x + (x - 33) * 0.08, 20, 1, 'bone', 3);
      g.l(13, 18, 46, 8, 1, 'rust', 3).l(52, 19, 28, 7, 1, 'rust', 3).over((g) => g.e(37.5, 11, 2, 1.6, 'lamp', 4, 5)); for (const [x, y] of [[13, 18], [52, 19]] as const) g.over((g) => g.o(x, y, 3.6, 2, 1.1, 'lamp', 4)).d('coal', 1, [x - 0.5, y - 0.5]);
      g.over((g) => g.b(48, 2, 9, 6, 'coal', 3)).f(50, 3, 5, 2, 'lamp', 4);
    }),
    endOn(20, 44, ['wood', 2], (g) => { g.b(2, 2, 22, 40, 'bone', 4, 0).p([[5, 8], [14, 6], [17, 16], [9, 20]], 'verdi', 4, 0).p([[10, 28], [21, 26], [20, 38], [12, 38]], 'verdi', 4, 0).l(5, 36, 21, 10, 1, 'rust', 3).l(21, 34, 5, 12, 1, 'rust', 3); g.over((g) => g.e(13, 23, 2, 2, 'lamp', 4, 5)); }, (g) => g.b(3, 6, 20, 14, 'coal', 1, 0).b(3, 6, 3, 14, 'steel', 3).b(20, 6, 3, 14, 'steel', 2)),
  ]),
  ...lit('radio-desk', 66, 58, (g, on, i) => {
    g.over((g) => g.b(4, 32, 20, 22, 'wood', 2)).over((g) => g.b(48, 32, 14, 22, 'wood', 2)).f(24, 32, 24, 18, 'coal', 0); for (const y of [34, 41, 48]) g.b(6, y, 16, 5, 'wood', 3, -1).f(12, y + 2, 4, 1, 'lamp', 4); g.b(50, 35, 10, 16, 'wood', 1, -1);
    box(g, 2, 24, 62, 7, 3, ['wood', 3]); box(g, 8, 8, 26, 3, 16, ['wood', 2], (g) => g.f(10, 13, 22, 12, 'coal', 1)); dial(g, 16, 19, 5, on, i); for (const [x, y] of [[24, 16], [29, 16], [24, 22], [29, 22]] as const) g.e(x, y, 1.8, 1.8, 'bone', 3, 5);
    box(g, 36, 11, 14, 3, 13, ['steel', 2], (g) => { for (const y of [16, 18, 20, 22]) g.f(38, y, 10, 1, 'coal', 0); }); g.d(on ? 'lamp' : 'coal', on ? 5 : 2, [47, 25]); valve(g, 13, 7, on).at(0, 0, 0, 1, (g) => valve(g, 21, 7, on));
    g.over((g) => g.p([[35, 27], [47, 27], [48, 31], [34, 31]], 'bone', 4)).f(37, 28, 8, 1, 'woad', 3).f(37, 30, 6, 1, 'woad', 3).over((g) => g.b(52, 27, 9, 2.4, 'coal', 3)).over((g) => g.e(54, 26, 1.8, 1.4, 'coal', 2, 4)); g.over((g) => g.c([[57, 24], [57, 17], [60, 13]], 1.6, 'steel', 4)).over((g) => g.b(57, 7, 5, 7, 'steel', 4)).f(58, 9, 3, 1, 'coal', 1).f(58, 11, 3, 1, 'coal', 1);
  }, 2),
  ...turned('radio-desk', lit('radio-desk', 34, 76, (g, on) => { box(g, 4, 20, 26, 32, 20, ['wood', 2], (g) => { for (const y of [55, 63]) g.b(7, y, 20, 6, 'wood', 3, -1).f(15, y + 2, 4, 1, 'lamp', 4); }); box(g, 5, 6, 11, 22, 14, ['wood', 2], (g) => g.f(7, 30, 7, 9, 'coal', 1).f(8, 32, 5, 1, on ? 'lamp' : 'steel', 4)); valve(g, 10, 13, on); valve(g, 10, 22, on); g.over((g) => g.p([[19, 30], [27, 31], [27, 42], [18, 41]], 'bone', 4)).f(21, 33, 1, 6, 'woad', 3).f(24, 33, 1, 6, 'woad', 3).over((g) => g.b(20, 45, 7, 4, 'coal', 3)); })),
  ...lit('valve-lamp', 32, 32, (g, on) => { g.over((g) => g.b(3, 24, 26, 5, 'wood', 3)).f(4, 27, 24, 1, 'wood', 2); valve(g, 8, 23, on); valve(g, 24, 23, on); g.over((g) => g.p([[12, 23], [12, 11], [16, 6], [20, 11], [20, 23]], on ? 'lamp' : 'verdi', on ? 3 : 2)).f(14, 13, 4, 8, on ? 'lamp' : 'coal', on ? 5 : 2).d('steel', 5, [15, 7]).d('bone', 5, [13, 12]).over((g) => g.b(11, 22, 10, 3, 'coal', 3)); }),
  ...lit('aldis-lamp', 34, 50, (g, on, i) => {
    for (const x of [6, 28, 17]) g.over((g) => g.l(17, 28, x, 47, 2.4, 'steel', x < 17 ? 4 : 2)); g.over((g) => g.o(17, 16, 13, 12, 2, 'steel', 3, 0, 180)).over((g) => g.e(17, 15, 11, 11, 'steel', 1, 4)).e(17, 15, 8.4, 8.4, on && !i ? 'lamp' : 'woad', on && !i ? 4 : 2, on && !i ? 5 : 3);
    for (const y of [9, 12, 15, 18, 21]) g.f(9.6, y, 15, i && on ? 2 : 1, 'coal', 1); g.over((g) => g.b(27, 11, 5, 3, 'rust', 3)).over((g) => g.b(13, 1, 8, 3, 'steel', 3));
  }, 2),
  ...both('component-drawers', [
    piece(34, 50, (g) => { box(g, 3, 4, 28, 5, 38, ['wood', 2], (g) => { for (let j = 0; j < 7; j++) for (let i = 0; i < 4; i++) { const out = j === 3 && i === 2; g.b(5 + i * 6.1, 11 + j * 5, 5.4, 4, 'wood', out ? 4 : 3, -1).f(6.4 + i * 6.1, 12 + j * 5, 3, 1, 'bone', 5).d('lamp', 4, [7.2 + i * 6.1, 14 + j * 5]); } }); g.c([[18, 29], [20, 32], [23, 31]], 1, 'rust', 4).over((g) => g.b(6, 2, 8, 4, 'coal', 3)).over((g) => g.e(23, 4, 3, 2, 'lamp', 2, 4)); }),
    side(48, ['wood', 2], 8),
  ]),
  ...both('logbook-shelves', [
    piece(34, 60, (g) => { box(g, 3, 3, 28, 4, 50, ['wood', 2], (g) => { for (let j = 0; j < 4; j++) { g.f(5, 9 + j * 12, 24, 10, 'coal', 1); for (let i = 0; i < 7; i++) { if ((i + j * 3) % 8 === 7) continue; const t = 7 + ((i * 5 + j) % 3); g.f(6 + i * 3.1, 19 + j * 12 - t, 2.6, t, (['pine', 'coal', 'rust'] as const)[(i + j) % 3]!, 3).f(6 + i * 3.1, 19 + j * 12 - t + 2, 2.6, 2, 'bone', 4); } } }); g.over((g) => g.p([[21, 31], [24, 21], [26, 22], [24, 31]], 'rust', 4)); }),
    side(58, ['wood', 2], 7),
  ]),
  ...lit('valve-heater', 32, 38, (g, on, i) => {
    for (const x of [6, 23]) g.over((g) => g.b(x, 31, 4, 4, 'coal', 2)); g.over((g) => g.p([[4, 7], [7, 4], [25, 4], [28, 7], [28, 32], [4, 32]], 'steel', 3)).p([[7, 9], [25, 9], [25, 27], [7, 27]], 'steel', on ? 5 : 4, -1); for (let y = 12; y < 27; y += 4) { g.over((g) => g.b(7, y - 1, 18, 2.4, on ? 'lamp' : 'wood', on ? 3 + ((y + i) % 2) : 2)); for (let x = 8; x < 25; x += 2) g.f(x, y - 1, 1, 2, on ? 'lamp' : 'wood', on ? 5 : 4); } for (const x of [11, 16, 21]) g.f(x, 9, 1, 18, 'steel', 2); g.e(24, 30, 1.4, 1.4, on ? 'lamp' : 'coal', on ? 4 : 2, on ? 5 : 3);
  }, 2),
  ...both('battery-garden', [
    piece(34, 36, (g) => { box(g, 3, 14, 28, 5, 14, ['coal', 2], (g) => { for (const x of [7, 14, 21]) g.b(x, 22, 5, 8, 'coal', 3, -1); g.f(5, 15, 24, 3, 'wood', 1).f(9, 24, 16, 3, 'lamp', 3).f(11, 25, 12, 1, 'coal', 0); }); for (const [x, y, s] of [[8, 12, 3], [15, 10, 5], [22, 12, 7], [26, 13, 9]] as const) { g.l(x, 17, x, y, 1, 'leaf', 2); g.over((g) => leaves(g, x, y - 2, 5, 'leaf', s, 5)); } g.over((g) => g.b(3, 12, 3, 4, 'steel', 4)).over((g) => g.b(29, 12, 3, 4, 'rust', 4)); }),
    piece(32, 42, (g) => { box(g, 7, 12, 18, 16, 11, ['coal', 2], (g) => g.f(9, 14, 14, 13, 'wood', 1).f(10, 31, 12, 4, 'lamp', 3)); for (const [x, y, s] of [[12, 13, 3], [19, 15, 5], [13, 21, 7], [20, 23, 9]] as const) g.over((g) => leaves(g, x, y - 2, 5, 'leaf', s, 5)); }),
  ]),
  ...lit('horn-gramophone', 36, 52, (g, on, i) => {
    box(g, 6, 32, 22, 4, 12, ['wood', 2], (g) => g.b(9, 38, 16, 7, 'wood', 3, -1).f(7, 46, 20, 1, 'lamp', 3)); g.over((g) => g.e(16, 32, 8.6, 2.8, 'coal', 1, 3)).e(16, 32, 2.4, 0.9, 'rust', 3, 4).d('coal', 5, [on ? 11 + i * 9 : 12, 31]);
    g.over((g) => g.c([[25, 33], [29, 27], [27, 20]], 2, 'lamp', 4)).over((g) => g.p([[26, 24], [30, 21], [27, 2], [18, 3], [6, 9], [3, 16]], 'lamp', 3)); for (const [x, y] of [[5, 13], [11, 7], [18, 4], [25, 3]] as const) g.l(27, 22, x, y, 1, 'lamp', x < 12 ? 5 : 2); g.over((g) => g.p([[3, 16], [5, 9], [12, 4], [20, 1.6], [28, 2], [24, 6], [14, 9], [7, 14]], 'wood', 1)).over((g) => g.c([[28, 40], [32, 40], [32, 36 + i]], 1.4, 'steel', 4));
    if (on) g.over((g) => g.e(4 - i, 5 - i, 1.6, 1.3, 'lamp', 4, 5).l(5.4 - i, 5 - i, 5.4 - i, 1 - i, 1, 'lamp', 4));
  }, 2),
  ...turned('horn-gramophone', { 'horn-gramophone': piece(34, 52, (g) => { box(g, 7, 30, 20, 7, 11, ['wood', 2], (g) => g.b(10, 39, 14, 6, 'wood', 3, -1)); g.over((g) => g.e(17, 32, 8, 3, 'coal', 1, 3)).over((g) => g.c([[17, 32], [22, 27], [18, 20]], 2, 'lamp', 4)).over((g) => g.e(17, 13, 12, 11, 'lamp', 2, 4)).over((g) => g.e(17, 13, 8.4, 7.6, 'wood', 0, 2)).e(17, 14, 3, 2.6, 'coal', 0, 0); for (let a = 0; a < 360; a += 45) g.at(17, 13, a, 1, (g) => g.l(8.6, 0, 11.4, 0, 1, 'lamp', 1)); }) }),
  ...lit('morse-trainer', 32, 32, (g, on, i) => {
    legs(g, [5, 24], 23, 7, ['wood', 2]); g.over((g) => g.p([[6, 14], [26, 14], [29, 21], [3, 21]], 'wood', 4)).over((g) => g.b(3, 21, 26, 3, 'wood', 2)); g.over((g) => g.l(9, on && i ? 14 : 12, 22, on && i ? 13 : 15, 2.4, 'lamp', 4)).over((g) => g.b(14, 12, 4, 5, 'lamp', 3)).over((g) => g.e(8, on && i ? 13 : 11, 3.2, 2, 'coal', 2, 4)).over((g) => g.b(21, 13, 4, 4, 'steel', 4));
    g.over((g) => g.b(13, 18, 14, 2, 'bone', 5)).f(14, 18, 2, 1, 'coal', 1).f(17, 18, 1, 1, 'coal', 1).f(19, 18, 2, 1, 'coal', 1).f(22, 18, 1, 1, 'coal', 1); if (on && !i) g.d('lamp', 5, [16, 9], [18, 8], [14, 8], [16, 7]);
  }, 2),
  'contact-board': hung((g) => {
    g.b(2, 4, 28, 24, 'wood', 3).f(4, 6, 24, 20, 'straw', 2); for (const [x, y, r, t] of [[5, 8, 'bone', 5], [13, 7, 'bone', 4], [21, 8, 'woad', 5], [6, 17, 'woad', 5], [14, 16, 'bone', 5], [21, 17, 'straw', 5]] as const) g.over((g) => g.b(x, y, 6, 6, r, t)).f(x + 1, y + 2, 4, 1, 'coal', 2).f(x + 1, y + 4, 3, 1, 'coal', 4).d('lamp', 4, [x + 3, y]);
    g.c([[8, 8], [16, 7], [24, 8]], 1, 'rust', 4).c([[16, 8], [17, 16], [24, 17]], 1, 'rust', 4);
  }),
  'lit-globe': piece(32, 46, (g) => {
    g.over((g) => g.p([[10, 36], [22, 36], [25, 42], [7, 42]], 'wood', 3)).over((g) => g.b(14, 30, 4, 7, 'lamp', 3)).over((g) => g.e(16, 17, 11.6, 11.6, 'woad', 3, 5)).p([[9, 11], [14, 8], [17, 12], [14, 16], [15, 22], [11, 20], [8, 15]], 'straw', 5, 0).p([[20, 12], [25, 13], [26, 19], [22, 23], [19, 18]], 'straw', 5, 0).over((g) => g.o(16, 17, 14, 14, 1.8, 'lamp', 4, 60, 250)); g.d('rust', 4, [12, 12], [22, 15], [23, 19], [13, 19]).d('bone', 5, [12, 11], [22, 14], [23, 18], [13, 18]);
  }),
  ...rug('cable-mat', (g, w, h) => {
    const long = w > h; g.b(2, 3, w - 4, h - 6, 'coal', 2); const ramps = ['woad', 'rust', 'coal', 'lamp', 'verdi', 'coal', 'bone'] as const;
    for (let k = 0; k < 7; k++) { const at = 5 + k * 3.4; for (let i = 4; i < (long ? w : h) - 4; i += 4) { const d = ((i / 4 + k) % 2) * 1.2; void (long ? g.f(i, at + d, 4, 2, ramps[k]!, 3 + ((i / 4 + k) % 2)) : g.f(at + d, i, 2, 4, ramps[k]!, 3 + ((i / 4 + k) % 2))); } }
    for (const k of [8, 15, 22]) void (long ? g.c([[w - 4, k], [w - 1, k + 2]], 1.4, 'coal', 4) : g.c([[k, h - 4], [k + 2, h - 1]], 1.4, 'coal', 4));
  }),
};

const weave = (g: Pic, x: number, y: number, w: number, h: number): void => { for (let j = 0; j < h; j += 2) for (let i = (j / 2) % 2 ? 2 : 0; i < w; i += 4) g.f(x + i, y + j, 2, 1, 'straw', 2); };
const pot = (g: Pic, x: number, y: number, s = 1): Pic => g.over((g) => g.p([[x - 4 * s, y - 7 * s], [x + 4 * s, y - 7 * s], [x + 3 * s, y], [x - 3 * s, y]], 'rust', 3)).over((g) => g.b(x - 5 * s, y - 9 * s, 10 * s, 3 * s, 'rust', 4));
const TILES = ['woad', 'bone', 'verdi', 'lamp', 'bone', 'rust'] as const;

/** Wicker, clay, white iron and things that grow. */
export const GLASSHOUSE: Scenery = {
  ...both('wicker-daybed', [
    piece(66, 48, (g) => {
      g.over((g) => g.p([[3, 16], [7, 8], [20, 5], [46, 5], [59, 8], [63, 16], [63, 30], [3, 30]], 'straw', 3)); weave(g, 8, 9, 50, 18); g.over((g) => g.b(5, 24, 56, 8, 'bone', 5)).f(6, 30, 54, 1, 'bone', 3); for (const [x, r] of [[12, 'leaf'], [22, 'rust'], [52, 'leaf']] as const) g.over((g) => g.p([[x - 5, 15], [x + 5, 14], [x + 6, 25], [x - 6, 25]], r, 4)).e(x, 20, 2, 2, 'bone', 4, 5);
      g.over((g) => g.b(3, 31, 60, 9, 'straw', 3)); weave(g, 5, 33, 56, 6); for (const x of [5, 57]) g.over((g) => g.b(x, 39, 4, 6, 'straw', 2)); for (const x of [0, 58]) g.over((g) => g.b(x + 1, 18, 7, 21, 'straw', 4)); g.over((g) => g.p([[28, 24], [46, 24], [48, 37], [30, 37]], 'verdi', 4)).f(30, 33, 18, 1, 'bone', 5);
    }),
    piece(36, 76, (g) => { g.over((g) => g.p([[4, 10], [12, 3], [24, 3], [32, 10], [32, 30], [4, 30]], 'straw', 3)); weave(g, 8, 6, 20, 14); g.over((g) => g.b(6, 20, 24, 36, 'bone', 5)).over((g) => g.b(9, 16, 18, 11, 'leaf', 4)).e(18, 21, 2.6, 2.6, 'bone', 4, 5).over((g) => g.b(5, 38, 26, 17, 'verdi', 4)).f(6, 50, 24, 1, 'bone', 5); g.over((g) => g.b(4, 55, 28, 12, 'straw', 3)); weave(g, 7, 58, 22, 8); g.over((g) => g.b(2, 22, 5, 44, 'straw', 4)).over((g) => g.b(29, 22, 5, 44, 'straw', 2)); for (const x of [5, 27]) g.over((g) => g.b(x, 67, 4, 5, 'straw', 2)); }),
  ]),
  ...both('peacock-chair', [
    piece(34, 60, (g) => {
      g.over((g) => g.p([[4, 30], [2, 17], [6, 8], [17, 3], [28, 8], [32, 17], [30, 30], [25, 38], [9, 38]], 'straw', 3)); for (const [r, t] of [[13, 5], [9.5, 2], [6.5, 5]] as const) g.o(17, 19, r, r * 1.02, 1, 'straw', t, 150, 390); for (let a = 180; a <= 360; a += 20) g.at(17, 20, a, 1, (g) => g.l(7, 0, 13, 0, 1, 'straw', 2));
      g.over((g) => g.e(17, 21, 4.6, 5, 'leaf', 2, 4)).over((g) => g.p([[6, 41], [28, 41], [25, 49], [28, 57], [6, 57], [9, 49]], 'straw', 3)); weave(g, 10, 45, 14, 10); g.over((g) => g.e(17, 40, 12, 4, 'rust', 3, 4)); for (const s of [-1, 1]) g.over((g) => g.c([[17 + s * 12, 28], [17 + s * 14, 34], [17 + s * 11, 41]], 2.6, 'straw', s < 0 ? 5 : 3));
    }),
    piece(34, 60, (g) => { g.over((g) => g.p([[7, 4], [12, 5], [15, 20], [13, 40], [7, 40], [4, 18]], 'straw', 3)); weave(g, 7, 10, 6, 26); g.over((g) => g.p([[7, 41], [28, 41], [25, 49], [28, 57], [6, 57], [9, 49]], 'straw', 3)); weave(g, 10, 45, 14, 10); g.over((g) => g.e(19, 40, 11, 3.6, 'rust', 3, 4)).over((g) => g.c([[13, 27], [24, 29], [28, 40]], 2.8, 'straw', 4)); }),
  ]),
  ...both('iron-garden-bench', [
    piece(66, 42, (g) => {
      for (const x of [5, 57]) g.over((g) => g.c([[x + 2, 8], [x, 20], [x + 3, 28], [x, 38]], 2.6, 'bone', 4)); g.over((g) => g.p([[6, 7], [16, 4], [33, 2], [50, 4], [60, 7], [60, 20], [6, 20]], 'bone', 4)); for (let i = 0; i < 6; i++) g.f(9 + i * 8.4, 8, 6, 9, 'pine', 1).o(12 + i * 8.4, 12.5, 2.4, 3, 1, 'bone', 5).f(11.6 + i * 8.4, 8, 1, 9, 'bone', 4);
      for (const [y, t] of [[21, 4], [25, 3]] as const) g.over((g) => g.b(4, y, 58, 4, 'wood', t)); for (const s of [0, 1]) g.over((g) => g.c([[s ? 62 : 4, 12], [s ? 64 : 2, 17], [s ? 60 : 6, 22]], 2.2, 'bone', 5)); g.over((g) => leaves(g, 56, 33, 5, 'leaf', 4, 5));
    }),
    piece(32, 62, (g) => { g.over((g) => g.b(5, 4, 5, 44, 'bone', 4)); for (let y = 8; y < 44; y += 7) g.f(6, y, 3, 4, 'pine', 1); for (const [x, t] of [[11, 4], [17, 4], [23, 3]] as const) g.over((g) => g.b(x, 12, 5, 38, 'wood', t)); for (const x of [7, 24]) g.over((g) => g.c([[x, 48], [x - 1, 53], [x + 1, 58]], 2.6, 'bone', 4)); g.over((g) => g.c([[7, 42], [18, 38], [27, 43], [26, 50]], 2.2, 'bone', 5)); }),
  ]),
  'mosaic-table': piece(34, 42, (g) => {
    g.over((g) => g.l(17, 20, 17, 32, 3, 'coal', 3)); for (const s of [-1, 1]) g.over((g) => g.c([[17, 28], [17 + s * 7, 32], [17 + s * 10, 38]], 2.2, 'coal', 3)); g.over((g) => g.e(17, 17, 15, 7, 'coal', 2, 3)).over((g) => g.e(17, 14, 15, 7, 'bone', 3, 4)); for (let a = 0; a < 360; a += 24) { const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]; g.f(16 + c * 12, 13 + s * 5.2, 2, 1.5, TILES[(a / 24) % 6]!, 4).f(16 + c * 8, 13 + s * 3.4, 2, 1.4, TILES[(a / 24 + 2) % 6]!, 3); } g.e(17, 14, 4, 1.9, 'lamp', 3, 5).e(17, 14, 1.8, 0.8, 'rust', 3, 4);
  }),
  ...both('potting-bench', [
    piece(66, 58, (g) => {
      for (const x of [5, 57]) g.over((g) => g.b(x, 8, 3, 46, 'wood', x > 9 ? 2 : 3)); g.over((g) => g.b(3, 8, 60, 3, 'wood', 4)).over((g) => g.b(6, 44, 54, 3, 'wood', 2)); for (const [x, s, n] of [[12, 1, 0], [25, 0.8, 1], [48, 1, 2]] as const) { pot(g, x, 8, s * 0.7); if (n !== 1) g.over((g) => leaves(g, x, 1.6, 4.4, n ? 'pine' : 'leaf', 5 + n, 5)); }
      for (const [x, w] of [[14, 2], [20, 3], [51, 2]] as const) g.over((g) => g.l(x, 12, x, 19, 1.4, 'straw', 4)).over((g) => g.b(x - w, 18, w * 2, 6, 'steel', 4)); g.over((g) => g.b(30, 13, 15, 11, 'bone', 5)); for (const y of [15, 18, 21]) g.f(32, y, 10 - (y % 2) * 3, 1, 'coal', 3);
      g.over((g) => g.b(2, 28, 62, 4, 'straw', 4)).over((g) => g.b(2, 32, 62, 4, 'straw', 2)); g.over((g) => g.p([[22, 30], [27, 24], [35, 23], [41, 30]], 'wood', 2)).d('wood', 4, [28, 27], [33, 26], [36, 29]); pot(g, 11, 30); pot(g, 53, 30, 1.1); g.over((g) => leaves(g, 53, 18, 6, 'leaf', 12, 6)); for (const x of [14, 24, 34]) pot(g, x, 45, 0.9); g.over((g) => g.p([[43, 36], [55, 36], [56, 45], [42, 45]], 'bone', 3)).f(45, 39, 8, 2, 'leaf', 3);
    }),
    piece(34, 72, (g) => { box(g, 5, 10, 22, 34, 5, ['straw', 3]); g.over((g) => g.b(5, 2, 4, 46, 'wood', 3)); legs(g, [5, 24], 49, 19, ['wood', 2]); g.over((g) => g.b(6, 60, 20, 3, 'wood', 2)); pot(g, 17, 24, 0.9); g.over((g) => leaves(g, 17, 13, 5.4, 'leaf', 12, 6)); g.over((g) => g.e(18, 36, 6.4, 4.6, 'wood', 1, 3)); pot(g, 15, 61, 0.9); }),
  ]),
  ...lit('paper-lantern', 28, 44, (g, on) => { g.over((g) => g.c([[6, 41], [6, 8], [10, 4], [14, 7]], 2, 'straw', 4)).over((g) => g.b(2, 39, 9, 3, 'straw', 3)).over((g) => g.e(16, 20, 9.4, 11, on ? 'lamp' : 'bone', on ? 3 : 3, 5)); for (const [y, w] of [[12, 6], [16, 8.6], [20, 9.2], [24, 8.6], [28, 6]] as const) g.f(16 - w, y, w * 2, 1, on ? 'lamp' : 'bone', on ? 3 : 2); if (on) g.e(16, 22, 3.4, 4, 'lamp', 5, 5); g.over((g) => g.b(12, 7, 8, 3, 'wood', 2)).over((g) => g.b(12, 30, 8, 2.4, 'wood', 2)).l(16, 33, 16, 38, 1, 'rust', 4).p([[17, 15], [21, 19], [18, 25]], 'rust', 3, 0); }),
  ...lit('glow-jars', 32, 34, (g, on) => { g.over((g) => g.b(2, 27, 28, 4, 'wood', 3)); for (const [x, h, w] of [[8, 13, 5], [18, 18, 5.4], [26, 11, 3.6]] as const) { g.over((g) => g.p([[x - w, 27], [x - w, 27 - h + 3], [x - w + 2, 27 - h], [x + w - 2, 27 - h], [x + w, 27 - h + 3], [x + w, 27]], on ? 'verdi' : 'woad', on ? 3 : 2)).over((g) => g.b(x - w + 1.5, 27 - h - 3, w * 2 - 3, 3, 'lamp', 3)).f(x - w + 1, 24, w * 2 - 2, 2, 'wood', 1); for (const [dx, dy] of [[-1.6, 5], [1.6, 8]] as const) if (dy < h - 2) g.f(x + dx - 0.5, 25 - dy + 1, 1, dy - 1, 'bone', on ? 5 : 3).e(x + dx, 25 - dy, 2.4, 1.6, 'verdi', on ? 5 : 3, on ? 5 : 4); g.d('bone', 5, [x - w + 1, 27 - h + 4]); } }),
  ...both('plant-steps', [
    piece(34, 56, (g) => { for (const [y, x, w] of [[16, 7, 20], [31, 4, 26], [46, 2, 30]] as const) g.over((g) => g.b(x, y, w, 4, 'straw', 4).b(x, y + 4, w, 4, 'straw', 2)); g.over((g) => g.b(3, 50, 3, 4, 'wood', 2)).over((g) => g.b(28, 50, 3, 4, 'wood', 2)); for (const [x, y, r, s] of [[12, 17, 'leaf', 3], [22, 17, 'pine', 4], [9, 32, 'pine', 5], [18, 32, 'leaf', 6], [26, 32, 'verdi', 7], [7, 47, 'leaf', 8], [16, 47, 'verdi', 9], [26, 47, 'leaf', 10]] as const) { pot(g, x, y, 0.72); g.over((g) => leaves(g, x, y - 9, s % 3 ? 4.6 : 5.6, r, s, 5)); if (s % 3 === 0) g.d('flesh', 4, [x - 2, y - 11], [x + 1, y - 9], [x + 2, y - 12]); } }),
    piece(34, 56, (g) => { g.over((g) => g.p([[6, 14], [14, 14], [14, 28], [21, 28], [21, 42], [29, 42], [29, 54], [6, 54]], 'straw', 3)); for (const [x, y] of [[6, 14], [13, 28], [20, 42]] as const) g.over((g) => g.b(x, y, 9, 3, 'straw', 4)); for (const [x, y, r, s] of [[10, 15, 'pine', 4], [17, 29, 'leaf', 6], [25, 43, 'leaf', 9]] as const) { pot(g, x, y, 0.72); g.over((g) => leaves(g, x, y - 9, 5, r, s, 5)); } }),
  ]),
  ...both('seed-drawers', [
    piece(34, 54, (g) => { box(g, 3, 4, 28, 5, 42, ['pine', 2], (g) => { for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) g.b(4.6 + i * 5, 11 + j * 5.4, 4.6, 4.6, 'verdi', (i * 3 + j) % 4 ? 3 : 4, -1).f(5.6 + i * 5, 12 + j * 5.4, 2.6, 1, 'bone', 5).d('lamp', 4, [6.4 + i * 5, 14 + j * 5.4]); }); g.l(21.5, 27, 21.5, 22, 1, 'leaf', 4).e(20, 22, 2, 1.3, 'leaf', 4, 5).e(23.4, 21, 2, 1.3, 'leaf', 4, 5); pot(g, 9, 6, 0.6); g.over((g) => g.b(20, 1, 7, 5, 'straw', 4)).f(21, 3, 5, 1, 'rust', 3); }),
    side(52, ['pine', 2], 8),
  ]),
  ...lit('clay-heater', 32, 34, (g, on, i) => { g.over((g) => g.b(3, 26, 26, 4, 'stone', 3)); for (const x of [9, 16, 23]) candle(g, x, 26, 3, on); g.over((g) => g.p([[9, 5], [23, 5], [27, 20], [5, 20]], 'rust', 3)).over((g) => g.b(4, 17, 24, 4, 'rust', 4)).over((g) => g.b(12, 2, 8, 4, 'rust', 2)); if (on) g.f(6, 21, 20, 1, 'lamp', 4 + i).p([[12, 10], [14, 10], [12, 16], [10, 16]], 'rust', 5, 0); g.o(16, 12, 4, 2.4, 1, 'rust', 2); }, 2),
  ...both('raised-bed', [
    piece(34, 34, (g) => { box(g, 2, 12, 30, 10, 9, ['wood', 3], (g) => g.f(4, 14, 26, 7, 'wood', 0).f(3, 26, 28, 1, 'wood', 2).d('wood', 2, [8, 16], [15, 19], [22, 15], [27, 19])); for (const [x, y, s] of [[8, 12, 3], [17, 11, 5], [26, 12, 7], [12, 18, 9], [22, 18, 11]] as const) { g.over((g) => leaves(g, x, y, 4.6, 'leaf', s, 5)); if (s % 4 === 1) g.d('bone', 5, [x - 1, y - 2], [x + 1, y - 1]).d('lamp', 4, [x, y - 2]); } g.over((g) => g.b(28, 8, 4, 5, 'bone', 4)).l(30, 12, 30, 20, 1, 'wood', 3); }),
    piece(34, 38, (g) => { box(g, 3, 8, 28, 18, 8, ['wood', 3], (g) => g.f(5, 10, 24, 15, 'wood', 0).f(4, 30, 26, 1, 'wood', 2)); for (const [x, y, s] of [[10, 9, 3], [23, 10, 5], [17, 15, 7], [9, 20, 9], [25, 21, 11]] as const) g.over((g) => leaves(g, x, y, 4.6, 'leaf', s, 5)); }),
  ]),
  ...lit('wind-chime', 30, 52, (g, on, i) => { const s = on ? (i ? 2 : -2) : 0; g.over((g) => g.c([[5, 49], [5, 8], [9, 4], [22, 4]], 2.2, 'wood', 3)).over((g) => g.b(1, 47, 9, 3, 'wood', 2)).l(19, 5, 19, 10, 1, 'bone', 4).over((g) => g.e(19, 11, 7.6, 2.2, 'wood', 3, 5)); for (const [x, l] of [[13, 14], [16, 19], [22, 21], [25, 16]] as const) g.l(x, 12, x + s * 0.4, 17, 1, 'bone', 3).over((g) => g.l(x + s * 0.4, 16, x + s, 16 + l, 2, 'steel', 4)); g.l(19, 12, 19 - s, 36, 1, 'bone', 4).over((g) => g.e(19 - s * 0.6, 26, 2.6, 2.2, 'wood', 2, 4)).over((g) => g.p([[19 - s, 35], [22 - s, 39], [19 - s, 44], [16 - s, 39]], 'verdi', 4)); }, 2),
  ...lit('tea-set', 32, 34, (g, on, i) => { legs(g, [5, 24], 24, 8, ['wood', 2]); g.over((g) => g.b(2, 20, 28, 5, 'wood', 3)).f(3, 21, 26, 1, 'wood', 4).over((g) => g.e(15, 20, 12, 2.6, 'straw', 2, 4)).over((g) => g.c([[19, 12], [23, 11], [24, 8]], 2, 'woad', 3)).over((g) => g.o(9, 13, 3, 3, 1.4, 'woad', 3)).over((g) => g.e(14, 13.5, 5.6, 5, 'woad', 2, 5)).f(10, 13, 8, 1, 'bone', 5).over((g) => g.e(14, 8, 3, 1.2, 'woad', 3, 5)).d('lamp', 4, [13.5, 6]); for (const x of [6, 22, 27]) g.over((g) => g.p([[x - 2.6, 16], [x + 2.6, 16], [x + 1.6, 20], [x - 1.6, 20]], 'bone', 5)).f(x - 2, 17, 4, 1, 'woad', 3); if (on) g.c(i ? [[24, 5], [26, 3], [24, 0]] : [[24, 5], [22, 3], [24, 0]], 1, 'bone', 5).c(i ? [[22, 13], [21, 11]] : [[22, 13], [23, 11]], 1, 'bone', 4); }, 2),
  'pressed-flowers': hung((g) => { g.b(4, 3, 24, 26, 'straw', 4).f(6, 5, 20, 22, 'bone', 5); for (const [x, y, r] of [[10, 10, 'plum'], [16, 8, 'flesh'], [22, 11, 'woad']] as const) { g.c([[x, y + 2], [x + 1, y + 7], [x - 1, y + 12]], 1, 'leaf', 2).e(x + 2, y + 7, 2, 1.1, 'leaf', 3, 4).e(x - 2, y + 9, 2, 1.1, 'leaf', 2, 3); for (const [dx, dy] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]] as const) g.e(x + dx, y + dy, 1.5, 1.5, r, 3, 4); g.d('lamp', 4, [x - 0.5, y - 0.5]); } g.f(9, 25, 5, 1, 'coal', 4).f(17, 25, 6, 1, 'coal', 4); }),
  terrarium: piece(32, 40, (g) => { g.over((g) => g.p([[6, 14], [16, 4], [26, 14], [26, 32], [6, 32]], 'verdi', 1)); g.f(7, 27, 18, 2, 'wood', 2).f(7, 29, 18, 2, 'stone', 4); g.e(10, 26, 3, 2, 'leaf', 2, 4).e(21, 26, 4, 2.4, 'pine', 3, 5); for (const a of [-60, -30, 0, 30, 60]) g.at(15, 26, a, 1, (g) => g.c([[0, 0], [0, -6], [a / 30, -10]], 1.3, 'leaf', a ? 4 : 5)); g.over((g) => g.e(22, 23.6, 1.6, 1.4, 'rust', 3, 5)).d('woad', 5, [9, 16], [22, 14], [13, 12], [19, 18]); for (const [a, b] of [[[6, 14], [16, 4]], [[16, 4], [26, 14]], [[6, 14], [26, 14]], [[6, 14], [6, 32]], [[26, 14], [26, 32]], [[16, 4], [16, 14]]] as const) g.l(a[0], a[1], b[0], b[1], 1.4, 'lamp', 3); g.over((g) => g.b(5, 31, 22, 4, 'wood', 3)).p([[8, 16], [10, 16], [8, 22]], 'verdi', 5, 0); }),
  ...rug('rush-mat', (g, w, h) => { const long = w > h; g.b(2, 3, w - 4, h - 6, 'straw', 3); for (let j = 0; j < (h - 8) / 2; j++) for (let i = (j % 2) * 3; i < w - 8; i += 6) g.f(4 + i, 4 + j * 2, Math.min(3, w - 4 - 4 - i), 1, 'straw', 4 + (j % 3 ? 0 : 1)); for (const k of [14, 30, 46]) void (long ? g.f(k, 4, 2, h - 8, 'leaf', 3) : g.f(4, k, w - 8, 2, 'leaf', 3)); }),
};
