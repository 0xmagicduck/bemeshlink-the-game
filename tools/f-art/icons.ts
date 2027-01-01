import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point } from './draw.ts';
import { TOOLS } from './gear.ts';

/** Signs of the interface, 24 pixels wide, drawn on nothing. They read on the dark panels as on the paper. */
const arcs = (g: Pic, x: number, y: number, ...radii: number[]): Pic => { for (const r of radii) for (let i = 0; i < 40; i++) g.d('radio', 0, [x + Math.cos((i / 39) * Math.PI * -0.5) * r - 0.5, y + Math.sin((i / 39) * Math.PI * -0.5) * r - 0.5]); return g; };
const tool = (key: string, x: number, y: number, deg: number, scale: number): Draw => (g) => void g.at(x, y, deg, scale, TOOLS[key]!.draw);
const cloud = (g: Pic, y = 0, tone = 4): Pic => g.over((g) => g.m([[8, 13 + y, 5, 4], [13, 10 + y, 6, 5.4], [17, 13 + y, 4.6, 4]], 'steel', tone - 2, tone + 1).clip((_, v) => v < 16 + y));
const drop = (g: Pic, x: number, y: number, s: number, ramp: Ramp = 'woad', tone = 4): Pic => g.over((g) => g.p([[x, y - 7 * s], [x + 4 * s, y], [x + 3 * s, y + 4 * s], [x, y + 5.4 * s], [x - 3 * s, y + 4 * s], [x - 4 * s, y]], ramp, tone));
const star = (g: Pic, x: number, y: number, r: number, ramp: Ramp, tone: number): Pic => g.over((g) => g.p(Array.from({ length: 10 }, (_, i) => [x + Math.sin((i * Math.PI) / 5) * (i % 2 ? r * 0.45 : r), y - Math.cos((i * Math.PI) / 5) * (i % 2 ? r * 0.45 : r)] as Point), ramp, tone));
const UI: Record<string, Draw> = {
  bag: (g) => void (g.over((g) => g.o(12, 7, 4, 4, 2, 'wood', 4, 180, 360)), g.over((g) => g.p([[5, 8], [19, 8], [21, 21], [3, 21]], 'wood', 3)), g.over((g) => g.p([[5, 8], [19, 8], [18, 14], [6, 14]], 'wood', 4)), g.over((g) => g.b(10, 12, 4, 4, 'lamp', 4))),
  map: (g) => void (g.over((g) => g.p([[2, 5], [8, 3], [8, 19], [2, 21]], 'bone', 4)).over((g) => g.p([[8, 3], [15, 6], [15, 22], [8, 19]], 'bone', 3)).over((g) => g.p([[15, 6], [22, 3], [22, 19], [15, 22]], 'bone', 4)), g.c([[4, 15], [8, 11], [12, 14], [19, 8]], 1, 'pine', 3).d('rust', 3, [18, 7], [19, 8], [18, 9], [19, 6], [20, 7])),
  craft: (g) => void (tool('iron-hammer', 9, 16, 40, 0.68)(g), tool('iron-wrench', 15, 16, -40, 0.66)(g)),
  build: (g) => void (g.over((g) => g.p([[2, 12], [12, 3], [22, 12]], 'rust', 3)), g.over((g) => g.b(5, 12, 14, 9, 'bone', 4)), g.b(10, 15, 4, 6, 'wood', 2)),
  person: (g) => void (g.over((g) => g.p([[3, 22], [5, 15], [19, 15], [21, 22]], 'lamp', 3)), g.over((g) => g.e(12, 9, 5.4, 6, 'skin', 2, 5)), g.over((g) => g.m([[12, 6, 6, 4]], 'verdi', 2, 4).clip((_, y) => y < 7))),
  radio: (g) => void (g.over((g) => g.l(8, 9, 8, 1, 1.6, 'steel', 4)).over((g) => g.b(5, 8, 10, 14, 'coal', 4)), g.b(7, 10, 6, 4, 'lamp', 4).f(7, 16, 6, 1, 'coal', 1).f(7, 18, 6, 1, 'coal', 1), arcs(g, 11, 8, 4, 7, 10)),
  journal: (g) => void (g.over((g) => g.b(5, 3, 15, 19, 'rust', 3)).f(5, 3, 3, 19, 'rust', 1).b(10, 7, 7, 5, 'bone', 4, 0).f(11, 9, 5, 1, 'bone', 1), g.over((g) => g.p([[15, 3], [18, 3], [18, 12], [16.5, 10], [15, 12]], 'lamp', 4))),
  settings: (g) => void (g.over((g) => { for (let i = 0; i < 8; i++) g.at(12, 12, i * 45, 1, (g) => g.b(6, -2, 4, 4, 'steel', 4)); g.e(12, 12, 7.4, 7.4, 'steel', 2, 4); }), g.over((g) => g.e(12, 12, 3, 3, 'coal', 1, 1))),
  clan: (g) => void (g.over((g) => g.l(6, 22, 6, 2, 2, 'wood', 4)), g.over((g) => g.p([[7, 3], [20, 4], [17, 8.5], [20, 13], [7, 13]], 'verdi', 3)), star(g, 12, 8.4, 3, 'lamp', 5)),
  heart: (g) => void g.over((g) => g.m([[8, 9, 5, 5], [16, 9, 5, 5], [12, 13, 6, 6]], 'flesh', 1, 4).clip((x, y) => y < 22 - Math.abs(x - 12) && y > 3)).d('flesh', 5, [6, 7], [7, 6]),
  food: (g) => void (g.over((g) => g.p([[3, 13], [4, 8], [10, 5], [18, 6], [21, 11], [20, 18], [5, 19]], 'wood', 4)), g.l(8, 8, 10, 12, 1, 'wood', 2).l(13, 7, 15, 11, 1, 'wood', 2), g.p([[4, 14], [20, 13], [20, 17], [5, 18]], 'straw', 4, 0)),
  water: (g) => void (drop(g, 12, 13, 1.6), g.l(9, 12, 9, 16, 1.4, 'woad', 5)),
  warmth: (g) => void (g.p([[12, 2], [18, 10], [19, 16], [15, 22], [8, 22], [5, 16], [7, 10], [10, 12]], 'lamp', 3, 0), g.p([[12, 10], [15, 16], [13, 21], [10, 21], [8, 17]], 'lamp', 5, 0)),
  cold: (g) => { for (let i = 0; i < 6; i++) g.at(12, 12, i * 60, 1, (g) => g.l(0, 0, 0, -9, 1.6, 'woad', 5).l(0, -6, 3, -9, 1, 'woad', 4).l(0, -6, -3, -9, 1, 'woad', 4)); },
  sleep: (g) => { for (const [x, y, s] of [[3, 12, 8], [12, 7, 6], [17, 2, 4]] as const) g.f(x, y, s, 2, 'bone', 5).l(x + s - 1, y + 1, x, y + s, 1.6, 'bone', 4).f(x, y + s, s, 2, 'bone', 5); },
  stamina: (g) => void g.over((g) => g.p([[14, 1], [5, 13], [11, 13], [8, 23], [19, 10], [13, 10], [17, 1]], 'lamp', 4)),
  armour: (g) => void (g.over((g) => g.p([[4, 4], [12, 2], [20, 4], [19, 14], [12, 22], [5, 14]], 'steel', 3)), g.p([[12, 3], [19, 5], [18, 14], [12, 21]], 'steel', 2, 0)),
  weight: (g) => void (g.over((g) => g.o(12, 6, 3.4, 3.4, 2, 'coal', 4)), g.over((g) => g.p([[6, 9], [18, 9], [22, 22], [2, 22]], 'coal', 4)), g.f(8, 15, 8, 2, 'bone', 4)),
  sun: (g) => { for (let i = 0; i < 8; i++) g.at(12, 12, i * 45, 1, (g) => g.l(0, -7.4, 0, -11, 1.8, 'lamp', 4)); g.over((g) => g.e(12, 12, 5.4, 5.4, 'lamp', 3, 5)); },
  moon: (g) => void g.over((g) => g.e(12, 12, 9, 9, 'bone', 3, 5).clip((x, y) => Math.hypot(x - 16, y - 9) > 7)),
  cloud: (g) => void cloud(g, 1),
  rain: (g) => void (cloud(g, -3, 3), g.l(7, 15, 5, 21, 1.4, 'woad', 5).l(12, 15, 10, 21, 1.4, 'woad', 5).l(17, 15, 15, 21, 1.4, 'woad', 5)),
  storm: (g) => void (cloud(g, -3, 2), g.over((g) => g.p([[12, 12], [8, 18], [11, 18], [9, 23], [16, 16], [13, 16], [15, 12]], 'lamp', 5))),
  snow: (g) => void (cloud(g, -3, 4), g.d('bone', 5, ...[[6, 17], [12, 16], [17, 18], [9, 21], [15, 22]].flatMap(([x, y]) => [[x!, y!], [x! - 1, y!], [x! + 1, y!], [x!, y! - 1], [x!, y! + 1]] as const))),
  fog: (g) => { for (const [x, y, w] of [[5, 5, 14], [2, 9, 17], [6, 13, 16], [3, 17, 14]] as const) g.b(x, y, w, 2, 'stone', 5, 0); },
  wind: (g) => void g.c([[2, 9], [14, 9], [18, 7], [17, 3], [13, 4]], 2, 'bone', 5).c([[4, 14], [18, 14], [21, 17], [18, 20], [15, 18]], 2, 'bone', 4),
  battery: (g) => void (g.over((g) => g.b(3, 7, 16, 11, 'coal', 4)).over((g) => g.b(19, 10, 3, 5, 'steel', 5)), g.b(5, 9, 4, 7, 'leaf', 4).b(10, 9, 4, 7, 'leaf', 4)),
  signal: (g) => void (g.over((g) => g.l(7, 22, 7, 10, 2, 'steel', 4)).over((g) => g.e(7, 10, 2.4, 2.4, 'steel', 3, 5)), arcs(g, 8, 9, 5, 9, 13)),
  message: (g) => void (g.over((g) => g.b(2, 5, 20, 14, 'bone', 4)), g.c([[3, 6], [12, 13], [21, 6]], 1, 'bone', 1).over((g) => g.e(20, 5, 3, 3, 'coal', 2, 3)).d('radio', 0, [19, 4], [20, 4], [19, 5], [20, 5])),
  lock: (g) => void (g.over((g) => g.o(12, 9, 5, 6, 2.4, 'steel', 4, 180, 360)), g.over((g) => g.b(5, 10, 14, 11, 'lamp', 3)), g.e(12, 14, 1.6, 1.6, 'coal', 0, 0).f(11.5, 15, 1, 3, 'coal', 0)),
  fight: (g) => void (tool('machete', 8, 17, 38, 0.78)(g), tool('boar-spear', 15, 15, -38, 0.66)(g)),
  hand: (g) => void g.over((g) => g.p([[6, 22], [3, 13], [5, 12], [8, 15], [8, 4], [10.5, 4], [11, 11], [12, 2], [14.5, 2], [14.5, 11], [16, 4], [18.4, 5], [18, 12], [20, 8], [22, 9], [19, 22]], 'skin', 4)),
  search: (g) => void (g.over((g) => g.l(14, 14, 21, 21, 3.4, 'wood', 4)), g.over((g) => g.o(9.5, 9.5, 6.6, 6.6, 2.4, 'steel', 4)).e(9.5, 9.5, 5, 5, 'woad', 3, 5)),
  trade: (g) => void (g.over((g) => g.p([[2, 8], [14, 8], [14, 4], [22, 10], [14, 14], [14, 11], [2, 11]], 'lamp', 4)).over((g) => g.p([[22, 17], [10, 17], [10, 14], [3, 19], [10, 23], [10, 20], [22, 20]], 'verdi', 4))),
  warning: (g) => void (g.over((g) => g.p([[12, 2], [23, 21], [1, 21]], 'lamp', 4)), g.f(11, 8, 2, 7, 'coal', 0).f(11, 17, 2, 2, 'coal', 0)),
  compass: (g) => void (g.over((g) => g.e(12, 12, 10, 10, 'bone', 3, 5)), g.p([[12, 4], [14.6, 12], [9.4, 12]], 'rust', 3, 0).p([[12, 20], [14.6, 12], [9.4, 12]], 'steel', 2, 0)),
  time: (g) => void (g.over((g) => g.e(12, 12, 10, 10, 'bone', 4, 5)), g.o(12, 12, 9, 9, 1.4, 'wood', 3).l(12, 12, 12, 6, 1.4, 'coal', 0).l(12, 12, 16, 14, 1.4, 'coal', 0)),
  skull: (g) => void (g.over((g) => g.m([[12, 9, 8, 7.4], [12, 15, 5, 5]], 'bone', 2, 5)), g.e(9, 10, 2, 2.4, 'coal', 0, 0).e(15, 10, 2, 2.4, 'coal', 0, 0).f(9, 17, 1, 3, 'coal', 1).f(12, 17, 1, 3, 'coal', 1).f(15, 17, 1, 3, 'coal', 1)),
};
/** What one learns: a token of dark wood, and the gesture on it. */
const token = (paint: Draw): Draw => (g) => void (g.over((g) => g.e(12, 12, 11, 11, 'coal', 2, 3).o(12, 12, 10.4, 10.4, 1.4, 'straw', 3)), paint(g));
const SKILLS: Record<string, Draw> = {
  foraging: (g) => void (g.over((g) => g.p([[6, 12], [18, 12], [16, 19], [8, 19]], 'straw', 4)), g.l(7, 15, 17, 15, 1, 'straw', 2), g.over((g) => g.e(9, 10, 2.6, 2.6, 'rust', 3, 5)).over((g) => g.e(15, 10, 2.6, 2.6, 'plum', 3, 5)).over((g) => g.p([[12, 10], [10, 4], [14, 5]], 'leaf', 4))),
  woodcutting: tool('iron-axe', 9, 16, 40, 0.56),
  mining: tool('iron-pickaxe', 10, 17, 30, 0.58),
  farming: (g) => void (g.l(12, 20, 12, 10, 1.6, 'leaf', 3).over((g) => g.p([[12, 13], [6, 12], [5, 7], [10, 8]], 'leaf', 4)).over((g) => g.p([[12, 11], [18, 10], [19, 5], [14, 6]], 'leaf', 3)), g.p([[5, 20], [8, 17], [16, 17], [19, 20]], 'wood', 3, 0)),
  cooking: (g) => void (g.over((g) => g.b(6, 11, 12, 8, 'steel', 3)).over((g) => g.b(4, 9, 16, 3, 'steel', 4)), g.c([[9, 7], [8, 5], [10, 3]], 1, 'bone', 5).c([[14, 7], [13, 5], [15, 3]], 1, 'bone', 5)),
  crafting: (g) => void (tool('iron-hammer', 9, 16, 40, 0.5)(g), tool('iron-wrench', 15, 16, -40, 0.5)(g)),
  building: (g) => void (g.over((g) => g.b(5, 14, 7, 4, 'rust', 3)).over((g) => g.b(12, 14, 7, 4, 'rust', 4)).over((g) => g.b(8.5, 10, 7, 4, 'rust', 3)), g.over((g) => g.p([[12, 4], [17, 9], [7, 9]], 'wood', 4))),
  electronics: (g) => void (g.over((g) => g.b(8, 8, 8, 8, 'pine', 4)), [9, 11.5, 14].forEach((v) => g.f(v, 5, 1, 3, 'lamp', 4).f(v, 16, 1, 3, 'lamp', 4).f(5, v, 3, 1, 'lamp', 4).f(16, v, 3, 1, 'lamp', 4)), g.d('bone', 5, [10, 10])),
  radio: (g) => void (g.over((g) => g.l(8, 19, 8, 11, 2, 'steel', 4)).over((g) => g.e(8, 10, 2, 2, 'steel', 4, 5)), arcs(g, 9, 11, 4, 7)),
  melee: tool('machete', 9, 17, 35, 0.56),
  ranged: (g) => void (g.o(12, 12, 6, 6, 1.6, 'bone', 4).o(12, 12, 2.6, 2.6, 1.2, 'rust', 4), g.over((g) => g.l(19, 5, 12, 12, 1.6, 'wood', 5)).over((g) => g.p([[17, 7], [17, 3], [21, 3], [21, 7]], 'verdi', 4))),
  husbandry: (g) => void (g.over((g) => g.o(12, 12, 5, 6, 2.6, 'steel', 4, 130, 410)), g.d('coal', 0, [7, 11], [8, 8], [12, 6], [15, 8], [16, 11])),
};
/** The five ages of a camp, struck on a plate. */
const plate = (ramp: Ramp, tone: number, paint: Draw): Draw => (g) => void (g.over((g) => g.p([[12, 1], [22, 6], [22, 17], [12, 23], [2, 17], [2, 6]], ramp, tone)), paint(g));
const TIERS: Record<string, Draw> = {
  makeshift: plate('wood', 2, (g) => void g.over((g) => g.p([[8, 18], [7, 11], [12, 4], [17, 11], [15, 18]], 'bone', 4)).p([[12, 6], [15, 11], [12, 15]], 'bone', 3, 0)),
  hearth: plate('rust', 2, (g) => void g.p([[12, 4], [17, 11], [16, 18], [8, 18], [7, 11], [10, 12]], 'lamp', 3, 0).p([[12, 10], [14, 15], [12, 18], [10, 15]], 'lamp', 5, 0)),
  workshop: plate('steel', 2, (g) => { g.over((g) => { for (let i = 0; i < 8; i++) g.at(12, 12, i * 45, 0.7, (g) => g.b(6, -2, 4, 4, 'steel', 5)); g.e(12, 12, 5.2, 5.2, 'steel', 4, 5); }); g.e(12, 12, 2, 2, 'coal', 1, 1); }),
  network: plate('pine', 2, (g) => void (g.l(12, 19, 12, 10, 2, 'bone', 5).l(12, 19, 8, 20, 1, 'bone', 4).l(12, 19, 16, 20, 1, 'bone', 4), arcs(g, 12, 11, 4, 7))),
  watch: plate('woad', 1, (g) => void (g.over((g) => g.p([[10, 19], [10.6, 9], [13.4, 9], [14, 19]], 'bone', 4)), g.over((g) => g.b(10, 5, 4, 4, 'lamp', 5)), g.p([[15, 6], [20, 4], [20, 10], [15, 8]], 'lamp', 4, 0).p([[9, 6], [4, 4], [4, 10], [9, 8]], 'lamp', 4, 0))),
};
export const ICONS: Record<string, Draw> = {
  ...Object.fromEntries(Object.entries(UI).map(([k, v]) => [`ui.${k}`, v])),
  ...Object.fromEntries(Object.entries(SKILLS).map(([k, v]) => [`skills.${k}`, token(v)])),
  ...Object.fromEntries(Object.entries(TIERS).map(([k, v]) => [`tiers.${k}`, v])),
};
