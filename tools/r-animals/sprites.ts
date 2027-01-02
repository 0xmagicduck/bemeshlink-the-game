import type { Ramp } from '@bml/shared/rules/f-art/index';
import type { Sprites } from '../f-art/book.ts';
import { type Beast, type Creature, type Pose, antlers, beast, bird, turned } from '../f-art/creatures.ts';
import type { Draw, Pic, Point } from '../f-art/draw.ts';
import { type Scenery, piece } from '../f-art/scenery.ts';

/**
 * Tame animals, from four sides: the side views are those of lot F, `.down` and `.up` are made here from the same figures, so that
 * a cow stays as wide and as tall when it turns. What a mount wears is drawn apart, in the frame of its wearer, and laid over it.
 */
type Way = 'down' | 'up';
type Tame = Beast & {
  size: readonly [number, number];
  /** Horns or antlers seen from the front; the head is at 0,0. */
  horns?: Draw;
  /** Marks on its back, its middle at 0,0, and on its chest or rump. */
  marks?: (g: Pic, way: Way) => void;
  /** Hair between the ears and along the neck. */
  mane?: [Ramp, number];
  /** Its tail from behind, when the side view has one of its own. */
  rear?: Beast['tail'];
};

/** Coming or going: two legs near, two far, and a back that runs away up the screen. */
const facing = (o: Tame, way: Way): Creature => {
  const { coat, tone = 3, long, leg, rump, chest, neck, head: r, snout, thick = 3, feet = ['coal', 2], size, ears = 'point', eye = ['coal', 0] } = o;
  const [near, far] = way === 'down' ? [chest, rump] : [rump, chest];
  const deep = long * (way === 'down' ? 0.1 : 0.2);
  return {
    w: size[0], h: size[1], wide: near + 2,
    paint: (g, { step }) => {
      const up = step % 2 ? -1 : 0;
      const y = -leg - near * 0.72 + up;
      const limb = (x: number, lift: number, back: boolean): void => void g.over((g) => {
        const foot = (back ? -deep * 0.55 : 0) - lift;
        g.c([[x, y + near * 0.3 - (back ? deep * 0.5 : 0)], [x, foot - 1.6]], thick, coat, tone - (back ? 2 : 1)).b(x - thick * 0.5, foot - 2, thick + 0.6, 2, feet[0], feet[1] - (back ? 1 : 0), 0);
      });
      const lift = (left: boolean): number => (step === 0 ? 0 : (step === 1) === left ? leg * 0.28 : 0);
      for (const left of [true, false]) limb((left ? -1 : 1) * far * 0.5, lift(!left) * 0.6, true);
      const top = y - deep;
      const head: Point = way === 'down' ? [0, y + neck[1] * 0.8 - r * 0.2 + neck[0] * 0.1] : [0, top + neck[1] * 0.85 - r * 0.2];
      if (way === 'up') face(g, o, head, way, ears, eye, snout);
      g.over((g) => g.m([[0, top, far * 0.94, far * 0.9], [0, (y + top) / 2, (near + far) * 0.5, (near + far) * 0.52], [0, y, near, near * 0.96], ...(way === 'down' ? ([[0, (y + head[1]) / 2, near * 0.62, near * 0.7]] as const) : ([[0, (top + head[1]) / 2, chest * 0.55, chest * 0.66]] as const))], coat, tone - 2, tone + 1));
      if (o.belly && way === 'down') g.m([[0, y + near * 0.45, near * 0.5, near * 0.4]], o.belly[0], o.belly[1] - 1, o.belly[1]);
      g.at(0, (y + top) / 2, 0, 1, (g) => o.marks?.(g, way));
      for (const left of [true, false]) limb((left ? -1 : 1) * near * 0.52, lift(left), false);
      if (way === 'up') behind(g, o, y - rump * 0.35, step);
      else face(g, o, head, way, ears, eye, snout);
    },
  };
};
const behind = (g: Pic, { tail: seen, rear: tail = seen, coat, tone = 3, rump, belly, mane }: Tame, y: number, step: number): void => {
  const w = step === 1 ? 1.4 : step === 3 ? -1.4 : 0;
  if (tail === 'scut') g.over((g) => g.e(0, y, Math.min(rump * 0.24, 2.4), Math.min(rump * 0.3, 2.8), 'bone', 4, 5));
  if (tail === 'brush') g.over((g) => g.m([[0, y, rump * 0.34, rump * 0.4], [w, y + rump * 0.7, rump * 0.5, rump * 0.7]], coat, tone - 1, tone + 1)).e(w, y + rump * 1.15, rump * 0.28, rump * 0.26, belly?.[0] ?? coat, 3, 5);
  if (tail === 'hang') g.over((g) => g.c([[0, y - 1], [w * 0.5, y + rump * 0.6], [w, y + rump * 1.3]], rump * 0.34, mane?.[0] ?? coat, mane?.[1] ?? tone));
  if (tail === 'tuft' || tail === 'thin') g.over((g) => g.c([[0, y], [w, y + rump]], 1.4, coat, tone)).over((g) => g.e(w, y + rump * 1.1, 1.7, 2.2, mane?.[0] ?? coat, 1, 3));
};
function face(g: Pic, { mask, coat: fur, tone: fair = 3, head, snoutRamp, horns, mane }: Tame, [x, y]: Point, way: Way, ears: NonNullable<Beast['ears']>, eye: [Ramp, number], snout: number): void {
  const [coat, tone] = mask ?? [fur, fair];
  const back = way === 'up';
  // A small head is drawn a little larger: two eyes need room.
  const r = head < 5 ? head * 1.14 : head;
  for (const s of [-1, 1]) {
    const t = tone - (s > 0 ? 1 : 0);
    const at = (px: number, py: number): Point => [x + s * r * px, y + r * py];
    if (ears === 'point' || ears === 'tuft') g.over((g) => g.p([at(0.2, -0.7), at(0.62, -1.7), at(0.95, -0.4)], coat, t));
    if (ears === 'long') g.over((g) => g.c([at(0.35, -0.5), at(0.5, -1.6), at(0.62, -2.7)], r * 0.6, coat, t)).c([at(0.5, -1.2), at(0.6, -2.3)], 1, back ? coat : 'flesh', back ? t : 3);
    if (ears === 'round') g.over((g) => g.e(...at(0.7, -0.75), r * 0.42, r * 0.42, coat, t - 1, t + 1));
    if (ears === 'drop') g.over((g) => g.p([at(0.5, -0.8), at(1.15, -0.3), at(1.1, 0.7), at(0.72, 0.5)], coat, t - 1));
    if (ears === 'side') g.over((g) => g.p([at(0.6, -0.5), at(1.75, -0.75), at(1.5, -0.1), at(0.75, 0)], coat, t));
  }
  g.over((g) => {
    g.m([[x, y, r * 0.94, r], ...(back ? [] : ([[x, y + r * 0.5 + snout * 0.2, r * 0.62, r * 0.5 + snout * 0.28]] as const))], coat, tone - 2, tone + 1);
    if (!back && snoutRamp) g.m([[x, y + r * 0.55 + snout * 0.32, r * 0.58, r * 0.34 + snout * 0.14]], snoutRamp[0], snoutRamp[1] - 1, snoutRamp[1]);
  });
  if (mane) g.p([[x - r * 0.4, y - r * 0.9], [x + r * 0.45, y - r * 0.9], [x + r * 0.2, y + (back ? r * 1.4 : r * 0.1)], [x - r * 0.2, y + (back ? r * 1.4 : -r * 0.1)]], mane[0], mane[1], 0);
  if (!back) {
    const n = y + r * 0.5 + snout * 0.45;
    g.d('coal', 0, [x - Math.max(1, r * 0.25) - 0.5, n], [x + Math.max(1, r * 0.25) - 0.5, n]);
    for (const s of [-1, 1]) {
      if (r > 6) g.f(x + s * r * 0.52 - 1, y - r * 0.14, 2, 2, ...eye);
      else g.d(...eye, [x + s * r * 0.5 - 0.5, y - r * 0.1], [x + s * r * 0.5 - 0.5, y - r * 0.1 - 1]);
    }
  }
  if (horns) g.at(x, y, 0, 1, horns);
}

