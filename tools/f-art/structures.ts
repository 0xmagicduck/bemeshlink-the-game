import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point, dice } from './draw.ts';
import { TOOLS } from './gear.ts';
import { stone } from './items.ts';
import { type Piece, type Scenery, bricks, cabinet, mast, piece } from './scenery.ts';

/**
 * What players build. The states follow the key: `.r` turned a quarter, `.top` a wall that goes on below, `.open`, `.on.<n>` at
 * work or lit, `.<n>` a crop that grows. One that is absent falls back on the key alone.
 */
const tile = (paint: Draw): Piece => piece(32, 32, paint, false);
const fire = (g: Pic, x: number, y: number, s: number, i = 0): Pic =>
  g
    .p([[x + [0, 1, -1][i]! * s, y - 11 * s], [x + 4 * s, y - 5 * s], [x + 4 * s, y], [x + 2 * s, y + 2 * s], [x - 2 * s, y + 2 * s], [x - 4 * s, y - s], [x - 3 * s, y - 6 * s], [x - s, y - 4 * s]], 'lamp', 3, 0)
    .p([[x - [0, 1, -1][i]! * s, y - 6.4 * s], [x + 2.4 * s, y - 2 * s], [x, y + 1.5 * s], [x - 2.4 * s, y - 2 * s]], 'lamp', 5, 0);
const led = (g: Pic, x: number, y: number, on: boolean): Pic => (on ? g.d('radio', 0, [x, y], [x + 1, y]) : g.d('coal', 4, [x, y], [x + 1, y]));

// ---- Tables: one top, things on it, seen from the front or from the end ----------------------------------------------------------
type On = readonly [along: number, draw: Draw];
/** On the same table turned a quarter: where it lies on the top, 26 wide and 30 deep, and how it looks from above. */
type Lying = readonly [x: number, y: number, draw: Draw, scale?: number, deg?: number];
/** `along` from 0 to 1. Things stand around 0,0, their foot. */
const table = (top: Ramp, tone: number, legs: Ramp, on: readonly On[], end: readonly Lying[]): [Piece, Piece] => [
  piece(70, 46, (g) => void g.at(3, 0, 0, 1, (g) => {
    g.over((g) => g.b(4, 30, 4, 13, legs, 3).b(56, 30, 4, 13, legs, 2));
    g.over((g) => g.b(8, 36, 48, 2.6, legs, 2));
    g.over((g) => g.b(2, 17, 60, 10, top, tone).b(2, 27, 60, 4, top, tone - 1)).f(6, 21, 17, 1, top, tone - 1).f(30, 24, 22, 1, top, tone - 1).f(40, 19, 13, 1, top, tone + 1);
    for (const [along, paint] of on) g.at(8 + along * 48, 25, 0, 1, paint);
  })),
  // The same height, the same edge towards us; the top goes away from us, so it is short, and what lies on it is seen from above.
  piece(38, 62, (g) => void g.at(3, 0, 0, 1, (g) => {
    g.f(5, 46, 22, 9, legs, 0).over((g) => g.b(8, 43, 3, 12, legs, 1).b(21, 43, 3, 12, legs, 1));
    g.over((g) => g.b(2, 43, 4.6, 16, legs, 3).b(25.4, 43, 4.6, 16, legs, 2)).over((g) => g.b(6, 51, 20, 2.6, legs, 2));
    g.over((g) => g.b(1, 11, 30, 30, top, tone).b(1, 41, 30, 5, top, tone - 1)).f(2, 40, 28, 1, top, tone + 1);
    for (const [x, y, h] of [[8, 13, 11], [8, 29, 8], [16, 18, 15], [23, 12, 9], [23, 27, 12]] as const) g.f(x, y, 1, h, top, tone - 1);
    for (const [x, y, paint, scale = 1, deg = 0] of end) g.at(3 + x, 11 + y, deg, scale, paint);
  })),
];
const turned = (key: string, states: Scenery): Scenery => Object.fromEntries(Object.entries(states).map(([k, v]) => [k.replace(key, `${key}.r`), v]));
const both = (key: string, [front, end]: [Piece, Piece]): Scenery => ({ [key]: front, [`${key}.r`]: end });
/** A tool lying on a table. */
const lying = (key: string, deg: number, scale = 0.6): Draw => (g) => void g.at(0, -2, deg, scale, TOOLS[key]!.draw);
const vice: Draw = (g) => void g.over((g) => g.b(-5, -8, 4, 8, 'steel', 3).b(2, -8, 4, 8, 'steel', 4).b(-5, -3, 11, 3, 'steel', 2)).l(6, -5, 10, -5, 1, 'steel', 5);
const lampOn: Draw = (g) => void (g.over((g) => g.c([[0, 0], [-1, -9], [5, -14]], 1.6, 'coal', 4)), g.over((g) => g.p([[3, -17], [10, -14], [9, -9], [1, -12]], 'verdi', 3)), g.e(6, -10.5, 2.4, 1.6, 'lamp', 5, 5));
const box = (w: number, h: number, ramp: Ramp, tone: number, face?: Draw): Draw => (g) => void g.over((g) => (g.b(-w / 2, -h, w, 3, ramp, tone + 1).b(-w / 2, 3 - h, w, h - 3, ramp, tone), face?.(g)));
const dial = (x: number, y: number, r = 2.6): Draw => (g) => void g.e(x, y, r, r, 'bone', 4, 5).l(x, y + r - 1, x + 1, y - r + 1, 1, 'coal', 0);
const jar = (ramp: Ramp): Draw => (g) => void g.over((g) => g.b(-2.5, -6, 5, 6, ramp, 4).b(-1.5, -8, 3, 2, 'wood', 4)).d('bone', 5, [-2, -5], [-2, -4]);
const scope: Draw = box(15, 13, 'steel', 3, (g) => g.f(-6, -8, 8, 6, 'verdi', 1).c([[-5.5, -5], [-4, -7], [-2, -3], [0, -7], [2, -5]], 1, 'verdi', 5).d('coal', 1, [4, -8], [4, -5]).d('lamp', 4, [5, -3]));
const paper: Draw = (g) => void g.p([[-5, -3], [4, -4], [6, 0], [-4, 1]], 'bone', 4, 0).f(-2, -2, 5, 1, 'bone', 2);


// ---- The same things from above, for a table turned a quarter. They lie along it. ------------------------------------------------
/** Its top, deep, and a thin front under it. */
const block = (w: number, deep: number, front: number, ramp: Ramp, tone: number, face?: Draw): Draw => (g) => void (g.f(-w / 2, 1, w + 2, 1, 'coal', 0), g.over((g) => (g.b(-w / 2, -front - deep, w, deep, ramp, tone + 1).b(-w / 2, -front, w, front, ramp, tone), face?.(g))));
const onTop = {
  vice: ((g) => void (g.over((g) => g.b(-7, -9, 14, 5, 'steel', 4)), g.over((g) => g.b(-7, -2, 14, 5, 'steel', 4).f(-7, 2, 14, 2, 'steel', 2)), g.f(-5, -4, 10, 2, 'coal', 0), g.over((g) => g.l(0, 4, 0, 9, 2.4, 'steel', 5)), g.over((g) => g.l(-5, 9, 5, 9, 2, 'steel', 4)))) as Draw,
  hammer: ((g) => void (g.over((g) => g.l(0, -6, 0, 9, 2.6, 'wood', 4)), g.over((g) => g.b(-5.5, -9, 11, 5, 'coal', 4)), g.f(-5, -8, 2, 3, 'steel', 5))) as Draw,
  knife: ((g) => void (g.over((g) => g.p([[-1.6, 2], [1.6, 2], [1.6, -6], [0, -9], [-1.6, -6]], 'steel', 4)), g.over((g) => g.b(-1.8, 2, 3.6, 6, 'rust', 3)))) as Draw,
  tin: (ramp: Ramp): Draw => (g) => void (g.over((g) => g.e(0, 0, 4, 3.4, ramp, 3, 5).b(-4, 0, 8, 4, ramp, 3)), g.e(0, 0, 2.8, 2, 'coal', 0, 1)),
  lamp: ((g) => void (g.p([[-9, 1], [1, -2], [3, 6], [-3, 9], [-9, 7]], 'lamp', 5, 0), g.over((g) => g.e(5, -3, 3, 2.4, 'coal', 2, 4)), g.over((g) => g.c([[5, -4], [4, -8], [-1, -4]], 1.6, 'coal', 4)), g.over((g) => g.e(-2, -1, 5, 4, 'verdi', 2, 4)), g.d('verdi', 5, [-4, -3], [-3, -4]))) as Draw,
  sewing: ((g) => void (g.over((g) => g.b(-7, -13, 13, 22, 'wood', 4)), g.over((g) => g.b(-4, -11, 7, 17, 'coal', 3)), g.f(-3, -10, 1, 14, 'coal', 5).d('lamp', 4, [0, -6], [0, -4], [0, -2], [1, -5], [1, -3]), g.over((g) => g.b(-5, -13, 9, 5, 'coal', 4)), g.f(-1, -8, 1, 3, 'steel', 5), g.over((g) => g.e(0, 7, 5, 3, 'steel', 3, 5)), g.e(0, 7, 1.6, 1, 'coal', 1, 1))) as Draw,
  cloth: ((g) => void (g.over((g) => g.p([[-5, -7], [7, -8], [8, 2], [7, 13], [1, 15], [-4, 9]], 'woad', 4)), g.l(0, -5, -1, 9, 1, 'woad', 2).l(4, -6, 4, 11, 1, 'woad', 3))) as Draw,
  reels: ((g) => void (g.over((g) => g.e(0, 0, 3.4, 3, 'rust', 2, 5)).d('coal', 0, [0, 0], [-1, 0]), g.over((g) => g.e(6, 3, 3, 2.6, 'lamp', 2, 5)).d('coal', 0, [6, 3], [5, 3]))) as Draw,
  scope: block(17, 11, 9, 'steel', 3, (g) => g.f(-6, -17, 11, 1, 'steel', 2).f(-6, -14, 11, 1, 'steel', 2).f(-7, -8, 9, 6, 'verdi', 1).c([[-6.5, -5], [-5, -7], [-3, -3], [-1, -7], [1, -5]], 1, 'verdi', 5).d('coal', 1, [4, -7], [4, -4]).d('lamp', 4, [6, -7])),
  board: ((g) => void (g.over((g) => g.b(-5, -7, 10, 13, 'pine', 4)), g.f(-3, -3, 4, 4, 'coal', 2).d('lamp', 4, [-4, -6], [-2, -6], [0, -6], [3, -6], [3, -2], [3, 1]).d('steel', 5, [-4, 3], [-2, 3], [0, 3], [2, 3]))) as Draw,
  lens: ((g) => void (g.over((g) => g.c([[8, 8], [7, 1], [1, 0]], 1.8, 'steel', 4)), g.over((g) => g.e(8, 8, 3, 2.2, 'coal', 2, 4)), g.over((g) => g.e(-1, 0, 5.4, 4.6, 'steel', 4, 5)), g.e(-1, 0, 3.8, 3.2, 'woad', 3, 5))) as Draw,
  press: ((g) => void (g.over((g) => g.b(-7, -6, 13, 11, 'rust', 3).f(-7, 3, 13, 2, 'rust', 1)), g.over((g) => g.e(0, -2, 4.6, 3.8, 'rust', 3, 5)), g.e(0, -2, 1.8, 1.4, 'coal', 0, 1), g.over((g) => g.l(4, -2, 11, 9, 2.4, 'steel', 4)), g.over((g) => g.e(11, 10, 2.4, 2.4, 'coal', 2, 4)))) as Draw,
  rounds: ((g) => void (g.over((g) => g.b(-6, -7, 12, 13, 'wood', 4).f(-6, 5, 12, 2, 'wood', 2)), [-5, -1, 3].forEach((y) => [-4, 0, 4].forEach((x) => g.e(x - 0.1, y + 0.4, 1.9, 1.7, 'lamp', 2, 5))))) as Draw,
  ammo: block(13, 9, 4, 'leaf', 3, (g) => g.f(-2, -10, 4, 4, 'leaf', 2).f(-4, -3, 8, 1, 'bone', 4)),
  scale: ((g) => void (g.over((g) => g.b(-5, -4, 10, 10, 'steel', 3).f(-5, 4, 10, 2, 'steel', 1)), g.over((g) => g.e(0, -2, 5, 3.8, 'steel', 4, 5)), g.e(0, -2, 2.6, 1.8, 'coal', 2, 3).f(-3, 4, 5, 1, 'bone', 5))) as Draw,
  receiver: block(19, 11, 9, 'coal', 3, (g) => (g.f(-6, -17, 12, 1, 'coal', 2).f(-6, -14, 12, 1, 'coal', 2), dial(-5, -4.6, 3.4)(g), g.f(1, -7, 6, 3, 'lamp', 4).d('steel', 5, [2, -2], [5, -2]))),
  coils: ((g) => void (g.over((g) => g.b(-5, -7, 10, 13, 'wood', 4)), [-5, 0].forEach((y) => g.over((g) => g.l(-3, y, 3, y, 4, 'rust', 4)).f(-2, y - 2, 1, 4, 'rust', 2).f(0, y - 2, 1, 4, 'rust', 2).f(2, y - 2, 1, 4, 'rust', 2)))) as Draw,
  sheet: ((g) => void (g.p([[-4, -6], [4, -5], [4, 6], [-5, 5]], 'bone', 4, 0), g.f(-2, -3, 4, 1, 'bone', 2).f(-2, -1, 5, 1, 'bone', 2).f(-3, 1, 4, 1, 'bone', 2), g.over((g) => g.l(4, -2, 1, 5, 1.4, 'lamp', 4)))) as Draw,
  microphone: ((g) => void (g.over((g) => g.e(0, 3, 4.4, 3.4, 'coal', 2, 4)), g.over((g) => g.l(0, 3, 0, -3, 2, 'coal', 4)), g.over((g) => g.b(-3, -9, 6, 7, 'steel', 4)), g.f(-2, -7, 4, 1, 'steel', 2).f(-2, -5, 4, 1, 'steel', 2))) as Draw,
  transceiver: block(21, 8, 11, 'verdi', 2, (g) => (g.f(-7, -17, 14, 1, 'verdi', 1).f(-7, -14, 14, 1, 'verdi', 1), dial(-5, -5.4, 4)(g), g.f(1, -9, 7, 3, 'lamp', 4).e(4, -3, 1.9, 1.9, 'bone', 4, 5), led(g, 7, -3, true))),
  amplifier: block(12, 8, 7, 'coal', 3, (g) => void (g.b(-4.5, -14, 9, 6, 'coal', 1), g.e(-2, -11, 2, 2.2, 'lamp', 4, 5), g.e(3, -11, 2, 2.2, 'lamp', 4, 5), g.f(-4, -5, 8, 1, 'coal', 1))),
  headphones: ((g) => void (g.over((g) => g.o(0, 0, 5, 6, 1.8, 'coal', 4, 170, 370)), g.over((g) => g.b(-7.4, 0, 5, 6, 'rust', 4)), g.over((g) => g.b(2.6, 0, 5, 6, 'rust', 3)))) as Draw,
};

