import { type Ramp } from '@bml/shared/rules/f-art/index';
import { FOOT, FRAME, HOLD, type Joints, POSES, type PoseName, WAYS, joints } from '../../apps/client/src/features/f-art/figure.ts';
import { Pic, type Point } from './draw.ts';
import { TOOLS } from './gear.ts';

/**
 * A person, part by part: the client puts them one on the other (`features/f-art/compose.ts`). Each part is drawn for every way
 * and every pose it changes in. In the code below `way` is never `left`: that one is `right` turned round, with its own light.
 */
type Side = 'down' | 'up' | 'right';
type Part = (g: Pic, way: Side, j: Joints, slight: boolean, pose: PoseName) => void;
const figure = (way: (typeof WAYS)[number], paint: (g: Pic, way: Side) => void): Pic => {
  const g = new Pic(FRAME.w, FRAME.h);
  g.at(FOOT.x, FOOT.y, 0, [way === 'left' ? -1 : 1, 1], (g) => paint(g, way === 'left' ? 'right' : way));
  return g.clean();
};
/** What only goes up and down with the steps: once for each way. */
const still = (key: string, paint: (g: Pic, way: Side) => void, only: readonly string[] = WAYS): Record<string, Pic> => Object.fromEntries(WAYS.filter((w) => only.includes(w)).map((way) => [`${key}.${way}`, figure(way, paint)]));
const posed = (key: string, part: Part, builds: readonly boolean[]): Record<string, Pic> =>
  Object.fromEntries(builds.flatMap((slight) => WAYS.flatMap((way) => POSES.filter((p) => p !== 'sit' || way === 'left' || way === 'right').map((pose) => [`${key}.${builds.length > 1 ? (slight ? 1 : 0) + '.' : ''}${way}.${pose}`, figure(way, (g, side) => part(g, side, joints(way, pose, slight), slight, pose))]))));
const BOTH = [false, true] as const;
const ANY = [false] as const;

// ---- Head -----------------------------------------------------------------------------------------------------------------------------------
/** The head is 0,0 in what follows. */
const HEAD = -33;
const onHead = (paint: (g: Pic, way: Side) => void) => (g: Pic, way: Side): void => void g.at(0, HEAD, 0, 1, (g) => paint(g, way));
const face = onHead((g, way) => {
  g.over((g) => g.b(-2.4, 4, 5, 5, 'skin', 2));
  if (way === 'right') {
    g.over((g) => g.m([[0.4, -0.6, 6.4, 6.4], [1.6, 2.4, 5, 4], [6.2, 0.9, 1.9, 1.5]], 'skin', 2, 5));
    return void g.f(-2, -0.5, 2, 3, 'skin', 2).f(3, -1, 2, 3, 'coal', 0).d('bone', 5, [3, -1]).f(3, 4, 3, 1, 'skin', 2);
  }
  g.over((g) => g.m([[0, -0.6, 7, 6.4], [0, 2.2, 5.8, 4.6], [-6.6, 0.8, 1.6, 2], [6.6, 0.8, 1.6, 2]], 'skin', 2, 5));
  if (way === 'down') g.f(-4, -1, 2, 3, 'coal', 0).f(2, -1, 2, 3, 'coal', 0).d('bone', 5, [-4, -1], [2, -1]).f(-1, 4, 3, 1, 'skin', 2);
});
const mane = (g: Pic, parts: readonly (readonly [number, number, number, number])[], keep: (x: number, y: number) => boolean, ramp: Ramp = 'hair'): Pic => g.over((g) => g.m(parts, ramp, 1, 4).clip(keep));
/** Under the fringe, the face; beside it, the ears. */
const fringe = (way: Side, low = -2.4, side = 2): ((x: number, y: number) => boolean) => (x, y) => (way === 'up' ? y < 5 : way === 'right' ? y < (x > 2.2 ? low - 0.6 : x < -2 ? 5 : side - 1.5) : y < (Math.abs(x) > 5.4 ? side : low - (x > 0 && x < 3 ? 1 : 0)));
const short = (g: Pic, way: Side): Pic => mane(g, way === 'right' ? [[-0.4, -1.8, 7.4, 7], [3, -5.5, 4, 2.6]] : [[0, -1.8, 7.8, 7], [2, -6.4, 4.4, 2.4]], fringe(way));
type Hair = { full: (g: Pic, way: Side) => void; /** What is still seen with something on the head */ under?: (g: Pic, way: Side) => void };
const fall = (g: Pic, way: Side): void => void (way === 'up' ? mane(g, [[0, 1, 8, 8], [0, 7, 7, 6]], (_, y) => y > 1) : way === 'right' ? mane(g, [[-4, 2, 4.6, 7], [-4.6, 7, 3.6, 5]], (x, y) => y > 0 && x < -1) : mane(g, [[-6.4, 3, 2.8, 7], [6.4, 3, 2.8, 7]], (x, y) => y > 0 && Math.abs(x) > 4.6));
const plait = (g: Pic, way: Side): void => {
  const at: readonly [number, number][] = way === 'up' ? [[0, 4], [0, 8], [0, 12]] : way === 'right' ? [[-6.4, 4], [-7, 8], [-6.6, 12]] : [[6.6, 5], [7, 9], [6.4, 13]];
  for (const [x, y] of at) g.over((g) => g.e(x, y, 2.3, 2.6, 'hair', 2, 4));
  g.f(at[2]![0] - 1.5, at[2]![1] + 1.6, 3, 1, 'rust', 4);
};
/** From the jaw to under the mouth, without an outline on the skin: the cheeks and a clear row under the eyes stay bare. */
const beard = (g: Pic, way: Side): void => {
  if (way === 'up') return;
  const grown = (parts: Parameters<typeof mane>[1], keep: (x: number, y: number) => boolean): Pic => g.over((g) => g.m(parts, 'hair', 1, 4).clip(keep), false);
  if (way === 'right') grown([[2.6, 4.4, 4.8, 4.2]], (x, y) => x > -2.2 && y > (x > 2 ? 3.4 : 1.8)).f(3.4, 4.4, 3, 1, 'hair', 0);
  else grown([[0, 4.2, 6.4, 4.4]], (x, y) => y > (Math.abs(x) > 4.6 ? 2 : Math.abs(x) > 3.2 ? 3 : 3.6)).f(-1.5, 4.6, 3, 1, 'hair', 0);
};
const HAIR: Record<string, Hair> = {
  cap: {
    full: (g, way) => {
      mane(g, [[way === 'right' ? -1 : 0, -0.8, 7.2, 6.6]], (x, y) => (way === 'up' ? y > -1 && y < 4 : way === 'right' ? x < -1 && y > -2 && y < 3.6 : Math.abs(x) > 5.2 && y > -3 && y < 1.4));
      g.over((g) => g.m([[way === 'right' ? -0.4 : 0, -3.6, 7.6, 6]], 'verdi', 1, 4).clip((_, y) => y < -3)).over((g) => g.b(way === 'right' ? -7.6 : -7.8, -5, way === 'right' ? 14.6 : 15.6, 3.4, 'verdi', 3));
      for (let x = -6; x < 7; x += 3) g.f(x, -4, 1, 2, 'verdi', 1);
    },
  },
  short: { full: (g, way) => void short(g, way) },
  curly: { full: (g, way) => void mane(g, [[-6, -3, 3.4, 3.4], [6, -3, 3.4, 3.4], [-4, -7, 3.6, 3.2], [0, -8.4, 3.8, 3.2], [4, -7, 3.6, 3.2], [0, -4, 6, 4.4], ...(way === 'down' ? [[-7, 1, 2.4, 2.6], [7, 1, 2.4, 2.6]] as const : way === 'up' ? [[-5, 2, 3.6, 3.4], [0, 3, 4, 3.4], [5, 2, 3.6, 3.4]] as const : [[-5.4, 1, 3.4, 3.8], [-3, 3, 3, 3]] as const)], way === 'up' ? () => true : way === 'right' ? (x, y) => x < 1.4 || y < -3 : (x, y) => Math.abs(x) > 5 || y < -3) },
  bun: { full: (g, way) => void (way !== 'up' && g.over((g) => g.e(way === 'right' ? -5.6 : 0, way === 'right' ? -7.4 : -9.6, 3.4, 3, 'hair', 2, 4)), short(g, way), way === 'up' && g.over((g) => g.e(0, -4.4, 3.8, 3.4, 'hair', 2, 4)).f(-3, -1, 6, 1, 'rust', 4)) },
  long: { full: (g, way) => (fall(g, way), void short(g, way)), under: fall },
  braid: { full: (g, way) => (way === 'down' ? (short(g, way), plait(g, way)) : (plait(g, way), void short(g, way))), under: plait },
  crop: { full: (g, way) => void mane(g, [[way === 'right' ? -0.2 : 0, -1.2, way === 'right' ? 6.8 : 7.2, 6.6]], (x, y) => (way === 'up' ? y < 2.6 : way === 'right' ? y < (x > 1 ? -4 : 0.6) : y < (Math.abs(x) > 5.6 ? -0.6 : -3.8))) },
  bald: { full: (g, way) => void g.d('skin', 5, [-3, -5], [-2, -5], [-3, -4]).f(way === 'up' ? -3 : 9, 3, way === 'up' ? 6 : 0, 1, 'skin', 2) },
  beard: { full: (g, way) => (short(g, way), beard(g, way)), under: beard },
};