const WAYS: readonly Way[] = ['down', 'up'];
const TURNS: Record<string, Pose> = { '': { step: 0 }, '.walk.1': { step: 1 }, '.walk.3': { step: 3 } };
/** The same animal on its four sides. `.attack` is for those that bite. */
const four = (key: string, side: Creature, ways: Record<Way, Creature>): Scenery => ({
  ...Object.fromEntries(Object.entries(turned(key, side)).filter(([k]) => !k.includes('attack'))),
  ...Object.fromEntries(WAYS.flatMap((way) => Object.entries(TURNS).map(([state, pose]) => {
    const { w, h, paint, wide = 6 } = ways[way];
    return [`${key}.${way}${state}`, piece(w, h, (g) => void g.at(w / 2, h - 4, 0, 1, (g) => paint(g, pose)), [w / 2 + 1, h - 3.5, wide, Math.min(1.8 + wide / 6, 5)])];
  }))),
});
const coats = (key: string, each: readonly Tame[]): Scenery => Object.assign({}, ...each.map((o, i) => four(i ? `${key}~${i}` : key, beast(o), { down: facing(o, 'down'), up: facing(o, 'up') }))) as Scenery;
const curls = (ramp: Ramp, tone: number, at: readonly Point[]): Draw => (g) => at.forEach(([x, y]) => void g.o(x, y, 3, 2.6, 1, ramp, tone, 20, 200));
const splash = (ramp: Ramp, tone: number, at: readonly (readonly [number, number, number, number])[]): Draw => (g) => at.forEach((a) => void g.e(...a, ramp, tone - 1, tone));

// ---- Mounts -----------------------------------------------------------------------------------------------------------------
const mane = (m: Ramp, t = 3) => ({
  mane: [m, t] as [Ramp, number],
  over: ((g: Pic, dead?: boolean) => void (g.over((g) => g.c([[-20, -5], [-26, 0], [-26, 13]], 4, m, t)), g.over((g) => g.p(dead ? [[11, -9], [20, -10], [30, -5], [28, 2], [19, -2], [12, -3]] : [[9, -9], [15, -22], [21, -25], [18, -12], [13, -4]], m, t)))) as NonNullable<Beast['over']>,
  crown: ((g: Pic) => void g.p([[-2, -6], [3, -5], [2, -1]], m, t, 0)) as Draw,
});
const HORSE = { long: 42, leg: 17, rump: 10, chest: 10, neck: [11, -13], head: 6, snout: 6.4, ears: 'point', tail: 'none', thick: 3.8, feet: ['coal', 2], size: [84, 72] } as const satisfies Partial<Tame>;
const horse = (coat: Ramp, tone: number, m: Ramp, t: number, more: Partial<Tame> = {}): Tame => ({ ...HORSE, coat, tone, ...mane(m, t), tail: 'none', rear: 'hang', ...more });
const star: Draw = (g) => void g.f(-1, -3, 2, 7, 'bone', 5);
const DONKEY = { long: 32, leg: 12.5, rump: 8, chest: 8, neck: [8, -8.5], head: 5.6, snout: 5.2, ears: 'long', tail: 'tuft', thick: 3, size: [74, 62] } as const satisfies Partial<Tame>;
const donkey = (coat: Ramp, tone: number): Tame => ({
  ...DONKEY, coat, tone, belly: ['bone', 4], snoutRamp: ['bone', 5], feet: ['coal', 2], mane: [coat, 1],
  over: (g) => void g.l(-14, -7.4, 10, -7.8, 1.4, coat, 1).l(6, -8, 7, 1, 1.4, coat, 1).over((g) => g.p([[8, -7], [12, -15], [15, -17], [13, -8]], coat, 1)),
  marks: (g) => void g.l(0, -6, 0, 5, 1.2, coat, 1).l(-5, -1, 5, -1, 1.2, coat, 1),
});
const STAG = { long: 38, leg: 18, rump: 8.6, chest: 9.4, neck: [9, -12.5], head: 5.4, snout: 5.4, ears: 'side', tail: 'scut', thick: 3.2, size: [96, 80] } as const satisfies Partial<Tame>;
const rack: Draw = (g) => { for (const s of [-1, 1]) g.over((g) => g.c([[s * 1.6, -4], [s * 7, -9], [s * 9, -16], [s * 6, -21]], 1.8, 'bone', s < 0 ? 4 : 3).c([[s * 5.4, -7.6], [s * 3.4, -13]], 1.2, 'bone', s < 0 ? 4 : 3).c([[s * 8.6, -13], [s * 13, -17]], 1.2, 'bone', s < 0 ? 4 : 3)); };
const stag = (coat: Ramp, tone: number, belly: [Ramp, number], ruff: Ramp): Tame => ({
  ...STAG, coat, tone, belly, feet: ['coal', 2], crown: antlers('bone', 0.95), horns: rack, snoutRamp: [ruff, 2],
  // A ruff in winter wool: what tells a saddle stag from a wild one.
  over: (g) => void g.over((g) => g.m([[14, -4, 6, 8], [17, -9, 4.4, 6]], ruff, 2, 4)),
  marks: (g, way) => void (way === 'down' && g.over((g) => g.m([[0, 2, 7, 7], [0, -2, 5.4, 6]], ruff, 2, 4))),
});
const OX = { long: 44, leg: 12, rump: 12, chest: 13.4, neck: [11, -2], head: 7.6, snout: 5.6, ears: 'side', tail: 'tuft', thick: 5, size: [106, 62] } as const satisfies Partial<Tame>;
const sideHorns: Draw = (g) => { for (const [dx, t] of [[3, 2], [-1, 4]] as const) g.over((g) => g.c([[dx, -5], [dx + 2, -11], [dx + 7, -15]], 2.4, 'bone', t)); };
const wideHorns: Draw = (g) => { for (const s of [-1, 1]) g.over((g) => g.c([[s * 4, -5], [s * 11, -7], [s * 13, -14]], 2.4, 'bone', s < 0 ? 5 : 4)); };
const ox = (coat: Ramp, tone: number, more: Partial<Tame> = {}): Tame => ({ ...OX, coat, tone, snoutRamp: ['flesh', 4], feet: ['coal', 2], crown: sideHorns, horns: wideHorns, mane: [coat, tone - 1], ...more });
const CAMEL = { long: 42, leg: 20, rump: 9, chest: 9.6, neck: [14, -13], head: 5.6, snout: 6.2, ears: 'round', tail: 'tuft', thick: 4, size: [92, 84] } as const satisfies Partial<Tame>;
const camel = (coat: Ramp, tone: number, wool: Ramp, w: number): Tame => ({
  ...CAMEL, coat, tone, feet: [coat, 2], snoutRamp: [coat, Math.min(tone + 1, 5)], eye: ['coal', 0],
  over: (g) => void (g.over((g) => g.m([[-11, -9, 6.6, 8]], coat, tone - 1, tone + 1).m([[6, -9, 6.6, 8]], coat, tone - 1, tone + 1)), g.over((g) => g.m([[-11, -15, 3.6, 3]], wool, w - 1, w).m([[6, -15, 3.6, 3]], wool, w - 1, w)), g.over((g) => g.m([[18, -2, 4, 5], [22, 0, 3.6, 4]], wool, w - 1, w))),
  marks: (g, way) => void (g.over((g) => g.m([[0, way === 'down' ? -11 : -6, 6, 7]], coat, tone - 1, tone + 1)), g.over((g) => g.m([[0, way === 'down' ? -17 : -12, 3.6, 3]], wool, w - 1, w))),
  crown: (g) => void g.over((g) => g.m([[-2, -5.4, 3.4, 2.4]], wool, w - 1, w)),
  horns: (g) => void g.over((g) => g.m([[0, -5.4, 3.6, 2.4]], wool, w - 1, w)),
});