// ---- Workshops -----------------------------------------------------------------------------------------------------------------------
const lit = (key: string, w: number, h: number, paint: (g: Pic, on: boolean, i: number) => void, frames = 1, shadow?: Piece['shadow'], vent?: Point): Scenery => ({
  [key]: piece(w, h, (g) => paint(g, false, 0), shadow),
  ...Object.fromEntries(Array.from({ length: frames }, (_, i) => [`${key}.on.${i}`, { ...piece(w, h, (g) => paint(g, true, i), shadow), ...(vent && { vent }) }])),
});
const campfire = (g: Pic, on: boolean, i: number): void => {
  for (const [x, y] of [[9, 24], [16, 21], [23, 23]] as const) stone(g, x - 3.5, y - 3, 8, 6, 'stone', 3);
  g.over((g) => g.l(6, 29, 24, 22, 4, 'wood', on ? 2 : 3)).over((g) => g.l(9, 22, 26, 29, 4, 'wood', on ? 3 : 2));
  if (on) fire(g, 16, 23, 1.55, i);
  else g.e(16, 25, 5, 2.4, 'stone', 1, 2).d('coal', 0, [14, 25], [18, 24]);
  for (const [x, y] of [[5, 29], [13, 32], [21, 32], [28, 28]] as const) stone(g, x - 4, y - 4, 8, 6.5, 'stone', 4);
};
const kiln = (g: Pic, on: boolean): void => {
  g.over((g) => g.p([[8, 62], [10, 34], [18, 20], [26, 15], [38, 15], [46, 20], [54, 34], [56, 62]], 'rust', 3));
  const roll = dice(7);
  for (let y = 22; y < 60; y += 5) for (let x = 12 + (y % 2) * 4; x < 54; x += 9) if (Math.abs(x - 29) < 2 + Math.min((y - 15) * 0.55, 17)) g.f(x + roll(2), y, 7, 1, 'rust', roll(3) ? 2 : 4).f(x - 1, y + 1, 1, 3, 'rust', 2);
  g.over((g) => g.b(25, 5, 14, 12, 'rust', 3).f(25, 9, 14, 1, 'rust', 1)).e(32, 5.6, 6, 2, 'coal', 0, 1);
  g.over((g) => g.p([[20, 62], [20, 47], [26, 40], [38, 40], [44, 47], [44, 62]], 'stone', 3));
  g.p([[24, 62], [24, 49], [28, 44], [36, 44], [40, 49], [40, 62]], 'coal', 0, 0);
  if (on) fire(g, 32, 59, 1.2).f(25, 60, 14, 2, 'lamp', 4);
};
const forge = (g: Pic, on: boolean): void => {
  // Hearth with its hood at the back, anvil in front, bellows on the side.
  g.over((g) => g.p([[6, 30], [14, 10], [20, 10], [20, 2], [28, 2], [28, 10], [33, 10], [40, 30]], 'coal', 3).f(20, 6, 8, 1, 'coal', 1));
  g.over((g) => bricks(g, 4, 30, 38, 24, 'rust', 3, 5)).over((g) => g.b(3, 28, 40, 4, 'stone', 4));
  g.e(23, 29, 12, 2.6, 'coal', 1, 2);
  if (on) fire(g, 21, 29, 0.9).e(24, 30, 9, 1.6, 'lamp', 3, 5);
  g.over((g) => g.p([[44, 34], [58, 30], [61, 42], [58, 50], [44, 46]], 'wood', 3)).f(47, 37, 12, 1, 'wood', 1).f(47, 42, 12, 1, 'wood', 1).over((g) => g.l(44, 40, 38, 40, 3, 'steel', 3));
  g.over((g) => g.b(20, 53, 11, 9, 'wood', 3)).over((g) => g.p([[12, 45], [37, 45], [37, 50], [30, 51], [29, 55], [22, 55], [21, 51], [16, 49]], 'steel', 3).f(16, 45, 20, 1, 'steel', 5));
  g.at(40, 60, 62, 0.55, TOOLS['iron-hammer']!.draw);
};
const pot = (g: Pic, x: number, y: number): Pic => g.over((g) => g.b(x - 5.5, y, 11, 8, 'rust', 4).e(x, y, 5.5, 1.8, 'rust', 4, 5)).e(x, y + 0.2, 4, 1, 'wood', 1, 1);
const stove = (g: Pic, on: boolean): void => {
  g.over((g) => g.l(47, 20, 47, 2, 5, 'coal', 3)).f(45, 6, 4, 1, 'coal', 1);
  g.over((g) => g.b(8, 16, 46, 11, 'coal', 4).b(8, 27, 46, 18, 'coal', 3)).f(8, 27, 46, 1, 'lamp', 3);
  for (const [cx, cy] of [[19, 21], [34, 22]] as const) g.o(cx, cy, 5, 2.6, 1, 'coal', 2);
  pot(g, 19.5, 12);
  g.over((g) => g.b(12, 31, 13, 9, 'coal', 2)).f(14, 34, 9, 3, on ? 'lamp' : 'coal', on ? 4 : 0);
  g.over((g) => g.b(30, 31, 18, 11, 'coal', 3)).f(35, 33, 8, 1, 'lamp', 4);
};
/** The same along its length: the hob is short, seen from above, its fire door on our side, the pipe at the far end. */
const stoveAlong = (g: Pic, on: boolean): void => {
  g.over((g) => g.b(3, 18, 28, 24, 'coal', 4).b(3, 42, 28, 18, 'coal', 3)).f(3, 42, 28, 1, 'lamp', 3).f(4, 29, 26, 1, 'coal', 3);
  g.o(11, 24, 4.6, 2.8, 1, 'coal', 2).o(22, 36, 5.4, 3.2, 1, 'coal', 2).e(22, 36, 3.4, 1.8, 'coal', 2, 3).o(11, 36, 5.4, 3.2, 1, 'coal', 2);
  g.over((g) => g.e(24, 23, 4.4, 2.4, 'coal', 2, 3)).over((g) => g.l(24, 23, 24, 3, 5, 'coal', 3)).f(22, 7, 4, 1, 'coal', 1);
  pot(g, 11, 28);
  g.over((g) => g.b(7, 46, 20, 10, 'coal', 2)).f(10, 50, 14, 3, on ? 'lamp' : 'coal', on ? 4 : 0).f(14, 47, 6, 1, 'lamp', 4);
};
const still = (g: Pic, on: boolean): void => {
  g.over((g) => g.b(5, 34, 16, 8, 'stone', 3)).f(8, 37, 10, 3, on ? 'lamp' : 'coal', on ? 4 : 0);
  g.over((g) => g.e(13, 26, 9.5, 9, 'rust', 2, 5)).over((g) => g.p([[10, 18], [11, 9], [15, 9], [16, 18]], 'rust', 4));
  g.over((g) => g.c([[13, 10], [17, 4], [24, 7], [27, 17]], 2.6, 'rust', 4));
  g.over((g) => g.b(23, 18, 9, 17, 'steel', 3)).f(24, 22, 7, 1, 'rust', 4).f(24, 26, 7, 1, 'rust', 4).f(24, 30, 7, 1, 'rust', 4);
  g.over((g) => g.b(25, 36, 6, 7, 'verdi', 4)).d('bone', 5, [26, 38]);
};
const machineShop = (g: Pic): void => {
  g.over((g) => g.b(5, 40, 54, 20, 'steel', 2)).over((g) => g.b(3, 34, 58, 8, 'steel', 3));
  g.over((g) => g.b(5, 17, 18, 20, 'verdi', 3)).f(8, 21, 12, 6, 'coal', 2).d('lamp', 4, [9, 23], [13, 23]).d('bone', 5, [17, 23]);
  g.over((g) => g.e(26, 27, 5, 6, 'steel', 2, 5)).e(26, 27, 2, 2.4, 'coal', 1, 1).l(28, 27, 46, 27, 2.4, 'steel', 5);
  g.over((g) => g.b(46, 19, 11, 17, 'verdi', 3)).over((g) => g.e(58, 27, 3, 4, 'steel', 3, 5));
  g.over((g) => g.p([[32, 36], [33, 30], [41, 30], [42, 36]], 'steel', 4)).c([[10, 46], [14, 48], [19, 46], [17, 50]], 1, 'steel', 5);
  g.b(27, 45, 14, 11, 'steel', 1).b(44, 45, 12, 5, 'steel', 3).b(44, 52, 12, 5, 'steel', 3).over((g) => g.c([[20, 17], [22, 6], [32, 7]], 1.8, 'coal', 4)).over((g) => g.p([[29, 4], [37, 4], [39, 10], [28, 10]], 'lamp', 3));
};
const rack = (turned: boolean): Piece => {
  const w = turned ? 34 : 64;
  return piece(w, 48, (g) => {
    g.over((g) => g.l(5, 4, 3, 45, 3, 'wood', 4)).over((g) => g.l(w - 5, 4, w - 3, 45, 3, 'wood', 3)).over((g) => g.l(2, 7, w - 2, 7, 3, 'wood', 4)).over((g) => g.l(3, 40, w - 3, 40, 2.4, 'wood', 2));
    const hides: [number, Ramp, number][] = turned ? [[17, 'rust', 3]] : [[20, 'rust', 3], [44, 'straw', 3]];
    for (const [x, ramp, tone] of hides) g.over((g) => g.p([[x - 9, 11], [x - 4, 13], [x + 4, 13], [x + 9, 11], [x + 8, 20], [x + 10, 34], [x + 4, 32], [x, 37], [x - 4, 32], [x - 10, 34], [x - 8, 20]], ramp, tone)).l(x, 15, x, 31, 1, ramp, tone - 1);
    for (const [x] of hides) for (const s of [-1, 1]) g.l(x + s * 8, 12, x + s * 10, 7, 1, 'bone', 4).l(x + s * 9, 33, x + s * 11, 40, 1, 'bone', 4);
  });
};
const SHOPS: Scenery = {
  'forgotten-crate': piece(32, 32, (g) => void (g.at(0, 0, 0, 1, crateOf('wood', 2)), g.p([[17, 8], [24, 7], [21, 12], [18, 14]], 'coal', 0, 0), g.p([[4, 24], [8, 20], [11, 29], [4, 29]], 'pine', 3, 0).d('pine', 5, [6, 23], [8, 26]))),
  ...lit('campfire', 36, 36, (g, on, i) => void g.at(2, 0, 0, 1, (g) => campfire(g, on, i)), 3, [19, 31, 15, 4], [18, 7]),
  ...both('workbench', table('wood', 4, 'wood', [[0.06, vice], [0.42, lying('iron-hammer', 70)], [0.75, lying('iron-knife', 110)], [0.96, jar('rust')]], [[12, 8, onTop.hammer, 0.95, 62], [22, 15, onTop.knife, 0.9, 24], [5, 15, onTop.tin('rust'), 0.9], [14, 24, onTop.vice, 0.85]])),
  ...lit('kiln', 64, 66, kiln, 1, undefined, [32, 5]),
  'tanning-rack': rack(false),
  'tanning-rack.r': rack(true),
  ...both('sewing-table', table('wood', 3, 'wood', [[0.1, (g) => void (g.over((g) => g.p([[-5, 0], [-5, -3], [2, -3], [2, -12], [-7, -12], [-7, -15], [6, -15], [6, 0]], 'coal', 3)), g.e(7, -8, 2.6, 3.4, 'steel', 3, 5), g.l(-6, -12, -6, -4, 1, 'steel', 5))], [0.48, (g) => void g.over((g) => g.p([[-9, -5], [6, -6], [9, 2], [6, 10], [-6, 9]], 'woad', 4)).l(-4, -3, -3, 7, 1, 'woad', 2).l(2, -4, 4, 8, 1, 'woad', 2)], [0.78, (g) => void g.over((g) => g.e(0, -2, 3, 3, 'rust', 2, 5)).over((g) => g.e(6, 0, 2.6, 2.6, 'lamp', 2, 5))], [0.98, lampOn]], [[9, 12, onTop.sewing], [20, 13, onTop.cloth], [6, 26, onTop.reels]])),
  ...lit('forge', 64, 66, forge, 1, undefined, [24, 2]),
  ...lit('kitchen-stove', 64, 50, stove, 1, undefined, [47, 2]),
  ...turned('kitchen-stove', lit('kitchen-stove', 34, 64, stoveAlong, 1, undefined, [24, 3])),
  ...lit('still', 34, 46, still),
  ...both('electronics-bench', table('verdi', 2, 'steel', [[0.1, scope], [0.4, (g) => void (g.over((g) => g.p([[-7, -4], [6, -5], [8, 1], [-6, 2]], 'pine', 4)).d('lamp', 4, [-3, -3], [0, -2], [3, -3]).f(-1, -1, 4, 1, 'coal', 1))], [0.66, (g) => void (g.over((g) => g.c([[2, 1], [3, -9], [-3, -13]], 1.4, 'steel', 4)), g.over((g) => g.o(-6, -12, 4, 4, 1.6, 'steel', 4)).e(-6, -12, 3, 3, 'woad', 3, 5))], [0.96, lampOn]], [[8, 13, onTop.scope, 0.9], [21, 7, onTop.lens, 0.8], [7, 22, onTop.board], [20, 21, onTop.lamp, 0.9]])),
  'machine-shop': piece(64, 64, machineShop),
  ...both('loading-bench', table('leaf', 2, 'steel', [[0.08, (g) => void (g.over((g) => g.l(0, 0, 0, -14, 4, 'rust', 3)), g.over((g) => g.b(-5, -16, 10, 4, 'rust', 4)), g.over((g) => g.l(4, -13, 10, -4, 2, 'steel', 4)))], [0.36, (g) => void [-4, 0, 4].forEach((x) => g.over((g) => g.b(x - 1.5, -6, 3, 6, 'lamp', 4).p([[x - 1.5, -6], [x, -9], [x + 1.5, -6]], 'rust', 4)))], [0.64, box(12, 8, 'leaf', 3, (g) => g.f(-4, -4, 8, 1, 'bone', 4))], [0.94, (g) => void (g.over((g) => g.b(-5, -3, 10, 3, 'steel', 3)), g.over((g) => g.e(0, -5, 6, 2.4, 'steel', 4, 5)), g.e(0, -6, 2, 1.4, 'coal', 2, 3))]], [[8, 5, onTop.press], [20, 24, onTop.rounds], [7, 28, onTop.ammo], [21, 8, onTop.scale]])),
  ...both('radio-bench', table('wood', 3, 'steel', [[0.1, box(17, 14, 'coal', 3, (g) => (dial(-4, -6, 3.4)(g), g.f(2, -9, 5, 3, 'lamp', 4).d('steel', 5, [3, -3], [6, -3])))], [0.44, (g) => void (g.over((g) => g.b(-6, -4, 12, 4, 'steel', 3)), [-5, -2, 1, 4].forEach((x) => g.b(x, -9, 1.6, 6, 'steel', 5)))], [0.7, paper], [0.95, (g) => void (g.over((g) => g.p([[-5, 1], [-4, -2], [4, -2], [5, 1]], 'coal', 3)), g.over((g) => g.l(0, -2, 1, -9, 1.6, 'coal', 4)).over((g) => g.b(-1.5, -14, 5, 6, 'steel', 4)))]], [[10, 15, onTop.receiver], [22, 23, onTop.coils], [6, 24, onTop.sheet], [14, 25, onTop.microphone]])),
  ...both('clean-hood', [
    piece(64, 56, (g) => void (g.over((g) => g.b(4, 36, 56, 17, 'steel', 4)).f(31.5, 38, 1, 14, 'steel', 2).f(26, 42, 3, 1, 'steel', 2).f(35, 42, 3, 1, 'steel', 2), g.over((g) => g.b(3, 4, 58, 10, 'bone', 4)), g.f(7, 8, 12, 2, 'woad', 3).d('leaf', 4, [52, 8], [54, 8]), g.over((g) => g.b(4, 14, 56, 22, 'steel', 3)), g.f(7, 16, 50, 17, 'woad', 1), g.p([[7, 16], [26, 16], [14, 33], [7, 33]], 'woad', 4, 0).p([[32, 16], [37, 16], [25, 33], [20, 33]], 'woad', 3, 0), g.f(7, 15, 50, 1, 'lamp', 5), g.at(30, 32, 0, 1, jar('verdi')), g.at(42, 32, 0, 1, jar('plum')), g.at(50, 33, 0, 1, paper), g.over((g) => g.b(3, 33, 58, 4, 'bone', 4)))),
    // From its end: the cupboard, the glass box on it with what is inside, and its roof, short, with the fan that draws.
    piece(38, 66, (g) => void g.at(3, 0, 0, 1, (g) => {
      g.over((g) => g.b(2, 46, 28, 17, 'steel', 3)).f(7, 50, 18, 1, 'steel', 4).f(7, 51, 18, 8, 'steel', 2).f(14, 53, 4, 1, 'steel', 5);
      g.over((g) => g.b(3, 25, 26, 18, 'steel', 3)).f(5, 27, 22, 16, 'woad', 1).p([[5, 27], [14, 27], [7, 42], [5, 42]], 'woad', 4, 0).p([[18, 27], [21, 27], [14, 42], [11, 42]], 'woad', 3, 0).f(5, 26, 22, 1, 'lamp', 5);
      g.at(12, 42, 0, 1, jar('verdi')).at(20, 42, 0, 1, jar('plum')).over((g) => g.b(1, 42, 30, 4, 'bone', 4));
      g.over((g) => g.b(1, 3, 30, 16, 'bone', 4).b(1, 19, 30, 7, 'bone', 3)).f(5, 22, 9, 2, 'woad', 3).d('leaf', 4, [24, 22], [26, 22]);
      g.over((g) => g.e(16, 11, 8, 5, 'bone', 2, 3)).e(16, 11, 6, 3.6, 'coal', 1, 2).l(10, 11, 22, 11, 1, 'bone', 3).l(16, 7, 16, 15, 1, 'bone', 3);
    })),
  ]),
};
function crateOf(ramp: Ramp, tone: number): Draw {
  return (g) => void (g.over((g) => g.b(3, 6, 26, 7, ramp, tone + 1).b(3, 13, 26, 17, ramp, tone)), g.f(3, 9, 26, 1, ramp, tone - 1).f(3, 18, 26, 1, ramp, tone - 1).f(3, 24, 26, 1, ramp, tone - 1), g.over((g) => g.b(3, 12, 4, 18, ramp, tone + 1)).over((g) => g.b(25, 12, 4, 18, ramp, tone + 1)), g.d('steel', 5, [4, 14], [26, 14], [4, 27], [26, 27]));
}