// ---- Clothes and armour ------------------------------------------------------------------------------------------------------------------------
/** The belt is at -14, the shoulders at -27. */
type Coat = { ramp: Ramp; tone?: number; /** Lower than the belt by */ long?: number; /** Without: the arms of the shirt are seen */ sleeves?: false | [Ramp, number]; collar?: [Ramp, number]; /** On the front (`down`), the back or the side. 0,0 is the middle of the chest. */ on?: (g: Pic, way: Side, wide: number) => void; /** Over the arms too */ last?: (g: Pic, way: Side, wide: number) => void; puff?: number };
const arm = (g: Pic, from: Point, to: Point, ramp: Ramp, tone: number, w = 3.8): Pic => g.over((g) => g.c([from, [(from[0] + to[0]) / 2 + (to[0] - from[0]) * 0.1, (from[1] + to[1]) / 2 + 0.6], [to[0] - (to[0] - from[0]) * 0.12, to[1] - (to[1] - from[1]) * 0.12]], w, ramp, tone));
const coat = ({ ramp, tone = 3, long = 1, sleeves = [ramp, tone], collar, on, last, puff = 0 }: Coat): Part => (g, way, j) => {
  const w = j.wide + puff;
  const [top, low] = [-27 + j.bob, -14 + long + j.bob * 0.5];
  if (sleeves && way === 'right') arm(g, j.shoulder[1], j.hand[1], sleeves[0], sleeves[1] - 1);
  g.over((g) => g.p([[-w + 1.4, top], [w - 1.4, top], [w + 0.4, top + 3.4], [w - 0.4, low - 5], [w + (long > 2 ? 1 : 0), low], [-w - (long > 2 ? 1 : 0), low], [-w + 0.4, low - 5], [-w - 0.4, top + 3.4]], ramp, tone).p([[w - 2, top + 2], [w, top + 4], [w - 0.6, low - 1], [w - 2.6, low - 1]], ramp, tone - 1, 0));
  g.at(0, -20 + j.bob, 0, 1, (g) => on?.(g, way, w));
  if (collar) g.over((g) => (way === 'down' ? g.p([[-4, top - 1], [4, top - 1], [2.6, top + 2.4], [0, top + 3.6], [-2.6, top + 2.4]], ...collar) : g.b(-3.6, top - 1, 7.2, 2.6, ...collar)));
  if (sleeves) {
    if (way !== 'right') arm(g, j.shoulder[1], j.hand[1], ...sleeves);
    arm(g, j.shoulder[0], j.hand[0], ...sleeves);
  }
  g.at(0, -20 + j.bob, 0, 1, (g) => last?.(g, way, w));
};
const TOPS: Record<string, Part> = {
  jacket: coat({ ramp: 'lamp', long: 2, collar: ['lamp', 4], on: (g, way, w) => { if (way === 'down') g.f(-0.5, -4, 1, 12, 'lamp', 1).f(-5, 2, 3, 1, 'lamp', 1).f(2, 2, 3, 1, 'lamp', 1).d('steel', 5, [1, -1], [1, 3]); if (way === 'up') g.f(-w + 2, -2, w * 2 - 4, 1, 'lamp', 2).f(-0.5, 2, 1, 6, 'lamp', 2); } }),
  jumper: coat({ ramp: 'lamp', collar: ['lamp', 4], on: (g, _, w) => void g.f(-w + 1, 4, w * 2 - 2, 2, 'lamp', 2).f(-w + 1, -2, w * 2 - 2, 1, 'lamp', 4).f(-w + 1, 0, w * 2 - 2, 1, 'lamp', 2) }),
  check: coat({ ramp: 'lamp', long: 2, collar: ['lamp', 4], on: (g, way, w) => { for (const x of [-4, 0, 4]) if (Math.abs(x) < w - 1) g.f(x - 0.5, -5, 1, 12, 'lamp', 1); for (const y of [-3, 1, 5]) g.f(-w + 1, y, w * 2 - 2, 1, 'lamp', 1); if (way === 'down') g.d('bone', 5, [1, -1], [1, 3]); } }),
  waistcoat: coat({ ramp: 'lamp', sleeves: ['bone', 4], collar: ['bone', 5], on: (g, way) => { if (way === 'down') g.p([[-2, -7], [2, -7], [0, -1]], 'bone', 4, 0).f(-0.5, -1, 1, 8, 'lamp', 1).d('straw', 5, [-2, 1], [-2, 4]).f(2, 2, 3, 1, 'lamp', 1); if (way === 'up') g.f(-3, 3, 6, 1, 'lamp', 1); } }),
};
const studs = (g: Pic, ramp: Ramp, tone: number, ...at: Point[]): Pic => g.d(ramp, tone, ...at);
const COATS: Record<string, { part: Part; bare?: true }> = {
  reed: { bare: true, part: coat({ ramp: 'straw', tone: 4, long: 0, sleeves: false, puff: 2.4, last: (g, way, w) => { g.over((g) => g.p([[-w + 3, -8], [w - 3, -8], [w + 1, 2], [w + 1, 6], [-w - 1, 6], [-w - 1, 2]], 'straw', 4)); for (let x = -w; x < w + 0.5; x += 2) g.f(x, -1, 1, 7, 'straw', 2).f(x + 1, -6, 1, 3, 'straw', 2); g.over((g) => g.b(-3.6, -9, 7.2, 2.4, 'wood', 4)); if (way === 'down') g.l(0, -6, 0, -3, 1, 'wood', 5); } }) },
  hide: { part: coat({ ramp: 'wood', long: 3, collar: ['straw', 4], on: (g, way, w) => { if (way === 'down') g.f(-0.5, -4, 1, 11, 'wood', 0).f(-1.5, -2, 3, 1, 'bone', 4).f(-1.5, 2, 3, 1, 'bone', 4); for (let x = -w; x < w; x += 2) g.f(x, 7, 2, 2 + (x % 4 === 0 ? 1 : 0), 'straw', 4); } }) },
  linen: { part: coat({ ramp: 'bone', tone: 4, long: 3, on: (g, way, w) => { if (way === 'down') g.f(-0.5, -6, 1, 6, 'bone', 1); g.f(-w + 1, 4, w * 2 - 2, 1, 'straw', 2); } }) },
  wool: { part: coat({ ramp: 'verdi', long: 5, collar: ['verdi', 4], on: (g, way, w) => { if (way === 'down') { g.f(-0.5, -4, 1, 15, 'verdi', 1); studs(g, 'wood', 5, [-3, -2], [-3, 2], [-3, 6], [2, -2], [2, 2], [2, 6]); } else g.f(-w + 2, 4, w * 2 - 4, 1, 'verdi', 1); } }) },
  leather: { bare: true, part: coat({ ramp: 'rust', long: 2, sleeves: false, on: (g, way, w) => { if (way === 'down') { g.f(-0.5, -6, 1, 14, 'rust', 1); studs(g, 'steel', 5, [-2, -3], [1, -3], [-2, 1], [1, 1], [-2, 5], [1, 5]); } else g.f(-w + 1, 0, w * 2 - 2, 1, 'rust', 1); } }) },
  scrap: { bare: true, part: coat({ ramp: 'steel', long: 1, sleeves: false, puff: 0.6, on: (g, way, w) => { if (way !== 'up') g.p([[-5, -2], [4, -4], [5, 0], [-4, 2]], 'bone', 4, 0).d('rust', 3, [-2, -1], [0, -1], [2, -2]); else g.p([[-4, 0], [3, 1], [2, 5], [-4, 4]], 'rust', 3, 0); studs(g, 'rust', 4, [-w + 2, -5], [w - 3, -5], [-w + 2, 5], [w - 3, 5]); }, last: (g, way, w) => { for (const s of way === 'right' ? [0] : [-1, 1]) g.over((g) => g.e(s * (w + 0.6) - (s ? 0 : 0.5), -5, 3.6, 3.2, 'steel', 2, 5)); } }) },
  lineman: { bare: true, part: coat({ ramp: 'lamp', long: 1, sleeves: false, on: (g, way, w) => { if (way === 'right') g.f(-1, -7, 2, 12, 'coal', 3); else g.l(-4, -7, -1.4, 5, 2, 'coal', 3).l(4, -7, 1.4, 5, 2, 'coal', 3); g.over((g) => g.b(-w, 3, w * 2, 3, 'coal', 3)); g.f(-1, 3.5, 2, 2, 'steel', 5); for (const s of [-1, 1]) g.o(s * (w - 1.6), 7.4, 1.5, 2, 1, 'steel', 5); } }) },
  oilskin: { part: coat({ ramp: 'lamp', tone: 4, long: 6, puff: 0.6, collar: ['lamp', 3], on: (g, way) => { if (way === 'down') { g.f(-0.5, -4, 1, 16, 'lamp', 2); for (const y of [-2, 1, 4, 7]) g.f(-1.5, y, 3, 1, 'steel', 5); } if (way === 'up') g.f(-0.5, 2, 1, 10, 'lamp', 2); } }) },
  patrol: { bare: true, part: coat({ ramp: 'leaf', long: 1, sleeves: false, puff: 0.6, on: (g, way, w) => { g.b(-w + 1.4, -4, w * 2 - 2.8, 3, 'leaf', 4); if (way !== 'up') for (const x of way === 'right' ? [-3, 1] : [-6, -1.6, 2.8]) g.over((g) => g.b(x, 1, 3.4, 5, 'leaf', 2)).f(x, 1, 3.4, 1, 'coal', 3); else g.b(-4, 1, 8, 5, 'leaf', 2); } }) },
  polar: { part: coat({ ramp: 'woad', long: 4, puff: 1.2, collar: ['bone', 4], on: (g, way, w) => { for (const y of [-2, 2]) g.f(-w + 1, y, w * 2 - 2, 1, 'woad', 1).f(-w + 1, y + 1, w * 2 - 4, 1, 'woad', 4); if (way === 'down') g.f(-0.6, -4, 1.4, 12, 'lamp', 4); g.over((g) => g.b(-w - 1, 7, w * 2 + 2, 2.6, 'bone', 4)); } }) },
  composite: { part: coat({ ramp: 'stone', tone: 3, long: 1, sleeves: ['coal', 3], puff: 0.4, on: (g, way, w) => { if (way === 'right') g.p([[-3, -6], [4, -6], [3, 0], [-2, 1]], 'stone', 4); else g.p([[-w + 1.4, -6], [-0.5, -6], [-0.5, 1], [-w + 1, 0]], 'stone', 4).p([[0.5, -6], [w - 1.4, -6], [w - 1, 0], [0.5, 1]], 'stone', 4); if (way === 'down') g.p([[-1.6, -4], [1.6, -4], [0, 0]], 'straw', 4, 0); g.f(-3, 3, 6, 1, 'stone', 1).f(-3, 5, 6, 1, 'stone', 1); }, last: (g, way, w) => { for (const s of way === 'right' ? [0] : [-1, 1]) g.over((g) => g.p([[s * w - 3, -7], [s * w + 3, -7], [s * w + 3.4, -2], [s * w, -0.6], [s * w - 3.4, -2]], 'stone', 4)); } }) },
  watcher: { part: coat({ ramp: 'coal', long: 7, collar: ['coal', 4], on: (g, way, w) => { if (way === 'down') g.p([[-0.5, -3], [3, 12], [-4, 12]], 'rust', 4, 0).l(0, -3, 0, 12, 1, 'rust', 2); g.f(-w + 0.6, 4, w * 2 - 1.2, 2, 'rust', 3); if (way !== 'up') g.b(-1.5, 3.4, 3, 3, 'lamp', 4); } }) },
};
type Legs = { ramp: Ramp; tone?: number; wide?: number; /** A skirt to this height over the ground */ skirt?: number; belt?: [Ramp, number]; /** Once for each leg, 0,0 is the knee */ on?: (g: Pic, near: boolean, way: Side) => void; over?: (g: Pic, way: Side) => void };
const legs = ({ ramp, tone = 3, wide = 0, skirt, belt, on, over }: Legs): Part => (g, way, j, _, pose) => {
  const low = j.foot.map(([x, y]) => [x, y - 2.5] as Point);
  const leg = (i: 0 | 1): void => {
    const [fx, fy] = low[i]!;
    const hip: Point = [way === 'right' ? (i ? 0.8 : -0.8) : Math.sign(fx) * 3, -14];
    const knee: Point = j.knee?.[i] ?? [(hip[0] + fx) / 2 + (way === 'right' ? 0.8 : 0), (hip[1] + fy) / 2];
    const t = way === 'right' && i ? tone - 1 : tone;
    g.over((g) => g.c([hip, knee, [fx, fy]], 4.6 + wide, ramp, t));
    g.at(...knee, 0, 1, (g) => on?.(g, i === 0, way));
  };
  leg(1);
  leg(0);
  g.over((g) => g.b(way === 'right' ? -4 : -6, -16.5, way === 'right' ? 8 : 12, 4, ramp, tone));
  if (skirt !== undefined) {
    const [a, b] = [Math.min(low[0]![0], low[1]![0]), Math.max(low[0]![0], low[1]![0])];
    g.over((g) => (pose === 'sit' ? g.p([[-4, -15], [4, -15], [10, -11], [9, -skirt], [0, -skirt], [-4, -11]], ramp, tone) : g.p([[way === 'right' ? -4 : -6, -16], [way === 'right' ? 4 : 6, -16], [Math.max(b + 3, 6), -skirt], [Math.min(a - 3, -6), -skirt]], ramp, tone).l(-1.6, -12, -2.6, -skirt, 1, ramp, tone - 1).l(2, -12, 3.4, -skirt, 1, ramp, tone - 1)));
  }
  if (belt) g.f(way === 'right' ? -4 : -6, -16, way === 'right' ? 8 : 12, 2, ...belt);
  over?.(g, way);
};
const BOTTOMS: Record<string, Part> = {
  trousers: legs({ ramp: 'steel', tone: 2 }),
  dungarees: legs({ ramp: 'steel', on: (g) => void g.f(-1.6, -1, 3, 2, 'steel', 4) }),
  skirt: legs({ ramp: 'steel', skirt: 3.6 }),
};
/** The bib comes over the shirt. */
const bib: Part = (g, way, j) => void g.at(0, -20 + j.bob, 0, 1, (g) => {
  if (way === 'down') g.l(-4, -7, -4, 0, 1.6, 'steel', 4).l(4, -7, 4, 0, 1.6, 'steel', 4).over((g) => g.b(-5, -1, 10, 7, 'steel', 3)).f(-2, 1, 4, 3, 'steel', 1).d('lamp', 5, [-4, 0], [3, 0]);
  if (way === 'up') g.l(-4, -7, 0, 2, 1.6, 'steel', 3).l(4, -7, 0, 2, 1.6, 'steel', 3).over((g) => g.b(-4, 2, 8, 4, 'steel', 3));
  if (way === 'right') g.over((g) => g.b(0, 0, 4.4, 6, 'steel', 3)).l(2.4, 0, -0.6, -7, 1.4, 'steel', 4);
});
const LEGS: Record<string, Part> = {
  reed: legs({ ramp: 'straw', tone: 2, skirt: 5, belt: ['wood', 3], over: (g, way) => { const w = way === 'right' ? 6 : 8; g.over((g) => g.p([[-w + 2.6, -15], [w - 2.6, -15], [w, -5], [-w, -5]], 'straw', 4)); for (let x = -w + 1; x < w; x += 2) g.f(x, -12, 1, 7, 'straw', 2); } }),
  hide: legs({ ramp: 'wood', wide: 0.6, belt: ['rust', 3], on: (g) => void g.l(-2, -2, 2, 0, 1, 'straw', 4).l(-2, 2, 2, 4, 1, 'straw', 4) }),
  linen: legs({ ramp: 'bone', tone: 4, wide: 0.8, belt: ['straw', 2] }),
  wool: legs({ ramp: 'verdi', belt: ['wood', 3], on: (g) => void g.f(-2, 0, 3, 1, 'verdi', 5).f(-2, 3, 3, 1, 'verdi', 5) }),
  leather: legs({ ramp: 'rust', belt: ['coal', 2], on: (g) => void g.b(-1.8, -2, 3.6, 4, 'rust', 4) }),
  scrap: legs({ ramp: 'steel', belt: ['wood', 3], on: (g) => void g.over((g) => g.e(0, 0, 2.8, 2.6, 'steel', 3, 5)).d('rust', 4, [-1, -4], [0, 4]) }),
  lineman: legs({ ramp: 'lamp', belt: ['coal', 3], on: (g) => void g.f(-2, 2, 4, 2, 'bone', 5) }),
  oilskin: legs({ ramp: 'lamp', wide: 1.2, on: (g) => void g.f(-1.8, -3, 1, 7, 'lamp', 5) }),
  patrol: legs({ ramp: 'leaf', belt: ['coal', 2], on: (g) => void g.over((g) => g.b(-2.2, -1.6, 4.4, 3.6, 'coal', 3)) }),
  polar: legs({ ramp: 'woad', wide: 1.4, belt: ['woad', 4], on: (g) => void g.f(-2.4, 0, 5, 1, 'woad', 1).f(-2.4, 3, 5, 1, 'woad', 1) }),
  composite: legs({ ramp: 'coal', tone: 2, on: (g) => void g.over((g) => g.b(-2.4, -4, 4.8, 3.6, 'stone', 4)).over((g) => g.p([[-2.6, 1], [2.6, 1], [2, 6], [-2, 6]], 'stone', 4)) }),
  watcher: legs({ ramp: 'coal', belt: ['rust', 3], on: (g) => void g.f(1, -4, 1, 9, 'rust', 4) }),
};
type Boot = { ramp: Ramp; tone?: number; high?: number; sole?: [Ramp, number]; band?: [Ramp, number]; laces?: [Ramp, number] };
const boots = ({ ramp, tone = 3, high = 4, sole = ['coal', 1], band, laces }: Boot): Part => (g, way, j) => {
  for (const i of [1, 0] as const) {
    const [x, y] = j.foot[i];
    const t = way === 'right' && i ? tone - 1 : tone;
    g.over((g) => {
      if (way === 'right') g.p([[x - 2.6, y - high - 2], [x + 2.2, y - high - 2], [x + 2.2, y - 3], [x + 5, y - 1.6], [x + 5, y], [x - 2.6, y]], ramp, t).f(x - 2.6, y - 1, 7.6, 1, ...sole);
      else g.p([[x - 2.6, y - high - 2], [x + 2.6, y - high - 2], [x + 3, y - 1], [x + 2.6, y], [x - 2.6, y], [x - 3, y - 1]], ramp, t).f(x - 3, y - 1, 6, 1, ...sole);
      if (band) g.f(x - 2.6, y - high - 2, 5.2, 1.6, ...band);
      if (laces && way !== 'up') g.f(x - 1, y - high, 2, 1, ...laces).f(x - 1, y - high + 2, 2, 1, ...laces);
    });
  }
};
const FEET: Record<string, Part> = {
  none: boots({ ramp: 'coal', tone: 3, high: 2 }),
  reed: boots({ ramp: 'straw', high: 0.6, sole: ['straw', 2] }), hide: boots({ ramp: 'wood', high: 4, band: ['straw', 4], sole: ['wood', 1] }), linen: boots({ ramp: 'bone', tone: 4, high: 0.6, sole: ['straw', 3] }), wool: boots({ ramp: 'verdi', high: 5, sole: ['bone', 4] }),
  leather: boots({ ramp: 'rust', high: 2.4, laces: ['bone', 4] }), scrap: boots({ ramp: 'steel', high: 4, sole: ['rust', 3], band: ['steel', 5] }), lineman: boots({ ramp: 'lamp', high: 4, band: ['coal', 3] }), oilskin: boots({ ramp: 'lamp', tone: 4, high: 5.8, sole: ['rust', 3], band: ['rust', 3] }),
  patrol: boots({ ramp: 'coal', high: 4.8, band: ['leaf', 3], laces: ['bone', 4] }), polar: boots({ ramp: 'woad', high: 4.6, band: ['bone', 4], sole: ['bone', 3] }), composite: boots({ ramp: 'stone', tone: 4, high: 4, band: ['straw', 4] }), watcher: boots({ ramp: 'coal', high: 5, band: ['rust', 4] }),
};
const hands = (ramp: Ramp, tone = 4, { size = 2.1, cuff }: { size?: number; cuff?: [Ramp, number] } = {}): Part => (g, way, j) => {
  for (const i of way === 'right' ? ([0] as const) : ([1, 0] as const)) {
    const [[x, y], [sx, sy]] = [j.hand[i], j.shoulder[i]];
    const d = Math.hypot(x - sx, y - sy);
    if (cuff) g.over((g) => g.l(x - ((x - sx) / d) * 5, y - ((y - sy) / d) * 5, x - ((x - sx) / d) * 1, y - ((y - sy) / d) * 1, 4.4, ...cuff));
    g.over((g) => g.e(x, y, size, size, ramp, tone - 1, tone + 1));
  }
};
/** The far hand passes behind the body. */
const farHand = (ramp: Ramp, tone = 3, size = 2.1): Part => (g, way, j) => void (way === 'right' && g.over((g) => g.e(j.hand[1][0], j.hand[1][1], size, size, ramp, tone - 1, tone)));
const GLOVES: Record<string, [Ramp, number, { size?: number; cuff?: [Ramp, number] }]> = {
  none: ['skin', 4, {}], reed: ['skin', 4, { cuff: ['straw', 4] }], hide: ['wood', 3, { size: 2.6, cuff: ['straw', 4] }], linen: ['bone', 4, { cuff: ['bone', 3] }], wool: ['verdi', 4, { cuff: ['bone', 4] }], leather: ['rust', 3, { cuff: ['rust', 4] }], scrap: ['steel', 3, { size: 2.5, cuff: ['steel', 4] }],
  lineman: ['lamp', 4, { cuff: ['coal', 3] }], oilskin: ['lamp', 4, { size: 2.6, cuff: ['lamp', 3] }], patrol: ['coal', 4, { cuff: ['leaf', 4] }], polar: ['woad', 3, { size: 2.9, cuff: ['bone', 4] }], composite: ['coal', 4, { size: 2.3, cuff: ['stone', 4] }], watcher: ['coal', 3, { cuff: ['rust', 4] }],
};
/** A shell over the skull, open on the face. */
const shell = (g: Pic, way: Side, ramp: Ramp, tone: number, { low = -2.6, back = 4, fat = 0 } = {}): Pic =>
  g.over((g) => g.m([[way === 'right' ? -0.4 : 0, -1.8, (way === 'right' ? 7.4 : 7.9) + fat, 7.2 + fat]], ramp, tone - 2, tone + 1).clip((x, y) => (way === 'up' ? y < back : way === 'right' ? y < (x > 2 ? low : back) : y < (Math.abs(x) > 5.6 ? back : low))));
