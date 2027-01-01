import { type Ramp, SET_CLOTH } from '@bml/shared/rules/f-art/index';
import type { Draw, Pic, Point } from './draw.ts';
import type { Book } from './items.ts';

/**
 * What is held by a handle. Drawn upright around the hand, at 0,0: the icon leans it, the characters swing it (`people.ts`).
 */
type Metal = { head: Ramp; tone: number; handle?: Ramp; lashed?: boolean };
const STONE: Metal = { head: 'stone', tone: 4, lashed: true };
const IRON: Metal = { head: 'coal', tone: 4 };
const STEEL: Metal = { head: 'steel', tone: 4, handle: 'straw' };
const TITAN: Metal = { head: 'plum', tone: 4, handle: 'coal' };

const handle = (g: Pic, { handle = 'wood' }: Partial<Metal> = {}, up = 19, down = 6, w = 3): Pic => g.over((g) => g.l(0, down, 0, -up, w, handle, 3).f(-w / 2, down - 3, w, 1, handle, 1));
const lash = (g: Pic, { lashed }: Metal, y: number): Pic => (lashed ? g.over((g) => g.b(-2.6, y, 5.2, 4, 'straw', 4).f(-2.6, y + 1.6, 5.2, 1, 'straw', 2)) : g);
const axe = (m: Metal, big = 1): Draw => (g) => {
  handle(g, m);
  g.over((g) => g.p([[-3, -18], [3, -18], [9 * big, -22 * big ** 0.3], [10.5 * big, -15], [8 * big, -8], [3, -12], [-3, -12]], m.head, m.tone).p([[7.6 * big, -19.6], [9 * big, -22 * big ** 0.3], [10.5 * big, -15], [8 * big, -8], [7 * big, -10.5], [8.4 * big, -15]], m.head, 5, 0));
  lash(g, m, -17);
};
const pickaxe = (m: Metal): Draw => (g) => {
  handle(g, m);
  g.over((g) => g.p([[-12, -11], [-8, -16], [-2, -19], [3, -19], [9, -16], [13, -10], [8, -13], [2, -15], [-3, -15], [-8, -13]], m.head, m.tone));
  lash(g, m, -19);
};
const shovel = (blade: Ramp, tone: number, square: boolean, grip?: Ramp): Draw => (g) => {
  handle(g, { handle: grip ?? 'wood' }, 12, 9);
  g.over((g) => g.b(-4, 7, 8, 3, grip ?? 'wood', 4));
  g.over((g) => g.p(square ? [[-5, -11], [5, -11], [5, -24], [-5, -24]] : [[-5.5, -12], [5.5, -12], [5, -20], [0, -25], [-5, -20]], blade, tone).l(0, -12, 0, -18, 1.4, blade, tone - 2));
};
const sickle = (m: Metal): Draw => (g) => {
  handle(g, m, 5, 6, 3.4);
  g.over((g) => g.o(5.5, -11, 7.5, 8, 3.2, m.head, m.tone, 118, 340));
  lash(g, m, -6);
};
const knife = (blade: Ramp, tone: number, grip: Ramp, hook = false): Draw => (g) => {
  g.over((g) => g.l(0, 6, 0, -3, 4, grip, 3).d(grip, 5, [-1, 2], [-1, -1]));
  g.over((g) => g.b(-3, -5, 6, 2, 'lamp', 3));
  g.over((g) => g.p(hook ? [[-2, -5], [2.4, -5], [2.4, -13], [5, -18], [0, -17], [-2, -12]] : [[-2.4, -5], [2.4, -5], [2.4, -14], [-2, -19], [-2.4, -13]], blade, tone).l(-1, -6, -1, -13, 1, blade, 5));
};
const hammer = (m: Metal, w: number, h: number): Draw => (g) => {
  handle(g, m);
  g.over((g) => g.b(-w / 2, -18 - h / 2, w, h, m.head, m.tone).f(w / 2 - 2.5, -18 - h / 2 + 1, 1.5, h - 2, m.head, 5));
  lash(g, m, -20);
};
const wrench = (head: Ramp, tone: number, grip?: Ramp): Draw => (g) => {
  g.over((g) => g.l(0, 7, 0, -13, 4, head, tone).f(-0.7, 3, 1.4, -13, head, tone - 2));
  g.over((g) => g.p([[-5.5, -13], [-2, -11], [2, -11], [5.5, -13], [5.5, -19], [2, -22], [2, -17], [-2, -17], [-2, -22], [-5.5, -19]], head, tone));
  if (grip) g.over((g) => g.l(0, 8, 0, -4, 5, grip, 3).f(-2.5, -1, 5, 1, grip, 1).f(-2.5, 3, 5, 1, grip, 1));
};
const spear = (head: Ramp, tone: number, { bar = false, lashed = false, grip = 'wood' as Ramp } = {}): Draw => (g) => {
  g.over((g) => g.l(0, 12, 0, -16, 2.6, grip, 3));
  if (bar) g.over((g) => g.b(-5, -16, 10, 2.4, head, tone));
  g.over((g) => g.p([[-3.5, -16], [3.5, -16], [3, -21], [0, -27], [-3, -21]], head, tone).l(0, -17, 0, -24, 1, head, tone - 2));
  if (lashed) lash(g, STONE, -17);
};
const rod = (pole: Ramp, tone: number, reel: boolean): Draw => (g) => {
  g.over((g) => g.l(0, 8, 0, -22, 2.8, pole, tone, 1));
  g.over((g) => g.l(0, 8, 0, -1, 4, 'rust', 3));
  g.c([[0, -22], [6, -16], [8, -8], [8, -3]], 1, 'bone', 5).o(8, -1, 1.6, 2, 1, 'steel', 5, 0, 200).e(8, -6, 1.8, 1.8, 'lamp', 3, 4);
  if (reel) g.over((g) => g.e(3.5, -4, 3, 3, 'steel', 2, 5));
};
/** A D: the wood in the hand, the string a hand's breadth behind. */
const bow: Draw = (g) => void g.l(-8, -18, -8, 18, 1, 'bone', 5).over((g) => g.c([[-9, -20], [-4, -16], [-0.6, -9], [0, 0], [-0.6, 9], [-4, 16], [-9, 20]], 2.8, 'wood', 4)).over((g) => g.b(-2.4, -4, 5, 8, 'rust', 3)).d('bone', 5, [-9, -19], [-9, 18]);
/** Long arms: pointing up, the trigger on the right. */
const gun = (stock: Ramp, barrel: Ramp, long: number, extra?: Draw): Draw => (g) => {
  g.over((g) => g.p([[-2, -2], [3, -2], [5.5, 9], [0, 11]], stock, 3));
  g.over((g) => g.l(-0.2, 0, -0.2, -long, 3, barrel, 3));
  g.over((g) => g.b(-2.4, -11, 5, 9, stock, 4));
  g.o(4, 0, 2, 2.2, 1, 'coal', 4);
  extra?.(g);
};
const crossbow: Draw = (g) => void g.over((g) => g.p([[-2, -18], [2, -18], [3, 2], [4, 9], [-1, 9]], 'wood', 3)).over((g) => g.c([[-12, -9], [-7, -15], [0, -17], [7, -15], [12, -9]], 2.6, 'steel', 4)).c([[-12, -9], [0, -4], [12, -9]], 1, 'bone', 5).l(0, -18, 0, -5, 1, 'bone', 4);
/** Carried by a ring: the hand is at the top. */
const bucket = (ramp: Ramp, tone: number, hoop: Ramp): Draw => (g) => {
  g.o(0, 3, 8.5, 9, 1.4, 'steel', 4, 180, 360);
  g.over((g) => g.p([[-10, 4], [10, 4], [7.5, 21], [-7.5, 21]], ramp, tone).f(-10, 7, 20, 1.5, hoop, 2).f(-9, 16, 18, 1.5, hoop, 2).e(0, 4, 10, 3, ramp, tone, tone + 1).e(0, 4.4, 8, 1.9, 'coal', 1, 1));
  if (ramp === 'wood') g.l(-4, 8, -3.4, 20, 1, ramp, tone - 2).l(3.4, 8, 3, 20, 1, ramp, tone - 2);
};
const flame = (g: Pic, x: number, y: number, s = 1): Pic => g.p([[x, y - 11 * s], [x + 4 * s, y - 5 * s], [x + 4 * s, y], [x + 2 * s, y + 2 * s], [x - 2 * s, y + 2 * s], [x - 4 * s, y - 1 * s], [x - 3 * s, y - 6 * s], [x - 1 * s, y - 4 * s]], 'lamp', 3, 0).p([[x, y - 7 * s], [x + 2.4 * s, y - 2 * s], [x, y + 1.5 * s], [x - 2.4 * s, y - 2 * s]], 'lamp', 5, 0);

