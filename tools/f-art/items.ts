import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice } from './draw.ts';

/** Icons of the items, 32 x 32. Tools, weapons and clothes are in `gear.ts`. */
export type Book = Record<string, Draw>;

// ---- Parts -----------------------------------------------------------------------------------------------------------
/** A stone: a lit top, a face, a side in the dark. */
export const stone = (g: Pic, x: number, y: number, w: number, h: number, ramp: Ramp = 'stone', tone = 3): Pic =>
  g.over((g) => {
    const at = (u: number, v: number): Point => [x + u * w, y + v * h];
    g.p([at(0.02, 0.62), at(0.2, 0.16), at(0.58, 0), at(0.9, 0.24), at(1, 0.7), at(0.8, 1), at(0.14, 1)], ramp, tone - 1, 0);
    g.p([at(0.02, 0.62), at(0.2, 0.16), at(0.56, 0.3), at(0.5, 0.94), at(0.14, 1)], ramp, tone, 0);
    g.p([at(0.2, 0.16), at(0.58, 0), at(0.9, 0.24), at(0.56, 0.36)], ramp, tone + 1, 0);
    g.p([at(0.56, 0.36), at(0.9, 0.24), at(1, 0.7), at(0.8, 1), at(0.62, 0.98)], ramp, tone - 1, 0);
  });
/** Coal is black: its broken edges shine, or one does not see it. */
export const coal = (g: Pic, x: number, y: number, w: number, h: number): Pic => {
  const at = (u: number, v: number): Point => [x + u * w, y + v * h];
  return g.over((g) => {
    g.p([at(0, 0.62), at(0.24, 0.12), at(0.64, 0), at(1, 0.3), at(0.94, 0.8), at(0.6, 1), at(0.12, 0.94)], 'coal', 1, 0).p([at(0, 0.62), at(0.24, 0.12), at(0.5, 0.44), at(0.42, 0.98), at(0.12, 0.94)], 'coal', 3, 0).p([at(0.24, 0.12), at(0.64, 0), at(1, 0.3), at(0.5, 0.44)], 'steel', 3, 0);
    g.c([at(0.24, 0.14), at(0.64, 0.03)], 1, 'steel', 5).c([at(0.5, 0.46), at(0.43, 0.9)], 1, 'coal', 5).d('steel', 5, at(0.48, 0.42), at(0.38, 0.36));
  });
};
/** One stem from 0,0 down to `foot`: pairs of broad toothed leaves that hang, smaller and smaller, and the pale strings of its flowers between them. */
export const nettle = (g: Pic, foot: number, pairs: readonly number[] = [0.78, 0.5, 0.22]): void => {
  g.l(0, 0, 0, foot, 1.8, 'leaf', 2);
  // They rise, all of one length, with teeth under them: a fir has neither.
  for (const k of pairs)
    for (const m of [-1, 1]) {
      const y = foot * k;
      const at = (u: number, v: number): Point => [m * (1 + 10 * u), y + 10 * v];
      g.over((g) => g.p([at(0, 0), at(0.14, -0.4), at(0.5, -0.66), at(1.06, -0.8), at(0.92, -0.46), at(0.98, -0.3), at(0.72, -0.22), at(0.74, -0.04), at(0.44, -0.04), at(0.4, 0.12)], 'leaf', m < 0 ? 4 : 3).c([at(0.1, -0.06), at(0.5, -0.34), at(0.84, -0.58)], 1, 'leaf', m < 0 ? 2 : 1));
      if (k < 0.7) g.c([[m, y + 1], [m * 3, y + 3], [m * 3.4, y + 5]], 1.2, 'straw', 5);
    }
  g.over((g) => g.p([[0, 1], [-3, -1], [-2, -4], [0, -2], [2, -4], [3, -1]], 'leaf', 5));
};
/** Powder on the table. */
const heap = (g: Pic, ramp: Ramp, tone = 3, seed = 1): Pic => {
  g.p([[3, 26], [7, 20], [12, 15], [16, 12], [19, 14], [24, 20], [29, 26], [26, 28], [6, 28]], ramp, tone, 0);
  g.p([[16, 12], [19, 14], [24, 20], [29, 26], [26, 28], [17, 28], [18, 20]], ramp, tone - 1, 0);
  g.p([[16, 12], [12, 15], [9, 19], [14, 18], [17, 15]], ramp, tone + 1, 0);
  const roll = dice(seed);
  for (let i = 0; i < 7; i++) g.d(ramp, tone + 1 + (i % 2), [7 + roll(13), 20 + roll(6)]);
  for (let i = 0; i < 4; i++) g.d(ramp, tone - 2, [18 + roll(7), 21 + roll(5)]);
  return g;
};
/** A bar cast in a mould, seen from a corner. */
const ingot = (g: Pic, x: number, y: number, ramp: Ramp, tone = 3, long = 15): Pic =>
  g.over((g) => {
    g.p([[x, y + 9], [x + 3, y + 3], [x + 3 + long, y], [x + 7 + long, y + 5], [x + 6 + long, y + 9], [x + 5, y + 13]], ramp, tone - 1, 0);
    g.p([[x + 3, y + 3], [x + 3 + long, y], [x + 7 + long, y + 4], [x + 7, y + 7.5]], ramp, tone + 1, 0);
    g.p([[x, y + 9], [x + 3, y + 3], [x + 7, y + 7.5], [x + 5, y + 13]], ramp, tone, 0);
    g.l(x + 4, y + 3.5, x + 2 + long, y + 1, 1, ramp, tone + 2);
  });
type Flask = { cap?: [Ramp, number]; label?: [Ramp, number]; mark?: Draw; glass?: Ramp; full?: number };
/** A bottle; `full` is the level, 0 to 1. */
const bottle = (g: Pic, liquid: Ramp, { cap = ['wood', 3], label, mark, glass = 'verdi', full = 0.8 }: Flask = {}): Pic => {
  g.p([[13, 7], [19, 7], [19, 11], [23, 15], [23, 28], [9, 28], [9, 15], [13, 11]], glass, 2);
  const top = 28 - 15 * full;
  g.p([[10, top], [22, top], [22, 27], [10, 27]], liquid, 3);
  g.f(10, top, 12, 1, liquid, 5);
  g.f(11, 15, 2, 9, glass, 5).f(13.5, 9, 1, 3, glass, 5);
  g.over((g) => g.b(12, 3, 8, 4, ...cap));
  if (label) g.f(9, 18, 14, 7, ...label).f(9, 18, 14, 1, label[0], label[1] + 1);
  mark?.(g);
  return g;
};
/** A round pot, with a cloth or a lid on it. */
const jar = (g: Pic, ramp: Ramp, lid: Ramp, { tone = 3, tie = true }: { tone?: number; tie?: boolean } = {}): Pic => {
  g.p([[8, 12], [24, 12], [26, 16], [26, 25], [23, 29], [9, 29], [6, 25], [6, 16]], ramp, tone);
  g.f(8, 15, 2, 10, ramp, tone + 2).f(22, 15, 3, 11, ramp, tone - 1);
  return g.over((g) => {
    g.p([[9, 5], [23, 5], [25, 9], [24, 13], [8, 13], [7, 9]], lid, 3);
    if (tie) g.f(8, 10, 16, 1, lid, 1).f(10, 6, 5, 1, lid, 5);
  });
};
const bowl = (g: Pic, soup: Ramp, tone: number, pot: Ramp = 'wood'): Pic => {
  g.p([[3, 15], [29, 15], [26, 23], [21, 28], [11, 28], [6, 23]], pot, 3);
  g.p([[20, 16], [29, 15], [26, 23], [21, 28], [16, 28]], pot, 2, 0);
  g.e(16, 15, 13, 5, pot, 3, 4);
  g.e(16, 15.3, 11, 3.6, soup, tone, tone + 1);
  return g;
};
const steam = (g: Pic): void => void g.c([[12, 9], [13, 7], [11, 5], [12, 3]], 1, 'bone', 4).c([[19, 9], [20, 7], [18, 5], [19, 3]], 1, 'bone', 4);
const mug = (g: Pic, drink: Ramp, tone: number, cup: Ramp): Pic => {
  g.o(23, 18, 5, 5, 2.4, cup, 3);
  g.over((g) => {
    g.p([[6, 11], [22, 11], [21, 28], [7, 28]], cup, 3).f(17, 13, 4, 14, cup, 2).f(7, 13, 2, 13, cup, 5);
    g.e(14, 11, 8, 3, cup, 4, 5).e(14, 11.3, 6.4, 2, drink, tone, tone + 1);
  });
  return g;
};
/** Cloth folded in a pile. */
const cloth = (g: Pic, ramp: Ramp, folds = 3, tone = 3): Pic => {
  const h = 18 / folds;
  for (let i = folds - 1; i >= 0; i--) {
    const y = 9 + i * h;
    g.over((g) => {
      g.p([[5 - (i % 2), y + 1], [8, y - 1], [26, y - 1], [27, y + 1], [27, y + h], [5 - (i % 2), y + h]], ramp, tone);
      g.f(7, y + h - 2, 19, 1, ramp, tone - 1);
    });
  }
  g.over((g) => g.p([[5, 9], [13, 5], [28, 7], [26, 11], [6, 12]], ramp, tone + 1));
  return g;
};
/** A hank: wire, cord, rope. */
const coil = (g: Pic, ramp: Ramp, { w = 2, turns = 3, tone = 3, end = true }: { w?: number; turns?: number; tone?: number; end?: boolean } = {}): Pic => {
  for (let i = 0; i < turns; i++) g.over((g) => g.o(15, 13 + i * (w + 0.7), 11 - i * 0.3, 7, w, ramp, tone));
  if (end) g.over((g) => g.c([[24, 18], [27, 22], [26, 27], [22, 29]], w, ramp, tone));
  return g;
};
/** A reel with its wire. */
const reel = (g: Pic, wire: Ramp, side: Ramp, tone = 3): Pic => {
  g.over((g) => g.b(8, 8, 16, 17, wire, tone));
  for (let y = 10; y < 25; y += 2) g.f(8, y, 16, 1, wire, tone - 1);
  g.f(10, 9, 3, 15, wire, tone + 1);
  for (let y = 10; y < 25; y += 2) g.f(10, y, 3, 1, wire, tone);
  g.over((g) => g.b(5, 4, 22, 4, side, 3));
  g.over((g) => g.b(5, 25, 22, 4, side, 3));
  return g.over((g) => g.c([[24, 20], [28, 19], [28, 14]], 1.2, wire, tone + 1));
};
/** A circuit board: pads on the edge, tracks between the parts. */
const board = (g: Pic, ramp: Ramp = 'pine', tone = 3): Pic => {
  g.p([[4, 7], [27, 7], [28, 8], [28, 25], [27, 26], [4, 26]], ramp, tone);
  for (let x = 6; x < 26; x += 3) g.f(x, 24, 2, 2, 'lamp', 4);
  g.d('coal', 1, [5, 8], [26, 8]);
  return g;
};
/** A chip with legs on two sides. */
const chip = (g: Pic, x: number, y: number, w: number, h: number, leg: Ramp = 'steel'): Pic => {
  for (let j = y + 1; j < y + h - 1; j += 2) g.f(x - 2, j, w + 4, 1, leg, 4);
  return g.b(x, y, w, h, 'coal', 2).f(x + 1, y + 1, 2, 1, 'coal', 4);
};
/** A notebook or a sheet of a plan, with what it explains. */
const plan = (g: Pic, cover: Ramp, mark: Draw, loose = false): Pic => {
  if (loose) {
    g.p([[6, 5], [22, 3], [26, 7], [27, 27], [8, 29]], 'bone', 4);
    g.p([[22, 3], [26, 7], [22, 7]], 'bone', 2, 0);
  } else {
    g.b(6, 4, 21, 25, 'bone', 4).b(5, 3, 20, 25, cover, 3);
    g.f(5, 3, 3, 25, cover, 1);
    for (let y = 6; y < 27; y += 4) g.f(4, y, 4, 1, 'steel', 5);
    g.f(10, 7, 13, 15, 'bone', 4).f(10, 7, 13, 1, 'bone', 5);
  }
  mark(g);
  return g;
};
const fish = (g: Pic, ramp: Ramp, tone = 3): Pic => {
  g.p([[22, 16], [29, 9], [28, 16], [29, 23]], ramp, tone - 1);
  g.e(14, 16, 11.5, 6.5, ramp, tone - 1, tone + 1);
  return g.p([[11, 10], [18, 7], [18, 11]], ramp, tone - 1).f(10, 13, 1, 6, ramp, tone - 2).d('bone', 5, [6, 14]).d('coal', 0, [7, 14]);
};
const wraps = (g: Pic): Pic => g.p([[7, 8], [24, 6], [27, 10], [26, 26], [8, 28], [5, 23]], 'bone', 4).f(7, 15, 19, 1, 'bone', 2).p([[24, 6], [27, 10], [26, 26], [22, 26], [22, 9]], 'bone', 3, 0);