// ---- Livestock --------------------------------------------------------------------------------------------------------------
const SHEEP: readonly Point[] = [[-9, -5], [-3, -7], [4, -6], [9, -3], [-11, 1], [-5, 0], [1, 1], [7, 3], [-7, 5], [0, 6]];
const sheep = (coat: Ramp, tone: number, mask: [Ramp, number]): Tame => ({
  coat, tone, mask, eye: mask[0] === 'coal' ? ['lamp', 5] : ['coal', 0], long: 25, leg: 6, rump: 9.4, chest: 9.4, neck: [7, -2], head: 4.6, snout: 3, ears: 'side', tail: 'scut', rear: 'none', thick: 2.6, feet: ['coal', 2], size: [64, 44],
  over: curls(coat, tone - 2, SHEEP), marks: curls(coat, tone - 2, [[-5, -6], [2, -8], [-2, -1], [5, -3], [-6, 4], [2, 5]]),
  crown: (g) => void g.over((g) => g.m([[-1, -3.4, 4, 2.8], [2, -3, 2.6, 2.2]], coat, tone - 1, tone + 1)), horns: (g) => void g.over((g) => g.m([[0, -4, 4, 2.6]], coat, tone - 1, tone + 1)),
});
const goat = (coat: Ramp, tone: number, belly: [Ramp, number], more: Partial<Tame> = {}): Tame => ({
  coat, tone, belly, long: 23, leg: 8.5, rump: 7, chest: 7, neck: [6, -6.5], head: 4.4, snout: 3.8, ears: 'drop', tail: 'scut', thick: 2.6, feet: ['coal', 2], size: [64, 52],
  crown: (g) => { for (const [dx, t] of [[2, 2], [-0.4, 4]] as const) g.over((g) => g.c([[dx, -3], [dx - 2, -8], [dx - 6, -10]], 1.9, 'bone', t)); g.over((g) => g.p([[3, 3], [6, 3.6], [4, 8]], coat, tone - 1)); },
  horns: (g) => { for (const s of [-1, 1]) g.over((g) => g.c([[s * 1.6, -3.6], [s * 3, -8], [s * 5.4, -10]], 1.8, 'bone', s < 0 ? 5 : 3)); g.p([[-1.6, 5], [1.6, 5], [0, 9.6]], coat, tone - 1); },
  ...more,
});
const patches: NonNullable<Beast['over']> = splash('coal', 3, [[-13, -4, 7, 5], [2, -7, 6, 4], [9, 3, 4, 4], [-5, 5, 3, 2]]);
const cow = (coat: Ramp, tone: number, more: Partial<Tame> = {}): Tame => ({
  coat, tone, long: 42, leg: 12, rump: 11.6, chest: 11.6, neck: [10, -5], head: 7, snout: 5.4, snoutRamp: ['flesh', 4], ears: 'side', tail: 'tuft', thick: 4, feet: ['coal', 2], size: [92, 60],
  crown: (g) => { for (const [dx, t] of [[3, 2], [-1, 4]] as const) g.over((g) => g.c([[dx, -5], [dx + 1, -9], [dx + 4, -11]], 2, 'bone', t)); },
  horns: (g) => { for (const s of [-1, 1]) g.over((g) => g.c([[s * 3.4, -5.4], [s * 7, -7], [s * 7.4, -11]], 2, 'bone', s < 0 ? 5 : 4)); },
  ...more, over: (g, dead) => void (more.over?.(g, dead), g.over((g) => g.e(-6, 11, 4.6, 3.2, 'flesh', 3, 5)), g.l(-8, 13, -8, 15, 1.2, 'flesh', 4).l(-5, 13, -5, 15, 1.2, 'flesh', 4)),
});
const pig = (coat: Ramp, tone: number, more: Partial<Tame> = {}): Tame => ({
  coat, tone, long: 29, leg: 5.4, rump: 9.6, chest: 9.6, neck: [9, 1], head: 6.6, snout: 4.4, snoutRamp: ['flesh', 4], ears: 'drop', tail: 'none', thick: 3.4, feet: ['coal', 3], size: [72, 42],
  ...more, over: (g, dead) => void (more.over?.(g, dead), g.c([[-18, -5], [-21, -6], [-20, -9], [-18, -7]], 1.4, coat, tone)),
});
const rabbit = (coat: Ramp, tone: number, more: Partial<Tame> = {}): Tame => ({
  coat, tone, belly: ['bone', 4], long: 12, leg: 2.8, rump: 5.8, chest: 4.6, neck: [3.4, -2.6], head: 4.2, snout: 1.2, ears: 'long', tail: 'scut', thick: 2.2, feet: [coat, tone], hop: true, size: [38, 36], ...more,
});
const dog = (coat: Ramp, tone: number, more: Partial<Tame> = {}): Tame => ({
  coat, tone, belly: ['bone', 5], long: 23, leg: 8, rump: 5.6, chest: 6.6, neck: [5.5, -6], head: 5.2, snout: 3.8, ears: 'point', tail: 'brush', thick: 2.8, feet: ['bone', 4], size: [64, 44],
  // Somebody has given it a collar.
  over: (g) => void g.over((g) => g.l(8.5, -5, 13.5, -1.5, 2, 'woad', 4)), marks: (g, way) => void (way === 'down' && g.over((g) => g.l(-4, -4, 4, -4, 2, 'woad', 4))), ...more,
});
const cat = (coat: Ramp, tone: number, more: Partial<Tame> = {}): Tame => ({
  coat, tone, belly: ['bone', 4], long: 15, leg: 4.6, rump: 4.4, chest: 4, neck: [3.6, -3.4], head: 4.2, snout: 1, ears: 'point', tail: 'none', thick: 1.9, feet: [coat, tone + 1], eye: ['leaf', 5], size: [48, 38],
  // Straight up: it is pleased, or it is a question.
  ...more, over: (g, dead) => void (more.over?.(g, dead), !dead && g.over((g) => g.c([[-7, -1], [-11, -4], [-11, -11], [-9, -14]], 1.9, coat, tone))), marks: (g, way) => void (more.marks?.(g, way), g.over((g) => g.c([[0, 1], [3, -4], [3, -11]], 1.9, coat, tone))),
});
const stripes = (ramp: Ramp, tone: number): Partial<Tame> => ({ over: (g) => void [-6, -3, 0, 3].forEach((x) => g.l(x, -4, x - 0.6, 0, 1, ramp, tone)), marks: (g) => void [-4, -1, 2].forEach((y) => g.l(-3, y, 3, y, 1, ramp, tone)) });

