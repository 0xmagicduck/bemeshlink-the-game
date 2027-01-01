import type { Ramp } from '@bml/shared/rules/f-art/index';
import { type Draw, type Pic, type Point } from './draw.ts';
import { type Scenery, mast, piece, tyre } from './scenery.ts';

/**
 * What lives and what rolls, from the side, looking right. Every drawing is made twice, the second time turned round: the light
 * stays at the top left. 0,0 is the ground under the middle of the body.
 */
export type Pose = { /** One of four drawings of a step, 0 standing */ step: number; /** 0 gathers itself, 1 strikes */ act?: 0 | 1; /** Breathes, looks around */ rest?: boolean; dead?: boolean };
type Creature = { w: number; h: number; paint: (g: Pic, pose: Pose) => void; /** Half of its shadow */ wide?: number; flies?: boolean; /** Steps drawn, 4 unless it rolls */ steps?: number };
const POSES: Record<string, Pose> = {
  '': { step: 0 }, '.rest': { step: 0, rest: true }, '.walk.1': { step: 1 }, '.walk.2': { step: 2 }, '.walk.3': { step: 3 }, '.attack.0': { step: 0, act: 0 }, '.attack.1': { step: 1, act: 1 }, '.dead': { step: 0, dead: true },
};
export const turned = (key: string, { w, h, paint, wide = w * 0.3, flies, steps = 4 }: Creature): Scenery =>
  Object.fromEntries(
    Object.entries(POSES).filter(([, p]) => p.step < steps || p.act !== undefined).flatMap(([state, pose]) =>
      ([['', 1], ['.l', -1]] as const).map(([side, s]) => [
        `${key}${state}${side}`,
        piece(w, h, (g) => void g.at(w / 2, h - 4, 0, [s, 1], (g) => paint(g, pose)), flies && !pose.dead ? [w / 2, h - 3, wide * 0.6, 2] : [w / 2 + 1, h - 3.5, wide, Math.min(1.6 + wide / 10, 5)]),
      ]),
    ),
  );