// ---- Wood, stone, ores ------------------------------------------------------------------------------------------------
const MATTER: Book = {
  wood(g) {
    for (const [x, y] of [[6, 5], [3, 15], [12, 17]] as const)
      g.over((g) => {
        g.l(x, y + 4, x + 14, y + 4, 8, 'wood', 3).f(x + 4, y + 5, 6, 1, 'wood', 2).f(x + 7, y + 2, 5, 1, 'wood', 2);
        g.e(x + 14, y + 4, 3, 4.2, 'wood', 4, 5).o(x + 14, y + 4, 1.3, 2, 1, 'wood', 3);
      });
  },
  stone: (g) => void (stone(g, 11, 5, 17, 15), stone(g, 3, 12, 17, 16, 'stone', 4)),
  stick: (g) => void g.l(5, 28, 21, 11, 3.4, 'wood', 3, 2.4).l(21, 11, 27, 4, 2.2, 'wood', 3, 1).l(19, 14, 27, 13, 2, 'wood', 3, 1).l(12, 20, 9, 14, 2, 'wood', 3, 1).d('leaf', 4, [26, 12], [27, 12], [27, 11]),
  flint(g) {
    g.p([[4, 20], [8, 9], [15, 4], [19, 10], [17, 21], [10, 27]], 'steel', 2).p([[8, 9], [15, 4], [13, 14], [9, 20]], 'steel', 4, 0).p([[13, 14], [19, 10], [17, 21], [12, 22]], 'steel', 1, 0);
    g.over((g) => g.p([[17, 27], [20, 15], [26, 10], [28, 18], [24, 28]], 'bone', 3).p([[20, 15], [26, 10], [24, 19], [21, 23]], 'steel', 3, 0).p([[24, 19], [28, 18], [24, 28]], 'steel', 2, 0));
  },
  'plant-fibre'(g) {
    for (let i = 0; i < 6; i++) g.c([[6 + i * 3, 4 + (i % 2)], [12 + i, 14], [13 + i, 20], [5 + i * 4, 29 - (i % 2)]], 1.8, 'leaf', i % 2 ? 4 : 3);
    g.over((g) => g.b(11, 14, 9, 4, 'straw', 4).f(11, 16, 9, 1, 'straw', 2));
  },
  reed(g) {
    for (const [x, top] of [[8, 7], [14, 3], [20, 6], [25, 10]] as const) {
      g.l(x + 1, top + 6, 15 + (x - 15) * 0.3, 29, 1.6, 'leaf', 4).over((g) => g.l(x + 1, top, x + 1, top + 8, 3.4, 'wood', 3));
      g.d('straw', 4, [x, top - 2]);
    }
    g.over((g) => g.b(11, 21, 9, 3, 'straw', 4));
  },
  resin: (g) => void g.p([[15, 3], [20, 11], [24, 17], [24, 23], [20, 28], [11, 28], [7, 23], [7, 17], [11, 11]], 'lamp', 3).p([[15, 6], [12, 13], [9, 19], [10, 23], [14, 18]], 'lamp', 5, 0).p([[20, 14], [23, 19], [22, 25], [17, 27]], 'lamp', 2, 0).e(17, 20, 2, 1.5, 'wood', 1, 1),
  clay: (g) => void g.e(16, 21, 13, 7.5, 'rust', 2, 4).e(13, 13, 8, 6, 'rust', 2, 5).f(8, 20, 9, 1, 'rust', 1).f(12, 23, 11, 1, 'rust', 1).d('rust', 5, [9, 11], [10, 10], [7, 18]),
  'quartz-sand': (g) => void (heap(g, 'straw', 4), g.over((g) => g.p([[18, 23], [29, 12], [31, 15], [23, 27]], 'wood', 3))),
  limestone(g) {
    g.p([[4, 13], [12, 7], [28, 9], [28, 21], [20, 27], [4, 25]], 'bone', 3, 0).p([[4, 13], [12, 7], [28, 9], [20, 15]], 'bone', 5, 0).p([[20, 15], [28, 9], [28, 21], [20, 27]], 'bone', 2, 0);
    g.f(5, 18, 15, 1, 'bone', 2).f(5, 22, 15, 1, 'bone', 2).o(11, 20, 2.5, 2.5, 1.2, 'bone', 1).d('bone', 1, [11, 20]);
  },
  coal: (g) => void (coal(g, 11, 3, 15, 13), coal(g, 3, 12, 15, 15), coal(g, 16, 15, 13, 13)),
  'copper-ore': (g) => void (stone(g, 4, 6, 24, 21), g.p([[9, 10], [14, 8], [16, 12], [11, 15]], 'rust', 4).p([[17, 17], [23, 14], [25, 19], [19, 22]], 'rust', 4).p([[8, 19], [13, 18], [13, 22], [9, 23]], 'verdi', 4).d('verdi', 5, [17, 11], [18, 12], [15, 23], [16, 23])),
  'tin-ore': (g) => void (stone(g, 4, 7, 24, 20), g.p([[8, 15], [11, 9], [15, 11], [14, 17]], 'wood', 2).p([[17, 20], [19, 13], [24, 14], [23, 21]], 'wood', 2).d('steel', 5, [11, 11], [12, 12], [20, 15], [21, 16]).d('wood', 4, [10, 14], [19, 18])),
  'iron-ore': (g) => void (stone(g, 4, 6, 24, 21, 'rust', 3), g.p([[9, 13], [14, 11], [15, 17], [10, 18]], 'coal', 3).p([[18, 18], [23, 16], [23, 22], [19, 23]], 'coal', 2).d('rust', 5, [15, 9], [16, 9], [8, 21], [9, 21])),
  galena(g) {
    const cube = (x: number, y: number, s: number): Pic => g.over((g) => g.p([[x, y + s * 0.3], [x + s * 0.5, y], [x + s, y + s * 0.3], [x + s * 0.5, y + s * 0.6]], 'steel', 5, 0).p([[x, y + s * 0.3], [x + s * 0.5, y + s * 0.6], [x + s * 0.5, y + s * 1.2], [x, y + s * 0.9]], 'steel', 3, 0).p([[x + s * 0.5, y + s * 0.6], [x + s, y + s * 0.3], [x + s, y + s * 0.9], [x + s * 0.5, y + s * 1.2]], 'steel', 2, 0));
    cube(13, 3, 14);
    cube(3, 10, 13);
    cube(15, 15, 11);
  },
  pyrite(g) {
    for (const [x, y, s] of [[14, 4, 12], [4, 9, 13], [15, 16, 11]] as const) g.over((g) => g.p([[x, y + 3], [x + 3, y], [x + s, y], [x + s - 3, y + 3]], 'straw', 5, 0).b(x, y + 3, s - 3, s - 3, 'straw', 3).p([[x + s - 3, y + 3], [x + s, y], [x + s, y + s - 3], [x + s - 3, y + s]], 'straw', 2, 0).f(x + 2, y + 6, s - 7, 1, 'straw', 4));
  },
  quartz(g) {
    for (const [x, y, w, h, t] of [[18, 10, 7, 18, 3], [5, 14, 7, 14, 3], [11, 3, 9, 25, 4]] as const)
      g.over((g) => g.p([[x, y + w * 0.7], [x + w * 0.45, y], [x + w, y + w * 0.7], [x + w, y + h], [x, y + h]], 'woad', t, 0).p([[x, y + w * 0.7], [x + w * 0.45, y], [x + w * 0.45, y + h], [x, y + h]], 'bone', 5, 0).p([[x + w * 0.45, y], [x + w * 0.75, y + w * 0.5], [x + w * 0.75, y + h], [x + w * 0.45, y + h]], 'woad', t + 1, 0));
    g.over((g) => g.p([[3, 29], [5, 25], [27, 25], [29, 29]], 'stone', 2));
  },
  salt: (g) => void (bowl(g, 'bone', 4), g.over((g) => g.p([[7, 15], [11, 9], [16, 6], [21, 9], [25, 15], [16, 18]], 'bone', 4).p([[16, 6], [11, 9], [9, 13], [15, 12]], 'bone', 5, 0)), g.d('bone', 2, [19, 11], [21, 13], [17, 14], [13, 15])),
  bone: (g) => void g.l(9, 23, 22, 10, 5, 'bone', 4).e(8, 21, 3.5, 3.5, 'bone', 2, 5).e(11, 25, 3.5, 3.5, 'bone', 2, 5).e(21, 7.5, 3.5, 3.5, 'bone', 2, 5).e(24.5, 11, 3.5, 3.5, 'bone', 2, 5),
  'raw-hide': (g) => void g.p([[4, 6], [9, 8], [15, 5], [22, 8], [28, 5], [26, 13], [28, 20], [27, 28], [21, 25], [16, 28], [10, 25], [4, 28], [6, 20], [4, 13]], 'wood', 3).p([[11, 11], [20, 11], [21, 21], [11, 21]], 'flesh', 4, 0).f(13, 13, 5, 1, 'flesh', 5).f(13, 18, 6, 1, 'flesh', 3),
  feather: (g) => void g.p([[7, 25], [9, 15], [17, 7], [27, 3], [26, 12], [19, 20]], 'steel', 4).p([[7, 25], [26, 4], [26, 12], [19, 20]], 'steel', 3, 0).l(4, 29, 25, 5, 1.2, 'bone', 5).f(12, 11, 2, 2, 'bone', 0).cut(11, 12, 2, 1).cut(21, 16, 2, 1),
  tallow: (g) => void (g.p([[4, 15], [10, 9], [25, 10], [28, 15], [28, 23], [22, 27], [5, 26]], 'bone', 4).p([[4, 15], [10, 9], [25, 10], [28, 15], [22, 17]], 'bone', 5, 0), g.f(7, 20, 13, 1, 'flesh', 4).f(10, 23, 9, 1, 'flesh', 4), g.over((g) => g.b(13, 9, 4, 18, 'straw', 2))),
  'raw-wool'(g) {
    for (const [x, y, r] of [[10, 12, 6], [20, 11, 7], [8, 20, 6], [23, 20, 6], [16, 21, 8], [15, 14, 6]] as const) g.e(x, y, r, r - 0.5, 'bone', 2, 5);
    g.o(14, 18, 2, 2, 1, 'bone', 2, 0, 220).o(21, 13, 2, 2, 1, 'bone', 2, 0, 220).o(20, 22, 2, 2, 1, 'bone', 2, 0, 220);
  },
  // A bundle of cords, tied in the middle.
  sinew: (g) => void ([[5, 9, 27, 6], [4, 14, 28, 12], [4, 19, 28, 19], [5, 24, 27, 26]].forEach(([x, y, x2, y2], i) => g.over((g) => g.c([[x!, y!], [16, 15 + i * 0.8], [x2!, y2!]], 2, 'flesh', i % 2 ? 4 : 5))), g.over((g) => g.b(13, 11, 5, 11, 'rust', 3).f(13, 14, 5, 1, 'rust', 1).f(13, 18, 5, 1, 'rust', 1))),
  beeswax(g) {
    g.p([[3, 12], [17, 6], [29, 11], [29, 20], [15, 27], [3, 21]], 'lamp', 3).p([[3, 12], [17, 6], [29, 11], [15, 18]], 'lamp', 5, 0).p([[15, 18], [29, 11], [29, 20], [15, 27]], 'lamp', 2, 0);
    for (const [x, y] of [[9, 12], [14, 10], [19, 9], [13, 14], [18, 13], [23, 12]] as const) g.f(x, y - 1, 3, 2, 'lamp', 3);
  },
  venom: (g) => void bottle(g, 'leaf', { glass: 'bone', full: 0.5, cap: ['bone', 3], mark: (g) => g.c([[23, 4], [27, 8], [27, 14]], 1.8, 'bone', 5).d('leaf', 5, [27, 17], [27, 18]) }),
  'flax-stem'(g) {
    for (let i = 0; i < 5; i++) {
      g.c([[10 + i * 2.4, 29], [14 + i * 0.8, 19], [7 + i * 4.3, 9]], 1.4, 'straw', i % 2 ? 5 : 4);
      g.e(7 + i * 4.3, 7 + (i % 2) * 2, 2.4, 2.4, 'woad', 3, 5);
    }
    g.over((g) => g.b(11, 18, 10, 3, 'wood', 3));
  },
  saltpetre(g) {
    g.p([[4, 28], [6, 22], [26, 22], [28, 28]], 'rust', 2);
    for (const [x, y, t] of [[7, 13, 5], [11, 7, 5], [15, 4, 5], [19, 8, 4], [23, 12, 4], [26, 17, 3], [4, 18, 4]] as const) g.l(16, 24, x, y, 2.4, 'bone', t, 1);
  },
  'willow-bark': (g) => void g.p([[6, 7], [12, 3], [14, 24], [9, 29]], 'wood', 3).over((g) => g.p([[13, 5], [21, 3], [21, 26], [15, 28]], 'straw', 3).f(15, 8, 1, 15, 'straw', 4)).over((g) => g.p([[21, 9], [27, 7], [26, 25], [22, 27]], 'wood', 3).f(23, 12, 1, 10, 'wood', 2)).over((g) => g.b(5, 15, 23, 3, 'leaf', 3)),
  'dye-plants'(g) {
    for (const [x, y, r] of [[8, 10, 'lamp'], [16, 5, 'plum'], [24, 9, 'woad'], [12, 14, 'rust'], [21, 15, 'lamp']] as const) g.c([[x, y], [16, 27]], 1.2, 'leaf', 3).e(x, y, 3.4, 3.2, r, 3, 5).d('bone', 5, [x - 0.5, y - 0.5]);
    g.p([[9, 21], [15, 23], [14, 27]], 'leaf', 4).p([[24, 22], [17, 24], [18, 28]], 'leaf', 3);
  },
  hay(g) {
    const roll = dice(4);
    g.p([[3, 27], [5, 17], [10, 9], [18, 6], [25, 12], [29, 20], [28, 28]], 'straw', 3, 0);
    for (let i = 0; i < 26; i++) g.at(6 + roll(20), 12 + roll(15), roll(70) - 35 + 60, 1, (g) => g.l(-4, 0, 4, 0, 1, 'straw', 2 + (i % 4)));
  },
  silver: (g) => void (stone(g, 4, 15, 24, 13, 'coal', 2), g.c([[15, 21], [14, 14], [9, 10], [8, 4]], 2, 'steel', 5).c([[14, 14], [20, 10], [19, 4]], 2, 'steel', 4).c([[20, 10], [26, 8]], 1.8, 'steel', 5).c([[9, 10], [4, 12]], 1.6, 'steel', 4).f(9, 20, 5, 2, 'steel', 4)),
  'scrap-iron': (g) => void g.p([[3, 20], [8, 6], [15, 9], [12, 25]], 'rust', 3).over((g) => g.p([[11, 27], [14, 13], [27, 9], [29, 20], [20, 28]], 'steel', 3).p([[20, 28], [29, 20], [26, 17]], 'rust', 3, 0).o(19, 18, 2.4, 2.4, 1.4, 'steel', 1)).over((g) => g.at(20, 7, 25, 1, (g) => g.b(-8, -2, 16, 4, 'rust', 4).d('coal', 0, [-6, -1], [4, -1]))),
  'old-cable': (g) => void (coil(g, 'coal', { w: 3, turns: 2, tone: 4, end: false }), g.over((g) => g.c([[23, 17], [27, 22], [24, 26]], 3, 'coal', 4)), g.l(24, 26, 17, 29, 1.6, 'rust', 5).l(24, 25, 18, 24, 1.4, 'rust', 4).l(24, 26, 23, 31, 1.6, 'rust', 5)),
  'broken-glass': (g) => void g.p([[4, 24], [9, 7], [14, 18]], 'verdi', 4).p([[9, 7], [14, 18], [10, 16]], 'bone', 5, 0).over((g) => g.p([[13, 27], [17, 4], [24, 14], [21, 26]], 'verdi', 3).p([[17, 4], [19, 15], [16, 22]], 'bone', 5, 0)).over((g) => g.p([[21, 28], [28, 17], [29, 27]], 'verdi', 4).p([[28, 17], [26, 25], [23, 27]], 'bone', 5, 0)),
  'plastic-scrap': (g) => void g.p([[4, 24], [5, 12], [15, 10], [17, 22]], 'woad', 4).over((g) => g.p([[13, 16], [22, 4], [29, 10], [22, 20]], 'lamp', 4).f(20, 9, 3, 1, 'lamp', 5)).over((g) => g.p([[12, 28], [14, 19], [27, 20], [28, 27]], 'bone', 4).o(21, 24, 2, 2, 1, 'bone', 2)),
  'old-tyre'(g) {
    g.e(16, 17, 13, 12, 'coal', 1, 4).e(16, 16, 6.5, 5.6, 'coal', 0, 0).o(16, 16, 7.5, 6.5, 1.4, 'coal', 4);
    for (let i = 0; i < 12; i++) g.at(16, 17, i * 30, 1, (g) => g.b(10.5, -0.8, 2, 1.6, 'coal', 1, 0));
    g.p([[11, 15], [16, 12], [21, 15], [16, 17]], 'leaf', 1, 0);
  },
  rag: (g) => void g.p([[4, 9], [11, 4], [19, 8], [27, 5], [28, 15], [24, 20], [28, 27], [19, 25], [13, 29], [10, 23], [3, 23], [7, 15]], 'woad', 3).p([[11, 4], [19, 8], [15, 19], [9, 14]], 'woad', 4, 0).p([[24, 20], [28, 27], [19, 25], [15, 19]], 'woad', 2, 0).over((g) => g.b(17, 11, 6, 6, 'rust', 4)),
};