// ---- On wings --------------------------------------------------------------------------------------------------------------
type Fowl = Parameters<typeof bird>[0] & { comb?: [Ramp, number] };
const plume = (o: Fowl, way: Way): Creature => ({
  w: Math.ceil(o.r * 4 + 16), h: Math.ceil(o.r * 3 + o.neck + 14), wide: o.r * 1.1,
  paint: (g, { step }) => {
    const { body, wing, head, beak, r, neck, tail, comb, legs = ['lamp', 2] } = o;
    const y = -r - 4 - (step % 2);
    for (const s of [-1, 1]) g.f(s * 2 - 0.5, y + r * 0.6, 1, -y - r * 0.6 - (step === (s < 0 ? 1 : 3) ? 2.4 : 0), ...legs).f(s * 2 - 1.5, step === (s < 0 ? 1 : 3) ? -3 : -1, 3, 1, ...legs);
    const top = (): void => {
      if (comb) g.over((g) => g.m([[0, y - neck - r * 0.5, 1.2, r * 0.5]], comb[0], comb[1] - 1, comb[1]));
      g.over((g) => g.e(0, y - neck, r * 0.54, r * 0.54, head[0], head[1] - 1, head[1] + 1));
      if (way === 'up') return;
      g.p([[-1.2, y - neck + 0.2], [1.2, y - neck + 0.2], [0, y - neck + 3]], ...beak, 0);
      for (const s of [-1, 1]) g.d('coal', 0, [s * r * 0.34 - 0.5, y - neck - 1]);
      if (comb) g.f(-1, y - neck + 2.6, 2, 2, ...comb);
    };
    if (way === 'up') top();
    g.over((g) => g.m([[0, y, r * 1.05, r], [0, y - neck * 0.55, r * 0.6, r * 0.8]], body[0], body[1] - 2, body[1] + 1));
    for (const s of [-1, 1]) g.over((g) => g.m([[s * r * 0.8, y, r * 0.42, r * 0.8]], wing[0], wing[1] - 1, wing[1] + (s < 0 ? 1 : 0)));
    if (way === 'up') g.over((g) => g.p([[-r * 0.4, y], [r * 0.4, y], [r * 0.6, y + r * 0.5 + tail * 0.3], [0, y + r * 0.8 + tail * 0.4], [-r * 0.6, y + r * 0.5 + tail * 0.3]], wing[0], wing[1]));
    else top();
  },
});
const fowls = (key: string, each: readonly Fowl[]): Scenery => Object.assign({}, ...each.map((o, i) => four(i ? `${key}~${i}` : key, bird(o), { down: plume(o, 'down'), up: plume(o, 'up') }))) as Scenery;
const comb: Draw = (g) => void g.over((g) => g.m([[-1.4, -3.4, 1.6, 1.8], [0.6, -3.8, 1.5, 2]], 'rust', 3, 4)).f(1, 2, 2, 2, 'rust', 4);
const hen = (body: [Ramp, number], wing: [Ramp, number], head: [Ramp, number]): Fowl => ({ body, wing, head, beak: ['lamp', 4], tail: 5, r: 5.8, neck: 5.6, extra: comb, comb: ['rust', 4] });
const pigeon = (body: [Ramp, number], wing: [Ramp, number], head: [Ramp, number], throat: [Ramp, number]): Fowl => ({
  body, wing, head, beak: ['coal', 3], tail: 6, r: 4.4, neck: 4, legs: ['flesh', 3],
  extra: (g) => void g.f(-2, 2, 3, 2, ...throat),
});