/** By key: how it looks in the hand, upright. `low`: hangs from the hand instead. */
export const TOOLS: Record<string, { draw: Draw; low?: true }> = {
  'stone-axe': { draw: axe(STONE) },
  'iron-axe': { draw: axe(IRON, 1.05) },
  'steel-axe': { draw: axe(STEEL, 1.15) },
  'electric-chainsaw': { draw: (g) => void g.over((g) => g.p([[-3, -6], [3, -6], [3, -22], [0, -25], [-3, -22]], 'steel', 4).f(-1, -21, 2, 14, 'steel', 2)).over((g) => g.b(-5, -6, 11, 12, 'lamp', 3).f(-3, -3, 7, 3, 'coal', 2)).over((g) => g.o(0, 8, 4, 3, 2, 'coal', 3)).d('steel', 5, [-4, -20], [-4, -16], [-4, -12], [3, -20], [3, -16], [3, -12]) },
  'stone-pickaxe': { draw: pickaxe(STONE) },
  'iron-pickaxe': { draw: pickaxe(IRON) },
  'steel-pickaxe': { draw: pickaxe(STEEL) },
  'titanium-pickaxe': { draw: pickaxe(TITAN) },
  'rock-drill': { draw: (g) => void g.over((g) => g.p([[-2, -12], [2, -12], [1, -24], [-1, -24]], 'steel', 4).l(-2, -14, 2, -16, 1, 'steel', 2).l(-2, -18, 2, -20, 1, 'steel', 2)).over((g) => g.b(-4, -13, 8, 13, 'lamp', 3).f(-4, -6, 8, 1, 'lamp', 1)).over((g) => g.p([[-3, 0], [3, 0], [4, 8], [-1, 8]], 'coal', 3)).over((g) => g.b(-2, 7, 8, 4, 'verdi', 3)) },
  'wooden-shovel': { draw: shovel('wood', 4, false) },
  'iron-shovel': { draw: shovel('coal', 4, false) },
  'steel-spade': { draw: shovel('steel', 4, true, 'straw') },
  'flint-sickle': { draw: sickle({ head: 'bone', tone: 3, lashed: true }) },
  'iron-sickle': { draw: sickle(IRON) },
  scythe: { draw: (g) => void (g.over((g) => g.c([[2, 12], [0, 0], [-2, -12], [0, -20]], 2.6, 'wood', 3)), g.over((g) => g.l(-1, -2, 5, -3, 2, 'wood', 4)), g.over((g) => g.p([[-2, -21], [6, -22], [13, -18], [16, -11], [9, -16], [-1, -18]], 'steel', 4))) },
  'flint-knife': { draw: knife('bone', 3, 'wood') },
  'iron-knife': { draw: knife('coal', 4, 'rust') },
  'lineman-knife': { draw: knife('steel', 4, 'lamp', true) },
  multitool: { draw: (g) => void (g.over((g) => g.p([[-4, -5], [-1, -5], [-1, -17], [-4, -12]], 'steel', 4)).over((g) => g.p([[1, -5], [4, -5], [4, -12], [1, -17]], 'steel', 3)), g.over((g) => g.at(0, -4, 10, 1, (g) => g.b(-5, 0, 4, 13, 'plum', 3))).over((g) => g.at(0, -4, -10, 1, (g) => g.b(1, 0, 4, 13, 'plum', 4))), g.e(0, -4, 2, 2, 'steel', 4, 5)) },
  'stone-hammer': { draw: hammer(STONE, 13, 9) },
  'iron-hammer': { draw: hammer(IRON, 13, 6) },
  sledgehammer: { draw: hammer(STEEL, 17, 9) },
  'iron-wrench': { draw: wrench('coal', 4) },
  'spanner-set': { draw: (g) => void (g.over((g) => g.p([[-11, -2], [11, -2], [10, 9], [-10, 9]], 'rust', 3)), [-7, 0, 7].forEach((x, i) => g.at(x, -1, 0, 0.62 + i * 0.1, wrench('steel', 4))), g.over((g) => g.b(-11, 1, 22, 4, 'rust', 4).f(-4, 1, 1, 4, 'rust', 1).f(3.5, 1, 1, 4, 'rust', 1))) },
  'torque-wrench': { draw: (g) => void (g.over((g) => g.l(0, 4, 0, -15, 3.4, 'steel', 4)), g.over((g) => g.e(0, -18, 5, 5, 'steel', 2, 5)).e(0, -18, 2, 2, 'coal', 0, 1), g.over((g) => g.b(-3, -9, 6, 5, 'bone', 4).f(-1, -8, 1, 3, 'coal', 1)), g.over((g) => g.l(0, 8, 0, -2, 5, 'plum', 3))) },
  'hazel-rod': { draw: rod('wood', 4, false) },
  'glass-fibre-rod': { draw: rod('verdi', 4, true) },
  'wooden-bucket': { draw: bucket('wood', 3, 'coal'), low: true },
  'tin-bucket': { draw: bucket('steel', 4, 'steel'), low: true },
  torch: { draw: (g) => void (handle(g, {}, 10, 7, 3), g.over((g) => g.b(-3.5, -14, 7, 6, 'rust', 3).f(-3.5, -12, 7, 1, 'rust', 1)), flame(g, 0, -15)) },
  'oil-lantern': { draw: (g) => void (g.o(0, 3, 6, 6, 1.4, 'steel', 4, 180, 360), g.over((g) => g.b(-5, 3, 10, 3, 'rust', 4)).over((g) => g.b(-6, 6, 12, 11, 'lamp', 4)), flame(g, 0, 14, 0.6), g.l(-6, 6, -6, 17, 1.4, 'rust', 3).l(6, 6, 6, 17, 1.4, 'rust', 3), g.over((g) => g.b(-8, 17, 16, 5, 'rust', 3))), low: true },
  club: { draw: (g) => void g.over((g) => g.l(0, 7, 0, -20, 3, 'wood', 3, 9).e(0, -20, 4.5, 3, 'wood', 3, 4)).d('wood', 1, [-2, -15], [1, -12], [1, -18]).f(-1.5, 3, 3, 1, 'wood', 1) },
  'flint-spear': { draw: spear('bone', 3, { lashed: true }) },
  machete: { draw: (g) => void (g.over((g) => g.p([[-2, -4], [2.5, -4], [4.5, -18], [1, -23], [-2, -21]], 'coal', 4).l(-1, -5, -1, -20, 1, 'coal', 5)), g.over((g) => g.l(0, 7, 0, -4, 4.4, 'wood', 3).d('lamp', 5, [-1, 0], [-1, 4]))) },
  'boar-spear': { draw: spear('coal', 4, { bar: true }) },
  'rebar-mace': { draw: (g) => void (g.over((g) => g.l(0, 8, 0, -14, 2.6, 'rust', 3)), g.over((g) => g.e(0, -17, 5.5, 5.5, 'stone', 2, 5)), [0, 60, 120, 180, 240, 300].forEach((a) => g.over((g) => g.at(0, -17, a, 1, (g) => g.l(5, 0, 8.5, 0, 2, 'rust', 4)))), g.over((g) => g.l(0, 8, 0, 1, 4, 'coal', 3))) },
  sabre: { draw: (g) => void (g.over((g) => g.p([[-1.5, -3], [1.8, -3], [3.5, -12], [7, -23], [1, -16], [-1, -9]], 'steel', 4)), g.over((g) => g.l(0, 6, 0, -3, 3.4, 'coal', 3)), g.over((g) => g.o(1.5, 1, 4.5, 5, 1.8, 'lamp', 4, 250, 450))) },
  'shock-pole': { draw: (g) => void (g.over((g) => g.l(0, 11, 0, -16, 3, 'lamp', 3)), g.over((g) => g.b(-3, -18, 6, 4, 'coal', 3)), g.l(-2.5, -18, -3.5, -24, 1.4, 'steel', 5).l(2.5, -18, 3.5, -24, 1.4, 'steel', 5).c([[-3, -23], [-1, -21], [1, -24], [3, -22]], 1, 'woad', 5), g.over((g) => g.b(-2.5, 0, 5, 7, 'coal', 3))) },
  'titanium-halberd': { draw: (g) => void (g.over((g) => g.l(0, 13, 0, -20, 2.6, 'coal', 3)), g.over((g) => g.p([[1, -17], [5, -17], [11, -22], [12, -13], [9, -6], [4, -11], [1, -11]], 'plum', 4)), g.over((g) => g.p([[-1, -16], [-8, -18], [-5, -14], [-1, -12]], 'plum', 3)), g.over((g) => g.p([[-2, -19], [2, -19], [0, -28]], 'plum', 5))) },
  sling: { draw: (g) => void (g.c([[0, 4], [-3, -6], [2, -14]], 1.4, 'straw', 4).c([[0, 4], [5, -6], [5, -14]], 1.4, 'straw', 4), g.over((g) => g.e(3.5, -16, 6, 4, 'rust', 2, 4)), g.over((g) => g.e(3.5, -17.5, 3, 2.6, 'stone', 3, 5)), g.o(0, 6, 1.6, 1.6, 1, 'straw', 4)) },
  'hunting-bow': { draw: bow },
  crossbow: { draw: crossbow },
  'air-rifle': { draw: gun('wood', 'steel', 22, (g) => g.over((g) => g.l(3, -12, 3, -4, 2.4, 'steel', 4))) },
  shotgun: { draw: (g) => void (g.over((g) => g.l(-1.6, 0, -1.6, -21, 2.4, 'steel', 3).l(1.4, 0, 1.4, -21, 2.4, 'steel', 4)), g.over((g) => g.b(-3, -11, 6, 7, 'wood', 4)), g.over((g) => g.p([[-3, -2], [3, -2], [6, 10], [-1, 11]], 'rust', 3)), g.o(4, 0, 2, 2, 1, 'coal', 4)) },
  'flare-pistol': { draw: (g) => void (g.over((g) => g.l(0, -2, 0, -15, 6, 'lamp', 3)), g.e(0, -15, 2.2, 1, 'coal', 0, 0), g.over((g) => g.p([[-3, -3], [3, -3], [8, 5], [4, 8], [-2, 1]], 'coal', 3)), g.o(4, -4, 2, 2, 1, 'coal', 4)) },
  'bolt-rifle': { draw: gun('leaf', 'coal', 24, (g) => g.over((g) => g.l(3.4, -17, 3.4, -7, 3.4, 'coal', 4)).d('woad', 5, [3, -18])) },
  'coil-gun': { draw: (g) => void (g.over((g) => g.l(0, 0, 0, -23, 3, 'steel', 4)), [-19, -14, -9].forEach((y) => g.over((g) => g.b(-3.5, y - 1.5, 7, 3.4, 'rust', 4).f(-3.5, y, 7, 1, 'rust', 2))), g.over((g) => g.p([[-3, -5], [3, -5], [5, 9], [-1, 10]], 'plum', 3)), g.over((g) => g.b(2.6, -6, 4, 7, 'verdi', 3)), g.d('woad', 5, [-1, -24], [0, -24])) },
};
const held = (key: string): Draw => key === 'hunting-bow' ? (g) => void g.at(20, 12, -45, 0.74, bow) : key === 'spanner-set' ? (g) => void g.at(16, 20, 0, 1.05, TOOLS[key]!.draw) : TOOLS[key]!.low ? (g) => void g.at(16, 6, 0, 1, TOOLS[key]!.draw) : (g) => void g.at(10.5, 21.5, 45, 1, TOOLS[key]!.draw);