// ---- Walls ---------------------------------------------------------------------------------------------------------------------------
type Skin = { face: Draw; /** The same from above, for a wall that goes on */ top: Draw };
const planks = (ramp: Ramp, tone: number, seed: number): Draw => (g) => {
  const roll = dice(seed);
  for (let i = 0; i < 4; i++) {
    const t = tone + [0, 0.6, -0.6, 0][roll(4)]!;
    g.f(i * 8, 0, 8, 32, ramp, t).f(i * 8, 0, 1, 32, ramp, t + 1).f(i * 8 + 7, 0, 1, 32, ramp, tone - 2);
    for (let k = 0; k < 2; k++) g.f(i * 8 + 2 + roll(4), 5 + roll(19), 1, 3 + roll(5), ramp, t - 1);
  }
};
const wall = (face: Draw, cap: [Ramp, number], top: Draw): Skin => ({ face: (g) => (face(g), void g.f(0, 0, 32, 4, cap[0], cap[1] + 1).f(0, 0, 32, 1, cap[0], cap[1] + 2).f(0, 4, 32, 1, cap[0], cap[1] - 2).f(0, 31, 32, 1, 'coal', 0)), top });
/** What is on top of a wall: an edge on each side, and the middle. */
const ridge = (ramp: Ramp, tone: number, inside?: Draw): Draw => (g) => (g.f(0, 0, 32, 32, ramp, tone - 2).f(2, 0, 28, 32, ramp, tone).f(2, 0, 1, 32, ramp, tone + 1).f(29, 0, 1, 32, ramp, tone - 1), void inside?.(g));
const WALLS: Record<string, Skin> = {
  'plank-wall': wall((g) => (planks('wood', 3, 3)(g), void g.f(0, 11, 32, 3, 'wood', 4).f(0, 14, 32, 1, 'wood', 1).f(0, 24, 32, 3, 'wood', 4).f(0, 27, 32, 1, 'wood', 1).d('steel', 5, [4, 12], [12, 12], [20, 12], [28, 12], [4, 25], [12, 25], [20, 25], [28, 25])), ['wood', 3], ridge('wood', 3, (g) => void g.f(10, 0, 1, 32, 'wood', 2).f(20, 0, 1, 32, 'wood', 2).f(3, 15, 26, 1, 'wood', 1))),
  'dry-stone-wall': wall((g) => {
    g.f(0, 0, 32, 32, 'stone', 1);
    // Alike on both edges, so that a run of it is one wall.
    for (const [x, y, w, h, t] of [[-4, 5, 11, 7, 3], [28, 5, 11, 7, 3], [8, 4, 8, 8, 4], [17, 5, 10, 7, 3], [1, 13, 12, 7, 4], [14, 13, 9, 7, 3], [24, 12, 7, 8, 4], [-5, 21, 9, 8, 3], [27, 21, 9, 8, 3], [5, 21, 9, 9, 3], [15, 21, 11, 8, 4]] as const) g.p([[x, y + 2], [x + 2, y], [x + w - 2, y], [x + w, y + 3], [x + w - 1, y + h], [x + 1, y + h]], 'stone', t);
  }, ['stone', 3], ridge('stone', 3, (g) => void [[4, 2, 10, 8], [16, 1, 12, 10], [4, 12, 13, 9], [19, 13, 9, 8], [4, 23, 9, 8], [15, 23, 13, 8]].forEach(([x, y, w, h], i) => g.b(x!, y!, w!, h!, 'stone', 3 + (i % 2))))),
  'brick-wall': wall((g) => (bricks(g, 0, 0, 32, 32, 'rust', 3, 13), void g.f(0, 27, 32, 5, 'stone', 3).f(0, 27, 32, 1, 'stone', 4)), ['stone', 3], ridge('stone', 3, (g) => void g.f(3, 10, 26, 1, 'stone', 1).f(3, 26, 26, 1, 'stone', 1))),
  'framed-wall': wall((g) => {
    bricks(g, 0, 0, 32, 32, 'rust', 2, 17);
    for (const x of [0, 14, 28]) g.f(x, 4, 4, 28, 'steel', 3).f(x, 4, 1, 28, 'steel', 4).f(x + 3, 4, 1, 28, 'steel', 1);
    g.f(0, 15, 32, 4, 'steel', 3).f(0, 15, 32, 1, 'steel', 5).f(0, 19, 32, 1, 'steel', 1).d('steel', 5, [1, 8], [15, 8], [29, 8], [1, 26], [15, 26], [29, 26]);
  }, ['steel', 3], ridge('steel', 3, (g) => void g.f(13, 0, 6, 32, 'steel', 4).f(3, 15, 26, 2, 'steel', 1).d('steel', 5, [5, 8], [25, 8], [5, 24], [25, 24]))),
  'composite-wall': wall((g) => (g.f(0, 0, 32, 32, 'coal', 1), void [[0, 5, 15, 12], [16, 5, 16, 12], [0, 18, 8, 12], [9, 18, 15, 12], [25, 18, 7, 12]].forEach(([x, y, w, h], i) => g.b(x!, y!, w!, h!, i % 2 ? 'verdi' : 'coal', i % 2 ? 2 : 3).d('steel', 4, [x! + 2, y! + 2], [x! + w! - 3, y! + h! - 3]))), ['coal', 3], ridge('coal', 3, (g) => void g.b(6, 2, 20, 12, 'verdi', 2).b(6, 17, 20, 12, 'coal', 4))),
};
/** Fences: seen through, so drawn on nothing. The pattern goes on over the edge of the tile. */
const fence = (face: Draw, along: Draw): [Piece, Piece] => [piece(32, 30, face, false), piece(32, 32, along, false)];
const wattle = fence(
  (g) => { for (let y = 10; y < 28; y += 3) for (let x = -4; x < 34; x += 8) g.f(x + ((y / 3) % 2 | 0) * 4, y, 7, 2, 'wood', 3 + ((x + y) % 3 === 0 ? 1 : 0)); g.f(0, 28, 32, 1, 'wood', 1); for (const x of [2, 14, 26]) g.over((g) => g.l(x + 2, 5, x + 2, 29, 3, 'wood', 4)); },
  (g) => { g.over((g) => g.b(13, 0, 6, 32, 'wood', 3, 0)); for (let y = 0; y < 32; y += 4) g.f(13, y, 6, 1, 'wood', 1).f(13, y + 1, 3, 1, 'wood', 5); g.over((g) => g.e(16, 5, 2.6, 2, 'wood', 4, 5)).over((g) => g.e(16, 21, 2.6, 2, 'wood', 4, 5)); },
);
const mesh = (g: Pic, ramp: Ramp, tone: number): void => { for (let i = -24; i < 32; i += 6) g.l(i, 27, i + 20, 7, 1, ramp, tone).l(i, 7, i + 20, 27, 1, ramp, tone - 1); };
const wire = fence(
  (g) => { mesh(g, 'steel', 4); g.over((g) => g.l(0, 6, 32, 6, 2, 'steel', 4)).over((g) => g.l(16, 3, 16, 29, 3, 'steel', 3)).d('steel', 5, [2, 4], [8, 5], [24, 4], [29, 5]); },
  (g) => { g.over((g) => g.b(14, 0, 4, 32, 'steel', 3, 0)); for (let y = 1; y < 32; y += 3) g.f(14, y, 4, 1, 'steel', 5); g.over((g) => g.e(16, 16, 2.6, 2.2, 'steel', 3, 5)); },
);
const shock = (on: boolean): [Piece, Piece] => fence(
  (g) => { for (const y of [10, 16, 22]) g.f(0, y, 32, 1, 'steel', 5); g.over((g) => g.l(16, 4, 16, 29, 3, 'lamp', 3)); for (const y of [10, 16, 22]) g.over((g) => g.e(16, y + 0.5, 2.6, 1.8, 'bone', 4, 5)); g.over((g) => g.p([[21, 11], [29, 11], [29, 19], [21, 19]], 'lamp', 4)).c([[26, 12], [24, 15], [26, 15], [24, 18]], 1, 'coal', 0); if (on) g.c([[2, 10], [5, 7], [6, 11], [9, 8]], 1, 'woad', 5).c([[5, 22], [8, 19], [10, 23]], 1, 'woad', 5); },
  (g) => { g.f(13, 0, 1, 32, 'steel', 5).f(18, 0, 1, 32, 'steel', 5); g.over((g) => g.b(13, 13, 6, 6, 'lamp', 3)).e(16, 16, 2, 2, 'bone', 4, 5); if (on) g.c([[13, 4], [16, 6], [14, 8], [18, 10]], 1, 'woad', 5); },
);
const door = (frame: Ramp, ramp: Ramp, tone: number, detail: Draw): Scenery => ({
  door: tile((g) => (g.f(0, 0, 32, 32, frame, 2).f(0, 0, 32, 4, frame, 4).f(0, 4, 2, 28, frame, 3).f(30, 4, 2, 28, frame, 1), g.b(4, 5, 24, 27, ramp, tone), detail(g), void g.f(0, 31, 32, 1, 'coal', 0))),
  // Turned on its hinge: one walks through.
  'door.open': tile((g) => (g.f(0, 0, 3, 32, frame, 3).f(0, 0, 1, 32, frame, 4).f(3, 0, 1, 32, frame, 0).f(29, 0, 3, 32, frame, 2).f(28, 0, 1, 32, frame, 0), g.p([[4, 3], [9, 7], [9, 32], [4, 30]], ramp, tone).f(9, 8, 1, 24, ramp, tone - 2), void g.f(10, 30, 18, 1, frame, 1).f(10, 31, 18, 1, 'coal', 0))),
});
const doors = (key: string, d: Scenery): Scenery => Object.fromEntries(Object.entries(d).map(([k, v]) => [k.replace('door', key), v]));
const gate = (open: boolean, turned: boolean): Piece =>
  turned
    ? piece(32, 76, (g) => {
        g.over((g) => g.l(16, 2, 16, 16, 5, 'wood', 4)).over((g) => g.l(16, 60, 16, 74, 5, 'wood', 4));
        if (open) for (const y of [7, 12]) g.over((g) => g.l(18, y, 31, y + 3, 2.6, 'wood', 4));
        else g.over((g) => g.b(13, 16, 6, 44, 'wood', 4)).f(15, 18, 1, 40, 'wood', 2).f(13, 30, 6, 1, 'wood', 1).f(13, 44, 6, 1, 'wood', 1);
      }, [18, 73, 8, 2.4])
    : piece(64, 36, (g) => {
        if (open) g.over((g) => g.p([[8, 8], [16, 2], [16, 24], [8, 31]], 'wood', 2)).p([[9, 12], [15, 7], [15, 11], [9, 16]], 'wood', 4, 0).p([[9, 21], [15, 16], [15, 20], [9, 25]], 'wood', 4, 0);
        else {
          for (const y of [10, 16, 22, 28]) g.over((g) => g.l(5, y, 59, y, 3, 'wood', 4));
          g.over((g) => g.l(8, 28, 56, 10, 2.6, 'wood', 3));
        }
        g.over((g) => g.l(4, 4, 4, 34, 5, 'wood', 3)).over((g) => g.l(60, 4, 60, 34, 5, 'wood', 3));
      });