// ---- On four legs -----------------------------------------------------------------------------------------------------------------------
type Beast = {
  coat: Ramp; tone?: number; /** Of its head, when it differs */ mask?: [Ramp, number]; belly?: [Ramp, number];
  /** Length of the body, height of its belly over the ground, thickness at the rump and at the chest */
  long: number; leg: number; rump: number; chest: number;
  /** From the chest to the head, and its size */
  neck: Point; head: number; snout: number; snoutRamp?: [Ramp, number];
  ears?: 'point' | 'long' | 'round' | 'tuft' | 'drop' | 'side'; tail?: 'brush' | 'scut' | 'thin' | 'tuft' | 'hang' | 'none';
  feet?: [Ramp, number]; thick?: number; eye?: [Ramp, number];
  /** On the head, whose middle is 0,0 */
  crown?: Draw;
  /** On the body, whose middle is 0,0 */
  over?: (g: Parameters<Draw>[0], dead?: boolean) => void;
  size?: readonly [number, number]; hop?: boolean;
};
const beast = (o: Beast): Creature => {
  const { coat, tone = 3, long, leg, rump, chest, neck, head, snout, thick = 3, feet = ['coal', 2], hop } = o;
  const [w, h] = o.size ?? [Math.ceil(long * 1.25 + head * 2 + snout * 2 + 16), Math.ceil(leg + Math.max(rump, chest) * 2 + Math.max(-neck[1], 0) + head + 12)];
  return {
    w, h, wide: long / 2 + 3,
    paint: (g, { step, act, rest, dead }) => {
      if (dead) {
        // On its side, its legs towards us, its head on the ground.
        const back = -leg * 0.5;
        g.at(long / 2 + neck[0] * 0.6 + head * 0.4, back - head * 0.5, 28, 1, (g) => skull(g, o, false, true));
        g.over((g) => g.m([[-long / 2 + rump, back - rump * 0.5, rump * 1.1, rump * 0.85], [0, back - rump * 0.5, long * 0.36, rump * 0.75], [long / 2 - chest * 0.8, back - chest * 0.5, chest * 1.1, chest * 0.85]], coat, tone - 2, tone + 1));
        g.at(0, back - chest * 0.5, 0, [1, 0.8], (g) => o.over?.(g, true));
        for (const [x, y] of [[-long * 0.36, -2], [-long * 0.24, 0], [long * 0.2, -2], [long * 0.32, 0]] as const) g.over((g) => g.c([[x, back - 1], [x + leg * 0.35, back * 0.45 + y * 0.5], [x + leg * 0.75, y]], thick, coat, tone - 1).e(x + leg * 0.75, y, thick * 0.6, thick * 0.45, ...feet));
        return;
      }
      const up = hop ? [0, -3, -5, -2][step]! : step % 2 ? -1 : 0;
      const [bx, by] = [act === 0 ? -2 : act === 1 ? long * 0.1 : 0, -leg - Math.min(rump, chest) + up + (act === 0 ? 1.4 : rest ? 0.6 : 0)];
      const stride = leg * (hop ? 0.7 : 0.42);
      const swing = [0, 1, 0, -1][step]!;
      const limb = (x: number, s: number, hind: boolean, far: boolean): void => {
        const lift = !hop && step % 2 === 0 && step && s > 0 ? 1.6 : hop && step ? 2.5 : 0;
        const top: Point = [bx + x, by + (hind ? rump : chest) * 0.3];
        const reach = act === 1 ? (hind ? -stride : stride * 1.2) : hop && step ? (hind ? -stride : stride) * (step === 2 ? 0.5 : 1) : s * swing * stride;
        const foot: Point = [x + bx * 0.4 + reach, -lift - (act === 1 && !hind ? leg * 0.25 : 0)];
        const bend = hind ? -thick * 0.5 - leg * 0.06 : thick * 0.25;
        g.over((g) => {
          g.c([top, [(top[0] + foot[0]) / 2 + bend, (top[1] + foot[1]) / 2], [foot[0] + (hind ? 0.5 : 0), foot[1] - 1.6]], thick, coat, tone - (far ? 2 : 1));
          g.b(foot[0] - thick * 0.45, foot[1] - 2, thick + 1, 2, feet[0], feet[1] - (far ? 1 : 0), 0);
        });
      };
      const [back, front] = [-long / 2 + rump * 0.9, long / 2 - chest * 0.7];
      limb(back + 2.5, -1, true, true);
      limb(front + 2, 1, false, true);
      tail(g, o, bx - long / 2, by, step, rest || act !== undefined);
      g.over((g) => {
        const neckAt = (k: number): readonly [number, number, number, number] => [bx + front + neck[0] * k, by - chest * 0.2 + neck[1] * k, chest * (0.9 - k * 0.42), chest * (0.9 - k * 0.38)];
        g.m([[bx + back, by, rump * 1.05, rump], [bx + (back + front) / 2, by + 0.4, (front - back) * 0.62, (rump + chest) * 0.47], [bx + front, by, chest * 1.05, chest], ...(act === undefined ? [neckAt(0.35), neckAt(0.75)] : [neckAt(0.3)])], coat, tone - 2, tone + 1);
        if (o.belly) g.m([[bx + (back + front) / 2, by + (rump + chest) * 0.36, (front - back) * 0.6, chest * 0.3], [bx + front + chest * 0.3, by + chest * 0.45, chest * 0.5, chest * 0.45]], o.belly[0], o.belly[1] - 1, o.belly[1]);
      });
      g.at(bx, by, 0, 1, (g) => o.over?.(g));
      limb(back, 1, true, false);
      limb(front, -1, false, false);
      const drop = act === 0 ? [1, head * 0.9] : act === 1 ? [head * 0.35, chest * 0.3] : rest ? [0.6, 1] : [0, 0];
      g.at(bx + front + neck[0] + drop[0]!, by + neck[1] + drop[1]!, act === 1 ? 6 : act === 0 ? 14 : 0, 1, (g) => skull(g, o, act === 1, !!hop && (step > 0 || act !== undefined)));
    },
  };
};
const ramp = (r: Ramp, tone: number): [Ramp, number, number] => [r, tone - 2, tone + 1];
function skull(g: Pic, { mask, coat: fur, tone: fair = 3, head: r, snout, snoutRamp, ears = 'point', eye = ['coal', 0], crown }: Beast, open: boolean, back = false): void {
  const [coat, tone] = mask ?? [fur, fair];
  const ear = (dx: number, far: boolean): void => {
    const t = tone - (far ? 1 : 0);
    if (ears === 'point') g.over((g) => g.p([[dx - r * 0.45, -r * 0.5], [dx - r * 0.1, -r * 1.7], [dx + r * 0.4, -r * 0.6]], coat, t));
    // Up when it listens, laid back when it runs, with the dark of their hollow.
    if (ears === 'long') {
      const tip: Point = back ? [dx - r * 2.1, -r * 1.2] : [dx - r * 0.5, -r * 2.8];
      g.over((g) => g.c([[dx, -r * 0.5], [(dx + tip[0]) / 2 - r * 0.1, (tip[1] - r * 0.5) / 2], tip], r * 0.64, coat, t)).c([[dx - r * 0.1, -r * 0.9], [(dx + tip[0]) / 2, (tip[1] - r * 0.6) / 2]], 1, coat, t - 2);
    }
    if (ears === 'round') g.over((g) => g.e(dx - r * 0.1, -r * 0.85, r * 0.4, r * 0.4, coat, t - 1, t + 1));
    if (ears === 'tuft') g.over((g) => g.p([[dx - r * 0.45, -r * 0.5], [dx - r * 0.1, -r * 1.5], [dx + r * 0.4, -r * 0.6]], coat, t)).l(dx - r * 0.1, -r * 1.4, dx - r * 0.15, -r * 2, 1, 'coal', 1);
    if (ears === 'drop') g.over((g) => g.p([[dx - r * 0.5, -r * 0.6], [dx + r * 0.1, -r * 0.7], [dx - r * 0.1, r * 0.5], [dx - r * 0.7, r * 0.3]], coat, t - 1));
    if (ears === 'side') g.over((g) => g.p([[dx + r * 0.1, -r * 0.4], [dx - r * 0.3, -r * 0.9], [dx - r * 1.5, -r * 1.1], [dx - r * 0.7, -r * 0.2]], coat, t));
  };
  if (ears !== 'drop') ear(r * 0.35, true);
  g.over((g) => {
    if (open) g.p([[r * 0.3, r * 0.3], [r * 0.8 + snout, r * 0.5], [r * 0.6 + snout * 0.9, r * 1.05], [r * 0.1, r * 0.8]], 'flesh', 1, 0);
    g.m([[0, 0, r, r * 0.92], [r * 0.45 + snout * 0.3, r * 0.2, r * 0.45 + snout * 0.55, r * 0.6], [r * 0.5 + snout * 0.75, r * 0.26 - (open ? 1 : 0), snout * 0.5, r * 0.46]], ...ramp(coat, tone));
    if (snoutRamp) g.m([[r * 0.4 + snout * 0.5, r * 0.5, snout * 0.75, r * 0.4]], snoutRamp[0], snoutRamp[1] - 1, snoutRamp[1]);
    if (open) g.d('bone', 5, [r * 0.5 + snout * 0.5, r * 0.55], [r * 0.5 + snout * 0.9, r * 0.5]);
  });
  const s = r > 6 ? 2 : 1;
  g.f(r * 0.5 + snout * 1.1 - 1, r * 0.06, s + 1, s, 'coal', 0);
  g.f(r * 0.3, -r * 0.25, s, s, eye[0], eye[1]);
  if (s === 1) g.d(eye[0], eye[1], [Math.round(r * 0.3), Math.round(-r * 0.25)]);
  ear(-r * 0.2, false);
  crown?.(g);
}
function tail(g: Pic, { coat, tone = 3, rump: r, tail: kind = 'hang', belly }: Beast, x: number, y: number, step: number, up: boolean): void {
  const w = [0, 1, 0, -1][step]! + (up ? -1.5 : 0);
  if (kind === 'brush') g.over((g) => g.m([[x - 1, y, r * 0.5, r * 0.45], [x - r * 0.8, y + r * 0.3 + w, r * 0.75, r * 0.5], [x - r * 1.5, y + r * 0.7 + w, r * 0.55, r * 0.4]], ...ramp(coat, tone))).e(x - r * 1.75, y + r * 0.8 + w, r * 0.32, r * 0.3, belly?.[0] ?? 'bone', 3, 5);
  if (kind === 'scut') g.over((g) => g.e(x + 0.5, y - r * 0.4, r * 0.42, r * 0.42, 'bone', 4, 5));
  if (kind === 'thin') g.over((g) => g.c([[x + 2, y], [x - r, y + r * 0.3 + w], [x - r * 2, y - r * 0.2 + w]], 1.2, 'flesh', 4));
  if (kind === 'tuft') g.over((g) => g.c([[x + 2, y - r * 0.3], [x - r * 0.5, y + r * 0.2], [x - r * 0.5 + w, y + r]], 1.4, coat, tone)).over((g) => g.e(x - r * 0.5 + w, y + r * 1.1, 1.6, 2, coat, tone - 2, tone - 1));
  if (kind === 'hang') g.over((g) => g.c([[x + 2, y - r * 0.2], [x - r * 0.4, y + r * 0.5 + w], [x - r * 0.5, y + r * 1.3 + w]], r * 0.34, coat, tone));
}
/** A branch of horn on each side, the far one in the dark. */
const antlers = (ramp: Ramp, s: number): Draw => (g) => {
  for (const [dx, t] of [[1.4, 2], [-1, 4]] as const) g.over((g) => g.c([[dx, -4], [dx - 3 * s, -10 * s], [dx - 1 * s, -17 * s], [dx + 2 * s, -21 * s]], 1.8, ramp, t).c([[dx - 2.6 * s, -8 * s], [dx + 3 * s, -11 * s]], 1.2, ramp, t).c([[dx - 2 * s, -13 * s], [dx - 6 * s, -18 * s]], 1.2, ramp, t).c([[dx - 1 * s, -16 * s], [dx + 5 * s, -17 * s]], 1.2, ramp, t));
};
const fur = (ramp: Ramp, tone: number, ...at: readonly (readonly [number, number, number])[]): Draw => (g) => at.forEach(([x, y, l]) => void g.l(x, y, x - l, y + 1, 1, ramp, tone));
const tusks: Draw = (g) => void g.over((g) => g.c([[5, 3.4], [7.5, 2], [8, -1.5]], 1.4, 'bone', 5));
const BEASTS: Record<string, Creature> = {
  hare: beast({ coat: 'wood', tone: 4, belly: ['bone', 4], long: 15, leg: 4.5, rump: 5, chest: 3.8, neck: [4, -4], head: 3.4, snout: 1.8, ears: 'long', tail: 'scut', thick: 2, feet: ['wood', 3], hop: true, size: [38, 36] }),
  rabbit: beast({ coat: 'stone', tone: 3, belly: ['bone', 3], long: 12, leg: 3, rump: 5, chest: 4, neck: [3, -3], head: 3.6, snout: 1.2, ears: 'long', tail: 'scut', thick: 2, feet: ['stone', 3], hop: true, size: [34, 33] }),
  'roe-deer': beast({ coat: 'rust', tone: 3, belly: ['straw', 4], long: 24, leg: 13, rump: 6, chest: 5.5, neck: [6, -9], head: 4, snout: 3.4, ears: 'side', tail: 'scut', thick: 2.2, crown: (g) => void g.over((g) => g.l(1, -3.5, 2, -9, 1.2, 'bone', 3).l(-1, -3.5, -1.4, -9, 1.2, 'bone', 4)) }),
  'feral-sheep': beast({ coat: 'bone', tone: 4, mask: ['coal', 3], eye: ['lamp', 5], long: 27, leg: 7, rump: 9, chest: 9, neck: [7, -3], head: 4.4, snout: 3, ears: 'side', tail: 'none', thick: 2.6, feet: ['coal', 2], over: (g) => { for (const [x, y] of [[-9, -5], [-3, -7], [4, -6], [9, -3], [-11, 1], [-5, 0], [1, 1], [7, 3], [-7, 5], [0, 6]] as const) g.o(x, y, 3, 2.6, 1, 'bone', 2, 20, 200); }, crown: (g) => void g.over((g) => g.m([[-1, -3.4, 4, 2.8], [2, -3, 2.6, 2.2]], 'bone', 3, 5)) }),
  'red-stag': beast({ coat: 'wood', tone: 3, belly: ['straw', 3], long: 33, leg: 17, rump: 8, chest: 8.5, neck: [8, -12], head: 5, snout: 5, ears: 'side', tail: 'scut', thick: 2.8, crown: antlers('bone', 1), size: [88, 72], over: fur('wood', 1, [13, -5, 3], [15, -2, 3], [14, 2, 3], [11, 5, 3]) }),
  ibex: beast({ coat: 'straw', tone: 3, belly: ['bone', 4], long: 27, leg: 11, rump: 7.5, chest: 8, neck: [6, -7], head: 4.4, snout: 3.6, ears: 'side', tail: 'scut', thick: 3, size: [66, 58], crown: (g) => { for (const [dx, t] of [[2, 1], [-0.6, 3]] as const) g.over((g) => g.c([[dx, -3], [dx - 1, -11], [dx - 6, -17], [dx - 13, -17]], 2.6, 'bone', t)); for (const [x, y] of [[-3, -8], [-5, -12], [-9, -15]] as const) g.f(x, y, 2, 1, 'bone', 1); g.over((g) => g.p([[3, 3.4], [6, 4], [4, 8]], 'wood', 2)); } }),
  rat: beast({ coat: 'stone', tone: 2, long: 14, leg: 2.4, rump: 4.4, chest: 3.4, neck: [3.4, 0], head: 3, snout: 2.8, snoutRamp: ['flesh', 4], ears: 'round', tail: 'thin', thick: 1.6, feet: ['flesh', 4], eye: ['lamp', 4], size: [38, 20] }),
  fox: beast({ coat: 'rust', tone: 3, belly: ['bone', 4], long: 21, leg: 7.5, rump: 5, chest: 5, neck: [5, -5], head: 4.2, snout: 3.8, snoutRamp: ['bone', 5], ears: 'point', tail: 'brush', thick: 2.2, feet: ['coal', 2], size: [60, 36] }),
  'feral-dog': beast({ coat: 'straw', tone: 3, belly: ['bone', 4], long: 24, leg: 9, rump: 5.6, chest: 6.4, neck: [5.5, -6.5], head: 5, snout: 4, ears: 'drop', tail: 'hang', thick: 2.8, feet: ['straw', 4], over: (g) => void g.m([[-4, -3, 7, 3.4], [-9, -1, 4, 4]], 'wood', 2, 3).over((g) => g.l(13.4, -5.4, 12, 1, 2, 'woad', 4)).d('lamp', 5, [13, 1]) }),
  wolf: beast({ coat: 'steel', tone: 3, belly: ['bone', 4], long: 29, leg: 11, rump: 6.6, chest: 8, neck: [6.5, -6], head: 5.4, snout: 5, snoutRamp: ['bone', 4], ears: 'point', tail: 'brush', thick: 3, feet: ['steel', 3], eye: ['lamp', 5], over: fur('steel', 1, [-3, -6, 4], [3, -7, 4], [9, -6, 4], [7, -3, 3], [1, -3, 3], [-8, -3, 3]) }),
  'white-wolf': beast({ coat: 'bone', tone: 4, belly: ['bone', 5], long: 30, leg: 11.5, rump: 7, chest: 8.4, neck: [6.5, -6], head: 5.6, snout: 5, ears: 'point', tail: 'brush', thick: 3.2, feet: ['bone', 3], eye: ['woad', 3], over: fur('steel', 4, [-3, -6, 4], [3, -7, 4], [9, -6, 4], [7, -3, 3], [1, -3, 3], [-8, -3, 3]) }),
  boar: beast({ coat: 'wood', tone: 2, long: 29, leg: 7, rump: 8.4, chest: 10.4, neck: [9, 0], head: 6.6, snout: 5.6, snoutRamp: ['flesh', 3], ears: 'point', tail: 'tuft', thick: 3, feet: ['coal', 1], crown: tusks, over: (g) => { for (let x = -12; x < 13; x += 3) g.p([[x - 1.4, -8 - (x + 12) * 0.08], [x - 2.6, -12 - (x + 12) * 0.1], [x + 1.6, -8 - (x + 12) * 0.08]], 'coal', 2, 0); } }),
  lynx: beast({ coat: 'straw', tone: 4, belly: ['bone', 5], long: 25, leg: 10.5, rump: 7, chest: 6.6, neck: [5, -5.5], head: 5.4, snout: 2.6, snoutRamp: ['bone', 5], ears: 'tuft', tail: 'none', thick: 3.2, feet: ['straw', 4], eye: ['leaf', 5], over: (g) => void g.d('wood', 2, ...([[-9, -3], [-6, -5], [-3, -2], [0, -5], [3, -2], [6, -4], [-7, 1], [-1, 1], [-10, 2], [4, 2]] as const).flatMap(([x, y]) => [[x, y], [x + 1, y]] as const)), crown: (g) => void g.p([[-3, 1], [-4, 6], [-1, 4]], 'bone', 4, 0).p([[1, 3], [1, 7], [3, 4]], 'bone', 4, 0) }),
  'brown-bear': beast({ coat: 'wood', tone: 3, long: 41, leg: 9.5, rump: 12, chest: 13, neck: [11, -2.5], head: 8, snout: 5.4, snoutRamp: ['straw', 3], ears: 'round', tail: 'none', thick: 6.4, feet: ['coal', 2], over: fur('wood', 1, [-6, -9, 5], [3, -11, 5], [12, -9, 5], [8, -4, 4], [-2, -3, 4], [-12, -4, 4], [0, 4, 4], [13, 4, 4]) }),
};