const arrow = (head: Ramp, tone: number, feather: Ramp): Draw => (g) => void g.at(16, 16, 45, 1, (g) => g.over((g) => g.l(0, -12, 0, 13, 1.8, 'wood', 4)).over((g) => g.p([[-3.4, -10], [0, -17], [3.4, -10], [0, -11.5]], head, tone)).over((g) => g.p([[0, 7], [-3.4, 10], [-3.4, 15], [0, 12], [3.4, 15], [3.4, 10]], feather, 4)));
const round = (g: Pic, x: number, y: number, r: number, ramp: Ramp): Pic => g.over((g) => g.e(x, y, r, r, ramp, 1, 5));
const dye = (ramp: Ramp): Draw => (g) => {
  g.p([[5, 14], [27, 14], [24, 27], [20, 29], [12, 29], [8, 27]], 'stone', 3).f(8, 17, 2, 7, 'stone', 5);
  g.e(16, 14, 11.5, 4.6, 'stone', 4, 5).e(16, 14.4, 9.6, 3.2, ramp, 2, 4);
  // Cloth hung over the edge, already of its colour.
  g.over((g) => g.p([[17, 5], [26, 3], [29, 8], [27, 21], [21, 23], [20, 12], [14, 13]], ramp, 3).p([[17, 5], [26, 3], [27, 6], [19, 9]], ramp, 4, 0).l(24, 9, 24, 20, 1, ramp, 2));
};
const lining = (g: Pic, ramp: Ramp, tone = 3): Pic => g.p([[7, 4], [13, 6], [19, 6], [25, 4], [28, 11], [24, 13], [24, 28], [8, 28], [8, 13], [4, 11]], ramp, tone);