const shutters = (open: boolean): Draw => (g) => {
  planks('wood', 3, 3)(g);
  g.f(0, 0, 32, 4, 'wood', 4).f(0, 0, 32, 1, 'wood', 5).f(0, 4, 32, 1, 'wood', 1).f(0, 31, 32, 1, 'coal', 0);
  if (open) {
    g.over((g) => g.b(9, 8, 14, 15, 'bone', 3)).f(11, 10, 10, 11, 'woad', 2).p([[11, 10], [17, 10], [11, 18]], 'woad', 4, 0).f(15.5, 10, 1, 11, 'bone', 3).f(11, 15, 10, 1, 'bone', 3);
    for (const x of [1, 24]) g.over((g) => g.b(x, 7, 7, 17, 'verdi', 3)).f(x + 1, 11, 5, 1, 'verdi', 1).f(x + 1, 15, 5, 1, 'verdi', 1).f(x + 1, 19, 5, 1, 'verdi', 1);
  } else for (const x of [7, 16]) { g.over((g) => g.b(x, 7, 9, 17, 'verdi', 3)); for (let y = 10; y < 23; y += 3) g.f(x + 1.6, y, 6, 1, 'verdi', 1); }
  g.over((g) => g.b(6, 24, 20, 3, 'stone', 4));
};
const BUILT: Scenery = {
  ...Object.fromEntries(Object.entries(WALLS).flatMap(([key, { face, top }]) => [[key, tile(face)], [`${key}.top`, tile(top)]])),
  'wattle-fence': wattle[0], 'wattle-fence.top': wattle[1], 'wire-fence': wire[0], 'wire-fence.top': wire[1],
  'shock-fence': shock(false)[0], 'shock-fence.top': shock(false)[1], 'shock-fence.on.0': shock(true)[0],
  ...doors('plank-door', door('wood', 'wood', 3, (g) => (g.f(10, 6, 1, 25, 'wood', 1).f(16, 6, 1, 25, 'wood', 1).f(22, 6, 1, 25, 'wood', 1).b(4, 10, 24, 3, 'wood', 4).b(4, 23, 24, 3, 'wood', 4), void g.over((g) => g.o(24, 18, 1.8, 1.8, 1, 'coal', 4))))),
  ...doors('iron-door', door('stone', 'coal', 3, (g) => (void [9, 16, 25].forEach((y) => g.b(4, y, 15, 3, 'coal', 4).d('steel', 5, [6, y + 1], [12, y + 1])), g.over((g) => g.b(21, 15, 5, 6, 'rust', 3)).d('coal', 0, [23, 17], [23, 18]), void g.b(10, 6.5, 12, 1.6, 'coal', 0, 0)))),
  ...doors('steel-door', door('stone', 'steel', 3, (g) => (g.b(6, 7, 20, 23, 'steel', 4), g.over((g) => g.o(16, 17, 5.4, 5.4, 2, 'steel', 4)), g.l(16, 11, 16, 23, 1, 'steel', 5).l(10, 17, 22, 17, 1, 'steel', 5), g.e(16, 17, 2, 2, 'coal', 2, 3), void g.d('coal', 1, [7, 9], [24, 9], [7, 27], [24, 27])))),
  'farm-gate': gate(false, false), 'farm-gate.open': gate(true, false), 'farm-gate.r': gate(false, true), 'farm-gate.r.open': gate(true, true),
  'shutter-window': tile(shutters(false)), 'shutter-window.open': tile(shutters(true)),
  'thatch-roof': tile((g) => { g.f(0, 0, 32, 32, 'straw', 2); const roll = dice(3); for (let y = 0; y < 32; y += 8) { for (let x = 0; x < 32; x += 2) g.f(x, y, 2, 4 + roll(4), 'straw', roll(3) ? 3 : 4).f(x, y, 1, 2, 'straw', 4 + roll(2)); g.f(0, y + 7, 32, 1, 'straw', 1); } }),
  'plank-roof': tile((g) => { for (let y = 0; y < 32; y += 8) { const o = (y / 8) % 2 ? 11 : 24; g.f(0, y, 32, 8, 'wood', 2).f(0, y, 32, 1, 'wood', 4).f(0, y + 7, 32, 1, 'wood', 0).f(o, y + 1, 1, 6, 'wood', 0).f((o + 4) % 30, y + 3, 7, 1, 'wood', 3).f((o + 17) % 26, y + 5, 5, 1, 'wood', 1).d('steel', 4, [o - 2, y + 3], [o + 2, y + 3]); } }),
  'tile-roof': tile((g) => { g.f(0, 0, 32, 32, 'rust', 1); for (let j = 0; j < 4; j++) for (let i = -1; i < 5; i++) { const [x, y] = [i * 8 + (j % 2) * 4, j * 8]; g.f(x, y, 7, 5, 'rust', 3).f(x + 1, y + 5, 5, 1, 'rust', 3).f(x + 2, y + 6, 3, 1, 'rust', 2).f(x + 1, y + 1, 1, 4, 'rust', 4).f(x, y, 7, 1, 'rust', 2); } }),
  'plank-ladder': piece(32, 44, (g) => void ([8, 15, 22, 29, 36].forEach((y) => g.over((g) => g.b(8, y, 16, 3, 'wood', 4))), g.over((g) => g.l(8, 2, 7, 42, 3.4, 'wood', 4)).over((g) => g.l(24, 2, 25, 42, 3.4, 'wood', 3)))),
  'plank-stair': piece(32, 42, (g) => void ([0, 1, 2, 3, 4, 5].forEach((i) => g.b(4, 3 + i * 6, 24, 3, 'wood', 5, 0).b(4, 6 + i * 6, 24, 3, 'wood', 2, 0)), g.over((g) => g.l(4, 2, 4, 40, 3.4, 'wood', 4)).over((g) => g.l(28, 2, 28, 40, 3.4, 'wood', 3)))),
};