/** One queen, a handful of workers that can be counted, and the hum of the others. */
const SWARM: readonly (readonly [x: number, y: number, phase: number])[] = [[-9, -20, 0], [-4, -26, 1], [3, -23, 2], [9, -19, 3], [-6, -14, 2], [1, -16, 0], [7, -12, 1], [-1, -30, 3], [12, -26, 0], [-12, -27, 2], [4, -8, 3]];
const swarm: Creature = {
  w: 44, h: 50, wide: 9, flies: true,
  paint: (g, { step, rest, dead }) => {
    if (dead) return void SWARM.forEach(([x], i) => g.f(x, -2 - (i % 3), 2, 1, i % 2 ? 'lamp' : 'coal', i % 2 ? 3 : 2));
    const k = [0, 1, 0, -1];
    SWARM.forEach(([x, y, phase], i) => {
      const t = (step + phase) % 4;
      const [bx, by] = [x + k[t]! * 2, y + k[(t + 1) % 4]! * 2 + (rest ? 3 : 0)];
      if (i === 5) g.over((g) => g.m([[bx, by, 3.6, 2.4]], 'lamp', 2, 4)).f(bx - 1, by - 2, 1, 4, 'coal', 1).f(bx + 1, by - 2, 1, 4, 'coal', 1);
      else g.f(bx - 1, by, 3, 2, 'lamp', 4).f(bx, by, 1, 2, 'coal', 1);
      g.f(bx - (t % 2 ? 1 : 0), by - 2, 2, 1, 'bone', 5);
    });
  },
};
/** A hearth rug with wings. They are folded like a roof when it walks; the antennae hear what the lamps used to say. */
const moth = (fur: Ramp, tone: number, wing: Ramp, t: number, eye: Ramp): { side: Creature; ways: Record<Way, Creature> } => {
  const feelers = (g: Pic, x: number, y: number, s: number): void => {
    g.over((g) => g.c([[x, y], [x + s * 4, y - 6], [x + s * 8, y - 8]], 1.4, wing, 4));
    for (let i = 1; i < 4; i++) g.l(x + s * i * 2, y - i * 2.3, x + s * (i * 2 + 1.4), y - i * 2.3 + 2.6, 1, wing, 3);
  };
  const side: Creature = {
    w: 62, h: 48, wide: 15,
    paint: (g, { step, rest, dead }) => {
      const y = dead ? -6 : -13 - (step % 2) + (rest ? 1 : 0);
      if (!dead) for (const [x, k] of [[-5, 1], [2, 2], [8, 3]] as const) g.over((g) => g.c([[x, y + 5], [x + 2 + [0, 1.6, 0, -1.6][(step + k) % 4]!, y + 9], [x + 1 + [0, 2.4, 0, -2.4][(step + k) % 4]!, -1]], 1.8, fur, tone - 2));
      g.over((g) => g.m([[-9, y + 2, 8, 6], [1, y, 8, 7.4], [8, y - 2, 6.4, 6.4]], fur, tone - 2, tone + 1));
      for (const [x, d] of [[-13, 2], [-7, 3], [-1, 4]] as const) g.l(x, y + 2, x - 1, y + 6, 1, fur, tone - (d % 2) - 1);
      const open = step % 2 ? 3 : 0;
      g.over((g) => g.p(dead ? [[4, -8], [-20, -14], [-26, -4], [-4, -3]] : [[6, y - 4], [-6, y - 13 - open], [-22, y - 9 - open], [-25, y + 3], [-8, y + 4]], wing, t)).over((g) => g.e(dead ? -14 : -12, dead ? -8 : y - 4 - open * 0.6, 4, 3.6, eye, 3, 5)).f(dead ? -15 : -13, dead ? -9 : y - 5 - open * 0.6, 2, 2, 'coal', 1);
      g.over((g) => g.m([[14, y - 4, 5, 5]], fur, tone - 1, tone + 1)).over((g) => g.e(16, y - 5, 2, 2.2, 'coal', 1, 3)).d('lamp', 5, [16, y - 6]);
      if (!dead) for (const x of [15, 12]) feelers(g, x, y - 8, 1);
    },
  };
  const way = (w: Way): Creature => ({
    w: 62, h: 54, wide: 12,
    paint: (g, { step }) => {
      const y = -13 - (step % 2);
      const open = step % 2 ? 4 : 0;
      for (const s of [-1, 1]) for (const k of [0, 1]) g.over((g) => g.c([[s * 4, y + 3 + k * 3], [s * (9 + k), y + 6 + k * 2], [s * (8 + k) + (step === (s < 0 ? 1 : 3) ? s * 2 : 0), -1 - (1 - k) * 2]], 1.8, fur, tone - 2));
      const wings = (): void => { for (const s of [-1, 1]) g.over((g) => g.p([[s * 2, y - 4], [s * (17 + open), y - 15 - open], [s * (20 + open), y - 2], [s * 10, y + 6], [s * 2, y + 3]], wing, s < 0 ? t : t - 1)).over((g) => g.e(s * (12 + open * 0.6), y - 4 - open * 0.5, 3.6, 3.6, eye, 3, 5)).f(s * (12 + open * 0.6) - 1, y - 5 - open * 0.5, 2, 2, 'coal', 1); };
      if (w === 'down') wings();
      else { feelers(g, -2, y - 13, -1); feelers(g, 2, y - 13, 1); g.over((g) => g.m([[0, y - 11, 5, 4.6]], fur, tone - 1, tone)); }
      g.over((g) => g.m([[0, y - 3, 6.4, 7], [0, y + 2, 6.8, 6.6]], fur, tone - 2, tone + 1));
      if (w === 'up') return wings();
      feelers(g, -2, y - 7, -1); feelers(g, 2, y - 7, 1);
      g.over((g) => g.m([[0, y - 3, 5.6, 5.2]], fur, tone - 1, tone + 1));
      for (const s of [-1, 1]) g.over((g) => g.e(s * 3.2, y - 3.6, 2, 2.3, 'coal', 1, 3)).d('lamp', 5, [s * 3.2 - 1, y - 5]);
    },
  });
  return { side, ways: { down: way('down'), up: way('up') } };
};
const moths: Scenery = Object.assign({}, ...([['bone', 4, 'straw', 4, 'lamp'], ['stone', 4, 'steel', 4, 'woad'], ['straw', 4, 'rust', 3, 'lamp'], ['plum', 4, 'plum', 3, 'lamp']] as const).map(([a, b, c, d, e], i) => {
  const { side, ways } = moth(a, b, c, d, e);
  return four(i ? `nightlight~${i}` : 'nightlight', side, ways);
})) as Scenery;