const hood = (ramp: Ramp, tone: number, edge: [Ramp, number], fat = 0.8) => (g: Pic, way: Side): void => {
  g.over((g) => g.m([[way === 'right' ? -1 : 0, -0.6, 8 + fat, 8 + fat], [way === 'right' ? -2 : 0, 5, 6.6 + fat, 4]], ramp, tone - 2, tone + 1).clip((x, y) => (way === 'up' ? true : way === 'right' ? x < 1.6 || y < -4.6 || y > 6.4 : (x / 5.4) ** 2 + ((y - 0.6) / 5) ** 2 > 1)));
  if (way === 'down') g.o(0, 0.6, 5.8, 5.4, 1.3, ...edge);
  if (way === 'right') g.c([[6, -5], [2.4, -3.6], [1.6, 0], [2, 5], [4, 6.6]], 1.3, ...edge);
};
const HEADS: Record<string, { paint: (g: Pic, way: Side) => void; /** Hair and beard disappear */ whole?: true }> = {
  reed: { paint: (g, way) => void (g.over((g) => g.p([[-5, -4], [-2.4, -11], [2.4, -11], [5, -4]], 'straw', 4)), g.over((g) => g.e(0, -3.4, 12, 3.6, 'straw', 2, 4)), g.f(-4.6, -5.6, 9, 1.4, 'wood', 3).l(-8, -2.6, 8, -2.6, 1, 'straw', 2), way === 'down' && g.f(-6, -1, 12, 1, 'straw', 1)) },
  hide: { paint: hood('wood', 3, ['straw', 4]), whole: true },
  linen: { paint: (g, way) => void (shell(g, way, 'bone', 4, { back: 3 }), g.l(-6, -4, 5, -8, 1, 'bone', 2), way !== 'up' && g.over((g) => g.m(way === 'right' ? [[2.6, 4.4, 5, 3.4]] : [[0, 4.4, 6.6, 3.4]], 'bone', 2, 4).clip((_, y) => y > 2.4)), g.over((g) => g.p(way === 'right' ? [[-6, 2], [-9, 4], [-10, 11], [-6, 9]] : [[5, 4], [8, 5], [8, 13], [5, 12]], 'bone', 3))) },
  wool: { paint: (g, way) => void (shell(g, way, 'verdi', 3), g.over((g) => g.b(way === 'right' ? -7.6 : -8, -5, way === 'right' ? 15 : 16, 3.6, 'verdi', 4)), [-6, -3, 0, 3, 6].forEach((x) => g.f(x - 0.5, -4, 1, 2, 'verdi', 2)), g.over((g) => g.e(0, -10, 2.8, 2.4, 'bone', 3, 5))) },
  leather: { paint: (g, way) => void (shell(g, way, 'rust', 3, { back: 5 }), g.f(way === 'right' ? -7 : -0.5, way === 'right' ? -3 : -9, way === 'right' ? 9 : 1, way === 'right' ? 1 : 6, 'rust', 1), way === 'down' && [-6.4, 1].forEach((x) => g.over((g) => g.b(x, -7, 5.4, 4, 'steel', 4)).f(x + 1, -6, 2, 1, 'woad', 5)), way === 'right' && g.over((g) => g.b(2, -7, 5, 4, 'steel', 4)).f(4, -6, 2, 1, 'woad', 5)) },
  scrap: { whole: true, paint: (g, way) => void (g.over((g) => g.p(way === 'right' ? [[-7, 6], [-7.6, -4], [-4, -9], [3, -9], [7, -4], [7.6, 3], [4, 7]] : [[-8, 5], [-8, -4], [-4.6, -9], [4.6, -9], [8, -4], [8, 5], [3, 8], [-3, 8]], 'steel', 3)), way === 'down' && g.f(-5, -1, 4, 2, 'coal', 0).f(2, -1, 4, 2, 'coal', 0).f(-0.5, -8, 1, 15, 'steel', 5).d('coal', 0, [-3, 4], [-3, 6], [2, 4], [2, 6]), way === 'right' && g.f(2, -1, 5, 2, 'coal', 0).p([[-5, 1], [-1, 0], [-1, 5], [-5, 5]], 'rust', 3, 0), way === 'up' && g.p([[-4, -3], [2, -4], [3, 2], [-3, 3]], 'rust', 3, 0), g.d('rust', 4, [-5, -6], [4, -6])) },
  lineman: { paint: (g, way) => void (shell(g, way, 'lamp', 4, { low: -3, back: -1 }), way === 'right' ? g.over((g) => g.b(-7.8, -4, 17, 2, 'lamp', 3)).f(-5, -8, 9, 2, 'lamp', 5) : g.over((g) => g.b(-2, -10, 4, 7, 'lamp', 5)).over((g) => g.b(-9, -4, 18, 2, 'lamp', 3)), way === 'down' && g.l(-6, -2, -4, 6, 1, 'coal', 3).l(6, -2, 4, 6, 1, 'coal', 3), way === 'right' && g.l(-1, -2, 2, 6, 1, 'coal', 3)) },
  oilskin: { paint: (g, way) => void (way !== 'down' && g.over((g) => g.p(way === 'right' ? [[-3, -4], [-12, 2], [-10, 5], [0, 1]] : [[-7, -2], [7, -2], [10, 5], [-10, 5]], 'lamp', 3)), shell(g, way, 'lamp', 4), g.over((g) => g.p(way === 'right' ? [[-9, -3], [9, -4.6], [9, -2.4], [-9, 0]] : [[-9.6, -4], [9.6, -4], [10.6, -1.6], [-10.6, -1.6]], 'lamp', 3)), g.f(-0.5, -9, 1, 5, 'lamp', 2)) },
  patrol: { paint: (g, way) => void (shell(g, way, 'leaf', 3, { back: 2 }), way === 'down' && g.over((g) => g.b(-3, -8.4, 6, 4, 'coal', 3)).f(-2, -7.4, 2, 1, 'leaf', 5), way === 'right' && g.over((g) => g.b(4, -8, 4.4, 4, 'coal', 3)).f(7, -7, 1, 2, 'leaf', 5), g.f(way === 'right' ? -6 : -7, -3.6, way === 'right' ? 9 : 14, 1, 'leaf', 1), way !== 'up' && g.l(way === 'right' ? -1 : -6, 2, way === 'right' ? 2 : -4, 6, 1, 'coal', 4), way === 'down' && g.l(6, 2, 4, 6, 1, 'coal', 4)) },
  polar: { whole: true, paint: (g, way) => { hood('woad', 3, ['bone', 4], 1.6)(g, way); if (way === 'down') g.o(0, 0.6, 6.4, 6, 2.4, 'bone', 4).over((g) => g.b(-5, -2.4, 10, 3.6, 'lamp', 4)).f(-4, -2, 3, 1, 'lamp', 5); if (way === 'right') g.c([[6.4, -6], [2.4, -4], [1.4, 0], [2, 5], [5, 7]], 2.6, 'bone', 4).over((g) => g.b(3, -2.4, 4.6, 3.6, 'lamp', 4)); } },
  composite: { whole: true, paint: (g, way) => void (g.over((g) => g.p(way === 'right' ? [[-7, 4], [-7.8, -4], [-3, -9.4], [4, -9], [8, -4], [7.6, 4], [3, 7.6], [-4, 7]] : [[-7.8, 3], [-8, -4], [-4, -9.4], [4, -9.4], [8, -4], [7.8, 3], [4, 7.6], [-4, 7.6]], 'stone', 4)), way === 'down' && g.over((g) => g.p([[-6, -3], [6, -3], [5, 2], [-5, 2]], 'coal', 1)).p([[-5, -2], [-1, -2], [-2.6, 1], [-4.4, 1]], 'woad', 4, 0), way === 'right' && g.over((g) => g.p([[0, -3], [8, -3], [7, 2], [1, 2]], 'coal', 1)).p([[2, -2], [5, -2], [4, 1], [2, 1]], 'woad', 4, 0), way === 'up' && g.f(-5, 2, 10, 1, 'stone', 1).f(-5, 4, 10, 1, 'stone', 1), g.f(-1, -9, 2, 5, 'straw', 4)) },
  watcher: { whole: true, paint: (g, way) => { hood('coal', 3, ['rust', 4], 0.8)(g, way); if (way !== 'up') g.f(way === 'right' ? 3 : -4, 3, way === 'right' ? 5 : 8, 3, 'coal', 2); g.over((g) => g.e(way === 'right' ? -1 : way === 'down' ? -7.4 : 7.4, 1.6, 2.4, 2.8, 'steel', 2, 4)); } },
};