// ---- Rest and storage -------------------------------------------------------------------------------------------------------------------
const chest = (ramp: Ramp, tone: number, metal: Ramp): Draw => (g) => void (g.over((g) => g.p([[3, 14], [5, 6], [27, 6], [29, 14]], ramp, tone + 1)), g.over((g) => g.b(3, 14, 26, 14, ramp, tone)), g.f(8, 7, 3, 21, metal, 4).f(21, 7, 3, 21, metal, 4), g.f(3, 20, 26, 1, ramp, tone - 1), g.over((g) => g.b(13.5, 12, 5, 6, metal, 5)).d('coal', 0, [15, 15], [16, 15]));
const bed = (frame: Ramp, sheet: Ramp, blanket: Ramp, { high = true } = {}): [Piece, Piece] => [
  piece(64, 36, (g) => {
    if (high) g.over((g) => g.b(2, 4, 5, 29, frame, 3)).over((g) => g.b(57, 12, 5, 21, frame, 3)).over((g) => g.b(6, 24, 52, 6, frame, 2));
    g.over((g) => g.b(high ? 7 : 4, 11, high ? 50 : 56, 16, sheet, 4));
    g.over((g) => g.p([[24, 10], [high ? 57 : 60, 10], [high ? 57 : 60, 29], [24, 27]], blanket, 3).p([[24, 10], [29, 10], [29, 27], [24, 27]], blanket, 5, 0)).l(36, 12, 38, 25, 1, blanket, 2).l(47, 12, 45, 26, 1, blanket, 2);
    g.over((g) => g.e(high ? 15 : 13, 17, 6.5, 5, 'bone', 3, 5));
  }),
  piece(34, 70, (g) => {
    if (high) g.over((g) => g.b(3, 2, 28, 13, frame, 3)).over((g) => g.b(3, 56, 28, 11, frame, 3));
    g.over((g) => g.b(4, 12, 26, high ? 47 : 52, sheet, 4));
    g.over((g) => g.p([[3, 28], [31, 28], [31, high ? 58 : 64], [3, high ? 58 : 64]], blanket, 3).f(4, 28, 26, 4, blanket, 5)).l(11, 35, 10, 54, 1, blanket, 2).l(22, 35, 23, 54, 1, blanket, 2);
    g.over((g) => g.e(17, 20, 9, 5, 'bone', 3, 5));
    if (high) g.over((g) => g.b(3, 58, 28, 9, frame, 3));
  }),
];
const REST: Scenery = {
  'plank-chest': piece(32, 32, chest('wood', 3, 'coal')),
  'iron-chest': piece(32, 32, chest('coal', 3, 'lamp')),
  'steel-locker': piece(32, 48, (g) => void cabinet(g, 4, 3, 24, 42, 'verdi', 3, (g) => (g.f(15.5, 9, 1, 34, 'verdi', 1), [12, 14, 16].forEach((y) => g.f(6, y, 7, 1, 'verdi', 1).f(18, y, 7, 1, 'verdi', 1)), g.f(13, 24, 1, 5, 'steel', 5).f(18, 24, 1, 5, 'steel', 5), g.b(19, 19, 4, 3, 'bone', 5, 0)))),
  'ice-box': piece(32, 36, (g) => void (stone(g, 2, 27, 28, 7, 'stone', 2), cabinet(g, 4, 4, 24, 27, 'bone', 3, (g) => g.b(6, 11, 20, 17, 'bone', 4).b(8, 13, 16, 12, 'woad', 3).f(8, 16, 16, 1, 'woad', 2).f(8, 20, 16, 1, 'woad', 2).f(13, 13, 1, 12, 'woad', 2).f(18, 13, 1, 12, 'woad', 2)), g.e(10, 5, 5, 2, 'bone', 5, 5))),
  crate: piece(32, 32, crateOf('wood', 3)),
  ...both('straw-bed', bed('wood', 'straw', 'straw', { high: false })),
  ...both('wool-bed', bed('wood', 'bone', 'verdi')),
  ...both('sprung-bed', bed('steel', 'bone', 'woad')),
  ...lit('torch-stand', 24, 48, (g, on, i) => { if (on) fire(g, 12, 15, 1.1, i); g.over((g) => g.l(12, 44, 12, 19, 3, 'wood', 3)).over((g) => g.b(8, 15, 8, 5, 'coal', 4)).over((g) => g.l(12, 37, 6, 45, 2, 'wood', 3).l(12, 37, 18, 45, 2, 'wood', 2)); if (on) fire(g, 12, 14, 0.8, i); }, 3),
  ...lit('street-lantern', 26, 62, (g, on) => { g.over((g) => g.l(13, 58, 13, 20, 3, 'coal', 4)).over((g) => g.b(8, 55, 10, 5, 'coal', 3)).over((g) => g.p([[6, 20], [8, 8], [18, 8], [20, 20]], on ? 'lamp' : 'woad', on ? 4 : 2)); if (on) fire(g, 13, 18, 0.7); g.f(13, 9, 1, 11, 'coal', 3).over((g) => g.p([[5, 8], [13, 2], [21, 8]], 'coal', 4)).over((g) => g.b(6, 19, 14, 3, 'coal', 3)); }),
  ...lit('work-light', 32, 54, (g, on) => void (g.over((g) => g.l(16, 24, 16, 50, 2.6, 'lamp', 3).l(16, 36, 7, 51, 2, 'lamp', 3).l(16, 36, 25, 51, 2, 'lamp', 2)), g.over((g) => g.b(5, 5, 22, 17, 'coal', 3)), g.b(7, 7, 18, 13, on ? 'lamp' : 'steel', on ? 5 : 2).f(7, 13, 18, 1, on ? 'lamp' : 'steel', on ? 3 : 1).f(15.5, 7, 1, 13, on ? 'lamp' : 'steel', on ? 3 : 1), g.over((g) => g.o(16, 5, 4, 3, 1.6, 'coal', 4, 180, 360)))),
  ...lit('wood-heater', 32, 50, (g, on) => void (g.over((g) => g.l(21, 18, 21, 2, 5, 'coal', 3)), g.over((g) => g.b(6, 42, 3, 5, 'coal', 3).b(23, 42, 3, 5, 'coal', 2)), g.over((g) => g.b(4, 16, 24, 5, 'coal', 4).b(4, 21, 24, 22, 'coal', 3)), g.over((g) => g.b(8, 25, 15, 13, 'coal', 2)), on ? (g.f(10, 27, 11, 9, 'lamp', 2), fire(g, 15, 35, 0.7)) : g.f(10, 27, 11, 9, 'coal', 0), g.d('lamp', 4, [25, 30], [25, 31])), 1, undefined, [21, 2]),
  ...lit('electric-heater', 32, 32, (g, on) => void (g.over((g) => g.b(4, 7, 24, 20, 'bone', 3)), [10, 14, 18, 22].forEach((y) => g.f(7, y, 18, 2, on ? 'lamp' : 'coal', on ? 4 : 2)), g.f(7, 7, 18, 1, 'bone', 5), g.over((g) => g.b(6, 27, 4, 3, 'coal', 3).b(22, 27, 4, 3, 'coal', 3)), g.c([[27, 24], [30, 27], [31, 31]], 1, 'coal', 4))),
};

