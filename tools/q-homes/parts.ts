import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice } from '../f-art/draw.ts';
import { type Piece, type Scenery, piece } from '../f-art/scenery.ts';

/**
 * Parts the eight styles share. A piece is seen from the front, or turned a quarter (`.r`): then its depth goes away from us, its
 * top is long and its end short. 0,0 is the top left of the drawing; feet stand at the bottom.
 */
export type Ink = readonly [ramp: Ramp, tone: number];
export const both = (key: string, [front, end]: readonly [Piece, Piece]): Scenery => ({ [key]: front, [`${key}.r`]: end });
/** At rest, then lit or at work. */
export const lit = (key: string, w: number, h: number, paint: (g: Pic, on: boolean, i: number) => void, frames = 1, vent?: Point): Scenery => ({
  [key]: piece(w, h, (g) => paint(g, false, 0)),
  ...Object.fromEntries(Array.from({ length: frames }, (_, i) => [`${key}.on.${i}`, { ...piece(w, h, (g) => paint(g, true, i)), ...(vent && { vent }) }])),
});
export const turned = (key: string, states: Scenery): Scenery => Object.fromEntries(Object.entries(states).map(([k, v]) => [k.replace(key, `${key}.r`), v]));

export const fire = (g: Pic, x: number, y: number, s: number, i = 0): Pic =>
  g
    .p([[x + [0, 1, -1][i]! * s, y - 11 * s], [x + 4 * s, y - 5 * s], [x + 4 * s, y], [x + 2 * s, y + 2 * s], [x - 2 * s, y + 2 * s], [x - 4 * s, y - s], [x - 3 * s, y - 6 * s], [x - s, y - 4 * s]], 'lamp', 3, 0)
    .p([[x - [0, 1, -1][i]! * s, y - 6.4 * s], [x + 2.4 * s, y - 2 * s], [x, y + 1.5 * s], [x - 2.4 * s, y - 2 * s]], 'lamp', 5, 0);
/** A candle and its flame, from its foot. */
export const candle = (g: Pic, x: number, y: number, h: number, on: boolean): Pic => {
  g.over((g) => g.b(x - 1.5, y - h, 3, h, 'bone', 4));
  return on ? g.p([[x, y - h - 6], [x + 1.8, y - h - 2], [x, y - h], [x - 1.8, y - h - 2]], 'lamp', 4, 0).d('lamp', 5, [x - 0.5, y - h - 3]) : g.d('coal', 1, [x - 0.5, y - h - 1]);
};
export const leaves = (g: Pic, x: number, y: number, r: number, ramp: Ramp, seed: number, n = 7): void => {
  const roll = dice(seed);
  for (let i = 0; i < n; i++) g.e(x + ((roll(20) - 10) / 10) * r * 0.7, y + ((roll(20) - 10) / 10) * r * 0.55, r * 0.5, r * 0.42, ramp, 1 + (i > n / 2 ? 1 : 0), 3 + (i > n / 2 ? 1 : 0));
  for (let i = 0; i < n; i++) g.d(ramp, 5, [x - r * 0.6 + roll(Math.max(r, 1)), y - r * 0.5 + roll(Math.max(Math.floor(r * 0.8), 1))]);
};

/** A box: its top, `deep`, then its front. */
export const box = (g: Pic, x: number, y: number, w: number, deep: number, h: number, [ramp, tone]: Ink, face?: Draw): Pic =>
  g.over((g) => (g.b(x, y, w, deep, ramp, tone + 1).b(x, y + deep, w, h, ramp, tone), face?.(g)));
export const legs = (g: Pic, xs: readonly number[], y: number, h: number, [ramp, tone]: Ink, w = 3): void => xs.forEach((x, i) => g.over((g) => g.b(x, y, w, h, ramp, i === xs.length - 1 ? tone - 1 : tone)));

// ---- Beds ------------------------------------------------------------------------------------------------------------------
type Bed = { frame: Ink; sheet?: Ink; blanket: Ink; head?: number; foot?: number; /** On the blanket: 33 x 17, then 28 x 30 when turned */ mark?: (g: Pic, w: number, h: number) => void; rim?: Draw; rimEnd?: Draw };
export const bed = ({ frame, sheet = ['bone', 4], blanket, head = 20, foot = 12, mark, rim, rimEnd }: Bed): [Piece, Piece] => [
  piece(64, 46, (g) => {
    const y = 20;
    g.over((g) => g.b(4, y + 14, 56, 6, frame[0], frame[1] - 1));
    if (head) g.over((g) => g.b(2, y + 22 - head - 4, 5, head + 4, ...frame));
    g.over((g) => g.b(7, y, 50, 16, ...sheet));
    g.over((g) => (g.p([[23, y - 1], [57, y - 1], [57, y + 17], [23, y + 15]], ...blanket).p([[23, y - 1], [28, y - 1], [28, y + 15.4], [23, y + 15]], blanket[0], blanket[1] + 1, 0), mark && g.at(28, y - 1, 0, 1, (g) => mark(g, 28, 17))));
    g.over((g) => g.e(15, y + 6, 6.5, 5, 'bone', 3, 5));
    if (foot) g.over((g) => g.b(57, y + 22 - foot, 5, foot, frame[0], frame[1]));
    rim?.(g);
  }),
  piece(34, 76, (g) => {
    if (head) g.over((g) => g.b(3, 23 - head, 28, head, ...frame));
    g.over((g) => g.b(4, 18, 26, 48, ...sheet));
    g.over((g) => (g.b(3, 34, 28, 31, ...blanket).f(4, 34, 26, 4, blanket[0], blanket[1] + 1), mark && g.at(3, 38, 0, 1, (g) => mark(g, 28, 27))));
    g.over((g) => g.e(17, 26, 9, 5, 'bone', 3, 5));
    if (foot) g.over((g) => g.b(3, 72 - foot, 28, foot, frame[0], frame[1]));
    rimEnd?.(g);
  }),
];

// ---- Rugs: flat, two tiles, a border and what is woven in it ---------------------------------------------------------------------
type Rug = (g: Pic, w: number, h: number) => void;
const flat = (w: number, h: number, paint: Draw): Piece => piece(w, h, paint, false);
export const rug = (key: string, weave: Rug, end: Rug = weave): Scenery => both(key, [flat(64, 32, (g) => weave(g, 64, 32)), flat(32, 64, (g) => end(g, 32, 64))]);

// ---- On a wall: what hangs there is as wide as the wall, its foot on the floor line ------------------------------------------------
export const hung = (paint: Draw): Piece => piece(32, 32, paint, false);

/** A long piece from its end: a top that goes away, a short front. */
export const endOn = (h: number, deep: number, ink: Ink, top?: Draw, face?: Draw, w = 26): Piece =>
  piece(34, h + deep + 4, (g) => {
    const x = (34 - w) / 2;
    box(g, x, 2, w, deep, h, ink);
    if (top) g.at(x, 2, 0, 1, top);
    if (face) g.at(x, 2 + deep, 0, 1, face);
  });
/** The side of a cupboard: boards, no door. */
export const side = (h: number, ink: Ink, deep = 6, w = 20): Piece =>
  piece(32, h + 4, (g) => {
    const x = (32 - w) / 2;
    box(g, x, 2, w, deep, h - deep, ink, (g) => g.b(x + 3, 2 + deep + 3, w - 6, h - deep - 7, ink[0], ink[1] - 0.6, -1));
  });