const ANIMALS: Scenery = {
  ...coats('horse', [horse('wood', 3, 'coal', 3), horse('coal', 3, 'coal', 2, { horns: star }), horse('bone', 4, 'bone', 3), horse('rust', 3, 'straw', 4, { horns: star })]),
  ...coats('donkey', [donkey('stone', 3), donkey('wood', 2), donkey('bone', 3), donkey('coal', 4)]),
  ...coats('stag', [stag('wood', 3, ['straw', 3], 'straw'), stag('rust', 3, ['bone', 4], 'bone'), stag('stone', 4, ['bone', 5], 'bone'), stag('coal', 3, ['stone', 3], 'stone')]),
  ...coats('ox', [ox('rust', 3), ox('bone', 4), ox('coal', 3), ox('straw', 3, { mane: ['rust', 2] })]),
  ...coats('camel', [camel('straw', 3, 'wood', 3), camel('wood', 4, 'wood', 2), camel('bone', 4, 'straw', 3), camel('rust', 3, 'rust', 1)]),
  ...fowls('hen', [hen(['rust', 3], ['rust', 2], ['rust', 4]), hen(['bone', 5], ['bone', 4], ['bone', 5]), hen(['coal', 3], ['verdi', 1], ['coal', 4]), hen(['straw', 4], ['wood', 3], ['straw', 5])]),
  ...coats('sheep', [sheep('bone', 5, ['bone', 3]), sheep('bone', 4, ['coal', 3]), sheep('hair', 3, ['hair', 2]), sheep('stone', 4, ['stone', 2])]),
  ...coats('goat', [goat('bone', 4, ['bone', 5]), goat('wood', 3, ['straw', 4]), goat('coal', 3, ['bone', 4]), goat('straw', 3, ['bone', 4], { mask: ['bone', 4] })]),
  ...coats('cow', [cow('bone', 5, { over: patches, marks: splash('coal', 3, [[-5, -4, 5, 5], [5, 3, 4, 5], [2, -8, 3, 3]]) }), cow('rust', 3, { mask: ['bone', 4] }), cow('coal', 3), cow('steel', 4, { belly: ['bone', 5] })]),
  ...coats('pig', [pig('flesh', 4), pig('flesh', 3, { over: splash('coal', 3, [[-8, -4, 6, 5], [5, 2, 4, 4]]), marks: splash('coal', 3, [[-4, -2, 4, 5], [5, 4, 3, 3]]) }), pig('coal', 3), pig('rust', 4)]),
  ...coats('hutch-rabbit', [rabbit('bone', 4), rabbit('wood', 4), rabbit('coal', 4, { belly: ['stone', 4] }), rabbit('bone', 5, { mask: ['coal', 3], eye: ['lamp', 4] })]),
  ...four('bees', swarm, { down: swarm, up: swarm }),
  ...moths,
  ...coats('dog', [dog('wood', 3), dog('coal', 3, { snoutRamp: ['rust', 4], belly: ['rust', 3] }), dog('bone', 5, { ears: 'drop', mask: ['rust', 3], snoutRamp: ['bone', 5] }), dog('steel', 3, { mask: ['steel', 4], eye: ['woad', 5] })]),
  ...coats('cat', [cat('coal', 2), cat('lamp', 3, stripes('lamp', 1)), cat('stone', 3, stripes('stone', 1)), cat('bone', 5, { mask: ['coal', 3], over: splash('coal', 3, [[-4, -2, 4, 3]]), marks: splash('rust', 3, [[2, 0, 3, 3]]) })]),
  ...fowls('pigeon', [pigeon(['steel', 4], ['steel', 3], ['steel', 2], ['verdi', 4]), pigeon(['bone', 5], ['bone', 4], ['bone', 5], ['plum', 4]), pigeon(['rust', 4], ['rust', 3], ['rust', 2], ['plum', 3]), pigeon(['stone', 3], ['coal', 3], ['coal', 3], ['verdi', 3])]),
};

// ---- What they wear -----------------------------------------------------------------------------------------------------------
type Body = { long: number; leg: number; rump: number; chest: number; neck: readonly [number, number]; head: number; snout: number; size: readonly [number, number] };
const WEARERS: Record<string, Body> = { horse: HORSE, donkey: DONKEY, stag: STAG, ox: OX, camel: CAMEL };
const side: Record<string, (g: Pic, o: Body) => void> = {
  saddle: (g, { rump, chest }) => {
    const r = Math.min(rump, chest);
    g.over((g) => g.p([[-9, -r], [7, -r], [8, r * 0.1], [-9, r * 0.2]], 'verdi', 3)).f(-8, -1, 15, 1, 'straw', 4);
    g.over((g) => g.p([[-8, -r - 3], [-5, -r - 0.6], [2, -r - 0.6], [6, -r - 4], [7, -r + 2], [-8, -r + 2]], 'wood', 3)).l(-1, -r + 2, -1, r * 0.6, 1, 'wood', 1).o(-1, r * 0.6 + 1.5, 1.6, 1.6, 1, 'steel', 4);
  },
  harness: (g, { long, rump, chest }) => {
    const x = long / 2 - chest * 0.75;
    g.over((g) => g.c([[x - 1, -chest * 1.02], [x + 5, -chest * 0.3], [x + 4, chest * 0.55], [x - 1, chest * 0.7]], 3.4, 'straw', 4));
    g.l(x, chest * 0.1, -long / 2 + 1, rump * 0.15, 1.6, 'wood', 2).l(x - 8, -chest * 0.95, x - 8, chest * 0.8, 1.6, 'wood', 2).f(x - 9, 0, 3, 2, 'lamp', 4);
  },
  bags: (g, { rump }) => {
    g.over((g) => g.l(-15, -rump * 0.9, -8, -rump * 0.9, 2, 'wood', 2)).over((g) => g.b(-18, -rump * 0.55, 12, 11, 'straw', 3)).over((g) => g.p([[-19, -rump * 0.6], [-5, -rump * 0.6], [-6, -rump * 0.6 + 5], [-18, -rump * 0.6 + 5]], 'wood', 3)).f(-13, -rump * 0.6 + 4, 2, 3, 'lamp', 4);
  },
};
const facingGear: Record<string, (g: Pic, o: Body, way: Way) => void> = {
  saddle: (g, { rump, chest }, way) => {
    const r = way === 'down' ? chest : rump;
    g.over((g) => g.p([[-r * 0.95, -3], [r * 0.95, -3], [r * 1.05, r * 0.5], [-r * 1.05, r * 0.5]], 'verdi', 3)).over((g) => g.p([[-4, -r * 0.5 - 4], [4, -r * 0.5 - 4], [5, -1], [-5, -1]], 'wood', 3));
    for (const s of [-1, 1]) g.l(s * r * 0.98, 0, s * r * 1.02, r * 0.7, 1, 'wood', 1);
  },
  harness: (g, { long, chest, rump, neck, head, snout }, way) => {
    const r = way === 'down' ? chest : rump;
    // It hangs under the chin: nothing crosses a muzzle.
    const low = Math.max(r * 0.95, long * 0.15 + neck[1] * 0.8 + neck[0] * 0.1 + head * 0.3 + snout * 0.45 + 3);
    if (way === 'down') g.over((g) => g.c([[-r * 0.82, low - r * 1.1], [-r * 0.62, low - r * 0.4], [0, low], [r * 0.62, low - r * 0.4], [r * 0.82, low - r * 1.1]], 3, 'straw', 4));
    else for (const s of [-1, 1]) g.l(s * r * 0.8, -r * 0.8, s * r * 0.96, r * 0.4, 1.6, 'wood', 2);
  },
  bags: (g, { chest, rump }, way) => {
    const r = way === 'down' ? chest : rump;
    g.l(-r * 0.8, -3, r * 0.8, -3, 2, 'wood', 2);
    for (const s of [-1, 1]) g.over((g) => g.b(s > 0 ? r * 0.72 : -r * 0.72 - 7, -3, 7, 11, 'straw', s < 0 ? 4 : 3)).over((g) => g.b(s > 0 ? r * 0.68 : -r * 0.68 - 8, -4, 8, 4, 'wood', 3));
  },
};
const TACK: Scenery = Object.fromEntries(Object.entries(WEARERS).flatMap(([who, o]) => {
  const [w, h] = o.size;
  const low = Math.min(o.rump, o.chest);
  return Object.keys(side).flatMap((gear) => [
    ...([['', 1], ['.l', -1]] as const).map(([s, turn]) => [`${who}.${gear}${s}`, piece(w, h, (g) => void g.at(w / 2, h - 4 - o.leg - low, 0, [turn, 1], (g) => side[gear]!(g, o)), false)] as const),
    ...WAYS.map((way) => [`${who}.${gear}.${way}`, piece(w, h, (g) => void g.at(w / 2, h - 4 - o.leg - (way === 'down' ? o.chest : o.rump) * 0.72 - o.long * 0.15, 0, 1, (g) => facingGear[gear]!(g, o, way)), false)] as const),
  ]);
}));