// ---- Traps, claims, power -----------------------------------------------------------------------------------------------------------------
const jaws = (open: boolean): Draw => (g) => {
  g.over((g) => g.e(16, 17, 5, 3, 'rust', 3, 4));
  if (open) void (g.over((g) => g.o(16, 17, 12, 8, 2.4, 'coal', 4)), [-10, -6, -2, 2, 6, 10].forEach((x) => g.p([[16 + x - 1.6, 17 + 7.4 * Math.sqrt(1 - (x / 12) ** 2)], [16 + x + 1.6, 17 + 7.4 * Math.sqrt(1 - (x / 12) ** 2)], [16 + x * 0.8, 12 + 7.4 * Math.sqrt(1 - (x / 12) ** 2)]], 'steel', 5, 0).p([[16 + x - 1.6, 16 - 7 * Math.sqrt(1 - (x / 12) ** 2)], [16 + x + 1.6, 16 - 7 * Math.sqrt(1 - (x / 12) ** 2)], [16 + x * 0.8, 20 - 7 * Math.sqrt(1 - (x / 12) ** 2)]], 'steel', 4, 0)));
  else for (const s of [-1, 1]) g.over((g) => g.p([[16 - 11, 20], [16 - 8, 9 + s], [16 + 8, 9 + s], [16 + 11, 20], [16 + 8, 20], [16 + 6, 12], [16 - 6, 12], [16 - 8, 20]], 'coal', 4 - (s > 0 ? 0 : 1))).d('steel', 5, [10, 13], [14, 13], [18, 13], [22, 13]);
  g.c([[27, 18], [30, 21], [28, 25]], 1.4, 'steel', 3);
};
const spikes = (open: boolean): Draw => (g) => {
  g.e(16, 16, 15, 13, 'wood', 1, 1).e(16, 17, 13, 11, 'coal', 0, 0);
  if (open) { for (let i = 0; i < 6; i++) g.l(3 + i * 2, 8 + i * 4, 29 - i, 5 + i * 4.4, 1.4, 'wood', 3); for (const [x, y] of [[10, 10], [20, 9], [7, 17], [16, 16], [25, 17], [12, 23], [21, 23]] as const) g.p([[x - 5, y], [x, y - 3], [x + 5, y], [x, y + 3]], 'leaf', 3 + (x % 2)); }
  else for (const [x, y] of [[8, 15], [16, 12], [24, 15], [11, 22], [20, 22]] as const) g.over((g) => g.p([[x - 2, y + 3], [x, y - 8], [x + 2, y + 3]], 'wood', 4).d('bone', 5, [x - 1, y - 6]));
};
const wheel = (g: Pic, turn: number): void => {
  g.over((g) => g.l(8, 62, 24, 30, 4, 'wood', 3)).over((g) => g.l(40, 62, 30, 30, 4, 'wood', 2));
  for (let i = 0; i < 8; i++) g.over((g) => g.at(27, 32, i * 45 + turn, 1, (g) => g.b(20, -4, 6, 8, 'wood', 3)));
  g.over((g) => g.o(27, 32, 20, 20, 4, 'wood', 3)).o(27, 32, 13, 13, 1.4, 'wood', 3);
  for (let i = 0; i < 4; i++) g.at(27, 32, i * 45 + turn, 1, (g) => g.l(-19, 0, 19, 0, 2, 'wood', 4));
  g.over((g) => g.e(27, 32, 4, 4, 'coal', 2, 4)).over((g) => g.b(48, 38, 13, 22, 'steel', 3)).f(50, 42, 9, 1, 'steel', 1).f(50, 45, 9, 1, 'steel', 1).d('lamp', 4, [54, 50]).f(4, 60, 40, 2, 'woad', 4).f(10, 58, 9, 1, 'woad', 5).f(26, 59, 11, 1, 'woad', 5);
};
const cells = (g: Pic, x: number, y: number, w: number, h: number, nx: number, ny: number): void => {
  g.over((g) => g.b(x, y, w, h, 'steel', 4)).b(x + 1.5, y + 1.5, w - 3, h - 3, 'woad', 2, 0);
  for (let i = 1; i < nx; i++) g.f(x + (w * i) / nx, y + 1, 1, h - 2, 'steel', 3);
  for (let j = 1; j < ny; j++) g.f(x + 1, y + (h * j) / ny, w - 2, 1, 'steel', 3);
  g.p([[x + 3, y + 2], [x + w * 0.3, y + 2], [x + w * 0.12, y + h - 3], [x + 3, y + h * 0.5]], 'woad', 4, 0);
};
const windMast = (g: Pic, turn: number): void => {
  mast(g, 24, 26, 88, 13, 'steel', 3);
  g.over((g) => g.p([[28, 22], [40, 17], [42, 28], [29, 26]], 'lamp', 3)).over((g) => g.l(18, 24, 32, 24, 5, 'bone', 4));
  for (const a of [0, 120, 240]) g.over((g) => g.at(19, 24, a + turn, 1, (g) => g.p([[0, -1.6], [6, -3.4], [20, -1], [20, 0.6], [0, 1.8]], 'bone', 5)));
  g.over((g) => g.e(19, 24, 3, 3, 'rust', 3, 5));
};
const battery = (g: Pic, x: number, y: number, ramp: Ramp): Pic => g.over((g) => g.b(x, y, 15, 4, ramp, 4).b(x, y + 4, 15, 10, ramp, 2)).f(x + 2, y + 7, 9, 3, 'bone', 4).over((g) => g.b(x + 2, y - 2, 3, 3, 'steel', 5)).over((g) => g.b(x + 10, y - 2, 3, 3, 'rust', 4));
const POWER: Scenery = {
  'claim-post': piece(26, 48, (g) => void (g.over((g) => g.l(12, 45, 12, 4, 4, 'wood', 3)), g.over((g) => g.p([[4, 9], [20, 7], [24, 12], [20, 18], [4, 19]], 'wood', 4)), g.f(7, 12, 11, 1, 'coal', 1).f(7, 15, 8, 1, 'coal', 1), g.over((g) => g.p([[13, 22], [22, 24], [18, 27], [22, 31], [13, 30]], 'verdi', 4)))),
  'claim-stone': piece(32, 46, (g) => void (stone(g, 1, 34, 12, 9, 'stone', 3), g.over((g) => g.p([[7, 43], [8, 11], [13, 4], [20, 4], [25, 11], [27, 43]], 'stone', 3)).p([[20, 5], [25, 11], [26, 42], [21, 42]], 'stone', 2, 0), g.o(16, 16, 4.6, 4.6, 1.2, 'lamp', 4).l(16, 11, 16, 21, 1, 'lamp', 4).l(11, 16, 21, 16, 1, 'lamp', 4), g.f(11, 26, 10, 1, 'stone', 1).f(11, 29, 8, 1, 'stone', 1).f(11, 32, 10, 1, 'stone', 1), stone(g, 20, 36, 10, 8, 'stone', 4), g.p([[9, 42], [10, 36], [13, 38], [14, 42]], 'pine', 4, 0))),
  'spike-trap': piece(32, 32, spikes(false), false), 'spike-trap.open': piece(32, 32, spikes(true), false),
  'jaw-trap': piece(32, 28, jaws(false)), 'jaw-trap.open': piece(32, 28, jaws(true)),
  ...lit('hand-dynamo', 32, 36, (g, on, i) => void (g.over((g) => g.p([[4, 33], [8, 22], [22, 22], [26, 33]], 'wood', 3)), g.over((g) => g.l(7, 15, 22, 15, 14, 'verdi', 3)).f(11, 8, 1, 14, 'verdi', 1).f(15, 8, 1, 14, 'verdi', 1).f(19, 8, 1, 14, 'verdi', 1), g.over((g) => g.e(20, 15, 4, 5, 'steel', 3, 5)), g.at(21, 15, on ? i * 120 : 20, 1, (g) => g.over((g) => g.l(0, 0, 0, -7, 2, 'steel', 4)).over((g) => g.b(-1.5, -10, 5, 4, 'rust', 4)))), 3),
  ...lit('water-wheel', 64, 66, (g, on, i) => wheel(g, on ? i * 15 : 0), 3),
  ...both('solar-panel', [piece(64, 44, (g) => (g.over((g) => g.l(13, 24, 11, 41, 2.6, 'steel', 3).l(51, 24, 53, 41, 2.6, 'steel', 3)), cells(g, 4, 5, 56, 24, 6, 2))), piece(34, 74, (g) => (g.over((g) => g.l(9, 55, 9, 71, 2.6, 'steel', 3).l(25, 55, 25, 71, 2.6, 'steel', 3)), cells(g, 4, 5, 26, 54, 2, 6)))]),
  ...both('solar-array', [
    piece(96, 78, (g) => { for (const [x, y] of [[3, 4], [50, 4], [3, 38], [50, 38]] as const) void (g.over((g) => g.l(x + 8, y + 22, x + 8, y + 35, 2.4, 'steel', 3).l(x + 35, y + 22, x + 35, y + 35, 2.4, 'steel', 3)), cells(g, x, y, 43, 25, 4, 2)); g.over((g) => g.b(42, 58, 12, 14, 'bone', 3)).f(44, 61, 8, 3, 'verdi', 4).d('leaf', 5, [46, 67]); }),
    piece(66, 110, (g) => { for (const [x, y] of [[3, 4], [34, 4], [3, 55], [34, 55]] as const) void (g.over((g) => g.l(x + 7, y + 38, x + 7, y + 52, 2.4, 'steel', 3).l(x + 21, y + 38, x + 21, y + 52, 2.4, 'steel', 3)), cells(g, x, y, 28, 42, 2, 4)); g.over((g) => g.b(27, 92, 12, 14, 'bone', 3)).f(29, 95, 8, 3, 'verdi', 4).d('leaf', 5, [31, 101]); }),
  ]),
  ...lit('wind-mast', 56, 92, (g, on, i) => void g.at(4, 0, 0, 1, (g) => windMast(g, on ? i * 40 : 15)), 3, [30, 88, 12, 3]),
  ...lit('wood-gas-generator', 64, 66, (g, on) => {
    g.over((g) => g.l(17, 12, 17, 54, 20, 'rust', 3)).over((g) => g.e(17, 12, 11, 4, 'rust', 4, 5)).over((g) => g.b(13, 5, 8, 5, 'coal', 3)).f(8, 24, 19, 1, 'rust', 1).f(8, 40, 19, 1, 'rust', 1);
    g.over((g) => g.b(11, 43, 12, 10, 'coal', 2)).f(13, 46, 8, 4, on ? 'lamp' : 'coal', on ? 4 : 0);
    g.over((g) => g.c([[26, 18], [36, 15], [38, 26]], 4, 'steel', 3)).over((g) => g.b(33, 26, 27, 24, 'pine', 3)).f(36, 30, 21, 1, 'pine', 1).f(36, 33, 21, 1, 'pine', 1).f(36, 36, 21, 1, 'pine', 1).over((g) => g.e(54, 44, 5, 5, 'steel', 2, 5)).over((g) => g.b(33, 50, 27, 11, 'coal', 2)).over((g) => g.l(52, 26, 52, 12, 3.4, 'steel', 3));
    g.over((g) => g.b(5, 54, 24, 7, 'stone', 3)).d(on ? 'leaf' : 'coal', 4, [37, 41], [38, 41]);
  }, 1, undefined, [52, 12]),
  ...lit('engine-generator', 64, 44, (g, on) => void (g.over((g) => g.b(5, 37, 54, 4, 'coal', 3)), g.over((g) => g.b(5, 14, 28, 24, 'lamp', 3)), [18, 21, 24, 27].forEach((y) => g.f(9, y, 16, 1, 'lamp', 1)), g.over((g) => g.b(33, 18, 15, 20, 'coal', 3)), [21, 24, 27, 30].forEach((y) => g.f(34, y, 13, 1, 'steel', 4)), g.over((g) => g.l(48, 28, 59, 28, 15, 'steel', 3)), g.over((g) => g.c([[39, 18], [39, 8], [47, 5]], 3.4, 'rust', 3)), g.over((g) => g.b(8, 8, 15, 7, 'rust', 4)), g.b(26, 30, 5, 5, 'coal', 1).d(on ? 'leaf' : 'coal', 5, [28, 32])), 1, undefined, [48, 4]),
  // Along its length: the hood on our side, and behind it, lower, the engine and the alternator: one sees the top of them.
  ...turned('engine-generator', lit('engine-generator', 34, 60, (g, on) => {
    g.over((g) => g.b(5, 8, 24, 20, 'coal', 2)).over((g) => g.e(17, 13, 8, 6, 'steel', 2, 5)).f(11, 12, 12, 1, 'steel', 2).e(17, 11, 2.4, 1.6, 'coal', 1, 2);
    g.over((g) => g.b(7, 18, 20, 10, 'coal', 4)).f(9, 20, 16, 1, 'steel', 4).f(9, 23, 16, 1, 'steel', 4);
    g.over((g) => g.b(3, 52, 28, 5, 'coal', 3)).over((g) => g.b(3, 26, 28, 12, 'lamp', 4).b(3, 38, 28, 16, 'lamp', 3)).f(4, 37, 26, 1, 'lamp', 5);
    g.over((g) => g.b(7, 29, 11, 6, 'rust', 4));
    for (const y of [42, 45, 48]) g.f(7, y, 12, 1, 'lamp', 1);
    g.b(23, 44, 5, 5, 'coal', 1).d(on ? 'leaf' : 'coal', 5, [25, 46]);
    g.over((g) => g.e(24, 32, 4, 2.6, 'coal', 2, 3)).over((g) => g.l(24, 32, 24, 21, 3.4, 'rust', 3).e(24, 21, 2, 1.4, 'rust', 1, 2));
  }, 1, undefined, [24, 20])),
  ...both('lead-bank', [
    piece(64, 42, (g) => { g.over((g) => g.b(3, 23, 58, 3, 'wood', 4).b(3, 26, 58, 2, 'wood', 2)).over((g) => g.b(4, 26, 3, 13, 'wood', 3).b(57, 26, 3, 13, 'wood', 2)); for (const x of [5, 23, 41]) battery(g, x, 22, 'coal'); g.over((g) => g.b(3, 36, 58, 3, 'wood', 3)); for (const x of [5, 23, 41]) battery(g, x, 7, x === 23 ? 'pine' : 'coal'); g.c([[18, 6], [22, 3], [26, 6]], 1, 'rust', 4).c([[36, 6], [40, 3], [44, 6]], 1, 'rust', 4); }),
    // In a low tray, two by two: one sees their tops, and the front of the nearest.
    piece(38, 54, (g) => void g.at(3, 0, 0, 1, (g) => {
      g.f(3, 9, 26, 36, 'coal', 0);
      for (let j = 0; j < 3; j++) for (const x of [3, 17]) {
        const [y, ramp] = [5 + j * 11, j === 1 && x === 17 ? 'pine' : 'coal'] as const;
        g.over((g) => g.b(x, y, 12, 9, ramp, 4).b(x, y + 9, 12, j === 2 ? 10 : 2, ramp, 2)).f(x + 2, y + 5, 8, 1, ramp, 2).d(ramp, 5, [x + 3, y + 6], [x + 6, y + 6], [x + 9, y + 6]);
        g.over((g) => g.b(x + 1, y, 3, 3, 'steel', 5)).over((g) => g.b(x + 8, y, 3, 3, 'rust', 4));
        if (j === 2) g.f(x + 2, y + 12, 8, 3, 'bone', 4);
      }
      for (const y of [6, 17, 28]) g.c([[12, y], [16, y - 2], [19, y]], 1.2, 'rust', 4);
      g.over((g) => g.b(0, 44, 32, 6, 'wood', 4)).f(1, 48, 30, 1, 'wood', 2);
    })),
  ]),
  'lithium-bank': piece(32, 48, (g) => void cabinet(g, 4, 3, 24, 42, 'bone', 4, (g) => ([10, 18, 26].forEach((y) => g.b(6, y, 20, 7, 'verdi', 3).f(8, y + 3, 7, 1, 'verdi', 5)), g.b(6, 35, 20, 7, 'coal', 2).f(8, 37, 9, 3, 'leaf', 4).d('leaf', 5, [20, 38], [22, 38])))),
};