// ---- Things taken from ruins, and workshop goods -------------------------------------------------------------------------
const PARTS: Book = {
  'dead-board': (g) => void (board(g, 'pine', 2), chip(g, 9, 11, 6, 7), g.b(19, 10, 5, 8, 'bone', 2), g.p([[22, 7], [28, 7], [28, 15], [24, 13], [25, 10]], 'coal', 1, 0), g.f(7, 20, 9, 1, 'coal', 1).d('rust', 3, [18, 20], [19, 21], [20, 21])),
  'dead-phone': (g) => void g.at(16, 16, 12, 1, (g) => g.p([[-7, -13], [7, -13], [8, -12], [8, 12], [7, 13], [-7, 13], [-8, 12], [-8, -12]], 'coal', 2).b(-6, -10, 12, 19, 'steel', 1).p([[-6, -10], [3, -10], [-6, 2]], 'steel', 2, 0).c([[2, -10], [-1, -4], [3, 0], [0, 9]], 1, 'bone', 4).c([[-1, -4], [-6, -2]], 1, 'bone', 4).f(-1.5, 10.6, 3, 1, 'coal', 4)),
  handset(g) {
    g.c([[7, 18], [6, 23], [9, 29], [12, 23], [15, 29], [18, 23], [21, 29], [24, 23], [27, 29], [30, 26]], 1.3, 'steel', 4);
    g.over((g) => g.at(16, 11, -24, 1, (g) => g.b(-11, -6, 22, 5.4, 'coal', 3).f(-9, -5.4, 18, 1, 'steel', 4))).over((g) => g.at(16, 11, -24, 1, (g) => g.e(-10, 0, 5.6, 5.6, 'coal', 2, 4).e(-10, 1, 3, 3, 'coal', 1, 1))).over((g) => g.at(16, 11, -24, 1, (g) => g.e(10, 0, 5.6, 5.6, 'coal', 2, 4).e(10, 1, 3, 3, 'coal', 1, 1)));
    g.at(16, 11, -24, 1, (g) => g.c([[-14.6, -1], [-12.5, -4.4], [-9, -5.2]], 1, 'steel', 4).c([[6, -3.4], [9, -5], [12, -4.6]], 1, 'steel', 4).d('steel', 4, [-11, 0], [-9, 0], [-10, 2], [9, 0], [11, 0], [10, 2]));
  },
  'dead-car-battery': (g) => void g.b(4, 11, 24, 17, 'coal', 2).f(4, 11, 24, 3, 'coal', 4).b(7, 7, 5, 4, 'steel', 3).b(20, 7, 5, 4, 'rust', 3).f(8, 18, 16, 6, 'straw', 3).f(10, 20, 4, 1, 'coal', 1).f(19, 20, 3, 1, 'coal', 1).e(8, 11, 4, 2.5, 'verdi', 4, 5).d('verdi', 5, [6, 14], [7, 15], [10, 14]),
  alternator: (g) => void (g.b(24, 13, 6, 5, 'steel', 4), g.e(15, 16, 12, 12, 'steel', 1, 4), g.o(15, 16, 7.5, 7.5, 3, 'rust', 3), g.e(15, 16, 4, 4, 'steel', 3, 5), g.b(6, 3, 5, 4, 'steel', 3), g.d('coal', 0, [14, 15], [15, 15], [14, 16], [15, 16])),
  magnet: (g) => void (g.over((g) => g.o(16, 15, 9, 9, 6, 'steel', 4, 180, 360).b(4, 15, 6, 8, 'steel', 4).b(22, 15, 6, 8, 'steel', 4)), g.b(4, 23, 6, 5, 'bone', 5).b(22, 23, 6, 5, 'woad', 3), g.d('bone', 5, [14, 25], [16, 24], [18, 25], [15, 27], [17, 27])),
  'glass-fibre'(g) {
    for (let i = 0; i < 7; i++) g.c([[7 + i * 3, 29], [12 + i * 1.4, 17], [3 + i * 4.3, 4 + Math.abs(i - 3)]], 1.2, i % 2 ? 'verdi' : 'bone', 5);
    g.over((g) => g.b(11, 16, 11, 4, 'coal', 3));
  },
  'aluminium-scrap': (g) => void g.p([[4, 27], [7, 9], [14, 12], [13, 26]], 'steel', 5).f(6, 14, 7, 1, 'woad', 4).over((g) => g.p([[13, 14], [25, 5], [29, 11], [18, 20]], 'steel', 4).l(15, 15, 26, 7, 1, 'bone', 5)).over((g) => g.p([[15, 29], [17, 20], [28, 20], [26, 28]], 'steel', 4).f(18, 23, 8, 1, 'steel', 2)),
  'titanium-scrap': (g) => void g.p([[3, 23], [10, 6], [19, 3], [16, 18]], 'plum', 3).p([[10, 6], [19, 3], [14, 13]], 'plum', 5, 0).over((g) => g.p([[12, 28], [18, 13], [29, 10], [27, 24]], 'plum', 2).p([[18, 13], [29, 10], [20, 21]], 'steel', 5, 0).d('coal', 0, [22, 22], [25, 21])),
  bearing(g) {
    g.o(16, 16, 11, 11, 4.5, 'steel', 4).e(16, 16, 9, 9, 'coal', 1, 1);
    for (let i = 0; i < 8; i++) g.at(16, 16, i * 45, 1, (g) => g.e(7, 0, 2, 2, 'steel', 3, 5));
    g.o(16, 16, 4, 4, 2.6, 'steel', 4).e(16, 16, 2.6, 2.6, 'coal', 0, 0);
  },
  spring(g) {
    for (let y = 6; y < 26; y += 4) g.over((g) => g.l(9, y + 3, 23, y, 2.6, 'steel', 4));
    g.over((g) => g.l(8, 28, 24, 28, 2, 'steel', 4)).over((g) => g.l(8, 3.5, 24, 3.5, 2, 'steel', 4));
  },
  lens: (g) => void g.e(16, 16, 12, 12, 'coal', 2, 4).e(16, 16, 9.5, 9.5, 'woad', 3, 5).e(13, 12.5, 4, 3, 'bone', 5, 5).o(16, 16, 8, 8, 1.3, 'plum', 4, 10, 110),
  'razor-blade': (g) => void g.at(16, 16, -28, 1, (g) => g.b(-13, -7, 26, 14, 'woad', 3).f(-13, -7, 26, 2, 'steel', 5).f(-13, 5, 26, 2, 'steel', 4).f(-8, -1, 16, 2, 'coal', 0).e(-6, 0, 2, 2, 'coal', 0, 0).e(6, 0, 2, 2, 'coal', 0, 0).e(0, 0, 2, 2, 'coal', 0, 0)),
  'cracked-solar-cell': (g) => void (g.p([[5, 4], [27, 4], [27, 19], [22, 21], [24, 27], [5, 27]], 'woad', 2).f(5, 11, 22, 1, 'steel', 4).f(5, 19, 20, 1, 'steel', 4).f(12, 4, 1, 23, 'steel', 3).f(20, 4, 1, 22, 'steel', 3), g.c([[27, 15], [20, 14], [16, 20], [9, 19], [5, 24]], 1.2, 'bone', 5).c([[16, 20], [17, 27]], 1, 'bone', 5)),
  'lithium-cell': (g) => void g.at(16, 16, 38, 1, (g) => g.b(-6, -11, 12, 23, 'verdi', 3).f(-6, -7, 12, 2, 'bone', 4).b(-3, -14, 6, 3, 'steel', 4).f(-4, -3, 2, 12, 'verdi', 5).f(3, -3, 2, 12, 'verdi', 2).f(-1, 1, 3, 1, 'bone', 5).f(0, 0, 1, 3, 'bone', 5)),
  'lora-chip': (g) => void (chip(g, 8, 8, 16, 16), g.at(0, 0, 0, 1, (g) => { for (let x = 9; x < 23; x += 2) g.f(x, 5, 1, 3, 'steel', 4).f(x, 24, 1, 3, 'steel', 4); }), g.b(8, 8, 16, 16, 'coal', 2).d('coal', 5, [10, 10]), g.f(11, 11, 10, 10, 'coal', 3), [13, 16, 19].forEach((x, i) => g.f(x - 0.5, 19 - i * 3, 2, 1 + i * 3, 'bone', 5))),
  microcontroller(g) {
    for (let x = 6; x < 27; x += 3) g.f(x, 8, 1.6, 4, 'steel', 5).f(x, 21, 1.6, 4, 'steel', 4);
    g.b(4, 11, 25, 11, 'coal', 2).e(5, 16.5, 2, 2, 'coal', 0, 0).f(10, 14, 12, 1, 'bone', 3).f(10, 17, 8, 1, 'bone', 3).f(4, 11, 25, 1, 'coal', 4);
  },
  'power-transistor': (g) => void g.p([[8, 3], [24, 3], [25, 5], [25, 12], [7, 12], [7, 5]], 'steel', 4).e(16, 7.5, 2.6, 2.6, 'coal', 0, 0).b(7, 12, 18, 10, 'coal', 2).f(9, 15, 9, 1, 'bone', 3).f(9, 17, 6, 1, 'bone', 3).b(9, 22, 2, 7, 'steel', 4).b(15, 22, 2, 7, 'steel', 4).b(21, 22, 2, 7, 'steel', 4),
  pencil: (g) => void g.at(16, 16, 45, 1, (g) => g.b(-3, -9, 6, 18, 'lamp', 4).f(1, -9, 2, 18, 'lamp', 2).b(-3, -14, 6, 3, 'flesh', 4).b(-3, -11.5, 6, 2.5, 'steel', 4).p([[-3, 9], [3, 9], [0.7, 14], [-0.7, 14]], 'straw', 5, 0).p([[-1, 13], [1, 13], [0, 16]], 'coal', 1, 0)),
  paper: (g) => void g.at(17, 15, 8, 1, (g) => g.b(-9, -11, 19, 23, 'bone', 3)).over((g) => g.p([[5, 4], [19, 4], [24, 9], [24, 28], [5, 28]], 'bone', 5).p([[19, 4], [24, 9], [19, 9]], 'bone', 3, 0).f(8, 13, 12, 1, 'bone', 3).f(8, 17, 12, 1, 'bone', 3).f(8, 21, 8, 1, 'bone', 3)),
  'stale-petrol': (g) => void jerrycan(g, 'rust', (g) => g.p([[15, 14], [18, 19], [18, 22], [16, 24], [13, 24], [12, 21]], 'lamp', 4)),
  'hard-drive': (g) => void g.b(6, 3, 20, 26, 'steel', 4).f(7, 25, 18, 3, 'pine', 3).e(16, 13, 8, 8, 'steel', 2, 5).e(16, 13, 2, 2, 'coal', 1, 2).over((g) => g.l(24, 23, 17, 14, 2, 'steel', 5)).d('coal', 1, [7, 4], [24, 4], [7, 23], [24, 23]),
  'ferrite-core'(g) {
    g.o(16, 16, 9, 9, 7, 'coal', 3);
    for (const a of [200, 225, 250, 275, 300]) g.at(16, 16, a, 1, (g) => g.l(5, 0, 13.4, 0, 1.8, 'rust', 5));
    g.c([[6, 14], [3, 20], [3, 27]], 1.2, 'rust', 5).c([[21, 7], [27, 4], [29, 7]], 1.2, 'rust', 5);
  },
  'vacuum-tube': (g) => void g.p([[10, 22], [9, 10], [12, 4], [16, 2], [20, 4], [23, 10], [22, 22]], 'verdi', 3).f(13, 9, 6, 10, 'steel', 3).f(15, 8, 2, 12, 'lamp', 4).d('lamp', 5, [15, 11], [16, 13], [15, 15]).p([[11, 9], [13, 5], [13, 17], [11, 18]], 'bone', 5, 0).e(16, 4.5, 3, 1.5, 'coal', 2, 3).b(9, 21, 14, 5, 'coal', 3).f(11, 26, 1, 3, 'steel', 5).f(14, 26, 1, 3, 'steel', 5).f(17, 26, 1, 3, 'steel', 5).f(20, 26, 1, 3, 'steel', 5),
  'aramid-cloth'(g) {
    cloth(g, 'straw', 3, 4);
    for (let y = 15; y < 27; y += 2) for (let x = 6 + ((y >> 1) % 2) * 2; x < 26; x += 4) g.d('straw', 2, [x, y]);
  },
  plank(g) {
    for (const [x, y] of [[7, 4], [4, 12], [6, 20]] as const)
      g.over((g) => g.p([[x, y + 2], [x + 2, y], [x + 21, y], [x + 21, y + 5], [x + 19, y + 7], [x, y + 7]], 'wood', 4).f(x, y + 5, 19, 2, 'wood', 2).f(x + 5, y + 2, 7, 1, 'wood', 3).f(x + 13, y + 3, 4, 1, 'wood', 3).d('wood', 1, [x + 2, y + 3], [x + 17, y + 3]));
  },
  cord: (g) => void coil(g, 'straw', { w: 1.8, turns: 2, tone: 4 }),
  rope(g) {
    coil(g, 'straw', { w: 3.6, turns: 3, tone: 3 });
    for (let i = 0; i < 9; i++) g.d('straw', 1, [6 + i * 2, 25 - Math.abs(4 - i)], [6 + i * 2, 21 - Math.abs(4 - i)]);
  },
  thread: (g) => void reel(g, 'flesh', 'wood', 4),
  'linen-cloth': (g) => void cloth(g, 'bone', 3, 4),
  'wool-cloth': (g) => void (cloth(g, 'verdi', 2, 3), g.f(5, 15, 22, 2, 'bone', 4).f(5, 24, 22, 2, 'bone', 4)),
  leather: (g) => void g.p([[5, 8], [21, 4], [28, 9], [26, 26], [9, 29], [4, 22]], 'rust', 3).over((g) => g.p([[5, 8], [9, 5], [14, 9], [13, 27], [7, 28], [4, 22]], 'rust', 4).f(6, 11, 1, 13, 'rust', 5)).d('bone', 4, [24, 11], [24, 14], [24, 17], [23, 20], [23, 23]),
  charcoal(g) {
    for (const [x, y, a] of [[10, 22, -50], [21, 21, -130], [16, 11, -20]] as const) g.over((g) => g.at(x, y, a, 1, (g) => g.l(-10, 0, 9, 0, 6, 'coal', 3).f(-10, -3, 4, 6, 'wood', 3).f(-6, -2.5, 13, 1, 'steel', 4).f(-2, 0, 1, 3, 'coal', 1).f(3, 0, 1, 3, 'coal', 1).e(9, 0, 2, 3.2, 'stone', 4, 5)));
    g.d('bone', 3, [11, 27], [20, 28], [14, 28]);
  },
  brick(g) {
    g.p([[3, 14], [17, 8], [29, 13], [15, 20]], 'rust', 4, 0).p([[3, 14], [15, 20], [15, 28], [3, 21]], 'rust', 3, 0).p([[15, 20], [29, 13], [29, 21], [15, 28]], 'rust', 2, 0);
    for (const x of [11, 16, 21]) g.e(x, 14.3, 1.8, 1.1, 'rust', 1, 1);
  },
  glass: (g) => void g.p([[6, 7], [24, 3], [26, 24], [8, 29]], 'verdi', 4).p([[9, 9], [14, 8], [11, 18]], 'bone', 5, 0).p([[20, 7], [22, 6.6], [13, 25], [11, 25.4]], 'bone', 5, 0).p([[24, 3], [27, 5], [29, 23], [26, 24]], 'verdi', 2, 0),
  quicklime: (g) => void (heap(g, 'bone', 4, 3), stone(g, 6, 15, 9, 8, 'bone', 4), stone(g, 16, 18, 10, 9, 'bone', 4)),
  mortar: (g) => void (g.p([[3, 20], [24, 20], [28, 24], [25, 29], [5, 29]], 'wood', 3), g.p([[5, 20], [8, 14], [14, 11], [21, 15], [24, 21]], 'stone', 4).f(9, 15, 7, 1, 'stone', 5), g.over((g) => g.p([[14, 16], [22, 9], [25, 13], [19, 19]], 'steel', 4).l(23, 11, 29, 4, 3, 'wood', 3))),
  'copper-ingot': (g) => void ingot(g, 4, 9, 'rust', 3, 18),
  'tin-ingot': (g) => void (ingot(g, 9, 5, 'steel', 4, 10), ingot(g, 3, 14, 'steel', 4, 10)),
  'lead-ingot': (g) => void g.p([[6, 9], [26, 9], [30, 14], [2, 14]], 'stone', 4, 0).p([[2, 14], [30, 14], [26, 26], [6, 26]], 'stone', 2).f(3, 14, 26, 1, 'stone', 3).b(8, 16, 16, 9, 'stone', 1, -1).rows(10, 18, { x: ['stone', 4] }, ['xxx..x..', 'x..x.x..', 'xxx..xx.', 'x....x.x', 'x....xx.']),
  'bronze-ingot': (g) => void (ingot(g, 2, 15, 'lamp', 2, 17), ingot(g, 5, 6, 'lamp', 2, 15)),
  'iron-ingot': (g) => void g.over((g) => g.at(15, 20, -25, 1, (g) => g.b(-13, -3.5, 26, 7, 'coal', 4).f(-12, -2.5, 24, 1, 'coal', 5))).over((g) => g.at(17, 12, -25, 1, (g) => g.b(-13, -3.5, 26, 7, 'coal', 4).f(-12, -2.5, 24, 1, 'coal', 5).d('rust', 4, [3, 1], [4, 1], [-7, 1]))),
  'steel-ingot': (g) => void (ingot(g, 2, 15, 'steel', 3, 9), ingot(g, 14, 15, 'steel', 3, 9), ingot(g, 8, 5, 'steel', 3, 10)),
  'aluminium-ingot': (g) => void g.p([[3, 12], [9, 7], [29, 7], [23, 12]], 'steel', 5, 0).b(3, 12, 20, 6, 'steel', 4).p([[23, 12], [29, 7], [29, 13], [23, 18]], 'steel', 3, 0).b(6, 18, 14, 9, 'steel', 4).p([[20, 18], [26, 14], [26, 22], [20, 27]], 'steel', 2, 0).f(9, 21, 7, 1, 'woad', 3),
  'titanium-plate': (g) => void g.p([[5, 8], [25, 4], [28, 24], [8, 28]], 'plum', 4).p([[7, 10], [15, 8.4], [11, 22], [9, 23]], 'plum', 5, 0).d('coal', 0, [8, 10], [23, 7], [25, 22], [10, 25]).f(13, 15, 8, 1, 'plum', 2).f(14, 18, 6, 1, 'plum', 2),
  nails(g) {
    for (const [x, a] of [[8, 8], [16, -3], [24, 5]] as const) g.over((g) => g.at(x, 17, a, 1, (g) => g.l(0, -8, 0, 11, 2.6, 'steel', 4, 0.6).b(-3.4, -11, 6.8, 3, 'steel', 4)));
  },
  screws(g) {
    for (const [x, a] of [[9, 8], [22, -8]] as const)
      g.over((g) => g.at(x, 16, a, 1, (g) => {
        g.p([[-2.5, -7], [2.5, -7], [2, 9], [0, 13], [-2, 9]], 'steel', 4);
        for (let i = -4; i < 10; i += 3) g.f(-2.6, i, 5.2, 1, 'steel', 1);
        g.p([[-5.4, -11], [5.4, -11], [3, -6.6], [-3, -6.6]], 'steel', 4).f(-2, -11, 4, 1.4, 'coal', 1);
      }));
  },
  'copper-wire': (g) => void coil(g, 'rust', { w: 3, turns: 2, tone: 4 }),
  'enamelled-wire': (g) => void reel(g, 'rust', 'coal', 4),
  solder: (g) => void (reel(g, 'steel', 'woad', 4), g.f(12, 14, 9, 7, 'bone', 5).f(14, 16, 5, 1, 'coal', 2).f(14, 18, 3, 1, 'coal', 2)),
  'steel-tube'(g) {
    for (const [x, y] of [[12, 8], [17, 15], [8, 17]] as const) g.over((g) => g.l(x - 6, y + 8, x + 10, y - 4, 6, 'steel', 3).e(x + 10, y - 4, 2.6, 3.2, 'steel', 5, 5).e(x + 10, y - 4, 1.4, 2, 'coal', 0, 0));
  },
  'steel-cable'(g) {
    coil(g, 'steel', { w: 3.2, turns: 3, tone: 3, end: false });
    for (let i = 0; i < 9; i++) g.d('steel', 1, [6 + i * 2, 24 - Math.abs(4 - i)], [6 + i * 2, 20 - Math.abs(4 - i)]);
    g.over((g) => g.o(24, 25, 3, 3, 2, 'steel', 4)).over((g) => g.b(19, 20, 5, 3, 'lamp', 4));
  },
  gear(g) {
    for (let i = 0; i < 8; i++) g.at(16, 16, i * 45 + 22, 1, (g) => g.b(8, -2.5, 5, 5, 'steel', 4));
    g.e(16, 16, 10, 10, 'steel', 2, 5).o(16, 16, 6, 6, 1.4, 'steel', 2).e(16, 16, 3, 3, 'coal', 0, 0);
  },
  'rubber-sheet': (g) => void g.p([[4, 10], [20, 6], [28, 18], [11, 26]], 'coal', 3).over((g) => g.l(4, 11, 11, 26, 6, 'coal', 3).e(11, 26, 2.8, 2.8, 'coal', 4, 5).d('coal', 0, [10, 25])).f(15, 11, 6, 1, 'coal', 5),
  sulphur: (g) => void (heap(g, 'lamp', 4, 6), stone(g, 9, 14, 13, 10, 'straw', 4), g.d('lamp', 5, [12, 17], [13, 16])),
  acid: (g) => void bottle(g, 'leaf', { cap: ['coal', 3], label: ['lamp', 4], mark: (g) => g.p([[16, 19], [20, 24], [12, 24]], 'coal', 1, 0).f(15.5, 20.5, 1, 2, 'lamp', 5) }),
  alcohol: (g) => void bottle(g, 'bone', { cap: ['woad', 3], label: ['woad', 3], mark: (g) => g.p([[16, 18], [19, 22], [18, 24], [14, 24], [13, 22]], 'lamp', 5, 0), glass: 'steel' }),
  // A keg without its lid, and what has run out of it.
  gunpowder(g) {
    g.over((g) => g.p([[8, 6], [24, 6], [26, 14], [24, 24], [8, 24], [6, 14]], 'wood', 4).f(12, 7, 1, 17, 'wood', 2).f(19, 7, 1, 17, 'wood', 2).f(7, 11, 19, 2, 'coal', 4).f(7, 19, 18, 2, 'coal', 4).e(16, 6, 8, 3.2, 'wood', 4, 5).e(16, 6.4, 6.2, 2, 'coal', 0, 1));
    g.over((g) => g.p([[2, 30], [8, 23], [14, 20], [20, 23], [28, 30]], 'coal', 2, 0).c([[3, 28], [8, 23], [14, 20], [17, 21]], 1, 'steel', 3)).d('steel', 4, [10, 25], [15, 24], [19, 27], [7, 28], [13, 28]).d('coal', 4, [12, 26], [17, 25], [22, 28]);
  },
  'bone-glue': (g) => void (jar(g, 'straw', 'wood', { tie: false }), g.over((g) => g.l(18, 9, 24, 1, 2.6, 'wood', 4)), g.p([[8, 12], [12, 12], [12, 20], [10, 22], [8, 18]], 'lamp', 4)),
  oilcloth: (g) => void (g.over((g) => g.l(5, 20, 27, 12, 11, 'lamp', 3)), g.e(27, 12, 3, 5.4, 'lamp', 4, 5).o(27, 12, 1.5, 3, 1, 'lamp', 2), g.over((g) => g.at(13, 17, -20, 1, (g) => g.b(-1.5, -6, 3, 12, 'coal', 3))).d('bone', 5, [18, 11], [19, 11], [8, 15], [9, 15])),
  'composite-sheet'(g) {
    g.p([[4, 12], [18, 5], [29, 12], [15, 20]], 'stone', 4, 0).p([[4, 12], [15, 20], [15, 27], [4, 19]], 'stone', 3, 0).p([[15, 20], [29, 12], [29, 19], [15, 27]], 'stone', 1, 0);
    for (const y of [2, 4.5]) g.l(4, 12 + y, 15, 20 + y, 1, 'straw', 4).l(15, 20 + y, 29, 12 + y, 1, 'straw', 2);
    g.l(10, 11, 20, 16, 1, 'stone', 5).l(14, 8.5, 24, 14, 1, 'stone', 5);
  },
  fletching: (g) => void [0, 1, 2].forEach((i) => g.over((g) => g.at(9 + i * 7, 16, 12, 1, (g) => g.p([[-3, -10], [0, -13], [3, -9], [3, 8], [0, 12], [-3, 7]], i === 1 ? 'rust' : 'bone', 4).l(0, -13, 0, 15, 1, 'wood', 3).l(0, 0, 3, -4, 1, 'bone', 2).l(0, 4, -3, 1, 1, 'bone', 2)))),
  earphone: (g) => void (g.c([[12, 14], [6, 20], [10, 27], [20, 28], [27, 24]], 1.4, 'straw', 4), g.at(18, 11, 25, 1, (g) => g.e(0, 0, 9, 8, 'coal', 2, 4).e(1, 0, 5, 4.6, 'coal', 1, 2).o(1, 0, 5, 4.6, 1, 'steel', 4).d('coal', 0, [0, -1], [2, -1], [1, 1]))),
  'tuning-coil'(g) {
    g.over((g) => g.b(3, 24, 26, 4, 'wood', 3)).over((g) => g.l(5, 16, 27, 16, 12, 'straw', 3));
    for (let x = 7; x < 25; x += 2) g.l(x, 10, x, 22, 1, 'rust', 5);
    g.over((g) => g.l(4, 7, 28, 7, 1.6, 'steel', 4)).over((g) => g.b(15, 5, 4, 6, 'lamp', 4));
  },
  'crystal-detector': (g) => void (g.over((g) => g.b(3, 23, 26, 5, 'wood', 3)), g.over((g) => g.b(5, 15, 9, 8, 'steel', 3)), g.p([[6, 15], [9, 10], [13, 15]], 'steel', 5), g.over((g) => g.b(22, 10, 4, 13, 'lamp', 3)), g.c([[24, 11], [18, 6], [13, 8], [10, 11]], 1.3, 'lamp', 5)),
  'variable-capacitor'(g) {
    for (let i = 0; i < 4; i++) g.over((g) => g.p([[6 + i * 4, 25], [6 + i * 4, 11], [10 + i * 4, 6], [13 + i * 4, 9], [13 + i * 4, 25]], 'steel', 4));
    g.over((g) => g.b(4, 24, 22, 4, 'coal', 3)).over((g) => g.l(23, 15, 30, 15, 2.6, 'lamp', 4));
  },
  'small-parts': (g) => void (g.over((g) => g.at(15, 8, -8, 1, (g) => g.l(-13, 0, 13, 0, 1.2, 'steel', 5).b(-7, -4, 14, 8, 'straw', 4).f(-4.6, -4, 2, 8, 'rust', 2).f(-1, -4, 2, 8, 'coal', 1).f(2.8, -4, 2, 8, 'lamp', 2))), g.l(7, 22, 5, 30, 1.2, 'steel', 5).l(11, 22, 12, 30, 1.2, 'steel', 5).over((g) => g.e(9, 20, 5.4, 5.4, 'lamp', 2, 5)), g.l(21, 26, 21, 31, 1.2, 'steel', 5).l(25, 26, 25, 31, 1.2, 'steel', 5).over((g) => g.b(18.5, 15, 9, 12, 'woad', 3).f(20, 17, 2, 9, 'bone', 4).e(23, 15, 4.5, 1.8, 'steel', 4, 5))),
  transistor(g) {
    for (const [x, y] of [[10, 5], [20, 9]] as const) g.over((g) => g.l(x - 2, y + 9, x - 4, y + 19, 1, 'steel', 5).l(x, y + 9, x, y + 20, 1, 'steel', 5).l(x + 2, y + 9, x + 4, y + 19, 1, 'steel', 5).p([[x - 5, y + 9], [x - 5, y + 3], [x - 2, y], [x + 2, y], [x + 5, y + 3], [x + 5, y + 9]], 'coal', 2).f(x - 3, y + 5, 5, 1, 'bone', 3));
  },
  'quartz-oscillator': (g) => void g.p([[7, 9], [10, 5], [22, 5], [25, 9], [25, 17], [22, 21], [10, 21], [7, 17]], 'steel', 4).p([[10, 9], [22, 9], [22, 17], [10, 17]], 'steel', 3).f(12, 12, 8, 1, 'coal', 2).f(12, 14, 5, 1, 'coal', 2).b(5, 21, 22, 2, 'steel', 4).f(11, 23, 2, 6, 'lamp', 4).f(19, 23, 2, 6, 'lamp', 4),
  'power-stage'(g) {
    for (let x = 5; x < 28; x += 4) g.b(x, 4, 3, 10, 'steel', 4);
    g.b(4, 12, 24, 4, 'steel', 3).b(4, 16, 24, 12, 'pine', 3).b(7, 17, 7, 6, 'coal', 2).b(18, 17, 7, 6, 'coal', 2).o(16, 25, 2, 2, 1.2, 'rust', 5).f(6, 26, 5, 2, 'lamp', 4).f(21, 26, 5, 2, 'lamp', 4);
  },
  speaker: (g) => void g.p([[6, 4], [26, 4], [28, 6], [28, 26], [26, 28], [6, 28], [4, 26], [4, 6]], 'steel', 3).e(16, 16, 10.5, 10.5, 'coal', 1, 3).o(16, 16, 8, 8, 1.5, 'coal', 4).e(16, 16, 4.4, 4.4, 'wood', 2, 5).d('steel', 5, [6, 6], [25, 6], [6, 25], [25, 25]),
  microphone: (g) => void g.at(15, 15, 35, 1, (g) => g.p([[-4, 2], [4, 2], [3, 14], [-3, 14]], 'coal', 3).e(0, -5, 6.5, 7, 'steel', 2, 5).l(-5, -8, 5, -2, 1, 'steel', 1).l(-5, -3, 4, 2, 1, 'steel', 1).l(5, -9, -4, 0, 1, 'steel', 1).b(-5, 0, 10, 3, 'lamp', 4)).over((g) => g.c([[7, 26], [12, 29], [20, 27], [28, 29]], 1.6, 'coal', 4)),
  'etched-board': (g) => void (board(g, 'verdi', 2), g.c([[7, 23], [7, 14], [12, 10], [20, 10]], 1, 'lamp', 4).c([[13, 23], [13, 17], [17, 14], [25, 14]], 1, 'lamp', 4).c([[19, 23], [19, 19], [25, 19]], 1, 'lamp', 4).d('lamp', 5, [20, 9], [21, 10], [25, 13], [25, 18], [26, 19])),
  'lora-module': (g) => void (g.b(5, 5, 21, 23, 'pine', 3), g.b(8, 13, 15, 12, 'steel', 4).f(10, 15, 7, 1, 'steel', 2).f(10, 17, 5, 1, 'steel', 2), g.c([[8, 7], [8, 10], [11, 10], [11, 7], [14, 7], [14, 10], [17, 10], [17, 7], [20, 7], [20, 10], [23, 10]], 1, 'lamp', 4), g.at(0, 0, 0, 1, (g) => { for (let y = 12; y < 27; y += 3) g.d('lamp', 4, [5, y], [25, y]); })),
  'heat-sink'(g) {
    for (let x = 4; x < 28; x += 4) g.over((g) => g.p([[x, 21], [x, 6], [x + 3, 4], [x + 3, 21]], 'steel', 4));
    g.over((g) => g.p([[3, 20], [28, 20], [30, 23], [30, 27], [3, 27]], 'steel', 3)).d('coal', 0, [7, 23], [24, 23]);
  },
  'electric-motor': (g) => void g.l(24, 16, 30, 16, 3, 'steel', 5).l(6, 16, 24, 16, 18, 'woad', 3).at(0, 0, 0, 1, (g) => { for (let y = 9; y < 24; y += 3) g.f(9, y, 12, 1, 'woad', 1); }).b(21, 8, 3, 16, 'steel', 4).b(4, 9, 3, 14, 'steel', 3).b(8, 25, 13, 3, 'coal', 3).f(11, 7, 7, 3, 'coal', 3),
  'charge-controller': (g) => void g.p([[4, 6], [28, 6], [28, 26], [4, 26]], 'woad', 3).b(7, 9, 13, 8, 'verdi', 4).p([[9, 15], [12, 11], [14, 14], [18, 10], [18, 15]], 'verdi', 1, 0).d('lamp', 5, [23, 10], [23, 13]).at(0, 0, 0, 1, (g) => { for (let x = 6; x < 26; x += 4) g.b(x, 21, 3, 4, 'steel', 4); }),
  'sealed-case': (g) => void g.p([[5, 5], [27, 5], [29, 7], [29, 25], [27, 27], [5, 27], [3, 25], [3, 7]], 'bone', 3).b(7, 9, 18, 14, 'bone', 4).d('coal', 1, [5, 7], [26, 7], [5, 24], [26, 24]).b(13, 27, 6, 3, 'coal', 3).f(10, 12, 7, 1, 'bone', 5).o(16, 16, 11, 9, 1, 'bone', 2, 300, 330),
  'coax-connector': (g) => void g.at(16, 16, -35, 1, (g) => g.b(-3, -7, 11, 14, 'lamp', 3).f(-1, -7, 1.4, 14, 'lamp', 1).f(2, -7, 1.4, 14, 'lamp', 1).f(5, -7, 1.4, 14, 'lamp', 1).b(8, -4.5, 5, 9, 'lamp', 4).b(13, -1, 3, 2, 'lamp', 5).b(-14, -3.5, 11, 7, 'coal', 3)),
  'small-screen': (g) => void g.b(3, 7, 26, 19, 'pine', 2).b(5, 9, 22, 13, 'coal', 1).p([[7, 19], [10, 13], [13, 17], [17, 11], [20, 15], [25, 12], [25, 20], [7, 20]], 'verdi', 4, 0).f(7, 10, 8, 1, 'verdi', 5).f(8, 26, 1, 3, 'lamp', 5).f(11, 26, 1, 3, 'lamp', 5).f(14, 26, 1, 3, 'lamp', 5).f(17, 26, 1, 3, 'lamp', 5),
  transformer: (g) => void (g.b(4, 5, 24, 22, 'steel', 2), g.at(0, 0, 0, 1, (g) => { for (let x = 6; x < 27; x += 3) g.f(x, 6, 1, 20, 'steel', 1); }), g.over((g) => g.b(7, 9, 7, 14, 'rust', 4)), g.over((g) => g.b(18, 9, 7, 14, 'rust', 4)), g.at(0, 0, 0, 1, (g) => { for (let y = 11; y < 22; y += 2) g.f(7, y, 7, 1, 'rust', 2).f(18, y, 7, 1, 'rust', 2); }), g.b(2, 26, 28, 3, 'steel', 3)),
  'engine-assembly': (g) => void (g.b(7, 12, 17, 14, 'stone', 3), g.over((g) => g.b(9, 5, 5, 8, 'steel', 4)).over((g) => g.b(16, 5, 5, 8, 'steel', 4)), g.f(9, 16, 13, 1, 'stone', 1).f(9, 19, 13, 1, 'stone', 1).f(9, 22, 13, 1, 'stone', 1), g.over((g) => g.o(25, 20, 3.5, 3.5, 2, 'steel', 4)), g.over((g) => g.c([[7, 15], [4, 15], [4, 25]], 3, 'rust', 3)), g.b(9, 26, 13, 3, 'coal', 3), g.b(10, 3, 3, 2, 'bone', 4).b(17, 3, 3, 2, 'bone', 4)),
  'relay-board': (g) => void (board(g, 'woad', 2), g.b(7, 10, 8, 7, 'steel', 4).f(8, 12, 4, 1, 'steel', 2), chip(g, 19, 10, 5, 7), g.b(24, 3, 3, 5, 'lamp', 4).d('radio', 0, [8, 20], [12, 20]).f(16, 20, 9, 1, 'lamp', 4)),
  'hf-amplifier'(g) {
    for (let x = 4; x < 28; x += 3) g.b(x, 3, 2, 7, 'coal', 4);
    g.b(3, 9, 26, 18, 'coal', 3).b(5, 12, 11, 8, 'bone', 4).o(10.5, 20, 5, 5, 1, 'coal', 2, 200, 340).l(10.5, 19, 14, 14, 1, 'coal', 0).e(22, 16, 4, 4, 'steel', 2, 5).l(22, 16, 24, 13, 1, 'coal', 0).b(6, 23, 4, 2, 'lamp', 4).b(12, 23, 4, 2, 'coal', 4).b(5, 27, 4, 2, 'coal', 2).b(23, 27, 4, 2, 'coal', 2);
  },
  'room-board': (g) => void (board(g, 'plum', 2), g.b(7, 9, 10, 8, 'bone', 4).p([[7, 9], [17, 9], [12, 14]], 'bone', 2, 0), chip(g, 21, 10, 4, 9), g.f(8, 20, 12, 1, 'lamp', 4)),
  'hf-transceiver': (g) => void (g.b(3, 8, 26, 18, 'coal', 3), g.b(5, 10, 14, 6, 'verdi', 4).f(7, 12, 2, 2, 'verdi', 1).f(10, 12, 2, 2, 'verdi', 1).f(14, 12, 2, 2, 'verdi', 1).d('radio', 0, [12, 15], [13, 15]), g.e(23.5, 14.5, 4, 4, 'steel', 2, 5).d('coal', 0, [25, 12]), g.b(6, 19, 3, 3, 'steel', 4).b(11, 19, 3, 3, 'steel', 4).b(16, 19, 3, 3, 'steel', 4).b(22, 21, 4, 3, 'lamp', 4), g.b(5, 26, 4, 2, 'coal', 2).b(23, 26, 4, 2, 'coal', 2)),
  'solar-cell': (g) => void (g.p([[8, 4], [24, 4], [28, 8], [28, 24], [24, 28], [8, 28], [4, 24], [4, 8]], 'woad', 3).f(4, 10, 24, 1, 'woad', 5).f(4, 15, 24, 1, 'woad', 5).f(4, 20, 24, 1, 'woad', 5).b(11, 4, 2, 24, 'steel', 5, 0).b(19, 4, 2, 24, 'steel', 5, 0), g.p([[6, 8], [10, 5], [10, 9], [6, 14]], 'woad', 5, 0)),
  'power-cable': (g) => void (coil(g, 'coal', { w: 3.4, turns: 2, tone: 4, end: false }), g.over((g) => g.c([[24, 17], [27, 21], [25, 24]], 3, 'coal', 4)), g.over((g) => g.b(20, 23, 9, 5, 'lamp', 3)), g.f(18, 24, 2, 1, 'steel', 5).f(18, 26, 2, 1, 'steel', 5)),
  inverter: (g) => void (g.b(3, 7, 26, 19, 'lamp', 2), g.at(0, 0, 0, 1, (g) => { for (let y = 9; y < 24; y += 3) g.f(3, y, 4, 1, 'lamp', 0).f(25, y, 4, 1, 'lamp', 0); }), g.b(9, 10, 14, 9, 'bone', 4), g.c([[11, 14.5], [13, 12], [16, 14.5], [19, 17], [21, 14.5]], 1.2, 'woad', 2), g.b(10, 21, 4, 3, 'coal', 2).b(17, 21, 5, 3, 'coal', 2).d('verdi', 5, [24, 24])),
};
function jerrycan(g: Pic, ramp: Ramp, mark: Draw): void {
  g.p([[7, 8], [11, 4], [21, 4], [25, 8], [25, 28], [7, 28]], ramp, 3).b(13, 6, 8, 3, 'coal', 0, 0).b(7, 3, 5, 5, 'steel', 3);
  g.l(10, 13, 22, 25, 1.6, ramp, 2).l(22, 13, 10, 25, 1.6, ramp, 2).f(8, 10, 1, 16, ramp, 5);
  g.over(mark);
}