// ---- On the back, at the belt -----------------------------------------------------------------------------------------------------------------------
const pack = (ramp: Ramp, size: number, { roll, frame, pocket }: { roll?: [Ramp, number]; frame?: boolean; pocket?: boolean } = {}) => (g: Pic, way: Side): void =>
  void g.at(way === 'right' ? -4.6 : 0, -21, 0, 1, (g) => {
    const [w, h] = [way === 'right' ? size * 0.62 : size * (way === 'down' ? 1.14 : 1), size * 0.86];
    const x = way === 'right' ? -w : -w / 1;
    const wide = way === 'right' ? w : w * 2;
    if (frame) g.over((g) => g.l(x + 1, -h - 5, x + 1, h, 1.6, 'steel', 4).l(x + wide - 1, -h - 5, x + wide - 1, h, 1.6, 'steel', 3).l(x + 1, -h - 4, x + wide - 1, -h - 4, 1.6, 'steel', 4));
    g.over((g) => g.p([[x + 1, -h], [x + wide - 1, -h], [x + wide, -h + 2], [x + wide, h], [x, h], [x, -h + 2]], ramp, 3));
    if (way !== 'down') g.over((g) => g.p([[x, -h], [x + wide, -h], [x + wide, -h * 0.1], [x + wide / 2, h * 0.2], [x, -h * 0.1]], ramp, 4)).d('lamp', 5, [x + wide / 2, h * 0.1]);
    if (pocket && way === 'up') g.over((g) => g.b(-3, h * 0.35, 6, h * 0.5, ramp, 4));
    if (roll) g.over((g) => g.l(x - 1, -h - 1, x + wide + 1, -h - 1, 4, ...roll));
  });