// ---- Radio -----------------------------------------------------------------------------------------------------------------------------------
/** A mast stands on its tile and goes up. What is at the top says what it is for. */
const guys = (g: Pic, x: number, top: number, foot: number, half: number): Pic => g.l(x, top, x - half, foot, 1, 'bone', 3).l(x, top, x + half, foot, 1, 'bone', 3).over((g) => g.b(x - half - 2, foot - 2, 4, 4, 'wood', 3)).over((g) => g.b(x + half - 2, foot - 2, 4, 4, 'wood', 3));
const whip = (g: Pic, x: number, top: number, foot: number): Pic => g.over((g) => g.l(x, top, x, foot, 1.6, 'bone', 5)).over((g) => g.b(x - 2, foot - 2, 4, 4, 'steel', 4));
const RADIO: Scenery = {
  'wooden-mast': piece(44, 92, (g) => void (guys(g, 22, 22, 86, 17), g.over((g) => g.l(22, 88, 22, 8, 5, 'wood', 3, 3)), [30, 42, 54, 66, 78].forEach((y, i) => g.f(20, y, 4, 1, 'wood', i % 2 ? 1 : 4)), g.over((g) => g.b(19, 20, 6, 4, 'straw', 4)), whip(g, 22, 1, 9)), [24, 88, 10, 2.6]),
  'tube-mast': piece(44, 108, (g) => void (guys(g, 22, 28, 102, 18), guys(g, 22, 58, 102, 10), g.over((g) => g.l(22, 104, 22, 14, 3.4, 'steel', 4)), [30, 52, 76].forEach((y) => g.over((g) => g.b(19, y, 6, 3, 'steel', 3))), g.over((g) => g.b(16, 100, 12, 5, 'stone', 3)), g.over((g) => g.l(15, 14, 29, 14, 2, 'steel', 4)), g.over((g) => g.l(15, 5, 15, 15, 1.6, 'bone', 5).l(29, 5, 29, 15, 1.6, 'bone', 5)), whip(g, 22, 1, 14)), [24, 104, 10, 2.6]),
  'lattice-mast': piece(64, 136, (g) => void (mast(g, 32, 14, 128, 34, 'steel', 4), g.over((g) => g.b(13, 126, 8, 7, 'stone', 3)).over((g) => g.b(44, 126, 8, 7, 'stone', 3)), g.over((g) => g.b(25, 46, 14, 3, 'steel', 4)), g.over((g) => g.b(37, 34, 7, 13, 'bone', 4)).over((g) => g.e(22, 38, 6, 6.6, 'bone', 3, 5)).e(23, 38, 2, 2.2, 'bone', 2, 2), whip(g, 32, 1, 14), whip(g, 27, 8, 20), g.d('lamp', 5, [31, 15], [32, 15])), [35, 130, 24, 4]),
  'beam-mast': piece(50, 112, (g) => void (guys(g, 24, 40, 106, 19), g.over((g) => g.l(24, 108, 24, 10, 3.4, 'steel', 4)), g.over((g) => g.b(18, 104, 12, 5, 'stone', 3)), g.over((g) => g.l(6, 16, 46, 10, 2, 'steel', 5)), [[9, 8], [16, 7], [23, 6], [30, 5.4], [37, 5], [43, 4.4]].forEach(([x, h]) => g.l(x!, 15.6 - (x! - 6) * 0.15 - h!, x!, 15.6 - (x! - 6) * 0.15 + h!, 1.4, 'bone', 5)), g.over((g) => g.b(21, 40, 6, 9, 'lamp', 3))), [26, 108, 10, 2.6]),
  ...lit('vhf-base', 32, 44, (g, on) => { g.over((g) => g.b(5, 28, 3, 13, 'wood', 3).b(24, 28, 3, 13, 'wood', 2)).over((g) => g.b(3, 24, 26, 6, 'wood', 4)); whip(g, 6, 1, 13); g.at(15, 26, 0, 1, box(20, 15, 'coal', 3, (g) => (g.f(-8, -9, 9, 5, on ? 'lamp' : 'coal', on ? 4 : 1), g.e(6, -6, 2.6, 2.6, 'steel', 3, 5), on && g.f(-6, -7, 5, 1, 'coal', 1)))); led(g, 8, 24, on); g.c([[23, 23], [27, 27], [25, 32]], 1, 'coal', 4).over((g) => g.b(23, 30, 5, 6, 'coal', 4)); }),
  ...lit('repeater', 34, 80, (g, on) => { g.over((g) => g.l(17, 77, 17, 14, 3.4, 'steel', 4)); whip(g, 17, 1, 14); g.over((g) => g.at(13, 27, -12, 1, (g) => g.b(-10, -6, 16, 11, 'woad', 2).f(-9, -1, 14, 1, 'steel', 4).f(-2.5, -5, 1, 9, 'steel', 4))); g.over((g) => g.b(10, 42, 15, 18, 'verdi', 4)).b(12, 45, 11, 9, 'verdi', 3); led(g, 13, 56, on); g.f(18, 47, 3, 1, 'verdi', 5).over((g) => g.b(11, 73, 13, 5, 'stone', 3)); }, 1, [19, 77, 9, 2.6]),
  ...lit('ridge-repeater', 44, 104, (g, on) => { mast(g, 22, 18, 99, 17, 'steel', 4); whip(g, 22, 1, 18); g.over((g) => g.l(15, 20, 29, 20, 2, 'steel', 4)); whip(g, 15, 8, 21); whip(g, 29, 8, 21); g.over((g) => g.p([[3, 42], [19, 38], [20, 52], [5, 56]], 'woad', 2)).l(4, 49, 19, 45, 1, 'steel', 4).l(11, 40, 12, 54, 1, 'steel', 4); g.over((g) => g.b(13, 62, 19, 22, 'steel', 3)).b(15, 65, 15, 11, 'steel', 4).d('steel', 1, [15, 81], [28, 81]); led(g, 17, 79, on); g.over((g) => g.b(10, 96, 24, 5, 'stone', 3)); }, 1, [24, 100, 14, 3]),
  ...lit('room-server', 32, 48, (g, on) => void (cabinet(g, 4, 9, 24, 36, 'wood', 3, (g) => (g.b(6, 17, 20, 11, 'coal', 1).f(8, 19, 15, 1, on ? 'lamp' : 'coal', on ? 4 : 3).f(8, 21, 11, 1, on ? 'lamp' : 'coal', on ? 4 : 3).f(8, 23, 13, 1, on ? 'lamp' : 'coal', on ? 4 : 3).f(8, 25, 6, 1, on ? 'lamp' : 'coal', on ? 5 : 3), void g.b(6, 30, 20, 12, 'wood', 2).f(8, 33, 12, 1, 'wood', 0).f(8, 36, 12, 1, 'wood', 0).f(8, 39, 12, 1, 'wood', 0))), led(g, 23, 32, on), whip(g, 25, 1, 11))),
  ...both('hf-station', table('wood', 2, 'wood', [[0.12, box(22, 17, 'verdi', 2, (g) => (dial(-5, -8, 4.6)(g), g.f(2, -12, 7, 3, 'lamp', 4).e(4, -5, 2, 2, 'bone', 4, 5), led(g, 7, -4, true)))], [0.55, box(14, 20, 'coal', 3, (g) => (g.b(-5, -15, 10, 8, 'coal', 1), g.e(-2, -11, 2, 3, 'lamp', 4, 5), g.e(3, -11, 2, 3, 'lamp', 4, 5), void g.f(-4, -4, 8, 1, 'coal', 1)))], [0.78, (g) => void (g.over((g) => g.b(-4, -3, 9, 3, 'wood', 4)), g.over((g) => g.l(-4, -5, 5, -3, 1.4, 'lamp', 4)).e(-4, -5, 1.6, 1.6, 'coal', 2, 3))], [0.98, (g) => void (g.o(0, -8, 5, 6, 2, 'coal', 4, 180, 360), g.over((g) => g.b(-7, -8, 4, 6, 'rust', 4)).over((g) => g.b(3, -8, 4, 6, 'rust', 3)))]], [[11, 11, onTop.transceiver], [20, 28, onTop.amplifier], [7, 21, onTop.headphones, 0.9]])),
  ...lit('radio-beacon', 30, 58, (g, on) => { g.over((g) => g.l(15, 34, 6, 55, 2.4, 'wood', 3).l(15, 34, 24, 55, 2.4, 'wood', 2).l(15, 34, 15, 54, 2.4, 'wood', 3)); whip(g, 15, 1, 20); g.over((g) => g.b(7, 19, 17, 17, 'lamp', 3)).f(7, 24, 17, 3, 'coal', 2); led(g, 10, 31, on); g.o(19, 31, 2, 2, 1, 'coal', 1); }),
};