// ---- Birds, and what crawls -----------------------------------------------------------------------------------------------------------------
type Bird = { body: [Ramp, number]; wing: [Ramp, number]; head: [Ramp, number]; beak: [Ramp, number]; flat?: boolean; tail: number; r: number; neck: number; extra?: Draw; legs?: [Ramp, number] };
const bird = ({ body, wing, head, beak, flat, tail: t, r, neck, extra, legs = ['lamp', 2] }: Bird): Creature => ({
  w: Math.ceil(r * 4 + t + 16), h: Math.ceil(r * 3 + neck + 14), wide: r * 1.2, flies: false,
  paint: (g, { step, act, rest, dead }) => {
    // On its side: one wing open behind it, feather by feather, its feet stiff, its neck loose on the ground.
    if (dead) {
      if (t > 8) for (const [lift, k] of [[-5, 0.8], [-1, 1]] as const) g.over((g) => { g.l(-r * 0.7, -r * 0.5, -r - t * k, lift, 3.4, wing[0], wing[1], 1.2); for (let i = 1; i < 4; i++) g.f(-r - t * k * i * 0.24, -r * 0.5 + (lift + r * 0.5) * i * 0.24 - 1, 1, 2, wing[0], 1); });
      else g.over((g) => g.p([[-r * 0.8, -r * 0.9], [-r - t, -3.4], [-r - t, -0.4], [-r * 0.7, 0]], wing[0], wing[1] - 1));
      for (const [deg, k] of [[84, 0.8], [106, 1], [128, 1.02], [150, 0.9]] as const) {
        const [x, y] = [Math.cos((deg * Math.PI) / 180) * r * 2.5 * k, -Math.sin((deg * Math.PI) / 180) * r * 2.2 * k];
        g.over((g) => g.l(r * 0.3, -r * 0.7, x, y - r * 0.5, 2.6, wing[0], wing[1] + (deg > 120 ? 1 : 0), 3.2).l(r * 0.3, -r * 0.7, x, y - r * 0.5, 1, wing[0], wing[1] - 1));
      }
      for (const x of [0.2, 0.75]) g.c([[r * x, -r], [r * (x + 0.45), -r * 1.75], [r * (x + 0.9), -r * 1.9]], 1.2, ...legs).c([[r * (x + 0.45), -r * 1.75], [r * (x + 0.5), -r * 2.15]], 1, ...legs);
      g.over((g) => g.m([[0, -r * 0.72, r * 1.3, r * 0.76], [r * 0.9, -r * 0.6, r * 0.7, r * 0.56]], body[0], body[1] - 1, body[1] + 1));
      g.over((g) => g.c([[r * 1.2, -r * 0.6], [r * 1.8, -r * 0.5], [r * 2.1, -r * 0.4]], r * 0.55, ...body));
      g.over((g) => g.p([[r * 2.6, -2.2], [r * 2.6 + 4, -0.6], [r * 2.6, 0]], ...beak, 0));
      return void g.over((g) => g.e(r * 2.35, -r * 0.42, r * 0.54, r * 0.48, head[0], head[1] - 1, head[1] + 1)).f(r * 2.3, -r * 0.5, 2, 1, head[0] === 'coal' ? 'bone' : 'coal', head[0] === 'coal' ? 4 : 0);
    }
    const air = act !== undefined || step % 2 === 1;
    const y = act !== undefined ? -r - 9 : -r - 4 - (step % 2);
    if (act === undefined) for (const s of [-1, 1]) g.l(s * 1.4, y + r * 0.7, s * 1.4 + (step ? s * (step - 2) * 2 : 0), -1, 1, ...legs).f(s * 1.4 + (step ? s * (step - 2) * 2 : 0), -1, 3, 1, ...legs);
    // A few long feathers, barred; or a short fan.
    if (t > 8) for (const [lift, k, far] of [[1, 0.72, 1], [-4, 0.86, 1], [-2, 1, 0]] as const) g.over((g) => { g.l(-r * 0.7, y, -r - t * k, y + lift, 4, wing[0], wing[1] - far, 1.2); for (let i = 1; i < 4; i++) g.f(-r * 0.9 - t * k * i * 0.24, y + lift * i * 0.24 - 1, 1, 3, wing[0], 1); });
    else g.over((g) => g.p([[-r * 0.8, y - r * 0.3], [-r * 0.8, y + r * 0.5], [-r - t, y], [-r - t, y - 2]], wing[0], wing[1] - 1));
    g.over((g) => g.m([[0, y, r * 1.3, r], [r * 0.8, y - neck * 0.3, r * 0.6, r * 0.7], [r * 1.1, y - neck * 0.7, r * 0.42, r * 0.6]], body[0], body[1] - 2, body[1] + 1));
    if (act === undefined) g.over((g) => g.p([[r * 0.5, y - r * 0.5], [r * 0.6, y + r * 0.3], [-r * 0.6, y + r * 0.6], [-r * 1.5, y]], wing[0], wing[1]).l(r * 0.1, y + r * 0.2, -r * 1.1, y + r * 0.2, 1, wing[0], wing[1] - 2));
    else g.over((g) => g.p(act === 0 ? [[r * 0.6, y - r * 0.4], [-r * 0.6, y - r * 2.6], [-r * 1.4, y - r * 2.2], [-r * 0.8, y]] : [[r * 0.6, y - r * 0.4], [r * 0.2, y + r * 1.7], [-r * 1.2, y + r * 1.4], [-r * 0.8, y - r * 0.4]], wing[0], wing[1]).l(0, y - r * 0.2, -r * 0.8, y + (act === 0 ? -r * 1.8 : r), 1, wing[0], wing[1] - 2));
    const [hx, hy] = [r * 1.2 + (air && act === undefined ? 1 : 0), y - neck + (rest ? 2 : 0)];
    g.over((g) => g.p(flat ? [[hx + r * 0.3, hy - 0.6], [hx + r * 1.1, hy + 0.6], [hx + r * 1.1, hy + 2], [hx + r * 0.3, hy + 1.6]] : [[hx + r * 0.3, hy - 1.4], [hx + r * 1, hy + 0.8], [hx + r * 0.3, hy + 1.4]], ...beak));
    g.over((g) => g.e(hx, hy, r * 0.52, r * 0.5, head[0], head[1] - 1, head[1] + 1)).d(head[0] === 'coal' ? 'bone' : 'coal', head[0] === 'coal' ? 5 : 0, [hx + r * 0.1, hy - 1]);
    g.at(hx, hy, 0, 1, (g) => extra?.(g));
  },
});
const CRAWLERS: Record<string, Creature> = {
  pheasant: bird({ body: ['rust', 3], wing: ['wood', 4], head: ['verdi', 2], beak: ['bone', 4], tail: 16, r: 5.4, neck: 7.5, extra: (g) => void g.f(0, -1, 2, 2, 'flesh', 3).f(-2, 2.4, 4, 1, 'bone', 5).d('coal', 0, [1, -2]) }),
  duck: bird({ body: ['stone', 4], wing: ['stone', 3], head: ['pine', 3], beak: ['lamp', 4], flat: true, tail: 4, r: 5.4, neck: 6, extra: (g) => void g.f(-2, 2.6, 4, 1, 'bone', 5) }),
  crow: bird({ body: ['coal', 3], wing: ['coal', 2], head: ['coal', 3], beak: ['coal', 4], tail: 6, r: 5, neck: 5, legs: ['coal', 4] }),
  'cave-bat': {
    w: 48, h: 44, wide: 10, flies: true,
    paint(g, { step, act, rest, dead }) {
      const y = dead ? -4 : rest ? -20 : -22 - (act === 1 ? -5 : 0);
      const lift = dead ? 3 : act === 0 ? -9 : act === 1 ? 7 : rest ? 4 : [-7, 0, 6, 0][step]!;
      for (const s of [1, -1]) g.over((g) => g.p([[s * 2, y - 2], [s * 10, y + lift - 3], [s * 20, y + lift], [s * 17, y + lift * 0.4 + 6], [s * 12, y + lift * 0.4 + 3], [s * 8, y + 7], [s * 2, y + 4]], 'plum', s > 0 ? 1 : 2)).l(s * 2, y - 1, s * 10, y + lift - 2, 1, 'plum', 3).l(s * 10, y + lift - 2, s * 12, y + lift * 0.4 + 3, 1, 'plum', 3);
      g.over((g) => g.p([[-4, y - 4], [-3, y - 9], [0, y - 5], [3, y - 9], [4, y - 4]], 'plum', 2)).over((g) => g.m([[0, y - 2, 4.4, 4], [0, y + 2, 3.6, 5]], 'coal', 2, 4)).d('lamp', 5, [-2, y - 3], [1, y - 3]).d('bone', 5, [-1, y], [1, y]);
    },
  },
  'shore-crab': {
    w: 54, h: 38, wide: 15,
    paint(g, { step, act, rest, dead }) {
      const y = -8 + (rest ? 1 : 0) + (dead ? 3 : 0);
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) g.over((g) => g.c([[s * 6, y + 1], [s * (10 + i * 2), y - 1 + i * 2], [s * (11 + i * 2.6) + [0, 1, 0, -1][(step + i) % 4]!, dead ? -2 : 0]], 1.6, 'verdi', s > 0 ? 2 : 3));
      for (const s of [1, -1]) {
        const raise = act === 0 ? -9 : act === 1 ? -3 : 0;
        const out = act === 1 ? 4 : 0;
        g.over((g) => g.c([[s * 8, y - 1], [s * (13 + out), y - 4 + raise * 0.5]], 2.4, 'verdi', 3)).over((g) => g.p([[s * (11 + out), y - 4 + raise], [s * (13 + out), y - 9 + raise], [s * (18 + out), y - 11 + raise], [s * (15.5 + out), y - 7 + raise], [s * (20 + out), y - 7 + raise], [s * (16 + out), y - 2 + raise]], 'verdi', 4));
      }
      g.over((g) => g.m([[0, y, 11, 6.4], [0, y - 2, 8, 5]], 'verdi', 1, 4)).f(-6, y + 3, 12, 1, 'bone', 4).d('verdi', 5, [-4, y - 3], [3, y - 4], [0, y - 1]);
      for (const s of [1, -1]) g.over((g) => g.l(s * 3, y - 5, s * 3.4, y - 8, 1, 'verdi', 3)).d('coal', 0, [s * 3 + (s > 0 ? 0 : -1), y - 9]);
    },
  },
  adder: {
    w: 60, h: 28, wide: 17,
    paint(g, { step, act, rest, dead }) {
      const s = [0, 1, 0, -1][step]! * 1.6;
      const lunge = act === 1 ? 8 : act === 0 ? -3 : 0;
      const rise = dead ? 0 : act === 0 ? -12 : act === 1 ? -7 : rest ? -4 : -5;
      const body: Point[] = act !== undefined ? [[-18, -2], [-10, -4], [-2, -2], [4, -4], [2, -7], [-6, -8], [-7, -11], [2, -11], [6 + lunge * 0.4, -9 + rise * 0.4], [9 + lunge, -3 + rise]] : [[-22, -2], [-15, -4 - s], [-8, -2], [-1, -5 + s], [6, -2.5], [11, -4 + rise * 0.3], [15, -2 + rise]];
      g.over((g) => g.c(body, 4.6, 'straw', 3)).c(body.map(([x, y]) => [x, y - 0.6] as const), 1.4, 'wood', 1);
      const [hx, hy] = body.at(-1)!;
      for (let i = 1; i < body.length - 1; i++) g.d('wood', 1, [body[i]![0] - 1, body[i]![1] - 2], [body[i]![0] + 1, body[i]![1] + 1]);
      g.over((g) => g.p([[hx - 3, hy - 2.6], [hx + 2, hy - 3.4], [hx + 7, hy - 0.6], [hx + 2, hy + 2], [hx - 3, hy + 1.6]], 'straw', 4)).d('rust', 4, [hx + 2, hy - 2]);
      if (!dead) g.l(hx + 7, hy, hx + 10, hy + (act === 1 ? 1 : 0), 1, 'flesh', 4).d('flesh', 4, [hx + 10, hy - 2], [hx + 10, hy + 1]);
    },
  },
  scorpion: {
    w: 52, h: 40, wide: 14,
    paint(g, { step, act, rest, dead }) {
      const k = [0, 1, 0, -1];
      for (const d of [3, 0]) for (let i = 0; i < 4; i++) g.over((g) => g.c([[-5 + i * 4 + d * 0.4, -4 - d * 0.3], [-9 + i * 6 + d * 0.4, -4 - d * 0.6], [-13 + i * 8 + k[(step + i) % 4]!, 1 - d * 0.5]], 1.4, 'lamp', d ? 1 : 2));
      const end: Point = dead ? [-20, -2] : act === 1 ? [13, -19] : act === 0 ? [-8, -28] : rest ? [-3, -20] : [-1, -24];
      const tail: Point[] = dead ? [[-7, -5], [-13, -4], end] : [[-7, -6], [-14, -10], [-15, rest ? -16 : -18], [-9, act === 1 ? -25 : rest ? -21 : -24], end];
      for (let i = 1; i < tail.length; i++) g.over((g) => g.l(...tail[i - 1]!, ...tail[i]!, 4 - i * 0.5, 'lamp', 2, 3.6 - i * 0.5));
      g.over((g) => g.e(end[0], end[1], 2.6, 2.4, 'lamp', 2, 4)).over((g) => g.p([[end[0] + 1, end[1] - 1.4], [end[0] + 5, end[1] + 3], [end[0] + 1, end[1] + 1.6]], 'coal', 3));
      g.over((g) => g.m([[-4, -5, 6, 3.6], [3, -5, 6, 4]], 'lamp', 0, 3)).f(-6, -7, 1, 4, 'lamp', 0).f(-3, -8, 1, 5, 'lamp', 0).f(0, -8, 1, 5, 'lamp', 0).d('coal', 0, [7, -7]);
      const [reach, wide] = [act === 1 ? 3 : 0, rest ? 1.6 : 0];
      for (const [dy, t] of [[-3, 1], [0, 3]] as const) g.over((g) => g.c([[7, -5 + dy], [12 + reach, -8 + dy]], 2, 'lamp', t)).over((g) => g.p([[11 + reach, -9 + dy], [15 + reach, -12 + dy], [20 + reach - wide, -10 + dy - wide], [16 + reach, -8.6 + dy], [20 + reach - wide, -6 + dy + wide], [14 + reach, -5 + dy]], 'lamp', t));
    },
  },
  'blind-salamander': {
    w: 78, h: 30, wide: 28,
    paint(g, { step, act, rest, dead }) {
      const s = [0, 1, 0, -1][step]! * 2;
      const fwd = act === 1 ? 5 : act === 0 ? -3 : 0;
      for (const [x, far] of [[-9, 1], [14, 1]] as const) g.over((g) => g.c([[x + 3, -7], [x + 6 - s, -4], [x + 5 - s, -1]], 2.6, 'flesh', 3 - far)).f(x + 4 - s, -1, 4, 1, 'flesh', 3 - far);
      g.over((g) => g.p([[-12, -10], [-24, -9 - s * 0.6], [-35, -5 + s], [-24, -3 - s * 0.6], [-12, -3]], 'flesh', 4).p([[-14, -10], [-26, -12 - s * 0.6], [-34, -6 + s], [-24, -8]], 'plum', 4, 0));
      g.over((g) => g.m([[-10, -7, 9, 5.4], [3, -7, 12, 6], [15 + fwd * 0.5, -7, 8, 5.4]], 'flesh', 3, 5));
      for (const x of [-10, -5, 0, 5, 10]) g.o(x, -6, 2, 4, 1, 'flesh', 3, 300, 420);
      for (const [x, y, t] of [[4, -13, 2], [7, -17, 3], [12, -18, 4]] as const) g.over((g) => g.c([[15 + fwd, -8], [(x + 15) / 2 + fwd - 1, (y - 8) / 2 - 1], [x + fwd, y]], 2, 'rust', t));
      g.over((g) => (act === 1 && g.p([[22 + fwd, -6], [33 + fwd, -3], [30 + fwd, 0], [20 + fwd, -2]], 'rust', 1, 0), g.m([[20 + fwd, -8 + (rest ? 1 : 0), 7, 5], [27 + fwd, -7 - (act === 1 ? 1.5 : 0), 5.4, 3.8]], 'flesh', 3, 5))).f(23 + fwd, -5 + (rest ? 1 : 0), 8, 1, 'flesh', 2).d('flesh', 3, [23 + fwd, -10]);
      if (!dead) for (const x of [-12, 12]) g.over((g) => g.c([[x, -6], [x + 3 + s, -3], [x + 1 + s, -0.6]], 3, 'flesh', 4)).f(x + s, -1, 5, 1, 'flesh', 4);
    },
  },
  seal: {
    w: 72, h: 38, wide: 24,
    paint(g, { step, act, rest, dead }) {
      const hump = [0, 2.4, 0, -1][step]!;
      const fwd = act === 1 ? 5 : 0;
      const up = dead ? 9 : act === 0 ? -4 : rest ? 3 : 0;
      g.over((g) => g.p([[-19, -7], [-29, -10 - hump], [-30, -5], [-27, -4], [-30, -1], [-20, -3]], 'steel', 2));
      g.over((g) => g.m([[-13, -6, 9, 5.4], [0, -8.4 - hump, 15, 8.4], [12 + fwd * 0.5, -11 + up * 0.5, 8.6, 9], [18 + fwd, -18 + up, 6.6, 6.4]], 'steel', 1, 4));
      g.m([[3, -3.4, 13, 3], [15 + fwd * 0.5, -6, 6, 5]], 'bone', 2, 3).d('steel', 1, [-6, -11 - hump], [-2, -13 - hump], [3, -11 - hump], [-10, -8], [7, -14], [-4, -8 - hump]);
      g.over((g) => g.m([[23 + fwd, -16 + up, 4, 3.2]], 'bone', 3, 5)).f(26 + fwd, -18 + up, 2, 2, 'coal', 0).f(20 + fwd, -21 + up, 2, 2, 'coal', 0);
      if (act === 1) g.p([[21, -13], [28 + fwd, -13], [25 + fwd, -9]], 'rust', 1, 0).d('bone', 5, [25 + fwd, -13]);
      g.over((g) => g.p([[6, -7], [11, -6], [13 + hump, 0], [3 + hump, 0]], 'steel', 2));
    },
  },
};