const BAGS: Record<string, (g: Pic, way: Side) => void> = {
  satchel: (g, way) => void (way === 'down' ? g.l(-5, -27, 6, -15, 1.4, 'wood', 2).over((g) => g.b(4, -16, 6, 6, 'wood', 3)) : way === 'up' ? g.l(5, -27, -6, -15, 1.4, 'wood', 2).over((g) => g.b(-10, -17, 8, 8, 'wood', 3)).over((g) => g.b(-10, -17, 8, 4, 'wood', 4)).d('lamp', 5, [-6, -14]) : g.l(1, -27, -4, -15, 1.4, 'wood', 2).over((g) => g.b(-7, -17, 8, 8, 'wood', 3)).over((g) => g.b(-7, -17, 8, 4, 'wood', 4)).d('lamp', 5, [-3, -14])),
  rucksack: pack('pine', 6.4, { pocket: true }),
  'frame-pack': pack('rust', 7, { frame: true, roll: ['straw', 4] }),
  'expedition-pack': pack('woad', 8.2, { roll: ['lamp', 4], pocket: true }),
};
const straps = (g: Pic, way: Side): void => void (way === 'down' ? g.l(-4.6, -26, -5, -17, 1.6, 'wood', 2).l(4.6, -26, 5, -17, 1.6, 'wood', 2) : way === 'right' && g.c([[-3, -26], [2, -24], [1, -18], [-3, -16]], 1.4, 'wood', 2));
/** A handset on the shoulder strap. Its lamp is one of the few red things of the game. */
const handset = (g: Pic, way: Side): void => void (way === 'up' ? g.over((g) => g.l(-5, -27, -5, -33, 1.2, 'coal', 4)) : g.at(way === 'down' ? 4.4 : 2.4, -22, 0, 1, (g) => g.over((g) => g.l(-1, -3, -1, -9, 1.2, 'coal', 4)).over((g) => g.b(-2, -3, 4, 6, 'coal', 4)).f(-1, -1, 2, 1, 'lamp', 4).d('radio', 0, [1, -2])));