const GEAR: Book = {
  'repair-kit': (g) => void (g.over((g) => g.p([[3, 12], [29, 12], [27, 27], [5, 27]], 'wood', 3)), g.over((g) => g.p([[3, 12], [29, 12], [24, 18], [8, 18]], 'wood', 4)), g.over((g) => g.e(16, 17, 2, 2, 'lamp', 3, 5)), g.over((g) => g.at(11, 12, -20, 1, (g) => g.b(-1.5, -8, 3, 9, 'steel', 4).b(-4, -10, 8, 4, 'steel', 4))), g.over((g) => g.at(21, 12, 18, 1, (g) => g.b(-1.5, -9, 3, 10, 'lamp', 3)))),
  'machine-kit': (g) => void (g.o(16, 9, 6, 5, 2.4, 'coal', 4, 180, 360), g.over((g) => g.b(3, 9, 26, 19, 'rust', 3)), g.f(3, 16, 26, 1, 'rust', 1), g.over((g) => g.b(7, 14, 4, 5, 'steel', 5)).over((g) => g.b(21, 14, 4, 5, 'steel', 5)), g.at(16, 27, 0, 0.5, wrench('bone', 5))),
  headlamp: (g) => void (g.over((g) => g.o(16, 14, 12, 8, 4, 'coal', 4)), g.over((g) => g.b(3, 11, 5, 8, 'verdi', 3)), g.over((g) => g.e(18, 20, 7, 7, 'coal', 2, 4)), g.e(18, 20, 5, 5, 'lamp', 4, 5).e(17, 19, 2, 2, 'bone', 5, 5)),
  pebble: (g) => void (round(g, 20, 13, 7, 'stone'), round(g, 11, 20, 8, 'bone')),
  'flint-arrow': arrow('bone', 3, 'rust'),
  'iron-arrow': arrow('coal', 4, 'bone'),
  'crossbow-bolt': (g) => void [0, 1].forEach((i) => g.at(12 + i * 9, 15 + i * 3, 30, 1, (g) => g.over((g) => g.l(0, -8, 0, 9, 3, 'wood', 4)).over((g) => g.p([[-3, -8], [3, -8], [0, -14]], 'steel', 4)).over((g) => g.b(-3.4, 5, 7, 4, 'leaf', 4)))),
  'lead-pellet': (g) => void [[10, 11], [21, 10], [15, 17], [24, 19], [8, 22], [18, 25]].forEach(([x, y]) => round(g, x!, y!, 3.6, 'stone')),
  'shotgun-shell': (g) => void [[11, 15, -12], [21, 17, 14]].forEach(([x, y, a]) => g.over((g) => g.at(x!, y!, a!, 1, (g) => g.b(-4, -11, 8, 17, 'rust', 4).f(-4, -11, 8, 2, 'rust', 5).b(-4.5, 5, 9, 6, 'lamp', 4)))),
  flare: (g) => void (g.at(14, 19, 35, 1, (g) => g.over((g) => g.b(-4, -6, 8, 17, 'bone', 4).f(-4, -1, 8, 4, 'lamp', 3)).over((g) => g.b(-4.5, -9, 9, 4, 'coal', 3))), g.p([[21, 9], [22, 3], [25, 6], [29, 4], [27, 8], [30, 11], [25, 12]], 'lamp', 4, 0).e(24, 8.5, 2, 2, 'lamp', 5, 5)),
  'rifle-round': (g) => void [[11, 16], [21, 16]].forEach(([x, y]) => g.over((g) => g.at(x!, y!, 12, 1, (g) => g.p([[-2.4, -6], [2.4, -6], [1.6, -11], [0, -13.5], [-1.6, -11]], 'rust', 4).p([[-3.4, -4], [-2.4, -6], [2.4, -6], [3.4, -4], [3.4, 10], [-3.4, 10]], 'lamp', 4).b(-4, 10, 8, 2.6, 'lamp', 3)))),
  'steel-slug': (g) => void [[9, 17], [16, 13], [23, 17]].forEach(([x, y]) => g.over((g) => g.p([[x! - 2.5, y! - 5], [x!, y! - 9], [x! + 2.5, y! - 5], [x! + 2.5, y! + 9], [x! - 2.5, y! + 9]], 'steel', 4).f(x! - 2.5, y! + 3, 5, 1.4, 'woad', 3))),
  satchel: (g) => void (g.c([[6, 16], [9, 5], [20, 2], [27, 14]], 2, 'straw', 3), g.over((g) => g.p([[4, 14], [27, 14], [28, 26], [25, 29], [7, 29], [4, 26]], 'straw', 3)), g.over((g) => g.p([[4, 13], [27, 13], [26, 21], [6, 21]], 'straw', 4)), g.over((g) => g.b(14, 19, 4, 4, 'wood', 3))),
  rucksack: (g) => void (g.over((g) => g.p([[8, 7], [24, 7], [27, 14], [27, 27], [24, 29], [8, 29], [5, 27], [5, 14]], 'rust', 3)), g.over((g) => g.p([[7, 6], [25, 6], [26, 15], [6, 15]], 'rust', 4)), g.over((g) => g.b(9, 19, 14, 9, 'rust', 4)), g.f(11, 13, 2, 7, 'straw', 4).f(19, 13, 2, 7, 'straw', 4), g.o(16, 5, 3, 2.4, 1.4, 'straw', 3, 180, 360)),
  'frame-pack': (g) => void (g.over((g) => g.l(8, 2, 8, 30, 2.4, 'steel', 4).l(24, 2, 24, 30, 2.4, 'steel', 4).l(8, 27, 24, 27, 2, 'steel', 4).l(8, 4, 24, 4, 2, 'steel', 4)), g.over((g) => g.b(6, 7, 20, 17, 'leaf', 3)), g.f(6, 11, 20, 2, 'wood', 3).f(6, 18, 20, 2, 'wood', 3), g.over((g) => g.l(5, 25, 27, 25, 5, 'straw', 4))),
  'expedition-pack': (g) => void (g.over((g) => g.p([[8, 8], [24, 8], [27, 13], [27, 26], [23, 29], [9, 29], [5, 26], [5, 13]], 'woad', 3)), g.over((g) => g.l(4, 6, 28, 6, 6, 'lamp', 3)), g.over((g) => g.p([[8, 10], [24, 10], [25, 16], [7, 16]], 'woad', 4)), g.over((g) => g.b(10, 19, 12, 9, 'woad', 2)), g.over((g) => g.b(2, 15, 4, 10, 'coal', 3)).over((g) => g.b(26, 15, 4, 10, 'coal', 3)), g.f(12, 15, 2, 5, 'bone', 4).f(18, 15, 2, 5, 'bone', 4)),
  'madder-dye': dye('rust'), 'woad-dye': dye('woad'), 'weld-dye': dye('lamp'), 'bark-dye': dye('wood'), 'iron-black-dye': dye('coal'), 'lime-white-dye': dye('bone'), 'verdigris-dye': dye('verdi'), 'ochre-dye': dye('straw'),
  'fleece-lining': (g) => void (lining(g, 'bone', 3), [[10, 9], [16, 11], [21, 9], [11, 16], [20, 16], [15, 20], [11, 24], [20, 24]].forEach(([x, y]) => g.o(x!, y!, 2.4, 2, 1.2, 'bone', 5, 120, 380))),
  'vent-panel': (g) => void (lining(g, 'verdi', 4), g.b(10, 12, 12, 14, 'verdi', 2).d('verdi', 0, ...[14, 17, 20, 23].flatMap((y) => [12, 14, 16, 18, 20].map((x) => [x - (y % 2), y] as const)))),
  'steel-insert': (g) => void (g.p([[7, 4], [25, 4], [28, 9], [26, 24], [16, 29], [6, 24], [4, 9]], 'steel', 4), g.f(9, 9, 2, 13, 'steel', 5), g.d('coal', 0, [8, 6], [23, 6], [25, 20], [7, 20], [16, 26]), g.over((g) => g.b(12, 13, 9, 3, 'rust', 3))),
  'rubber-lining': (g) => void (lining(g, 'coal', 3), g.p([[18, 10], [12, 18], [15.5, 18], [14, 24], [20, 16], [16.5, 16]], 'lamp', 5, 0)),
  'aramid-insert'(g) {
    g.p([[6, 5], [26, 5], [27, 24], [22, 29], [10, 29], [5, 24]], 'straw', 3);
    for (let y = 7; y < 27; y += 4) for (let x = 8; x < 24; x += 4) g.f(x, y, 2, 2, 'straw', 4).f(x + 2, y + 2, 2, 2, 'straw', 4);
    g.over((g) => g.b(11, 24, 10, 4, 'coal', 3));
  },
  'charcoal-filter': (g) => void (g.over((g) => g.l(5, 16, 24, 16, 20, 'coal', 3)), g.e(24, 16, 5, 10, 'steel', 3, 5).e(24, 16, 3.6, 7.6, 'coal', 1, 2), g.at(0, 0, 0, 1, (g) => { for (let y = 11; y < 22; y += 3) g.d('steel', 5, [23, y], [25, y + 1]); }), g.f(8, 8, 4, 16, 'bone', 4)),
  'heated-lining': (g) => void (lining(g, 'plum', 3), g.c([[10, 12], [22, 12], [22, 16], [10, 16], [10, 20], [22, 20], [22, 24], [12, 24]], 1.4, 'lamp', 5), g.over((g) => g.b(8, 23, 5, 5, 'verdi', 3))),
};