// ---- Food, drink, medicine ------------------------------------------------------------------------------------------------
const LIVING: Book = {
  'water-flask': (g) => void flask(g, 'woad'),
  'empty-flask': (g) => void (flask(g, undefined), g.over((g) => g.b(3, 24, 6, 5, 'bone', 4))),
  'raw-water-flask': (g) => void flask(g, 'leaf'),
  biscuit(g) {
    g.p([[4, 9], [7, 7], [25, 7], [28, 9], [28, 23], [25, 26], [7, 26], [4, 23]], 'straw', 4).p([[4, 21], [28, 21], [25, 26], [7, 26]], 'straw', 2, 0);
    for (const x of [9, 15, 21]) for (const y of [11, 16]) g.d('straw', 1, [x, y], [x + 1, y]);
    for (let x = 6; x < 27; x += 4) g.d('straw', 2, [x, 7]);
  },
  berries: (g) => void (g.c([[9, 14], [14, 6], [20, 4]], 1.3, 'wood', 4).c([[14, 6], [21, 13]], 1.3, 'wood', 4).p([[18, 5], [26, 2], [28, 7], [21, 9]], 'leaf', 4), [[9, 18, 6], [21, 17, 6], [15, 24, 5.5]].forEach(([x, y, r]) => g.over((g) => g.e(x!, y!, r!, r!, 'plum', 1, 4).d('plum', 5, [x! - 3, y! - 3], [x! - 2, y! - 3])))),
  mushroom: (g) => void (g.p([[12, 16], [20, 16], [21, 28], [11, 28]], 'bone', 4).f(17, 17, 3, 10, 'bone', 3), g.over((g) => g.p([[3, 17], [5, 10], [11, 5], [20, 5], [27, 10], [29, 17], [24, 19], [8, 19]], 'rust', 3).p([[5, 12], [11, 6], [17, 6], [9, 13]], 'rust', 5, 0).f(7, 17, 18, 1, 'bone', 3)), g.e(20, 11, 2, 1.5, 'bone', 4, 5).e(12, 14, 1.6, 1.2, 'bone', 4, 5)),
  'healing-herbs'(g) {
    g.c([[16, 29], [15, 17], [16, 6]], 1.4, 'leaf', 3);
    for (const [x, y, s] of [[10, 20, -1], [21, 18, 1], [10, 13, -1], [21, 11, 1]] as const) g.over((g) => g.p([[16, y + 3], [x, y - 2], [x + s * 5, y], [x + s * 2, y + 3]], 'leaf', s < 0 ? 4 : 3));
    for (const [x, y] of [[16, 5], [12, 7], [20, 7]] as const) g.e(x, y, 2.6, 2.4, 'bone', 4, 5).d('lamp', 4, [x - 0.5, y - 0.5]);
  },
  nettle: (g) => void g.at(16, 3, 0, 1, (g) => nettle(g, 27)),
  hazelnut: (g) => void [[20, 12, 1], [11, 18, 1]].forEach(([x, y]) => g.over((g) => g.e(x!, y! + 2, 7.5, 8, 'wood', 2, 5).p([[x! - 7, y!], [x! - 5, y! - 8], [x! - 1, y! - 5], [x! + 2, y! - 9], [x! + 7, y! - 1], [x!, y! + 2]], 'leaf', 4))),
  apple: (g) => void g.e(11.5, 18, 8.5, 10, 'rust', 2, 5).e(20, 18, 8.5, 10, 'rust', 2, 4).e(12, 15, 5, 5, 'lamp', 4, 5).l(16, 11, 17, 4, 2, 'wood', 3).p([[17, 7], [23, 3], [27, 5], [22, 9]], 'leaf', 4),
  honey: (g) => void (jar(g, 'lamp', 'bone', { tone: 3 }), g.f(8, 17, 16, 7, 'bone', 4), g.p([[13, 18], [16, 17], [19, 18], [19, 21], [16, 23], [13, 21]], 'lamp', 4)),
  seaweed(g) {
    for (const [x, t] of [[8, 3], [15, 4], [23, 3]] as const) g.over((g) => g.c([[x + 2, 29], [x - 2, 22], [x + 3, 15], [x - 2, 9], [x + 1, 3]], 4, 'pine', t).c([[x + 2, 29], [x - 2, 22], [x + 3, 15], [x - 2, 9]], 1, 'pine', 2));
    g.e(7, 13, 2, 2, 'leaf', 4, 5).e(19, 22, 2, 2, 'leaf', 4, 5);
  },
  'raw-meat': (g) => void g.p([[4, 17], [8, 8], [18, 5], [27, 10], [28, 19], [22, 26], [10, 27]], 'flesh', 3).p([[9, 10], [17, 7], [18, 9], [11, 12], [7, 18], [6, 17]], 'bone', 4, 0).e(20, 16, 4, 3.6, 'bone', 3, 5).e(20, 16, 1.8, 1.6, 'flesh', 4, 4).f(11, 20, 7, 1, 'flesh', 2).f(13, 23, 8, 1, 'flesh', 2),
  'raw-fish': (g) => void (fish(g, 'steel', 4), g.f(12, 18, 1, 1, 'steel', 5).f(15, 15, 1, 1, 'steel', 5)),
  wheat(g) {
    for (const [x, a] of [[11, -16], [16, 0], [21, 16]] as const)
      g.over((g) => g.at(x, 29, a, 1, (g) => {
        g.l(0, 0, 0, -16, 1.2, 'straw', 3);
        for (let y = -24; y < -12; y += 3) g.e(-1.8, y, 1.8, 2, 'straw', 3, 5).e(1.8, y + 1, 1.8, 2, 'straw', 3, 4);
      }));
    g.over((g) => g.b(12, 21, 9, 3, 'rust', 3));
  },
  potato: (g) => void g.e(18, 13, 10, 7.5, 'straw', 2, 4).over((g) => g.e(13, 20, 10.5, 8, 'straw', 2, 4)).d('straw', 1, [9, 18], [10, 18], [16, 22], [17, 22], [20, 10], [13, 15]),
  leek: (g) => void g.at(16, 16, 40, 1, (g) => g.p([[-3, -2], [3, -2], [3, 11], [-3, 11]], 'bone', 5).p([[-3, -2], [3, -2], [3, 3], [-3, 3]], 'leaf', 5, 0).p([[-3, -2], [-8, -14], [-3, -13], [0, -4]], 'leaf', 3).p([[3, -2], [8, -13], [4, -15], [0, -5]], 'leaf', 2).p([[-2, -2], [-1, -16], [3, -15], [2, -2]], 'leaf', 4).l(-2, 11, -3, 15, 1, 'bone', 4).l(0, 11, 0, 16, 1, 'bone', 4).l(2, 11, 3, 15, 1, 'bone', 4)),
  'broad-bean': (g) => void (g.p([[3, 20], [7, 12], [16, 8], [26, 4], [28, 8], [22, 17], [12, 24], [5, 25]], 'leaf', 3), [[8, 19], [14, 15], [20, 11]].forEach(([x, y]) => g.over((g) => g.e(x!, y!, 3.4, 3, 'leaf', 4, 5)))),
  'chicory-root': (g) => void (g.p([[12, 13], [20, 13], [19, 22], [15, 30]], 'bone', 4).f(13, 17, 3, 1, 'bone', 3).f(16, 21, 2, 1, 'bone', 3), [[7, 4, -8], [25, 5, 8], [13, 2, -3], [20, 2, 3]].forEach(([x, y, k]) => g.over((g) => g.p([[16, 14], [16 + k!, 9], [x!, y!], [x! + 3, y! + 3], [18, 14]], 'leaf', k! < 0 ? 4 : 3)))),
  'flax-seed': (g) => void (g.p([[5, 12], [27, 12], [28, 27], [25, 29], [7, 29], [4, 27]], 'bone', 3).f(6, 21, 20, 1, 'bone', 2), g.p([[7, 12], [12, 7], [20, 6], [25, 12]], 'wood', 4), g.d('wood', 5, [11, 10], [14, 8], [18, 9], [21, 11], [15, 11]).d('wood', 2, [13, 10], [17, 7], [19, 11]), g.over((g) => g.e(16, 21, 4, 3, 'woad', 3, 5)).d('lamp', 5, [15, 20], [16, 20])),
  'tin-of-food': (g) => void (g.b(7, 8, 18, 19, 'steel', 4), g.e(16, 27, 9, 2.5, 'steel', 2, 4), g.f(7, 11, 18, 13, 'rust', 3).f(7, 11, 4, 13, 'rust', 4).f(20, 11, 5, 13, 'rust', 2).e(16, 17.5, 4, 4, 'bone', 4, 5).e(16, 17.5, 2, 2, 'leaf', 3, 4), g.e(16, 8, 9, 3, 'steel', 4, 5).o(16, 8, 6, 1.8, 1, 'steel', 3)),
  flour: (g) => void (g.p([[6, 11], [26, 11], [28, 27], [25, 29], [7, 29], [4, 27]], 'bone', 4), g.p([[8, 11], [6, 4], [13, 7], [19, 4], [26, 6], [24, 11]], 'bone', 5), g.over((g) => g.b(8, 10, 16, 2, 'rust', 3)), g.c([[16, 26], [16, 17]], 1, 'straw', 3).d('straw', 3, [14, 18], [18, 18], [14, 21], [18, 21], [13, 16], [19, 16], [16, 15])),
  'grilled-meat': (g) => void (g.p([[4, 17], [8, 8], [18, 5], [27, 10], [28, 19], [22, 26], [10, 27]], 'wood', 3), g.p([[8, 10], [17, 6], [23, 9], [12, 14]], 'wood', 4, 0), g.l(9, 24, 15, 7, 2, 'wood', 1).l(15, 25, 21, 7, 2, 'wood', 1).l(21, 24, 26, 11, 2, 'wood', 1)),
  'grilled-fish': (g) => void (fish(g, 'wood', 4), g.l(2, 28, 30, 8, 1.6, 'straw', 4), g.l(10, 20, 12, 12, 1.4, 'wood', 1).l(15, 21, 17, 12, 1.4, 'wood', 1)),
  'baked-potato': (g) => void (g.e(16, 18, 12.5, 9, 'wood', 1, 3), g.p([[7, 15], [14, 11], [25, 13], [23, 18], [12, 20]], 'straw', 5), g.p([[13, 14], [18, 12], [20, 15], [15, 17]], 'lamp', 5, 0), g.d('coal', 1, [6, 21], [9, 24], [25, 20])),
  'nettle-soup': (g) => void (bowl(g, 'pine', 4), g.d('bone', 5, [12, 14], [13, 14], [19, 16]).p([[17, 14], [21, 13], [20, 16]], 'pine', 5, 0), steam(g)),
  bread: (g) => void (g.p([[3, 20], [5, 13], [12, 8], [21, 8], [27, 13], [29, 20], [26, 26], [6, 26]], 'wood', 4).p([[3, 21], [29, 21], [26, 26], [6, 26]], 'wood', 3, 0), g.p([[9, 10], [12, 9], [14, 18], [11, 18]], 'straw', 5, 0).p([[15, 8], [18, 8], [20, 18], [17, 18]], 'straw', 5, 0).p([[21, 9], [24, 11], [25, 18], [22, 18]], 'straw', 5, 0)),
  fries(g) {
    for (const [x, y, a] of [[10, 9, -10], [14, 7, 3], [18, 8, -5], [22, 10, 11], [12, 12, 8], [20, 12, -3]] as const) g.over((g) => g.at(x, y, a, 1, (g) => g.b(-1.7, -6, 3.4, 14, 'straw', 4)));
    g.over((g) => g.p([[5, 14], [11, 17], [21, 17], [27, 14], [20, 30], [12, 30]], 'bone', 5).l(14, 18, 15, 29, 1, 'rust', 3).l(19, 18, 18, 29, 1, 'rust', 3));
  },
  'berry-jam': (g) => void (jar(g, 'plum', 'rust'), g.f(9, 18, 14, 6, 'bone', 4), g.e(14, 21, 1.8, 1.8, 'plum', 3, 4).e(18, 21, 1.8, 1.8, 'plum', 3, 4), g.d('rust', 5, [11, 8], [15, 8], [19, 8])),
  'smoked-meat': (g) => void (g.p([[10, 8], [22, 8], [26, 17], [23, 26], [16, 29], [9, 26], [6, 17]], 'rust', 2).p([[10, 9], [14, 9], [10, 22], [7, 17]], 'rust', 3, 0), [13, 18, 23].forEach((y) => g.l(7, y, 25, y + 1, 1, 'bone', 4)), g.l(16, 8, 16, 29, 1, 'bone', 4), g.o(16, 5, 2.4, 2.4, 1.4, 'bone', 4)),
  'dried-fish': (g) => void (g.l(3, 5, 29, 5, 2, 'wood', 3), [[10, 0], [21, 1]].forEach(([x]) => g.over((g) => g.p([[x! - 3, 7], [x! + 3, 7], [x! + 4, 14], [x!, 24], [x! - 4, 14]], 'straw', 3).p([[x! - 4, 29], [x!, 23], [x! + 4, 29]], 'straw', 3).l(x!, 8, x!, 22, 1, 'straw', 1).l(x! - 2, 12, x! + 2, 12, 1, 'straw', 1).l(x! - 2, 16, x! + 2, 16, 1, 'straw', 1)))),
  'hunter-stew': (g) => void (bowl(g, 'wood', 3, 'coal'), g.e(11, 15, 2.6, 1.8, 'flesh', 3, 4).e(18, 16, 2.8, 1.8, 'wood', 4, 5).e(21, 14, 2, 1.3, 'lamp', 3, 4).d('leaf', 5, [14, 14], [15, 17]), g.l(3, 14, 1, 11, 2, 'coal', 4).l(29, 14, 31, 11, 2, 'coal', 4), steam(g)),
  'bean-stew': (g) => void (bowl(g, 'rust', 3, 'straw'), [[9, 15], [13, 13], [14, 17], [18, 15], [22, 14], [21, 17]].forEach(([x, y]) => g.e(x!, y!, 1.9, 1.2, 'straw', 4, 5)), g.over((g) => g.l(21, 15, 28, 4, 2, 'wood', 4))),
  'seaweed-broth': (g) => void (bowl(g, 'verdi', 3, 'stone'), g.c([[9, 15], [12, 13], [15, 16], [18, 13]], 1.8, 'pine', 2).c([[18, 17], [22, 15], [24, 16]], 1.6, 'pine', 2), steam(g)),
  'apple-tart': (g) => void (g.p([[3, 19], [29, 19], [26, 26], [6, 26]], 'wood', 3), g.e(16, 17, 13.5, 7, 'wood', 3, 5), g.e(16, 17, 11, 5.2, 'lamp', 3, 4), [[9, 17], [13, 15], [17, 15], [21, 16], [12, 19], [17, 19], [22, 19]].forEach(([x, y]) => g.o(x!, y!, 2.4, 1.4, 1, 'lamp', 5, 170, 370))),
  'trail-ration': (g) => void (wraps(g), g.over((g) => g.l(5, 16, 27, 14, 2, 'straw', 2)).over((g) => g.l(15, 6, 17, 28, 2, 'straw', 2)), g.over((g) => g.e(16, 15, 2.5, 2, 'straw', 2, 3))),
  'herbal-tea': (g) => void (mug(g, 'leaf', 4, 'bone'), g.p([[11, 10], [15, 8], [17, 11]], 'leaf', 5, 0), g.c([[11, 6], [12, 4], [11, 2]], 1, 'bone', 4).c([[16, 6], [17, 4], [16, 2]], 1, 'bone', 4)),
  'chicory-coffee': (g) => void (mug(g, 'wood', 1, 'woad'), g.d('bone', 5, [9, 17], [14, 20], [18, 16], [11, 24], [17, 25]), g.c([[11, 6], [12, 4], [11, 2]], 1, 'bone', 4).c([[16, 6], [17, 4], [16, 2]], 1, 'bone', 4)),
  'small-beer': (g) => void (g.o(24, 18, 4.5, 5.5, 2.2, 'straw', 4), g.over((g) => g.p([[6, 9], [22, 9], [22, 28], [6, 28]], 'lamp', 3).f(8, 13, 2, 13, 'lamp', 5).f(13, 13, 1, 13, 'lamp', 2).f(18, 13, 1, 13, 'lamp', 2)), g.e(9, 9, 4, 3.4, 'bone', 4, 5).e(15, 7.5, 4.4, 3.6, 'bone', 4, 5).e(20, 9, 3.6, 3, 'bone', 4, 5)),
  bandage: (g) => void (g.e(14, 15, 11, 11, 'bone', 3, 5).o(14, 15, 7.5, 7.5, 1, 'bone', 2).o(14, 15, 4.6, 4.6, 1, 'bone', 2).e(14, 15, 2, 2, 'bone', 1, 1), g.over((g) => g.p([[15, 22], [23, 20], [30, 24], [30, 29], [16, 27]], 'bone', 5)), g.f(24, 24, 3, 1, 'leaf', 4).f(25, 23, 1, 3, 'leaf', 4)),
  splint: (g) => void (g.over((g) => g.l(8, 5, 11, 28, 4, 'wood', 4)).over((g) => g.l(23, 4, 20, 27, 4, 'wood', 4)), [8, 15, 22].forEach((y) => g.over((g) => g.b(6, y, 20, 3.6, 'bone', 4)))),
  'herb-poultice': (g) => void (g.e(16, 19, 12, 9, 'bone', 3, 5), g.e(16, 17, 8, 5.4, 'leaf', 2, 4), g.d('leaf', 5, [12, 15], [17, 14], [20, 17], [14, 19]), g.over((g) => g.p([[3, 22], [13, 20], [11, 27]], 'bone', 4)).over((g) => g.p([[29, 22], [19, 20], [21, 27]], 'bone', 4))),
  'willow-tea': (g) => void (mug(g, 'straw', 3, 'wood'), g.over((g) => g.l(10, 12, 6, 2, 2.4, 'wood', 4)).over((g) => g.l(15, 12, 17, 3, 2.2, 'straw', 4))),
  'rehydration-salts': (g) => void (g.p([[6, 5], [26, 5], [27, 28], [5, 28]], 'bone', 5).f(6, 5, 20, 3, 'woad', 3).f(5, 25, 22, 3, 'woad', 3), g.p([[16, 10], [21, 17], [20, 21], [16, 23], [12, 21], [11, 17]], 'woad', 4)),
  antiseptic: (g) => void bottle(g, 'rust', { cap: ['bone', 4], label: ['bone', 5], mark: (g) => g.f(15, 19, 2, 5, 'leaf', 3).f(13.5, 20.5, 5, 2, 'leaf', 3), glass: 'rust' }),
  antivenom: (g) => void (g.at(16, 16, 45, 1, (g) => g.b(-4, -7, 8, 15, 'verdi', 4).f(-3, -1, 6, 8, 'leaf', 5).b(-6, 8, 12, 2, 'steel', 4).b(-1, 10, 2, 4, 'steel', 4).b(-4, 13, 8, 2, 'steel', 4).b(-2, -10, 4, 3, 'steel', 4).l(0, -10, 0, -17, 1, 'steel', 5).f(-4, 0, 3, 1, 'coal', 1).f(-4, 3, 3, 1, 'coal', 1))),
  'winter-salve': (g) => void (g.e(16, 21, 12, 7, 'steel', 2, 4).f(4, 15, 24, 6, 'steel', 3), g.e(16, 15, 12, 6.5, 'steel', 4, 5).e(16, 15.3, 9.5, 4.6, 'bone', 4, 5).c([[11, 15], [15, 13.5], [20, 15], [16, 17]], 1, 'bone', 3), g.over((g) => g.at(20, 6, 15, 1, (g) => g.e(0, 0, 9, 3.6, 'woad', 3, 5))).d('bone', 5, [19, 5], [20, 5], [21, 6], [20, 4], [20, 7])),
  'old-antibiotic': (g) => void (g.at(16, 16, -18, 1, (g) => {
    g.b(-12, -8, 24, 16, 'steel', 4);
    for (const x of [-8, -1, 6]) for (const y of [-4, 3]) g.e(x + 1, y + 0.5, 2.8, 2.4, x === 6 && y === 3 ? 'coal' : 'bone', x === 6 && y === 3 ? 1 : 3, x === 6 && y === 3 ? 1 : 5);
  })),
  'field-kit': (g) => void (g.o(16, 8, 5, 4, 2, 'coal', 3, 170, 370), g.over((g) => g.b(3, 9, 26, 19, 'leaf', 3).f(3, 15, 26, 1, 'leaf', 1)), g.over((g) => g.e(16, 19, 6, 6, 'bone', 4, 5)), g.f(15, 15, 2, 8, 'leaf', 2).f(12, 18, 8, 2, 'leaf', 2)),
  'night-watch-pill': (g) => void (g.b(5, 5, 22, 23, 'plum', 2), g.e(16, 15, 7, 7, 'bone', 3, 5).e(19, 13, 5.6, 5.6, 'plum', 2, 2), g.d('bone', 5, [21, 9], [23, 17], [9, 8]), g.over((g) => g.e(21, 24, 4, 3.4, 'bone', 3, 5)).f(18, 24, 6, 1, 'bone', 2)),
  candle: (g) => void (g.b(11, 13, 10, 15, 'bone', 4).f(17, 14, 3, 13, 'bone', 3).p([[11, 13], [14, 13], [13.5, 20], [12, 20]], 'bone', 5, 0), g.l(16, 13, 16, 9, 1, 'coal', 1), g.p([[16, 2], [19, 7], [18, 11], [14, 11], [13, 7]], 'lamp', 4).p([[16, 6], [17.4, 9], [16, 11], [14.6, 9]], 'lamp', 5, 0), g.over((g) => g.e(16, 28, 10, 2.5, 'lamp', 2, 3))),
  'rapeseed-fuel': (g) => void jerrycan(g, 'leaf', (g) => [[16, 15], [13, 18], [19, 18], [16, 21]].forEach(([x, y]) => g.e(x!, y!, 2.4, 2.2, 'lamp', 4, 5))),
};
function flask(g: Pic, water: Ramp | undefined): void {
  g.c([[9, 12], [5, 5], [13, 2]], 1.6, 'wood', 3).c([[22, 12], [27, 6], [19, 2]], 1.6, 'wood', 3);
  g.e(16, 18, 11, 10.5, 'wood', 2, 4);
  g.over((g) => g.b(13, 4, 6, 4, 'bone', 4));
  if (!water) return;
  // What is inside shows on the strap: clear, or cloudy.
  g.over((g) => g.e(16, 18, 5.4, 5.4, water, 3, 5));
  if (water === 'leaf') g.d('wood', 2, [14, 17], [17, 19], [15, 20], [18, 16]);
}