// ---- In the hand --------------------------------------------------------------------------------------------------------------------------------------
export const GRIP = 0.74;
const HELD_FRAME = 64;
/** A tool around the hand that holds it, which is the middle of the picture: carried, lifted, struck. Hanging ones do not turn. */
const held = (key: string): Record<string, Pic> =>
  Object.fromEntries(
    WAYS.flatMap((way) =>
      ([0, 1, 2] as const).filter((i) => !i || !TOOLS[key]!.low).map((i) => {
        const g = new Pic(HELD_FRAME, HELD_FRAME);
        const side = way === 'left' ? 'right' : way;
        g.at(HELD_FRAME / 2, HELD_FRAME / 2, 0, [way === 'left' ? -1 : 1, 1], (g) => (TOOLS[key]!.low ? g.at(side === 'right' ? 5 : 0, -1, 0, GRIP * 0.72, TOOLS[key]!.draw) : g.at(0, 0, HOLD[side][i], GRIP, TOOLS[key]!.draw)));
        return [`held.${key}.${way}.${i}`, g.clean().rim()] as const;
      }),
    ),
  );

/** All parts, by key. Every picture is a whole frame: the atlas cuts the empty sides. */
export function people(): Record<string, Pic> {
  const each = <T>(of: Record<string, T>, make: (key: string, it: T) => Record<string, Pic>): Record<string, Pic> => Object.assign({}, ...Object.entries(of).map(([k, v]) => make(k, v)));
  return {
    'p.shadow': new Pic(FRAME.w, FRAME.h).shadow(FOOT.x, FOOT.y, 9, 2.6),
    ...still('p.face', face),
    ...each(HAIR, (k, h) => ({ ...still(`p.hair.${k}`, onHead(h.full)), ...(h.under && still(`p.hair.${k}.under`, onHead(h.under))) })),
    ...each(TOPS, (k, t) => posed(`p.top.${k}`, t, BOTH)),
    ...each(BOTTOMS, (k, b) => posed(`p.bottom.${k}`, b, ANY)),
    ...posed('p.bib', bib, ANY),
    ...each(COATS, (k, c) => posed(`p.body.${k}`, c.part, BOTH)),
    ...each(LEGS, (k, l) => posed(`p.legs.${k}`, l, ANY)),
    ...each(FEET, (k, f) => posed(`p.feet.${k}`, f, ANY)),
    ...each(GLOVES, (k, [ramp, tone, o]) => ({ ...posed(`p.hands.${k}`, hands(ramp, tone, o), BOTH), ...posedSide(`p.far.${k}`, farHand(ramp, tone - 1, o.size)) })),
    ...each(HEADS, (k, h) => still(`p.head.${k}`, onHead(h.paint))),
    ...each(BAGS, (k, b) => still(`p.back.${k}`, b)),
    ...still('p.straps', straps, ['down', 'right', 'left']),
    ...still('p.radio', handset),
    ...each(TOOLS, (k) => held(k)),
  };
}
const posedSide = (key: string, part: Part): Record<string, Pic> => Object.fromEntries(Object.entries(posed(key, part, BOTH)).filter(([k]) => /right|left/.test(k)));
/** What the client must know to put the parts on: read by `compose.ts` from the manifest. */
export const TRAITS = { bare: Object.keys(COATS).filter((k) => COATS[k]!.bare), whole: Object.keys(HEADS).filter((k) => HEADS[k]!.whole), under: Object.keys(HAIR).filter((k) => HAIR[k]!.under), low: Object.keys(TOOLS).filter((k) => TOOLS[k]!.low) };