// ---- Crops: the earth of a row, and what stands in it -------------------------------------------------------------------------------------------
const soil = (g: Pic): Pic => g.p([[2, 26], [5, 22], [27, 22], [30, 26], [27, 30], [5, 30]], 'wood', 1, 0).p([[5, 22], [27, 22], [28, 24], [4, 24]], 'wood', 2, 0).f(8, 27, 5, 1, 'wood', 0).f(19, 28, 6, 1, 'wood', 0);
const ROWS = [7, 13, 19, 25] as const;
const blades = (g: Pic, ramp: Ramp, h: number, tone = 3): void => ROWS.forEach((x, i) => void g.p([[x - 1, 26], [x + 1, 26], [x - 2, 26 - h]], ramp, tone + (i % 2), 0).p([[x - 1, 26], [x + 1.4, 26], [x + 2.6, 26 - h * 0.8]], ramp, tone - (i % 2), 0));
const grows = (key: string, ...stages: Draw[]): Scenery => ({
  ...Object.fromEntries(stages.map((paint, i) => [`${key}.${i}`, piece(32, 34, (g) => void (soil(g), g.over(paint)), false)])),
  [key]: piece(32, 34, (g) => void (soil(g), g.over(stages.at(-1)!)), false),
});
const sprout: Draw = (g) => ROWS.forEach((x) => void g.p([[x, 25], [x - 2.6, 21], [x, 22]], 'leaf', 4, 0).p([[x, 25], [x + 2.6, 21], [x, 22]], 'leaf', 5, 0));
const CROPS: Scenery = {
  ...grows('wheat-crop', (g) => blades(g, 'leaf', 5, 4), (g) => blades(g, 'leaf', 12), (g) => (blades(g, 'leaf', 18), ROWS.forEach((x) => void g.e(x - 1.6, 8, 1.8, 3.6, 'leaf', 4, 5))), (g) => (blades(g, 'straw', 18), ROWS.forEach((x, i) => void g.e(x - 2, 8 + (i % 2), 2.2, 4.4, 'straw', 3, 5)))),
  ...grows('potato-crop', sprout, (g) => ROWS.forEach((x) => void g.e(x, 21, 3, 3.4, 'leaf', 2, 4)), (g) => (ROWS.forEach((x) => void g.e(x, 19, 4.4, 5.4, 'leaf', 1, 4)), void [[7, 14], [18, 13], [25, 15]].forEach(([x, y]) => g.e(x!, y!, 1.8, 1.6, 'plum', 4, 5))), (g) => (ROWS.forEach((x) => void g.e(x, 19, 4.4, 4.6, 'straw', 1, 3)), void [[9, 25], [15, 27], [22, 25]].forEach(([x, y]) => g.over((g) => g.e(x!, y!, 2.8, 2.2, 'straw', 3, 5))))),
  ...grows('leek-crop', (g) => blades(g, 'verdi', 4, 4), (g) => blades(g, 'verdi', 9, 3), (g) => (ROWS.forEach((x) => void g.b(x - 1, 20, 2.4, 6, 'bone', 4)), blades(g, 'verdi', 13, 3)), (g) => { for (const x of ROWS) g.b(x - 1.6, 17, 3.4, 9, 'bone', 5).p([[x - 1.4, 18], [x + 1.4, 18], [x - 4, 7]], 'verdi', 4, 0).p([[x - 1, 18], [x + 1.6, 18], [x + 4, 8]], 'verdi', 3, 0).p([[x - 1, 18], [x + 1, 18], [x, 5]], 'verdi', 3, 0); }),
  ...grows('bean-crop', sprout, (g) => ROWS.forEach((x) => void g.l(x, 26, x, 8, 1, 'wood', 4).e(x, 20, 3, 4, 'leaf', 2, 4)), (g) => ROWS.forEach((x, i) => void (g.l(x, 26, x, 3, 1, 'wood', 4).e(x, 20, 3.4, 5, 'leaf', 2, 4).e(x + 0.6, 12, 2.8, 5, 'leaf', 3, 5), g.over((g) => g.c([[x - 2, 12 + (i % 2) * 3], [x - 2.6, 18 + (i % 2) * 3]], 1.6, 'straw', 5)).over((g) => g.c([[x + 2, 17], [x + 2.6, 22]], 1.6, 'straw', 5))))),
  ...grows('chicory-crop', sprout, (g) => ROWS.forEach((x) => void g.p([[x, 26], [x - 5, 20], [x - 1, 21]], 'leaf', 3, 0).p([[x, 26], [x + 5, 20], [x + 1, 21]], 'leaf', 4, 0).p([[x - 1, 26], [x + 1, 26], [x, 17]], 'leaf', 4, 0)), (g) => ROWS.forEach((x, i) => void g.p([[x, 26], [x - 5, 19], [x - 1, 20]], 'leaf', 3, 0).p([[x, 26], [x + 5, 19], [x + 1, 20]], 'leaf', 4, 0).l(x, 26, x, 9 + i, 1, 'leaf', 3)), (g) => ROWS.forEach((x, i) => void (g.p([[x, 26], [x - 5, 19], [x - 1, 20]], 'leaf', 3, 0).p([[x, 26], [x + 5, 19], [x + 1, 20]], 'leaf', 4, 0).l(x, 26, x, 8, 1, 'leaf', 3), g.over((g) => g.e(x, 6 + (i % 2) * 2, 2.8, 2.6, 'woad', 3, 5)).e(x + 1.6, 14, 1.8, 1.6, 'woad', 4, 5)))),
  ...grows('flax-crop', (g) => blades(g, 'leaf', 4, 4), (g) => blades(g, 'leaf', 10), (g) => (ROWS.forEach((x) => void g.l(x - 1, 26, x - 2, 10, 1, 'leaf', 4).l(x + 1, 26, x + 2, 8, 1, 'leaf', 3)), ROWS.forEach((x) => void g.e(x - 2, 9, 2, 1.8, 'woad', 4, 5).e(x + 2, 7, 2, 1.8, 'woad', 3, 5))), (g) => (ROWS.forEach((x) => void g.l(x - 1, 26, x - 2, 10, 1, 'straw', 4).l(x + 1, 26, x + 2, 8, 1, 'straw', 3)), ROWS.forEach((x) => void g.e(x - 2, 9, 1.8, 1.8, 'wood', 3, 5).e(x + 2, 7, 1.8, 1.8, 'wood', 3, 4)))),
};
export const STRUCTURES: Scenery = { ...SHOPS, ...BUILT, ...REST, ...POWER, ...RADIO, ...CROPS };