// ---- Goods -------------------------------------------------------------------------------------------------------------------
const ITEMS: Scenery = {
  egg: piece(32, 32, (g) => void g.over((g) => g.m([[16, 19, 8, 9], [16, 14, 6, 8]], 'skin', 3, 5)).d('skin', 2, [13, 21], [18, 17], [15, 14], [20, 22]), false),
  milk: piece(32, 32, (g) => void g.over((g) => g.p([[10, 27], [8, 14], [12, 9], [20, 9], [24, 14], [22, 27]], 'steel', 3)).over((g) => g.b(11, 5, 10, 5, 'steel', 4)).p([[10, 15], [13, 11], [19, 11], [22, 15]], 'bone', 5, 0).f(11, 20, 4, 1, 'steel', 5).over((g) => g.c([[10, 13], [6, 16], [8, 21]], 1.6, 'steel', 4)), false),
  manure: piece(32, 32, (g) => void g.over((g) => g.m([[16, 23, 12, 5], [14, 18, 8, 5], [17, 13, 5, 4]], 'hair', 1, 3)).l(7, 22, 13, 20, 1, 'straw', 4).l(17, 24, 24, 22, 1, 'straw', 5).l(14, 15, 20, 17, 1, 'straw', 4).l(11, 26, 16, 25, 1, 'straw', 3), false),
  tomme: piece(32, 32, (g) => void g.over((g) => g.p([[4, 15], [16, 10], [28, 15], [28, 22], [16, 27], [4, 22]], 'wood', 4)).p([[4, 15], [16, 10], [28, 15], [16, 20]], 'straw', 4, 0).over((g) => g.p([[16, 20], [28, 15], [28, 22], [16, 27]], 'straw', 5)).f(20, 20, 2, 2, 'straw', 3).f(25, 18, 1, 2, 'straw', 3), false),
  waffle: piece(32, 32, (g) => { g.over((g) => g.at(16, 17, -12, 1, (g) => g.b(-11, -9, 22, 18, 'lamp', 3))).at(16, 17, -12, 1, (g) => { for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) g.b(-9 + x * 5, -7 + y * 5.4, 3.4, 3.6, 'wood', 3, -1); }).d('bone', 5, [12, 10], [17, 8], [22, 12], [9, 17], [15, 15], [19, 20]); }, false),
  saddle: piece(32, 32, (g) => void g.over((g) => g.p([[6, 12], [13, 15], [22, 14], [27, 8], [28, 17], [22, 24], [10, 24], [5, 18]], 'rust', 3)).p([[7, 13], [13, 16], [22, 15], [26, 11], [25, 17], [9, 18]], 'rust', 4, 0).l(15, 23, 15, 28, 1.4, 'wood', 2).o(15, 28, 2, 1.8, 1, 'steel', 4), false),
  harness: piece(32, 32, (g) => void g.over((g) => g.o(16, 15, 8, 11, 4, 'straw', 4)).over((g) => g.b(9, 8, 3, 6, 'wood', 2)).over((g) => g.b(20, 8, 3, 6, 'wood', 2)).c([[9, 21], [5, 26], [12, 28]], 1.6, 'wood', 3).c([[23, 21], [27, 26], [20, 28]], 1.6, 'wood', 3), false),
  'pack-bags': piece(32, 32, (g) => void g.over((g) => g.b(10, 7, 12, 4, 'wood', 2)).over((g) => g.b(3, 10, 12, 17, 'straw', 3)).over((g) => g.b(17, 10, 12, 17, 'straw', 4)).over((g) => g.p([[3, 9], [15, 9], [14, 16], [4, 16]], 'wood', 3)).over((g) => g.p([[17, 9], [29, 9], [28, 16], [18, 16]], 'wood', 4)).f(8, 15, 2, 4, 'lamp', 4).f(22, 15, 2, 4, 'lamp', 5), false),
};