// ---- Machines -----------------------------------------------------------------------------------------------------------------------------------
const eye = (g: Pic, x: number, y: number, act?: number, rest = false): Pic => g.f(x, y, 2, 2, 'lamp', rest ? 2 : act === 1 ? 5 : 4);
const MACHINES: Record<string, Creature> = {
  'lawn-robot': {
    w: 46, h: 30, wide: 17, steps: 2,
    paint(g, { step, act, rest, dead }) {
      if (act !== undefined) g.over((g) => g.p([[14, -2], [22, -4], [22, -1]], 'steel', 5)).over((g) => g.p([[10, -1], [18, 1], [10, 1]], 'steel', 4));
      // It jolts over the tufts it cuts.
      g.at(0, -(step % 2), 0, 1, (g) => {
        g.over((g) => g.p([[-17, -4], [-16, -11], [-8, -16], [6, -16], [15, -10], [17, -4]], 'leaf', 3)).p([[-14, -11], [-7, -15], [5, -15], [10, -12]], 'leaf', 5, 0).f(-17, -5, 34, 1, 'coal', 2);
        g.over((g) => g.b(-5, -19, 10, 5, 'coal', 3))
          .f(-3, -18, 6, 3, dead ? 'coal' : rest ? 'lamp' : 'verdi', dead ? 1 : rest ? 2 : 4).f(-2, -17, rest ? 2 : 4, 1, dead ? 'coal' : rest ? 'lamp' : 'verdi', dead ? 1 : 5);
        eye(g, 12, -9, act, rest);
      });
      tyre(g, -9, 6, step);
      tyre(g, 11, 3.6, step);
      for (const [x, y] of step % 2 ? ([[15, -1], [18, -3], [-20, -2]] as const) : ([[16, -2], [19, -1], [-18, -1]] as const)) g.p([[x, y + 1], [x + 1, y - 3], [x + 2, y + 1]], 'leaf', 4, 0);
    },
  },
  'parcel-drone': {
    w: 62, h: 52, wide: 15, flies: true,
    paint(g, { step, act, rest, dead }) {
      const y = dead ? -9 : -32 + (step % 2) + (rest ? 2 : 0) + (act === 1 ? 6 : act === 0 ? -3 : 0);
      for (const x of [-20, 20]) {
        g.over((g) => g.l(x * 0.4, y, x, y - 4, 2.4, 'steel', 3)).over((g) => g.b(x - 2, y - 8, 4, 5, 'coal', 3));
        // One sees them stop, or nearly.
        if (rest) g.f(x - 3, y - 9, 7, 1, 'steel', 5).f(x - 1, y - 10, 2, 1, 'steel', 4);
        else if (step % 2) g.f(x - 8, y - 9, 16, 1, 'steel', 5).f(x - 4, y - 10, 8, 1, 'steel', 4);
        else g.f(x - 6, y - 10, 12, 1, 'steel', 5).f(x - 9, y - 9, 6, 1, 'steel', 4).f(x + 3, y - 9, 6, 1, 'steel', 4);
      }
      g.over((g) => g.m([[0, y, 12, 6.4], [4, y - 1, 9, 5.4]], 'steel', 2, 5)).f(-8, y + 1, 15, 1, 'woad', 3);
      g.over((g) => g.e(10, y + 1, 3, 3, 'coal', 1, 3));
      eye(g, 10, y, act, rest);
      g.l(-6, y + 6, -6, y + 10, 1, 'coal', 4).l(6, y + 6, 6, y + 10, 1, 'coal', 4).over((g) => g.b(-8, y + 9, 16, 11, 'wood', 4)).f(-1, y + 9, 3, 11, 'straw', 4).f(-6, y + 15, 4, 2, 'bone', 5);
    },
  },
  'street-sweeper': {
    w: 80, h: 54, wide: 30, steps: 2,
    paint(g, { step, act, rest, dead }) {
      g.over((g) => g.p([[-28, -8], [-28, -33], [-4, -38], [6, -38], [6, -8]], 'lamp', 3)).f(-25, -18, 28, 3, 'coal', 2).f(-24, -30, 1, 9, 'lamp', 1).f(-19, -31, 1, 10, 'lamp', 1).f(-14, -32, 1, 11, 'lamp', 1);
      g.over((g) => g.p([[6, -8], [6, -40], [20, -40], [27, -22], [27, -8]], 'bone', 4)).p([[10, -24], [10, -37], [18, -37], [23, -24]], dead ? 'coal' : 'woad', dead ? 1 : 2, 0);
      if (!dead) g.p([[10, -24], [10, -37], [14, -37], [12, -24]], 'woad', 4, 0);
      g.over((g) => g.b(9, -44, 7, 4, 'lamp', dead || rest ? 1 : 5));
      eye(g, 24, -16, act, rest);
      g.f(-28, -9, 55, 3, 'coal', 2);
      tyre(g, -18, 7, step);
      tyre(g, 10, 6, step);
      const bx = 27 + (act === 1 ? 4 : act === 0 ? -2 : rest ? -1 : 0);
      g.over((g) => g.l(20, -10, bx, -7, 2.4, 'steel', 3)).over((g) => g.p([[bx - 7, 0], [bx - 4, -7], [bx + 4, -7], [bx + 7, 0]], 'straw', 3));
      for (let i = 0; i < 4; i++) g.l(bx - 3 + i * 2, -6, bx - 5 + i * 3 + (step ? 1 : 0), 0, 1, 'straw', i % 2 ? 5 : 1);
    },
  },
  'watch-unit': {
    w: 66, h: 50, wide: 19,
    paint(g, { step, act, rest, dead }) {
      const y = dead ? -8 : -22 - (step % 2) + (act === 0 ? 3 : 0);
      const fwd = act === 1 ? 5 : act === 0 ? -2 : 0;
      const leg = (x: number, s: number, far: boolean): void => {
        const r = [0, 1, 0, -1][step]! * s * 4;
        g.over((g) => g.l(x + fwd, y + 3, x - 4 + r * 0.4, dead ? -3 : y / 2, 3.4, 'steel', far ? 2 : 3)).over((g) => g.l(x - 4 + r * 0.4, dead ? -3 : y / 2, x + r, -1.4, 2.4, 'coal', far ? 2 : 4)).over((g) => g.b(x + r - 2, -2, 5, 2, 'coal', 3));
      };
      leg(-9, -1, true); leg(13, 1, true);
      g.over((g) => g.l(-14 + fwd, y - 2, -21 + fwd, y - 9, 1.6, 'coal', 4));
      g.over((g) => g.p([[-15 + fwd, y - 4], [-11 + fwd, y - 8], [12 + fwd, y - 8], [16 + fwd, y - 3], [13 + fwd, y + 5], [-12 + fwd, y + 5]], 'steel', 3)).f(-10 + fwd, y - 5, 12, 1, 'steel', 5).b(-9 + fwd, y - 2, 13, 5, 'lamp', 3).f(-6 + fwd, y - 2, 2, 5, 'coal', 1).f(-1 + fwd, y - 2, 2, 5, 'coal', 1);
      leg(-12, 1, false); leg(10, -1, false);
      const hy = y - 9 + (rest ? 2 : 0) + (act === 1 ? 4 : 0);
      g.over((g) => g.l(13 + fwd, y - 3, 17 + fwd, hy, 4, 'coal', 3)).over((g) => g.p([[12 + fwd, hy - 4], [20 + fwd, hy - 5], [27 + fwd, hy], [26 + fwd, hy + 3], [13 + fwd, hy + 3]], 'steel', 4)).f(18 + fwd, hy - 3, 7, 2, 'coal', 0);
      if (!dead) eye(g, 22 + fwd, hy - 3, act);
      g.over((g) => g.l(14 + fwd, hy - 4, 12 + fwd, hy - 10, 1, 'coal', 4));
    },
  },
};