// ---- Instruments, radio ------------------------------------------------------------------------------------------------------
/** A box with a handle, a front and what is on it. */
const set = (g: Pic, ramp: Ramp, tone = 3): Pic => g.over((g) => g.p([[3, 11], [29, 11], [29, 27], [3, 27]], ramp, tone).f(4, 24, 24, 2, ramp, tone - 1));
const dial = (g: Pic, x: number, y: number, w: number, needle = 0.6): Pic => {
  g.b(x, y, w, 5, 'bone', 4);
  for (let i = 1; i < w - 1; i += 2) g.d('coal', 2, [x + i, y + 3]);
  return g.d('radio', 0, [x + w * needle, y + 1], [x + w * needle, y + 2], [x + w * needle, y + 3]);
};
const knob = (g: Pic, x: number, y: number, r = 3): Pic => g.over((g) => g.e(x, y, r, r, 'coal', 2, 5)).d('bone', 5, [x - 0.5, y - r + 0.6]);
const grille = (g: Pic, x: number, y: number, w: number, h: number): Pic => {
  g.b(x, y, w, h, 'coal', 2);
  for (let j = y + 1; j < y + h - 1; j += 2) g.f(x + 1, j, w - 2, 1, 'coal', 4);
  return g;
};
const whip = (g: Pic, x: number, y: number, long: number, lean = 0): Pic => g.l(x, y, x + lean, y - long, 1.4, 'steel', 5).d('steel', 5, [x + lean - 0.5, y - long - 1]);
const handheld = (g: Pic, ramp: Ramp, antenna: number): Pic => {
  g.l(11, 11, 11, 11 - antenna, 3, 'coal', 3, 1.6);
  return g.over((g) => g.p([[8, 10], [24, 10], [25, 12], [25, 29], [7, 29], [7, 12]], ramp, 3));
};
const RADIO: Book = {
  'crystal-receiver'(g) {
    g.over((g) => g.p([[3, 20], [27, 20], [30, 24], [30, 28], [3, 28]], 'wood', 3));
    g.over((g) => g.l(5, 14, 17, 14, 10, 'straw', 3));
    for (let x = 6; x < 17; x += 2) g.l(x, 9, x, 19, 1, 'rust', 5);
    g.over((g) => g.p([[20, 20], [22, 15], [26, 15], [27, 20]], 'steel', 4)).c([[19, 12], [22, 9], [24, 14]], 1, 'lamp', 5);
    g.c([[28, 21], [29, 12], [26, 4], [19, 3], [12, 5]], 1.2, 'straw', 3).d('radio', 0, [23, 23]);
  },
  'regenerative-receiver': (g) => void (g.over((g) => g.b(3, 12, 26, 16, 'wood', 3)), [8, 16].forEach((x) => g.over((g) => g.p([[x, 12], [x, 6], [x + 2, 3], [x + 4, 3], [x + 6, 6], [x + 6, 12]], 'verdi', 4).f(x + 2.5, 6, 1, 5, 'lamp', 5))), dial(g, 6, 15, 14, 0.4), knob(g, 24, 17.5), knob(g, 10, 24, 2.4), knob(g, 18, 24, 2.4)),
  'vhf-receiver': (g) => void (whip(g, 25, 11, 8, 2), set(g, 'pine', 3), dial(g, 6, 13, 13), knob(g, 24, 16), grille(g, 6, 20, 13, 5), g.d('lamp', 5, [24, 22])),
  'vhf-handheld': (g) => void (handheld(g, 'pine', 9), g.b(10, 12, 9, 5, 'lamp', 4).f(12, 14, 4, 1, 'lamp', 1), knob(g, 22, 11, 2), grille(g, 10, 20, 12, 7), g.d('radio', 0, [22, 14], [22, 15])),
  'vhf-manpack': (g) => void (whip(g, 6, 10, 8), g.over((g) => g.b(3, 8, 20, 21, 'leaf', 3)), g.f(3, 8, 20, 2, 'leaf', 5), dial(g, 5, 11, 11), knob(g, 19, 13, 2.4), grille(g, 6, 19, 9, 7), g.over((g) => g.c([[20, 22], [26, 27], [29, 20], [28, 13]], 1.6, 'coal', 4)), g.over((g) => g.at(27, 9, 12, 1, (g) => g.b(-2, -6, 4.6, 12, 'coal', 3))), g.d('radio', 0, [19, 18])),
  'mesh-companion': (g) => void (handheld(g, 'bone', 8), g.b(9, 12, 14, 9, 'verdi', 4), g.f(11, 14, 6, 1, 'verdi', 1).f(13, 16, 8, 1, 'verdi', 1).f(11, 18, 5, 1, 'verdi', 1), g.b(10, 23, 4, 3, 'bone', 5).b(18, 23, 4, 3, 'bone', 5), g.d('radio', 0, [21, 13], [21, 14])),
  'solar-companion': (g) => void (g.l(26, 14, 26, 4, 2.6, 'coal', 3, 1.6), g.over((g) => g.p([[3, 5], [22, 5], [22, 15], [3, 15]], 'woad', 3).f(3, 9, 19, 1, 'steel', 5).f(9, 5, 1, 10, 'steel', 5).f(16, 5, 1, 10, 'steel', 5)), g.over((g) => g.b(5, 15, 23, 13, 'bone', 3)), g.b(7, 17, 13, 8, 'verdi', 4).f(9, 19, 6, 1, 'verdi', 1).f(9, 22, 8, 1, 'verdi', 1), g.b(22, 21, 4, 4, 'bone', 5), g.d('radio', 0, [23, 18], [24, 18])),
  'hf-suitcase': (g) => void (g.over((g) => g.p([[4, 3], [28, 3], [29, 14], [3, 14]], 'wood', 2).f(6, 5, 20, 7, 'wood', 1)), g.c([[8, 6], [12, 10], [16, 6], [20, 10], [24, 6]], 1.4, 'coal', 4), g.over((g) => g.b(2, 14, 28, 14, 'wood', 3)), g.b(4, 16, 24, 10, 'steel', 3), dial(g, 6, 17, 14, 0.7), knob(g, 24, 20.5, 3), g.d('lamp', 5, [7, 24], [10, 24], [13, 24]).d('radio', 0, [17, 24]), g.b(13, 28, 6, 2, 'coal', 3)),
  'direction-loop': (g) => void (g.over((g) => g.o(16, 11, 9, 8.5, 2.6, 'lamp', 3)), g.l(16, 19, 16, 23, 2, 'wood', 3), g.over((g) => g.b(8, 22, 16, 7, 'pine', 3)), dial(g, 10, 23, 8, 0.5), knob(g, 21, 25.5, 1.8)),
  'mesh-direction-finder': (g) => void (g.l(3, 7, 29, 7, 1.6, 'steel', 4), [[5, 6], [12, 5], [19, 4], [26, 3.5]].forEach(([x, h]) => g.over((g) => g.l(x!, 7 - h! + 1, x!, 7 + h!, 1.4, 'steel', 5))), g.l(15, 8, 15, 17, 2.4, 'coal', 3), g.over((g) => g.b(9, 16, 14, 13, 'bone', 3)), g.e(16, 21.5, 4.6, 4, 'verdi', 4, 5).l(16, 22, 19, 19, 1, 'verdi', 0).d('radio', 0, [19, 18]), g.f(11, 27, 3, 1, 'coal', 3)),
  'vhf-jammer': (g) => void (whip(g, 6, 12, 9), whip(g, 11, 12, 7), whip(g, 25, 12, 9), set(g, 'coal', 3), [8, 12, 16].forEach((y, i) => g.d('radio', 0, [7 + i, y + 5 - i * 3], [13 - i, y + 5 - i * 3])), g.b(6, 14, 12, 7, 'coal', 1).c([[7, 17], [9, 15], [11, 19], [13, 15], [15, 19], [17, 17]], 1, 'lamp', 4), knob(g, 24, 17, 3), g.f(5, 23, 22, 2, 'lamp', 4), [7, 12, 17, 22].forEach((x) => g.f(x, 23, 2, 2, 'coal', 1))),
  'lora-jammer': (g) => void ([5, 11, 17, 23].forEach((x) => g.over((g) => g.b(x, 3, 4, 11, 'coal', 3))), g.over((g) => g.b(3, 13, 26, 15, 'plum', 2)), g.at(0, 0, 0, 1, (g) => { for (let y = 15; y < 26; y += 2) g.f(5, y, 9, 1, 'plum', 0); }), g.b(17, 16, 9, 5, 'coal', 1).d('radio', 0, [18, 18], [20, 17], [22, 19], [24, 18]), g.b(18, 23, 3, 3, 'lamp', 4)),
  'long-wire-antenna': (g) => void (g.c([[3, 8], [12, 12], [29, 5]], 1.2, 'lamp', 4), g.over((g) => g.e(5, 7, 2.6, 3.4, 'bone', 3, 5)).over((g) => g.e(27, 6, 2.6, 3.4, 'bone', 3, 5)), g.c([[12, 12], [13, 20]], 1.2, 'lamp', 4), g.over((g) => g.o(15, 23, 7.5, 4, 1.8, 'lamp', 3)).over((g) => g.o(15, 25, 7.5, 4, 1.8, 'lamp', 4))),
  'whip-antenna': (g) => void (g.at(14, 27, 24, 1, (g) => g.l(0, -6, 0, -28, 1.8, 'steel', 5, 1).b(-3, -8, 6, 6, 'coal', 3)), g.over((g) => g.p([[7, 29], [10, 24], [19, 24], [22, 29]], 'coal', 3))),
  'vhf-dipole': (g) => void (g.l(3, 9, 14, 9, 2.4, 'steel', 5), g.l(18, 9, 29, 9, 2.4, 'steel', 5), g.over((g) => g.b(13, 6, 6, 6, 'coal', 3)), g.l(16, 12, 16, 29, 2.4, 'wood', 3), g.c([[15, 12], [11, 17], [14, 23], [12, 29]], 1.3, 'coal', 4)),
  'vhf-yagi': (g) => void g.at(16, 15, -28, 1, (g) => { g.l(-13, 0, 13, 0, 2, 'steel', 4); for (const [x, h] of [[-11, 11], [-5, 9], [2, 8], [9, 7]] as const) g.over((g) => g.l(x, -h, x, h, 1.6, 'steel', 5)); g.over((g) => g.b(-7, -2, 4, 4, 'coal', 3)); }),
  'mesh-collinear': (g) => void g.at(16, 16, 18, 1, (g) => g.b(-2.5, -14, 5, 22, 'bone', 4).f(-2.5, -6, 5, 1, 'bone', 2).f(-2.5, 1, 5, 1, 'bone', 2).b(-3, 8, 6, 4, 'steel', 4).b(-1.5, 12, 3, 3, 'lamp', 4)),
  'mesh-yagi': (g) => void g.at(16, 16, -28, 1, (g) => { g.l(-13, 0, 14, 0, 2.6, 'coal', 4); for (let x = -11; x < 14; x += 4) g.over((g) => g.l(x, x < -8 ? -6 : -4.5, x, x < -8 ? 6 : 4.5, 1.8, 'lamp', 4)); g.over((g) => g.l(-6, 1, -6, 12, 2.4, 'steel', 4)); }),
  'hf-dipole': (g) => void (g.c([[3, 22], [16, 5], [29, 22]], 1.3, 'lamp', 4), g.over((g) => g.b(13, 3, 6, 5, 'bone', 4)), g.over((g) => g.e(4, 21, 2, 2.6, 'bone', 3, 5)).over((g) => g.e(28, 21, 2, 2.6, 'bone', 3, 5)), g.c([[16, 8], [15, 16], [16, 20]], 1.4, 'coal', 4), g.over((g) => g.o(16, 24, 6, 3.4, 2, 'coal', 4))),
  'magnetic-loop': (g) => void (g.over((g) => g.o(16, 13, 11, 10, 3, 'rust', 4)), g.over((g) => g.b(12, 1, 8, 5, 'bone', 4)), g.over((g) => g.o(16, 18, 4, 3.5, 1.4, 'lamp', 4)), g.l(16, 21, 16, 27, 2.4, 'coal', 3), g.over((g) => g.b(9, 26, 14, 3, 'coal', 3))),
  'feed-line-thin': (g) => void (coil(g, 'coal', { w: 1.8, turns: 3, tone: 4, end: false }), g.over((g) => g.c([[25, 17], [27, 23]], 1.8, 'coal', 4)), g.over((g) => g.b(25, 23, 4, 5, 'lamp', 4))),
  'feed-line-thick': (g) => void (coil(g, 'coal', { w: 4.2, turns: 2, tone: 3, end: false }), g.over((g) => g.l(21, 24, 26, 27, 4.4, 'coal', 3)), g.over((g) => g.l(25, 26.5, 30, 29, 3, 'steel', 5))),
  'feed-line-rigid': (g) => void [[11, 9], [18, 18]].forEach(([x, y]) => g.over((g) => g.at(x! + 1, y!, -30, 1, (g) => g.l(-12, 0, 12, 0, 6, 'rust', 4).b(-13, -4, 3, 8, 'lamp', 4).b(10, -4, 3, 8, 'lamp', 4).e(13, 0, 1, 1.4, 'coal', 0, 0)))),
  'ladder-line'(g) {
    g.at(16, 16, -35, 1, (g) => {
      g.l(-16, -4, 16, -4, 1.6, 'lamp', 4).l(-16, 4, 16, 4, 1.6, 'lamp', 4);
      for (let x = -12; x < 15; x += 6) g.over((g) => g.b(x - 1, -6, 2.4, 12, 'bone', 4));
    });
  },
  'vhf-cavity': (g) => void (g.over((g) => g.l(16, 9, 16, 28, 14, 'steel', 3)), g.e(16, 9, 7, 2.6, 'steel', 4, 5), g.l(16, 9, 16, 3, 2, 'lamp', 4), g.over((g) => g.b(3, 20, 7, 4, 'lamp', 4)).over((g) => g.b(22, 20, 7, 4, 'lamp', 4)), g.f(10, 15, 12, 1, 'steel', 1)),
  'mesh-cavity': (g) => void (g.b(3, 10, 26, 16, 'steel', 3), [7, 12, 17, 22].forEach((x) => g.over((g) => g.e(x + 1.5, 14, 2.4, 2.4, 'lamp', 3, 5)).d('coal', 0, [x + 1, 13])), g.f(5, 19, 22, 1, 'steel', 1), g.b(0.5, 20, 3, 4, 'lamp', 4).b(28.5, 20, 3, 4, 'lamp', 4), g.f(8, 22, 8, 1, 'coal', 2)),
  'hf-low-pass': (g) => void (g.b(4, 8, 24, 18, 'coal', 3), g.b(6, 11, 20, 9, 'bone', 4), g.c([[8, 14], [16, 14], [20, 18], [24, 18]], 1.2, 'coal', 1), g.b(7, 22, 3, 2, 'lamp', 4).b(22, 22, 3, 2, 'lamp', 4), g.b(8, 26, 4, 3, 'lamp', 4).b(20, 26, 4, 3, 'lamp', 4)),
  'mast-preamplifier': (g) => void (g.over((g) => g.l(25, 2, 25, 30, 4, 'steel', 3)), g.over((g) => g.b(4, 6, 18, 20, 'bone', 3)), g.p([[8, 10], [18, 15], [8, 20]], 'woad', 4), g.over((g) => g.b(21, 9, 8, 3, 'coal', 3)).over((g) => g.b(21, 20, 8, 3, 'coal', 3)), g.b(7, 26, 3, 4, 'lamp', 4).b(15, 26, 3, 4, 'lamp', 4)),
  'surge-arrester': (g) => void ([8, 13, 18].forEach((y) => g.over((g) => g.e(16, y, 9, 3.6, 'rust', 2, 4))), g.over((g) => g.b(13, 2, 6, 4, 'steel', 4)), g.over((g) => g.b(12, 21, 8, 4, 'steel', 4)), g.c([[16, 25], [16, 30]], 1.6, 'leaf', 4), g.p([[17, 8], [12, 14], [16, 14], [14, 19], [20, 12], [16, 12]], 'lamp', 5, 0)),
  'field-cable': (g) => void (reel(g, 'coal', 'leaf', 4), g.over((g) => g.l(3, 16, 29, 16, 2, 'steel', 4)), g.over((g) => g.l(28, 16, 28, 23, 2.4, 'wood', 4))),
  watch: (g) => void (g.b(12, 1, 8, 30, 'wood', 3), g.over((g) => g.e(16, 16, 10, 10, 'steel', 2, 5)), g.e(16, 16, 7.6, 7.6, 'bone', 4, 5), g.l(16, 16, 16, 10.5, 1.2, 'coal', 1).l(16, 16, 20, 18, 1.2, 'coal', 1), g.d('coal', 3, [15, 9], [22, 15], [9, 15], [15, 22]), g.b(26, 15, 3, 3, 'steel', 4)),
  thermometer: (g) => void g.at(16, 16, 20, 1, (g) => g.p([[-5, -14], [5, -14], [6, 13], [-6, 13]], 'wood', 3).l(0, -12, 0, 7, 3.4, 'bone', 5).l(0, -3, 0, 8, 1.4, 'flesh', 3).e(0, 9, 3.4, 3.4, 'flesh', 2, 4).d('bone', 5, [3, -9], [3, -5], [3, -1], [3, 3])),
  barometer: (g) => void (g.o(16, 3, 2.4, 2.4, 1.4, 'lamp', 4), g.e(16, 17, 12, 12, 'lamp', 1, 4), g.e(16, 17, 9.4, 9.4, 'bone', 4, 5), g.o(16, 17, 7, 7, 1, 'coal', 3, 140, 400), g.l(16, 18, 11, 12, 1.2, 'coal', 1).l(16, 18, 18, 21, 1.2, 'lamp', 2), g.d('woad', 3, [10, 19], [10, 20]).d('lamp', 3, [21, 19], [21, 20])),
  compass: (g) => void (g.e(16, 17, 12.5, 12.5, 'lamp', 1, 4), g.e(16, 17, 10, 10, 'bone', 4, 5), g.p([[16, 9], [18.5, 17], [13.5, 17]], 'woad', 2, 0).p([[16, 25], [18.5, 17], [13.5, 17]], 'steel', 4, 0), g.d('coal', 1, [15, 16], [16, 16], [15, 17], [16, 17]), g.d('coal', 3, [24, 16], [7, 16]), g.over((g) => g.b(13, 1, 6, 4, 'lamp', 4))),
  'map-case': (g) => void (g.c([[6, 9], [16, 1], [26, 9]], 1.8, 'wood', 3), g.over((g) => g.b(4, 8, 24, 20, 'wood', 3)), g.b(7, 11, 18, 14, 'bone', 4), g.c([[7, 20], [12, 17], [17, 20], [24, 15]], 1, 'verdi', 3).c([[7, 15], [13, 13], [18, 16], [24, 12]], 1, 'verdi', 3).c([[15, 24], [16, 19], [20, 11]], 1, 'woad', 3)),
  'lead-battery': (g) => void (g.b(4, 11, 24, 17, 'steel', 2), g.f(4, 11, 24, 4, 'steel', 4), [9, 16, 23].forEach((x) => g.e(x, 12.5, 2, 1.2, 'coal', 1, 2)), g.b(6, 7, 5, 4, 'steel', 5).b(21, 7, 5, 4, 'lamp', 4), g.f(7, 20, 5, 2, 'bone', 5).f(20, 20, 5, 2, 'bone', 5).f(21.5, 18.5, 2, 5, 'bone', 5)),
  'lithium-pack': (g) => void ([5, 12, 19].forEach((x) => g.over((g) => g.l(x + 3.5, 5, x + 3.5, 24, 7, 'verdi', 3)).e(x + 3.5, 5, 3, 1.4, 'steel', 5, 5)), g.over((g) => g.b(3, 11, 26, 9, 'lamp', 4)), g.p([[17, 12], [12, 16], [15, 16], [14, 19], [19, 15], [16, 15]], 'coal', 1, 0), g.c([[10, 26], [14, 29]], 1.4, 'coal', 3).c([[22, 26], [18, 29]], 1.4, 'flesh', 3)),
  'voltaic-pile'(g) {
    for (let y = 25; y > 7; y -= 3) g.over((g) => g.e(16, y, 8.5, 2.6, y % 2 ? 'rust' : 'steel', 3, 5));
    for (const x of [6, 26]) g.over((g) => g.l(x, 4, x, 28, 2, 'wood', 4));
    g.over((g) => g.b(4, 2, 24, 3, 'wood', 4)).over((g) => g.b(4, 27, 24, 3, 'wood', 3));
  },
  'charged-cell': (g) => void (g.b(13, 2, 6, 4, 'steel', 5), g.over((g) => g.p([[9, 7], [11, 5], [21, 5], [23, 7], [23, 28], [21, 29], [11, 29], [9, 28]], 'verdi', 2)), g.b(9, 11, 14, 13, 'lamp', 4).f(10, 12, 2, 11, 'lamp', 5), g.p([[18, 12], [12, 18.5], [15.5, 18.5], [14, 23], [20, 16.5], [16.5, 16.5]], 'coal', 1, 0), g.f(10, 7, 2, 3, 'verdi', 5)),
  'printed-atlas': (g) => void (g.p([[4, 6], [16, 8], [28, 6], [28, 26], [16, 28], [4, 26]], 'wood', 2), g.p([[5, 5], [16, 7], [16, 26], [5, 24]], 'bone', 5, 0).p([[16, 7], [27, 5], [27, 24], [16, 26]], 'bone', 4, 0), g.p([[7, 9], [13, 10], [12, 16], [8, 18]], 'verdi', 4, 0).p([[19, 11], [25, 9], [25, 18], [21, 20]], 'verdi', 3, 0).c([[7, 21], [11, 19], [14, 22]], 1, 'woad', 3).c([[18, 23], [22, 22], [26, 20]], 1, 'woad', 3), g.l(16, 7, 16, 26, 1, 'bone', 2)),
  'plan-repeater': (g) => void plan(g, 'leaf', (g) => g.l(16.5, 12, 13, 21, 1, 'coal', 1).l(16.5, 12, 20, 21, 1, 'coal', 1).l(14, 18, 19, 18, 1, 'coal', 1).e(16.5, 11, 1.4, 1.4, 'coal', 1, 1).o(16.5, 11, 4, 4, 1, 'coal', 2, 310, 410).o(16.5, 11, 4, 4, 1, 'coal', 2, 130, 230)),
  'plan-room': (g) => void plan(g, 'plum', (g) => g.f(12, 11, 9, 7, 'plum', 4).p([[12, 11], [21, 11], [16.5, 15]], 'plum', 1, 0)),
  'plan-hf': (g) => void plan(g, 'woad', (g) => g.c([[11, 15], [13, 10], [15, 18], [17, 10], [19, 18], [21, 15]], 1.1, 'coal', 1)),
  'plan-lithium': (g) => void plan(g, 'verdi', (g) => g.b(11, 9, 5, 12, 'verdi', 4).b(19, 9, 5, 12, 'verdi', 4).f(13, 8, 2, 1, 'coal', 1).f(21, 8, 2, 1, 'coal', 1).l(13, 23, 21, 23, 1, 'coal', 1), true),
  'plan-jammer': (g) => void plan(g, 'rust', (g) => g.o(16.5, 15, 6, 6, 1.6, 'rust', 2).l(12.4, 19, 20.6, 11, 1.6, 'rust', 2).c([[13, 15], [15, 12], [17, 18], [19, 15]], 1, 'coal', 1).f(10, 25, 12, 1, 'bone', 2), true),
  'plan-coil-gun': (g) => void (g.over((g) => g.p([[4, 7], [27, 5], [28, 24], [5, 27]], 'woad', 3)), g.l(8, 16, 24, 14, 2, 'bone', 5), [12, 16, 20].forEach((x) => g.o(x, 15.4, 1.6, 4, 1, 'bone', 5)), g.f(8, 22, 8, 1, 'woad', 5)),
  'plan-watch': (g) => void (g.over((g) => g.p([[3, 8], [12, 4], [20, 4], [29, 8], [26, 27], [6, 27]], 'straw', 4)), g.p([[13, 7], [19, 7], [22, 11], [21, 24], [11, 24], [10, 11]], 'coal', 2).l(16, 9, 16, 23, 1, 'bone', 4), [[6, 12], [7, 17], [7, 22], [25, 12], [25, 17], [24, 22]].forEach(([x, y]) => g.d('coal', 2, [x!, y!]))),
};
export const ITEMS: Book = { ...MATTER, ...PARTS, ...LIVING, ...RADIO };