// ---- Clothes -----------------------------------------------------------------------------------------------------------
type Cut = { head: Draw; body: Draw; hands: Draw; legs: Draw; feet: Draw };
const both = (g: Pic, half: Draw): void => void g.blit(mirrorOf(g, half));
/** Draws the right of a pair from the left. */
function mirrorOf(g: Pic, half: Draw): Pic {
  const a = new (g.constructor as typeof Pic)(g.w, g.h);
  half(a);
  const b = new (g.constructor as typeof Pic)(g.w, g.h);
  return b.blit(a, 0, 0, true).blit(a);
}
const coat = (ramp: Ramp, { tone = 3, long = 28, sleeves = true, collar = ramp }: { tone?: number; long?: number; sleeves?: boolean; collar?: Ramp } = {}): Draw => (g) => {
  if (sleeves) both(g, (g) => g.over((g) => g.p([[9, 6], [4, 10], [2, 22], [7, 23], [11, 12]], ramp, tone)));
  g.over((g) => g.p([[9, 5], [23, 5], [24, 13], [25, long], [7, long], [8, 13]], ramp, tone));
  g.p([[20, 7], [23, 6], [24, long - 1], [20, long - 1]], ramp, tone - 1, 0);
  g.over((g) => g.p([[11, 3], [21, 3], [19, 9], [16, 11], [13, 9]], collar, tone + 1));
};
const trousers = (ramp: Ramp, tone = 3, wide = 0): Draw => (g) => {
  g.over((g) => g.p([[7, 4], [25, 4], [27 + wide, 28], [18, 28], [16, 13], [14, 28], [5 - wide, 28]], ramp, tone));
  g.p([[21, 7], [24, 7], [26 + wide, 27], [22, 27]], ramp, tone - 1, 0).f(7, 4, 18, 3, ramp, tone - 1).f(9, 10, 1, 15, ramp, tone + 1);
};
const gloves = (ramp: Ramp, { tone = 3, cuff = ramp, mitt = false, tips, long = 27, flare = 0 }: { tone?: number; cuff?: Ramp; mitt?: boolean; tips?: [Ramp, number]; /** Where the cuff ends, and how much wider it is there */ long?: number; flare?: number } = {}): Draw => (g) =>
  both(g, (g) => {
    g.over((g) => {
      if (mitt) g.p([[4, 17], [4, 9], [7, 5], [11, 6], [13, 11], [13, 20], [5, 20]], ramp, tone);
      else for (const [x, y] of [[4, 8], [6.6, 5], [9.2, 5.5], [11.8, 8]] as const) g.b(x, y, 2.7, 13, ramp, tone).f(x, y, 2.7, 3, ...(tips ?? [ramp, tone]));
      if (!mitt) g.b(4, 13, 10.5, 8, ramp, tone);
      g.at(13, 16, 32, 1, (g) => g.e(0, 0, 2, 4.4, ramp, tone - 1, tone + 1));
    });
    g.over((g) => g.p([[4, 20], [13.5, 20], [14 + flare, long], [3 - flare, long]], cuff, tone));
  });
const boots = (ramp: Ramp, { tone = 3, high = 10, sole = 'coal' as Ramp, band, fat = 0, flare = 0 }: { tone?: number; high?: number; sole?: Ramp; band?: [Ramp, number]; /** Felt or quilted: a wider leg and a round toe */ fat?: number; /** Wider at the top */ flare?: number } = {}): Draw => (g) => {
  for (const [x, y] of [[16, 0], [2, 3]] as const)
    g.over((g) => {
      const top = 17 - high + y;
      g.p([[x + 1 - flare, top], [x + 8 + fat + flare, top], [x + 8 + fat, 17 + y - fat], [x + 13 - fat / 2, 20 + y - fat], [x + 13, 24 + y], [x, 24 + y], [x, 17 + y]], ramp, tone).f(x, 23 + y, 13, 2, sole, 2);
      if (band) g.b(x - flare, top, 9 + fat + 2 * flare, 3, ...band);
    });
};
const cap = (ramp: Ramp, tone = 3): Draw => (g) => g.over((g) => g.p([[5, 20], [5, 13], [10, 6], [16, 4], [22, 6], [27, 13], [27, 20]], ramp, tone).p([[7, 14], [11, 8], [15, 6], [12, 13]], ramp, tone + 1, 0).p([[22, 8], [26, 14], [26, 19], [22, 19]], ramp, tone - 1, 0));
const hood = (ramp: Ramp, tone = 3, inside: [Ramp, number] = [ramp, 0]): Draw => (g) => g.over((g) => g.p([[4, 27], [5, 13], [10, 5], [16, 3], [22, 5], [27, 13], [28, 27], [22, 29], [10, 29]], ramp, tone).p([[22, 7], [26, 14], [27, 26], [23, 27]], ramp, tone - 1, 0)).over((g) => g.p([[9, 22], [10, 14], [16, 9], [22, 14], [23, 22], [16, 26]], ...inside, 0));
/** Straw hung in rows. */
const fringe = (g: Pic, x: number, y: number, w: number, h: number, ramp: Ramp): void => {
  for (let i = 0; i < w; i += 2) g.f(x + i, y, 1, h - ((i >> 1) % 2), ramp, 2);
};