// ---- Yard --------------------------------------------------------------------------------------------------------------------
const hay = (g: Pic, x: number, y: number, w: number, h: number): void => {
  g.over((g) => g.m([[x + w * 0.3, y, w * 0.34, h], [x + w * 0.7, y - 1, w * 0.34, h]], 'straw', 2, 4));
  for (let i = 0; i < w / 3; i++) g.l(x + i * 3, y + 1, x + i * 3 + ((i * 7) % 5) - 2, y - h + 1 - ((i * 5) % 3), 1, 'straw', 3 + (i % 3));
};
const rackOf = (full: boolean): Scenery[string] => piece(64, 46, (g) => {
  for (const x of [9, 55]) g.over((g) => g.l(x, 42, x, 14, 4, 'wood', 2));
  if (full) hay(g, 8, 20, 48, 8);
  g.over((g) => g.b(5, 27, 54, 11, 'wood', 3)).f(6, 32, 52, 1, 'wood', 2);
  for (let x = 11; x < 56; x += 7) g.over((g) => g.l(x, 29, x + 1, 14, 2, 'wood', 4));
  g.over((g) => g.l(5, 14, 59, 14, 3, 'wood', 4));
});
const tub = (level: number): Scenery[string] => piece(64, 36, (g) => {
  g.over((g) => g.p([[3, 12], [61, 12], [56, 32], [8, 32]], 'wood', 3)).over((g) => g.p([[5, 9], [59, 9], [57, 18], [7, 18]], 'wood', 1));
  if (level) g.p([[6, 17 - level * 2], [58, 17 - level * 2], [57, 18], [7, 18]], 'woad', 3, 0).l(12, 16 - level, 24, 16 - level, 1, 'woad', 5).l(36, 17 - level, 50, 17 - level, 1, 'woad', 4);
  g.f(5, 24, 53, 2, 'steel', 3).f(9, 18, 2, 14, 'wood', 2).f(54, 18, 2, 14, 'wood', 2);
});
const STRUCTURES: Scenery = {
  'hay-rack': rackOf(true), 'hay-rack.1': rackOf(false),
  'water-trough': tub(3), 'water-trough.0': tub(0), 'water-trough.1': tub(1), 'water-trough.2': tub(2), 'water-trough.3': tub(3),
  'field-shelter': piece(108, 92, (g) => {
    g.over((g) => g.p([[8, 42], [100, 42], [100, 84], [8, 84]], 'wood', 1, 0));
    for (let x = 12; x < 98; x += 8) g.f(x, 44, 1, 38, 'wood', 0);
    g.p([[10, 84], [98, 84], [90, 74], [18, 74]], 'straw', 2, 0).l(20, 80, 34, 78, 1, 'straw', 4).l(50, 82, 66, 79, 1, 'straw', 4).l(74, 79, 84, 82, 1, 'straw', 3);
    for (const x of [8, 54, 100]) g.over((g) => g.l(x, 88, x, 40, 5, 'wood', 3));
    g.over((g) => g.p([[2, 46], [14, 12], [94, 12], [106, 46]], 'straw', 3));
    for (let y = 0; y < 4; y++) for (let x = 0; x < 15; x++) g.l(9 + x * 6.4 - y * 1.6 + 4, 16 + y * 8, 8 + x * 6.4 - y * 1.9 + 4, 22 + y * 8, 1, 'straw', 2 + ((x * 3 + y) % 3));
    g.over((g) => g.l(13, 11, 95, 11, 4, 'wood', 4));
  }),
  'straw-skep': piece(36, 44, (g) => {
    g.over((g) => g.b(4, 33, 28, 4, 'wood', 3)).l(8, 37, 7, 41, 3, 'wood', 2).l(28, 37, 29, 41, 3, 'wood', 2);
    g.over((g) => g.m([[18, 26, 12, 9], [18, 17, 9.6, 10], [18, 10, 5, 5]], 'straw', 2, 4));
    for (const [y, r] of [[30, 11], [25, 12], [20, 11], [15, 8.4], [11, 5.4]] as const) g.c([[18 - r, y - 1], [18, y + 1.4], [18 + r, y - 1]], 1, 'straw', 1);
    g.over((g) => g.e(18, 30, 3, 2.6, 'coal', 0, 1)).f(23, 28, 2, 1, 'lamp', 5).f(11, 23, 2, 1, 'lamp', 5).f(25, 15, 2, 1, 'lamp', 4);
  }),
  kennel: piece(44, 46, (g) => {
    g.over((g) => g.b(7, 20, 30, 21, 'rust', 3));
    for (const y of [26, 32]) g.f(8, y, 28, 1, 'rust', 2);
    g.over((g) => g.p([[2, 23], [22, 4], [42, 23], [38, 26], [22, 11], [6, 26]], 'wood', 4)).over((g) => g.m([[22, 32, 7.4, 8], [22, 36, 7.4, 6]], 'coal', 0, 1)).f(15, 38, 14, 3, 'straw', 3).l(16, 38, 22, 37, 1, 'straw', 5);
    g.over((g) => g.b(15, 18, 15, 5, 'bone', 4)).f(17, 20, 2, 1, 'coal', 1).f(20, 20, 2, 1, 'coal', 1).f(26, 20, 2, 1, 'coal', 1);
  }),
  'pigeon-loft': piece(76, 112, (g) => {
    for (const x of [14, 62]) g.over((g) => g.l(x, 107, x, 74, 6, 'wood', 2));
    g.over((g) => g.l(14, 90, 62, 104, 2.4, 'wood', 2)).over((g) => g.l(14, 104, 62, 90, 2.4, 'wood', 3));
    g.over((g) => g.b(8, 38, 60, 40, 'bone', 3));
    for (let y = 44; y < 78; y += 6) g.f(9, y, 58, 1, 'bone', 2);
    for (const [x, y] of [[16, 45], [32, 45], [48, 45], [16, 60], [32, 60], [48, 60]] as const) g.over((g) => g.m([[x + 5, y + 4, 5, 4.6], [x + 5, y + 7, 5, 4]], 'coal', 0, 1)).over((g) => g.b(x - 1, y + 10, 12, 2, 'wood', 4));
    g.over((g) => g.p([[2, 42], [18, 10], [58, 10], [74, 42]], 'rust', 2));
    for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) g.l(17 + x * 5.4 - y * 2.4, 14 + y * 6, 19 + x * 5.4 - y * 2.4, 14 + y * 6, 1, 'rust', 3 + ((x + y) % 2));
    g.over((g) => g.l(18, 9, 58, 9, 4, 'rust', 4));
    // Two of them are home.
    g.over((g) => g.m([[37, 50, 3, 3.4], [37, 47, 2, 2]], 'steel', 3, 5)).d('coal', 0, [36, 46]).over((g) => g.m([[52, 6, 4, 2.6], [56, 4, 2, 2]], 'bone', 4, 5));
  }),
};
const named = (collection: string, of: Scenery): Sprites => Object.fromEntries(Object.entries(of).map(([k, p]) => [`${collection}.${k}`, p]));
export const SPRITES: Sprites = { ...named('items', ITEMS), ...named('structures', STRUCTURES), ...named('animals', { ...ANIMALS, ...TACK }) };