// ---- The five --------------------------------------------------------------------------------------------------------------------------------------
const BOSSES: Record<string, Creature> = {
  'old-tusker': beast({ coat: 'coal', tone: 3, long: 66, leg: 15, rump: 19, chest: 24, neck: [22, 3], head: 15, snout: 13, snoutRamp: ['flesh', 2], ears: 'point', tail: 'tuft', thick: 7.6, feet: ['coal', 1], eye: ['lamp', 5], size: [156, 88],
    crown: (g) => void (g.over((g) => g.c([[13, 7], [20, 5], [22, -5]], 3.4, 'bone', 5)), g.over((g) => g.c([[9, 9], [14, 8], [15, 1]], 2.6, 'bone', 4)), g.l(-3, -6, 5, -2, 1, 'flesh', 3)),
    over: (g) => {
      for (let x = -28; x < 27; x += 5) g.p([[x - 3, -18 - (x + 28) * 0.1], [x - 6, -25 - (x + 28) * 0.12], [x + 3, -18 - (x + 28) * 0.1]], 'wood', 2 + (x % 2 ? 1 : 0), 0);
      // An old spear, the scars, and the moss of a back that no tree has scratched.
      g.over((g) => g.l(-4, -16, -14, -33, 2, 'wood', 4)).c([[8, -8], [14, -2], [13, 5]], 1.2, 'flesh', 3).c([[12, -10], [18, -4]], 1.2, 'flesh', 3);
      g.m([[-16, -14, 9, 4], [-24, -9, 6, 4]], 'pine', 2, 4);
      fur('coal', 1, [-10, 2, 6], [0, 8, 6], [-20, 6, 6], [14, 10, 6], [4, -2, 6], [-6, -8, 6])(g);
    } }),
  'night-harvester': {
    w: 168, h: 116, wide: 70, steps: 2,
    paint(g, { step, act, rest, dead }) {
      // Its back full of grain, its cab empty.
      g.over((g) => g.p([[-62, -22], [-66, -66], [-58, -74], [10, -74], [14, -22]], 'lamp', 2)).f(-60, -64, 68, 2, 'lamp', 4).f(-60, -46, 70, 7, 'pine', 2).f(-60, -46, 70, 1, 'pine', 4);
      g.p([[-54, -74], [-44, -82], [-16, -84], [2, -74]], 'straw', 4);
      for (let x = -56; x < 6; x += 9) g.f(x, -34, 5, 9, 'lamp', 1).f(x, -34, 5, 1, 'lamp', 0);
      g.over((g) => g.p([[10, -26], [10, -96], [34, -96], [44, -58], [44, -26]], 'lamp', 3)).p([[15, -58], [15, -91], [31, -91], [39, -58]], 'coal', 1, 0).p([[15, -58], [15, -91], [20, -91], [17, -58]], 'woad', 2, 0);
      if (!dead) for (const x of [14, 22, 30]) g.over((g) => g.b(x, -102, 6, 6, 'lamp', act === 1 ? 5 : rest ? 3 : 4)).f(x + 1, -100, 4, 3, 'lamp', rest ? 4 : 5);
      g.over((g) => g.c([[-30, -74], [-34, -98], [-62, -104], [-74, -98]], 7, 'lamp', 3)).over((g) => g.p([[-80, -101], [-70, -101], [-69, -92], [-79, -92]], 'coal', 2));
      g.over((g) => g.l(-6, -74, -6, -90, 5, 'coal', 3)).f(-62, -24, 106, 5, 'coal', 2).f(20, -38, 1, 12, 'lamp', 1).f(23, -52, 14, 1, 'lamp', 1);
      tyre(g, -42, 17, step, 'straw').over((g) => g.o(-42, -17, 13, 13, 1.4, 'coal', 4));
      tyre(g, 24, 21, step, 'straw').over((g) => g.o(24, -21, 16, 16, 1.4, 'coal', 4));
      // The reel, low to sweep, high to threaten.
      const ry = act === 0 ? -34 : act === 1 ? -15 : -20;
      g.over((g) => g.l(40, -30, 62, ry, 6, 'lamp', 2)).over((g) => g.p([[48, -4], [54, -18], [80, -8], [81, 0], [50, 0]], 'rust', 3));
      for (let i = 0; i < 6; i++) g.at(62, ry, i * 60 + (rest ? 30 : step * 30) + (act === 1 ? 15 : 0), 1, (g) => g.l(0, 0, 15, 0, 2, 'rust', 4).over((g) => g.b(13, -5, 3, 10, 'straw', 4)));
      g.over((g) => g.e(62, ry, 4, 4, 'coal', 2, 4));
      for (let x = 50; x < 82; x += 4) g.p([[x, 0], [x + 1.6, -5], [x + 3, 0]], 'steel', 5, 0);
    },
  },
  'the-listener': {
    w: 120, h: 136, wide: 40,
    paint(g, { step, act, rest, dead }) {
      // A dish on three legs. It has no eye, only one large ear.
      const y = dead ? -28 : -58 - (step % 2) * 2 + (act === 0 ? 5 : 0);
      const k = [0, 1, 0, -1][step]! * 7;
      const leg = (x: number, foot: number, t: number): void => void g.over((g) => g.l(x * 0.4, y + 8, x, y * 0.55 - 8, 7, 'pine', t)).over((g) => g.l(x, y * 0.55 - 8, foot, -4, 5, 'steel', t)).over((g) => g.e(x, y * 0.55 - 8, 5, 5, 'coal', t - 1, t + 1)).over((g) => g.p([[foot - 8, 0], [foot - 4, -6], [foot + 4, -6], [foot + 8, 0]], 'coal', t));
      leg(8, 12 - k, 2);
      leg(-32, -40 + k, 3);
      leg(34, 42 + k, 3);
      g.over((g) => g.b(-18, y - 12, 36, 24, 'pine', 3)).f(-15, y - 3, 30, 1, 'pine', 1).b(-14, y + 1, 11, 8, 'coal', 2).f(-12, y + 4, 7, 1, dead ? 'coal' : 'lamp', 4);
      for (const x of [2, 6, 10]) g.f(x, y + 1, 2, 8, 'pine', 1);
      g.over((g) => g.c([[-16, y + 8], [-24, y + 20], [-14, y + 26]], 2, 'coal', 4)).over((g) => g.c([[12, y + 10], [20, y + 22], [26, y + 16]], 2, 'coal', 4));
      g.over((g) => g.l(0, y - 12, 2, y - 22, 9, 'steel', 3));
      g.at(4, y - 34, dead ? 70 : act === 1 ? 16 : act === 0 ? -22 : rest ? -14 : -4, 1, (g) => {
        g.over((g) => g.e(0, 0, 21, 31, 'bone', 1, 4));
        g.over((g) => g.e(6, 0, 16, 26, 'steel', 1, 3)).e(8, 1, 10, 18, 'steel', 0, 2);
        for (const a of [-52, 52]) g.over((g) => g.at(6, 0, a, 1, (g) => g.l(12, 0, 26, 0, 1.6, 'bone', 4)));
        g.over((g) => g.l(8, -18, 27, 0, 1.6, 'bone', 4).l(8, 18, 27, 0, 1.6, 'bone', 3)).over((g) => g.b(24, -4, 8, 8, 'coal', 3));
        // It hears: the one red of its body is the radio it follows.
        if (act !== undefined) g.d('radio', 0, [31, -1], [32, -1], [31, 0], [32, 0]);
        g.p([[-14, 10], [-8, 18], [-12, 22], [-17, 14]], 'rust', 3, 0);
      });
    },
  },
  'harbour-crane': {
    w: 176, h: 172, wide: 62, steps: 2,
    paint(g, { step, act, rest, dead }) {
      g.over((g) => g.b(-52, -12, 30, 11, 'coal', 2)).over((g) => g.b(16, -12, 30, 11, 'coal', 2));
      for (const x of [-46, -37, -28, 22, 31, 40]) g.over((g) => g.e(x, -4, 4, 4, 'steel', 1, 4));
      for (const x of [-46, -28, 22, 40]) g.over((g) => g.l(x, -12, x * 0.72, -68, 5, 'lamp', x < 0 ? 3 : 2));
      g.over((g) => g.l(-42, -40, 36, -40, 4, 'lamp', 3)).over((g) => g.l(-40, -44, 24, -66, 2.4, 'lamp', 2));
      g.over((g) => g.b(-42, -78, 76, 12, 'lamp', 3)).f(-42, -72, 76, 3, 'coal', 1);
      for (let x = -40; x < 32; x += 8) g.p([[x, -69], [x + 4, -72], [x + 8, -72], [x + 4, -69]], 'lamp', 4, 0);
      g.over((g) => g.b(-34, -108, 38, 30, 'bone', 3)).f(-30, -84, 30, 1, 'bone', 1).f(-28, -99, 9, 7, 'coal', 2).f(-15, -99, 9, 7, 'coal', 2).p([[-30, -108], [-24, -98], [-27, -88], [-32, -92]], 'rust', 3, 0);
      g.over((g) => g.b(2, -102, 18, 22, 'steel', 3)).f(5, -99, 12, 10, dead ? 'coal' : 'lamp', dead ? 1 : act === 1 ? 5 : rest ? 2 : 4).f(10.5, -99, 1, 10, 'coal', 2);
      // The arm, its cable and the magnet, which falls when it strikes.
      const [ax, ay] = [68, dead ? -60 : -152 + step];
      g.over((g) => mast2(g, 4, -106, ax, ay)).over((g) => g.l(-20, -108, -16, -138, 3, 'lamp', 3)).l(-16, -138, ax, ay, 1, 'coal', 4).l(-16, -138, -32, -108, 1, 'coal', 4);
      const my = dead ? -12 : act === 1 ? -14 : act === 0 ? -116 : -88;
      // It swings in the wind when nothing calls it.
      const mx = ax + (rest ? 3 : 0);
      g.l(mx - 1, ay, mx - 1, my - 8, 1, 'coal', 4).l(ax + 2, ay, mx + 2, my - 8, 1, 'coal', 4).over((g) => g.p([[mx - 6, my - 2], [mx - 2, my - 9], [mx + 3, my - 9], [mx + 7, my - 2]], 'steel', 4)).over((g) => g.b(mx - 11, my - 3, 23, 9, 'coal', 3)).f(mx - 11, my + 4, 23, 2, 'steel', 5);
      if (act !== undefined) g.c([[ax - 9, my + 8], [ax - 5, my + 12], [ax - 8, my + 15]], 1.2, 'woad', 5).c([[ax + 7, my + 8], [ax + 3, my + 11], [ax + 6, my + 15]], 1.2, 'woad', 5);
    },
  },
  'white-matriarch': beast({ coat: 'steel', tone: 4, belly: ['bone', 5], long: 46, leg: 18, rump: 11, chest: 13.4, neck: [10.5, -9], head: 8.6, snout: 8, snoutRamp: ['bone', 5], ears: 'point', tail: 'brush', thick: 4.8, feet: ['steel', 4], eye: ['lamp', 5], size: [122, 74],
    over: (g) => { fur('steel', 2, [-6, -10, 6], [4, -12, 6], [14, -10, 6], [10, -4, 5], [0, -5, 5], [-12, -5, 5], [-4, 3, 5], [16, 2, 5])(g); g.m([[16, -7, 8, 7], [20, 0, 6, 8]], 'bone', 3, 5); fur('steel', 4, [14, -8, 3], [18, -3, 3], [20, 3, 3], [15, 3, 3])(g); },
    crown: (g) => void g.c([[0, -6], [3, -2], [2, 3]], 1, 'flesh', 3) }),
};
/** A lattice arm between two points. */
function mast2(g: Pic, x0: number, y0: number, x1: number, y1: number): void {
  const long = Math.hypot(x1 - x0, y1 - y0);
  g.at(x0, y0, (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI + 90, 1, (g) => mast(g, 0, -long, 0, 13, 'lamp', 3));
}

// ---- To ride ------------------------------------------------------------------------------------------------------------------------------------------
const spokes = (g: Pic, x: number, r: number, turn: number): Pic => {
  for (let i = 0; i < 3; i++) g.at(x, -r, i * 60 + turn * 30, 1, (g) => g.l(-r + 1, 0, r - 1, 0, 1, 'steel', 3));
  return g.over((g) => g.o(x, -r, r - 1, r - 1, 2, 'coal', 4)).e(x, -r, 1.6, 1.6, 'steel', 4, 5);
};
const frame = (g: Pic, ramp: Ramp, ...points: Point[]): Pic => g.over((g) => g.c(points, 2, ramp, 4));
const VEHICLES: Record<string, Creature> = {
  bicycle: { w: 58, h: 42, wide: 22, steps: 2, paint: (g, { step }) => void (spokes(g, -15, 10, step), spokes(g, 15, 10, step), frame(g, 'verdi', [-15, -10], [-7, -23], [9, -23], [0, -9], [-15, -10]), frame(g, 'verdi', [-7, -23], [0, -9]), frame(g, 'verdi', [15, -10], [9, -25]), g.over((g) => g.c([[6, -30], [10, -29], [13, -26]], 2, 'coal', 4)), g.over((g) => g.p([[-12, -27], [-3, -27], [-4, -24], [-11, -25]], 'wood', 4)), g.l(-8, -25, -7, -22, 1.6, 'steel', 4), g.over((g) => g.e(0, -9, 3, 3, 'steel', 3, 5)), g.over((g) => g.at(0, -9, step * 90 + 30, 1, (g) => g.l(-5, 0, 5, 0, 1.4, 'coal', 4))), g.over((g) => g.e(13, -24, 2, 2, 'lamp', 4, 5))) },
  'cargo-bike': { w: 78, h: 46, wide: 30, steps: 2, paint: (g, { step }) => void (spokes(g, -26, 10, step), spokes(g, 27, 8, step), frame(g, 'lamp', [-26, -10], [-18, -23], [-4, -22], [-11, -9], [-26, -10]), frame(g, 'lamp', [-18, -23], [-11, -9]), frame(g, 'lamp', [-4, -24], [-2, -10], [27, -8]), g.over((g) => g.c([[-8, -32], [-4, -31], [-3, -24]], 2, 'coal', 4)), g.over((g) => g.p([[-23, -27], [-14, -27], [-15, -24], [-22, -25]], 'wood', 4)), g.over((g) => g.e(-11, -9, 3, 3, 'steel', 3, 5)), g.over((g) => g.p([[0, -25], [25, -25], [21, -9], [3, -9]], 'wood', 4)), g.l(1, -20, 24, -20, 1, 'wood', 2), g.l(2, -15, 23, -15, 1, 'wood', 2), g.over((g) => g.m([[7, -27, 5, 4], [15, -28, 6, 5]], 'straw', 2, 4))) },
  moped: { w: 60, h: 46, wide: 23, steps: 2, paint: (g, { step }) => void (tyre(g, -16, 8, step), tyre(g, 17, 8, step), g.over((g) => g.p([[-24, -14], [-20, -24], [-4, -24], [0, -12], [12, -12], [11, -30], [15, -31], [20, -13], [12, -8], [-10, -8]], 'rust', 3)), g.over((g) => g.p([[-23, -28], [-5, -28], [-4, -24], [-22, -23]], 'coal', 3)), g.over((g) => g.l(8, -36, 15, -33, 2.4, 'coal', 4)), g.over((g) => g.e(17, -29, 3.4, 3.4, 'lamp', 4, 5)), g.over((g) => g.b(-8, -14, 9, 7, 'steel', 3)), g.over((g) => g.l(-6, -6, -24, -6, 2.6, 'steel', 4)), g.over((g) => g.b(-27, -32, 8, 7, 'wood', 4)), g.f(-18, -20, 10, 1, 'rust', 5)) },
  pickup: { w: 112, h: 66, wide: 50, steps: 2, paint: (g, { step }) => void (g.over((g) => g.p([[-50, -12], [-50, -32], [-4, -32], [-2, -50], [18, -50], [28, -33], [46, -30], [50, -24], [50, -12]], 'verdi', 3)), g.p([[-46, -30], [-6, -30], [-6, -28], [-46, -28]], 'coal', 1, 0), g.p([[2, -33], [3, -47], [16, -47], [24, -33]], 'woad', 1, 0).p([[3, -35], [4, -47], [9, -47], [6, -33]], 'woad', 4, 0), g.f(-1, -32, 1, 19, 'verdi', 1).f(25, -31, 1, 18, 'verdi', 1).f(18, -28, 5, 1, 'verdi', 1), g.f(-50, -16, 100, 4, 'coal', 2), g.over((g) => g.b(44, -27, 6, 5, 'lamp', 5)), g.over((g) => g.b(-52, -27, 4, 6, 'flesh', 3)), g.p([[-38, -25], [-26, -27], [-24, -19], [-36, -18]], 'rust', 2, 0).p([[30, -28], [38, -27], [36, -21]], 'rust', 2, 0), g.over((g) => g.m([[-34, -36, 9, 6], [-20, -35, 8, 6]], 'wood', 2, 4)), g.over((g) => g.l(-44, -33, -12, -41, 2, 'straw', 4)), tyre(g, -32, 10, step), tyre(g, 33, 10, step)) },
  'electric-van': { w: 118, h: 78, wide: 52, steps: 2, paint: (g, { step }) => void (g.over((g) => g.p([[-53, -12], [-53, -60], [-48, -65], [24, -65], [42, -38], [52, -32], [53, -12]], 'bone', 4)), g.f(-50, -42, 70, 5, 'woad', 3).f(-50, -42, 70, 1, 'woad', 5), g.p([[25, -38], [25, -59], [29, -59], [41, -38]], 'woad', 1, 0).p([[25, -44], [25, -59], [29, -59], [32, -54]], 'woad', 4, 0), g.f(19, -62, 1, 48, 'bone', 2).f(-18, -62, 1, 48, 'bone', 2).f(14, -33, 4, 1, 'bone', 1), g.p([[-38, -58], [-30, -58], [-35, -52], [-29, -52], [-40, -44], [-36, -50], [-42, -50]], 'lamp', 4, 0), g.f(-53, -16, 106, 4, 'coal', 2), g.over((g) => g.b(46, -29, 7, 4, 'lamp', 5)), g.over((g) => g.b(-55, -34, 4, 9, 'flesh', 3)), tyre(g, -33, 10, step), tyre(g, 34, 10, step)) },
  'road-trailer': { w: 84, h: 48, wide: 34, steps: 2, paint: (g, { step }) => void (g.over((g) => g.l(28, -12, 40, -10, 3, 'steel', 3)), g.over((g) => g.b(-36, -28, 64, 16, 'wood', 3)), g.f(-36, -23, 64, 1, 'wood', 1).f(-36, -18, 64, 1, 'wood', 1), [-36, -16, 4, 25].forEach((x) => g.over((g) => g.b(x, -32, 3, 20, 'steel', 3))), g.over((g) => g.p([[-34, -29], [-28, -38], [10, -40], [26, -29]], 'verdi', 3)), g.l(-20, -37, -22, -29, 1, 'bone', 4).l(2, -38, 4, -29, 1, 'bone', 4), tyre(g, -6, 8, step), g.over((g) => g.b(-39, -18, 4, 4, 'flesh', 3))) },
  handcart: { w: 66, h: 40, wide: 24, steps: 2, paint: (g, { step }) => void (g.over((g) => g.l(8, -14, 31, -20, 2.4, 'wood', 4)), g.over((g) => g.p([[-25, -25], [14, -25], [10, -11], [-21, -11]], 'wood', 3)), g.f(-23, -20, 35, 1, 'wood', 1).f(-22, -15, 33, 1, 'wood', 1), g.over((g) => g.m([[-14, -27, 6, 5], [-3, -27, 7, 5]], 'straw', 2, 4)), g.over((g) => g.l(12, -11, 15, 0, 2, 'wood', 3)), spokes(g, -8, 9, step), g.over((g) => g.e(-8, -9, 2.6, 2.6, 'wood', 3, 5))) },
};
const COATS: readonly [Ramp, number, Ramp][] = [['wood', 3, 'coal'], ['coal', 3, 'coal'], ['bone', 4, 'bone'], ['rust', 3, 'straw']];
/** Saddled, for who rides: the seat is 27 over the ground. */
const horse = ([coat, tone, mane]: readonly [Ramp, number, Ramp]): Creature => ({
  ...beast({ coat, tone, long: 42, leg: 17, rump: 10, chest: 10, neck: [11, -13], head: 6, snout: 6.4, ears: 'point', tail: 'none', thick: 3.8, feet: ['coal', 2], size: [84, 70],
    over: (g, dead) => void (g.over((g) => g.c([[-20, -5], [-26, 0], [-26, 13]], 4, mane, 3)), g.over((g) => g.p(dead ? [[11, -9], [20, -10], [30, -5], [28, 2], [19, -2], [12, -3]] : [[9, -9], [15, -22], [21, -25], [18, -12], [13, -4]], mane, 3)), g.over((g) => g.p([[-9, -10], [6, -10], [7, 0], [-9, 1]], 'verdi', 3)), g.over((g) => g.p([[-8, -12], [-5, -10], [2, -10], [6, -13], [6, -8], [-8, -8]], 'wood', 3)), g.l(-1, -7, -1, 5, 1, 'wood', 1)),
    crown: (g) => void (g.p([[-2, -6], [3, -5], [2, -1]], mane, 3, 0), g.l(4, -2, 4, 4, 1, 'wood', 1).l(-3, 4, 5, 1, 1, 'wood', 1)) }),
  wide: 26,
});
const all = (of: Record<string, Creature>): Scenery => Object.assign({}, ...Object.entries(of).map(([k, c]) => turned(k, c)));
/** A thing that rolls does not fight, rest or die. */
const rolls = (of: Scenery): Scenery => Object.fromEntries(Object.entries(of).filter(([k]) => !/attack|dead|rest/.test(k)));
export const MOBS: Scenery = all({ ...BEASTS, ...CRAWLERS, ...MACHINES });
export const THE_FIVE: Scenery = all(BOSSES);
export const CARRIERS: Scenery = rolls(all(VEHICLES));
export const ANIMALS: Scenery = Object.fromEntries(COATS.flatMap((coat, i) => Object.entries(turned(i ? `horse~${i}` : 'horse', horse(coat))).filter(([k]) => !k.includes('attack'))));