const CUTS: Record<string, Cut> = {
  reed: {
    head: (g) => void (g.e(16, 20, 14, 6, 'straw', 2, 4), g.over((g) => g.p([[8, 19], [13, 7], [19, 7], [24, 19], [16, 21]], 'straw', 4)), g.f(8, 16, 16, 2, 'wood', 3).l(5, 21, 27, 21, 1, 'straw', 2)),
    body: (g) => void (g.p([[12, 4], [20, 4], [27, 14], [29, 26], [3, 26], [5, 14]], 'straw', 4), fringe(g, 4, 20, 25, 8, 'straw'), fringe(g, 6, 12, 20, 6, 'straw'), g.over((g) => g.b(11, 3, 10, 3, 'wood', 4)), g.c([[16, 6], [14, 10]], 1.4, 'wood', 4)),
    hands: (g) => both(g, (g) => (g.over((g) => g.p([[3, 8], [12, 6], [14, 24], [5, 26]], 'straw', 4)), g.l(4, 12, 13, 10, 1.4, 'straw', 2).l(5, 17, 13, 15, 1.4, 'straw', 2).l(5, 22, 14, 20, 1.4, 'straw', 2))),
    legs: (g) => void (g.p([[8, 6], [24, 6], [29, 26], [3, 26]], 'straw', 4), fringe(g, 4, 12, 24, 16, 'straw'), g.over((g) => g.b(6, 5, 20, 4, 'wood', 3)), g.c([[20, 9], [22, 15]], 1.6, 'wood', 4)),
    feet: (g) => void [[10, 0], [22, 2]].forEach(([x, y]) => (g.over((g) => g.p([[x! - 5, 8 + y!], [x! - 2, 4 + y!], [x! + 3, 5 + y!], [x! + 5, 11 + y!], [x! + 3, 25 + y!], [x! - 3, 26 + y!], [x! - 5, 18 + y!]], 'straw', 3)), g.over((g) => g.c([[x! - 4, 17 + y!], [x!, 9 + y!], [x! + 4, 16 + y!]], 2, 'straw', 5)))),
  },
  hide: {
    head: (g) => void (hood('wood', 3, ['coal', 1])(g), g.c([[9, 22], [8, 15], [16, 7], [24, 15], [23, 22]], 2.6, 'straw', 4)),
    body: (g) => void (coat('wood', { collar: 'straw' })(g), g.over((g) => g.p([[7, 25], [11, 29], [14, 26], [18, 29], [21, 26], [25, 28], [25, 23], [7, 23]], 'straw', 4)), g.l(16, 11, 16, 24, 1, 'wood', 0).l(14, 14, 18, 16, 1, 'bone', 4).l(14, 18, 18, 20, 1, 'bone', 4)),
    hands: gloves('wood', { mitt: true, cuff: 'straw' }),
    legs: (g) => void (both(g, (g) => g.over((g) => g.p([[4, 5], [13, 5], [14, 28], [3, 28]], 'wood', 3).f(6, 8, 1, 17, 'wood', 4).l(5, 12, 13, 15, 1, 'straw', 4).l(5, 15, 13, 12, 1, 'straw', 4).l(5, 21, 13, 24, 1, 'straw', 4).l(5, 24, 13, 21, 1, 'straw', 4))), g.over((g) => g.b(6, 3, 20, 3, 'rust', 3))),
    feet: (g) => void (boots('wood', { high: 11, sole: 'wood', band: ['straw', 4] })(g), g.l(3, 15, 11, 18, 1, 'bone', 4).l(17, 12, 25, 15, 1, 'bone', 4)),
  },
  linen: {
    head: (g) => void (g.over((g) => g.p([[7, 7], [16, 3], [25, 7], [27, 15], [24, 21], [8, 21], [5, 15]], 'bone', 4)), g.l(6, 14, 22, 7, 1.2, 'bone', 2).l(8, 19, 26, 12, 1.2, 'bone', 2), g.over((g) => g.p([[6, 19], [26, 19], [22, 26], [12, 26]], 'bone', 4)), g.over((g) => g.p([[21, 20], [26, 21], [28, 29], [22, 29]], 'bone', 3))),
    body: (g) => void (coat('bone', { tone: 4, long: 27 })(g), g.l(16, 9, 16, 17, 1, 'bone', 1).d('wood', 3, [16, 12], [16, 15]).f(8, 21, 16, 2, 'straw', 2)),
    hands: (g) => both(g, (g) => (g.over((g) => g.p([[5, 6], [12, 5], [13, 26], [4, 26]], 'bone', 4)), [9, 13, 17, 21].forEach((y) => g.l(4, y + 2, 13, y - 1, 1, 'bone', 2)), g.over((g) => g.c([[12, 24], [15, 28]], 1.6, 'bone', 4)))),
    legs: (g) => void (trousers('bone', 4, 1)(g), g.c([[16, 5], [14, 11]], 1, 'straw', 2).c([[16, 5], [18, 11]], 1, 'straw', 2).l(8, 18, 12, 20, 1, 'bone', 2).l(20, 21, 25, 19, 1, 'bone', 1)),
    feet: (g) => void [[1, 9], [14, 3]].forEach(([x, y]) => g.over((g) => g.p([[x!, 12 + y!], [x! + 6, 10 + y!], [x! + 15, 14 + y!], [x! + 16, 19 + y!], [x!, 19 + y!]], 'bone', 4).f(x!, 16 + y!, 16, 3, 'straw', 3).e(x! + 5, 12 + y!, 3.4, 1.6, 'bone', 1, 1).d('straw', 1, [x! + 2, 17 + y!], [x! + 6, 17 + y!], [x! + 10, 17 + y!], [x! + 14, 17 + y!]))),
  },
  wool: {
    head: (g) => void (cap('verdi')(g), g.over((g) => g.b(3, 18, 26, 7, 'verdi', 4)), g.at(0, 0, 0, 1, (g) => { for (let x = 5; x < 28; x += 3) g.f(x, 19, 1, 5, 'verdi', 2); }), g.over((g) => g.e(16, 5, 4, 3.6, 'bone', 3, 5)), g.f(8, 13, 16, 1, 'bone', 4)),
    body: (g) => void (coat('verdi', { long: 30, collar: 'verdi' })(g), g.l(16, 11, 16, 29, 1, 'verdi', 1), [13, 18, 23].forEach((y) => g.d('wood', 5, [13, y], [18, y])), g.f(9, 21, 5, 1, 'verdi', 1).f(19, 21, 4, 1, 'verdi', 1)),
    hands: (g) => void (gloves('verdi', { tone: 3, tips: ['skin', 4] })(g), g.f(4, 23, 10, 1, 'bone', 4).f(18, 23, 10, 1, 'bone', 4)),
    legs: (g) => void (trousers('verdi')(g), [10, 15, 20, 25].forEach((y) => g.f(8, y, 5, 1, 'verdi', 4).f(20, y, 4, 1, 'verdi', 3)), g.f(15, 4, 3, 3, 'wood', 4)),
    feet: (g) => void (boots('verdi', { high: 12, sole: 'bone', fat: 2 })(g), [[2, 19], [16, 16]].forEach(([x, y]) => g.p([[x!, y!], [x! + 4, y! + 1], [x! + 4, y! + 6], [x!, y! + 6]], 'wood', 3, 0)), g.f(4, 11, 8, 1, 'bone', 4).f(18, 8, 8, 1, 'bone', 4)),
  },
  leather: {
    head: (g) => void (cap('rust')(g), g.l(16, 5, 16, 18, 1.4, 'rust', 1), both(g, (g) => g.over((g) => g.p([[5, 18], [11, 18], [10, 26], [7, 29], [5, 25]], 'rust', 3))), g.over((g) => g.b(9, 13, 6, 6, 'steel', 4)).over((g) => g.b(17, 13, 6, 6, 'steel', 4)), g.f(10, 14, 3, 2, 'woad', 5).f(18, 14, 3, 2, 'woad', 5)),
    body: (g) => void (coat('rust', { sleeves: false, long: 27 })(g), g.l(16, 10, 16, 26, 1.2, 'rust', 1), [13, 17, 21].forEach((y) => g.f(14, y, 4, 1, 'steel', 5)), g.b(9, 19, 4, 5, 'rust', 4).b(20, 19, 4, 5, 'rust', 3)),
    hands: (g) => void (gloves('rust', { long: 24 })(g), both(g, (g) => g.over((g) => g.b(3, 20, 11, 3, 'wood', 2)).f(10, 20, 2, 3, 'lamp', 4)), both(g, (g) => g.d('steel', 5, [5, 14], [8, 14], [11, 14]))),
    legs: (g) => void (trousers('rust')(g), g.f(7, 4, 18, 3, 'coal', 2).b(14, 4, 4, 3, 'lamp', 4), g.b(8, 15, 5, 6, 'rust', 4).b(20, 15, 5, 6, 'rust', 4)),
    feet: (g) => void (g.over((g) => g.p([[18, 11], [20, 5], [24, 6], [24, 12]], 'rust', 2)).over((g) => g.p([[4, 14], [6, 8], [10, 9], [10, 15]], 'rust', 2)), boots('rust', { high: 6, sole: 'wood', flare: 1 })(g), [[5, 15], [6, 18], [19, 12], [20, 15]].forEach(([x, y]) => g.f(x!, y!, 5, 1, 'bone', 4)), g.f(11, 21, 4, 3, 'rust', 2).f(25, 18, 4, 3, 'rust', 2)),
  },
  scrap: {
    head: (g) => void (g.over((g) => g.p([[6, 28], [5, 9], [10, 4], [22, 4], [27, 9], [26, 28], [16, 30]], 'steel', 3)), g.p([[21, 6], [26, 10], [25, 27], [21, 28]], 'steel', 2, 0), g.f(8, 14, 7, 2, 'coal', 0).f(18, 14, 6, 2, 'coal', 0), g.l(16, 5, 16, 28, 1.6, 'steel', 5), g.d('rust', 4, [8, 7], [23, 7], [8, 25], [22, 25]).p([[7, 19], [11, 18], [12, 25], [8, 26]], 'rust', 4, 0), g.d('coal', 0, [19, 20], [21, 20], [19, 23], [21, 23])),
    body: (g) => void (both(g, (g) => g.over((g) => g.e(6, 10, 5, 5, 'steel', 2, 4))), g.over((g) => g.p([[9, 6], [23, 6], [25, 15], [22, 27], [10, 27], [7, 15]], 'steel', 3)), g.p([[16, 8], [22, 8], [24, 15], [21, 26], [16, 26]], 'steel', 2, 0), g.over((g) => g.at(15, 17, -8, 1, (g) => g.b(-6, -3, 13, 6, 'bone', 4).f(-4, -1, 2, 3, 'rust', 3).f(-1, -1, 2, 3, 'rust', 3).f(3, -1, 2, 3, 'rust', 3))), g.d('rust', 5, [10, 9], [21, 9], [11, 24], [20, 24])),
    hands: (g) => both(g, (g) => (g.over((g) => g.b(4, 6, 10, 9, 'steel', 3).f(7, 6, 1, 8, 'steel', 1).f(10, 6, 1, 8, 'steel', 1)), g.over((g) => g.p([[3, 14], [14, 14], [15, 27], [2, 27]], 'steel', 4)), g.d('rust', 4, [4, 16], [12, 16], [3, 24], [13, 24]), g.f(4, 20, 9, 1, 'steel', 2))),
    legs: (g) => void (both(g, (g) => (g.over((g) => g.p([[4, 7], [14, 7], [13, 18], [5, 18]], 'steel', 3)), g.over((g) => g.e(9, 18, 4.5, 3.6, 'steel', 3, 5)), g.over((g) => g.p([[5, 21], [13, 21], [12, 29], [6, 29]], 'steel', 3)), g.d('rust', 4, [6, 9], [11, 9]))), g.over((g) => g.b(5, 3, 22, 4, 'wood', 3))),
    feet: (g) => void (boots('steel', { high: 11, sole: 'rust' })(g), [[3, 20], [6, 20], [9, 22], [17, 17], [20, 17], [23, 19]].forEach(([x, y]) => g.f(x!, y!, 1, 4, 'steel', 1)), g.d('rust', 4, [4, 11], [8, 11], [18, 8], [22, 8])),
  },
  lineman: {
    head: (g) => void (g.over((g) => g.p([[4, 20], [5, 13], [10, 7], [16, 5], [22, 7], [27, 13], [28, 20]], 'lamp', 4).p([[22, 8], [26, 13], [27, 19], [22, 19]], 'lamp', 2, 0)), g.over((g) => g.b(13, 4, 6, 15, 'lamp', 5)), g.over((g) => g.p([[2, 20], [30, 20], [28, 23], [4, 23]], 'lamp', 3)), g.c([[6, 23], [10, 29], [22, 29], [26, 23]], 1.6, 'coal', 3)),
    body: (g) => void (coat('lamp', { sleeves: false, long: 26 })(g), g.over((g) => g.l(10, 4, 14, 25, 3, 'coal', 3).l(22, 4, 18, 25, 3, 'coal', 3)).over((g) => g.b(6, 19, 20, 4, 'coal', 3)), g.b(14, 19, 4, 4, 'steel', 5), both(g, (g) => g.over((g) => g.o(6, 25, 3, 4, 1.6, 'steel', 5)))),
    hands: (g) => void (gloves('lamp', { tone: 4, long: 30, flare: 1.4 })(g), both(g, (g) => g.f(3, 22, 12, 2, 'coal', 2).f(2, 27, 14, 1, 'lamp', 2).f(2, 28, 14, 1, 'lamp', 5))),
    legs: (g) => void (trousers('lamp')(g), g.b(20, 13, 6, 8, 'lamp', 2).b(5, 13, 5, 8, 'lamp', 2), g.at(22.5, 16, 0, 0.5, wrench('steel', 5)), g.f(6, 25, 7, 2, 'bone', 5).f(19, 25, 7, 2, 'bone', 5)),
    feet: (g) => void (boots('lamp', { high: 11, sole: 'coal', band: ['coal', 3] })(g), g.over((g) => g.l(1.5, 10, 1.5, 26, 1.6, 'steel', 5).l(1.5, 26, 8, 28, 1.6, 'steel', 5)).over((g) => g.l(15.5, 7, 15.5, 23, 1.6, 'steel', 5).l(15.5, 23, 22, 25, 1.6, 'steel', 5)), g.f(1, 17, 10, 1, 'coal', 1).f(15, 14, 10, 1, 'coal', 1), g.p([[10, 21], [15, 23], [15, 25], [9, 25]], 'coal', 3, 0).p([[24, 18], [29, 20], [29, 22], [23, 22]], 'coal', 3, 0)),
  },
  oilskin: {
    head: (g) => void (g.over((g) => g.p([[1, 24], [6, 17], [26, 17], [31, 22], [26, 26], [6, 27]], 'lamp', 3)), g.over((g) => g.p([[7, 19], [9, 9], [16, 5], [23, 9], [25, 19], [16, 22]], 'lamp', 4)), g.l(16, 6, 16, 20, 1, 'lamp', 2).p([[10, 10], [14, 7], [12, 16], [9, 17]], 'lamp', 5, 0)),
    body: (g) => void (coat('lamp', { long: 30, tone: 4, collar: 'lamp' })(g), g.l(16, 11, 16, 29, 1.4, 'lamp', 2), [13, 17, 21, 25].forEach((y) => g.f(14, y, 5, 1, 'steel', 5)), g.p([[9, 10], [12, 11], [11, 27], [9, 27]], 'lamp', 5, 0)),
    hands: (g) => void (gloves('lamp', { mitt: true, tone: 4, long: 25, flare: 0.6 })(g), both(g, (g) => g.over((g) => g.b(2, 23, 13, 5, 'lamp', 3).f(2, 23, 13, 1, 'lamp', 5)).p([[5, 9], [7, 7], [7, 16], [5, 17]], 'lamp', 5, 0))),
    legs: (g) => void (g.over((g) => g.p([[8, 10], [24, 10], [26, 28], [18, 28], [16, 16], [14, 28], [6, 28]], 'lamp', 3)), g.over((g) => g.l(10, 2, 11, 11, 2, 'coal', 4).l(22, 2, 21, 11, 2, 'coal', 4)), g.over((g) => g.p([[9, 8], [23, 8], [24, 14], [8, 14]], 'lamp', 4)), g.p([[9, 16], [12, 16], [11, 26], [8, 26]], 'lamp', 5, 0)),
    feet: (g) => void (boots('lamp', { high: 15, sole: 'rust', tone: 4, band: ['rust', 3], flare: 1 })(g), g.f(4, 11, 2, 9, 'lamp', 5).f(18, 8, 2, 9, 'lamp', 5).f(0, 22, 14, 2, 'rust', 3).f(14, 19, 15, 2, 'rust', 3)),
  },
  patrol: {
    head: (g) => void (g.over((g) => g.p([[3, 21], [4, 12], [10, 5], [22, 5], [28, 12], [29, 21], [25, 24], [24, 19], [8, 19], [7, 24]], 'leaf', 3).p([[7, 12], [11, 7], [17, 7], [12, 13]], 'leaf', 4, 0)), g.over((g) => g.b(12, 7, 8, 6, 'coal', 3)), g.e(16, 16, 2, 1.4, 'leaf', 1, 1), g.c([[7, 23], [12, 29], [20, 29], [25, 23]], 1.8, 'coal', 4)),
    body: (g) => void (g.over((g) => g.p([[8, 5], [12, 5], [13, 9], [19, 9], [20, 5], [24, 5], [26, 14], [25, 28], [7, 28], [6, 14]], 'leaf', 3)), g.over((g) => g.b(9, 11, 14, 5, 'leaf', 4)), [8, 13.5, 19].forEach((x) => g.over((g) => g.b(x, 18, 5, 8, 'leaf', 2)).f(x, 18, 5, 2, 'coal', 3)), g.f(10, 13, 5, 1, 'coal', 3)),
    hands: (g) => void (gloves('coal', { cuff: 'leaf' })(g), both(g, (g) => g.over((g) => g.b(5, 13, 8, 3.6, 'leaf', 4)))),
    legs: (g) => void (trousers('leaf')(g), g.over((g) => g.b(6, 15, 7, 6, 'coal', 3)).over((g) => g.b(19, 15, 7, 6, 'coal', 3)), g.f(7, 4, 18, 3, 'coal', 2).b(19, 9, 5, 4, 'leaf', 4)),
    feet: (g) => void (boots('coal', { high: 13, sole: 'coal' })(g), g.over((g) => g.b(2, 7, 9, 7, 'leaf', 3)).over((g) => g.b(16, 4, 9, 7, 'leaf', 3)), g.f(8, 7, 1, 7, 'leaf', 1).f(22, 4, 1, 7, 'leaf', 1), [[4, 10], [4, 17], [5, 19], [18, 7], [18, 14], [19, 16]].forEach(([x, y]) => g.f(x!, y!, 5, 1, y! > 13 && x! < 10 || y! > 11 && x! > 10 ? 'bone' : 'leaf', 4))),
  },
  polar: {
    head: (g) => void (hood('woad', 3, ['coal', 1])(g), g.c([[9, 23], [8, 15], [16, 7], [24, 15], [23, 23], [16, 27], [9, 23]], 4, 'bone', 4), g.over((g) => g.b(10, 15, 12, 5, 'lamp', 4)), g.f(11, 16, 4, 1, 'lamp', 5)),
    body: (g) => void (coat('woad', { long: 29, collar: 'bone' })(g), [13, 18, 23].forEach((y) => g.f(8, y, 16, 1, 'woad', 1).f(8, y + 1, 12, 1, 'woad', 4)), g.l(16, 11, 16, 28, 1.6, 'lamp', 4), g.over((g) => g.b(6, 26, 20, 4, 'bone', 4))),
    hands: (g) => void (g.c([[8, 27], [12, 31], [20, 31], [24, 27]], 1.2, 'lamp', 4), gloves('woad', { mitt: true, cuff: 'bone' })(g)),
    legs: (g) => void (trousers('woad', 3, 1)(g), g.over((g) => g.p([[9, 1], [23, 1], [24, 8], [8, 8]], 'woad', 4)), [13, 18, 23].forEach((y) => g.f(6, y, 8, 1, 'woad', 1).f(19, y, 8, 1, 'woad', 1)), g.f(15, 2, 2, 6, 'lamp', 4)),
    feet: (g) => void (boots('woad', { high: 11, sole: 'coal', band: ['bone', 4], fat: 3, flare: 0.6 })(g), [[2, 14], [2, 18], [16, 11], [16, 15]].forEach(([x, y]) => g.f(x!, y!, 11, 1, 'woad', 1).f(x!, y! + 1, 9, 1, 'woad', 5))),
  },
  composite: {
    head: (g) => void (g.over((g) => g.p([[5, 23], [5, 11], [11, 4], [21, 4], [27, 11], [27, 23], [21, 29], [11, 29]], 'stone', 4).p([[21, 5], [26, 11], [26, 22], [21, 28]], 'stone', 2, 0)), g.over((g) => g.p([[7, 13], [25, 13], [23, 19], [9, 19]], 'coal', 1)), g.p([[9, 14], [15, 14], [13, 17], [10, 17]], 'woad', 4, 0), g.p([[14, 4], [18, 4], [17, 12], [15, 12]], 'straw', 4, 0), g.f(13, 23, 6, 1, 'stone', 1).f(13, 25, 6, 1, 'stone', 1)),
    body: (g) => void (both(g, (g) => g.over((g) => g.p([[2, 9], [8, 5], [11, 9], [8, 16], [3, 16]], 'stone', 4))), g.over((g) => g.p([[9, 5], [23, 5], [25, 14], [22, 21], [21, 28], [11, 28], [10, 21], [7, 14]], 'stone', 3)), g.over((g) => g.p([[10, 7], [15.5, 7], [15.5, 17], [9, 15]], 'stone', 4)).over((g) => g.p([[16.5, 7], [22, 7], [23, 15], [16.5, 17]], 'stone', 3)), g.f(12, 20, 8, 1, 'stone', 1).f(12, 23, 8, 1, 'stone', 1), g.p([[14, 9], [18, 9], [16, 14]], 'straw', 4, 0)),
    hands: (g) => void (gloves('coal', { cuff: 'stone', tone: 3 })(g), both(g, (g) => g.over((g) => g.p([[4, 11], [14, 11], [13, 17], [5, 17]], 'stone', 4)).p([[7, 21], [11, 21], [9, 26]], 'straw', 4, 0))),
    legs: (g) => void (trousers('coal', 2)(g), both(g, (g) => (g.over((g) => g.p([[5, 8], [13, 8], [13, 15], [5, 15]], 'stone', 4)), g.over((g) => g.p([[4, 17], [9, 15], [13, 18], [12, 28], [5, 28]], 'stone', 4)), g.p([[8, 18], [10, 18], [9, 24]], 'straw', 4, 0)))),
    feet: (g) => void (boots('stone', { high: 11, sole: 'coal', tone: 4 })(g), g.p([[9, 20], [15, 23], [15, 24], [8, 24]], 'stone', 2, 0).p([[23, 17], [29, 20], [29, 21], [22, 21]], 'stone', 2, 0).p([[4, 11], [7, 11], [6, 17]], 'straw', 4, 0).p([[18, 8], [21, 8], [20, 14]], 'straw', 4, 0)),
  },
  watcher: {
    head: (g) => void (hood('coal', 3, ['coal', 0])(g), g.c([[9, 21], [10, 14], [16, 9], [22, 14], [23, 21]], 1.2, 'rust', 4), g.over((g) => g.e(7, 20, 3, 3.6, 'steel', 2, 4)), g.c([[7, 24], [8, 28]], 1.2, 'rust', 5)),
    body: (g) => void (coat('coal', { long: 30, collar: 'coal' })(g), g.p([[16, 12], [20, 29], [12, 29]], 'rust', 4, 0).l(16, 12, 16, 29, 1, 'rust', 2), g.f(8, 19, 16, 2, 'rust', 3).b(14, 18, 4, 4, 'lamp', 4)),
    hands: (g) => void (gloves('coal', { cuff: 'coal', tips: ['rust', 4] })(g), g.f(4, 22, 9, 1, 'rust', 4).f(19, 22, 9, 1, 'rust', 4)),
    legs: (g) => void (trousers('coal', 3)(g), g.l(10, 8, 9, 27, 1, 'rust', 4).l(23, 8, 24, 27, 1, 'rust', 4), g.b(19, 12, 4, 6, 'coal', 4)),
    feet: (g) => void (boots('coal', { high: 14, sole: 'rust' })(g), [[3, 7], [3, 12], [17, 4], [17, 9]].forEach(([x, y]) => g.l(x!, y! + 3, x! + 7, y!, 1.6, 'rust', 4)), g.f(3, 19, 7, 1, 'coal', 5).f(17, 16, 7, 1, 'coal', 5)),
  },
};
const SLOTS = ['head', 'body', 'hands', 'legs', 'feet'] as const;
/** The five pieces of a set, whatever their names. */
export const clothes = (sets: readonly { key: string; pieces: readonly string[] }[]): Book => Object.fromEntries(sets.flatMap(({ key, pieces }) => (CUTS[key] && SET_CLOTH[key] ? pieces.map((piece, i) => [piece, CUTS[key]![SLOTS[i]!]] as const) : [])));
export const GEAR_ITEMS: Book = { ...GEAR, ...Object.fromEntries(Object.keys(TOOLS).map((key) => [key, held(key)])) };
export type { Point };
