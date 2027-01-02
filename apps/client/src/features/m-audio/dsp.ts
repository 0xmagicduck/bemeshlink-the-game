import { rng, type Rng } from '@bml/shared/rules/rng';

/**
 * A small synthesiser: a sound is a list of layers, which are data. It runs without a browser, so that tests and the
 * offline renders (`tools/m-audio/render.ts`) measure what the player hears, to the sample. In play it runs in a worker.
 */
export const RATE = 44_100;
/** Samples between two readings of what moves: filters, pitch. */
const STEP = 32;

/** A value, or breakpoints `[second, value]` from the start of the layer. */
export type Curve = number | readonly (readonly [t: number, v: number])[];
export type Filter = { kind: 'low' | 'high' | 'band'; hz: Curve; q?: number };
type Source =
  | { noise: 'white' | 'pink' | 'brown' }
  | { tone: 'sine' | 'saw' | 'square' | 'triangle'; hz: Curve; /** A second sine bends the first: bells, motors */ fm?: { ratio: number; depth: Curve }; vibrato?: readonly [hz: number, cents: number, /** seconds before it starts */ after?: number]; /** 0..1: a throat rather than an oscillator */ rough?: number }
  /** What is struck: frequencies that die away, each on its own. `soft`: seconds of contact, a mallet rather than a nail. */
  | { modes: readonly (readonly [hz: number, seconds: number, gain: number])[]; soft?: number }
  /** A string, plucked. `seconds`: until it is 60 dB lower. */
  | { pluck: number; seconds: number; /** 0..1 */ bright: number; /** 0..1, where the finger is */ near?: number }
  /** Many small sounds: rain, gravel, fire, leaves. */
  | { grains: readonly Layer[]; n: number; over: number; /** Octaves of spread */ pitch?: number; /** 0..1, how unlike each other in strength */ uneven?: number; /** Regular, with this much disorder (0..1), instead of by chance */ every?: number };
export type Layer = Source & {
  /** Seconds before it starts. */
  at?: number;
  gain?: number;
  attack?: number;
  hold?: number;
  /** Seconds to fall by 60 dB. Absent for what dies by itself. */
  decay?: number;
  /** One after the other. */
  filters?: readonly Filter[];
  /** Side by side: a throat, a body of wood. */
  formants?: readonly (readonly [hz: number, width: number, gain: number])[];
  /** How much of the plain sound goes round the formants, 0..1. */
  dry?: number;
  /** Strength that comes and goes: fading, a fan, a purr. */
  swell?: readonly [hz: number, depth: number];
  drive?: number;
};

export function value(curve: Curve, t: number, ratio = false): number {
  if (typeof curve === 'number') return curve;
  let before = curve[0]!;
  if (t <= before[0]) return before[1];
  for (const point of curve) {
    if (t < point[0]) {
      const k = (t - before[0]) / (point[0] - before[0]);
      return ratio && before[1] > 0 && point[1] > 0 ? before[1] * (point[1] / before[1]) ** k : before[1] + (point[1] - before[1]) * k;
    }
    before = point;
  }
  return before[1];
}

/** Seconds a layer lasts, its start included. */
export function lasts(l: Layer): number {
  const own = 'modes' in l ? Math.max(...l.modes.map((m) => m[1])) : 'pluck' in l ? l.seconds : 'grains' in l ? l.over + Math.max(...l.grains.map(lasts)) : 0;
  const shaped = (l.attack ?? 0) + (l.hold ?? 0) + (l.decay ?? 0);
  return (l.at ?? 0) + (own && l.decay === undefined ? own : shaped || own);
}

const saw = (phase: number, step: number): number => {
  // The corner is rounded (PolyBLEP): a raw one whistles.
  let v = 2 * phase - 1;
  if (phase < step) v -= 2 * (phase / step) - (phase / step) ** 2 - 1;
  else if (phase > 1 - step) v -= ((phase - 1) / step) ** 2 + (2 * (phase - 1)) / step + 1;
  return v;
};

function source(l: Layer, x: Float32Array, r: Rng, pitch: number): void {
  const n = x.length;
  if ('noise' in l) {
    let [a, b, c, brown] = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const w = r.next() * 2 - 1;
      if (l.noise === 'white') x[i] = w * 0.5;
      else if (l.noise === 'pink') {
        a = 0.99765 * a + w * 0.099046;
        b = 0.963 * b + w * 0.2965164;
        c = 0.57 * c + w * 1.0526913;
        x[i] = (a + b + c + w * 0.1848) * 0.16;
      } else {
        brown = brown * 0.996 + w * 0.06;
        x[i] = brown;
      }
    }
  } else if ('tone' in l) {
    let [phase, bend, vib, wander, slow] = [l.tone === 'sine' ? 0 : 0.5, 0, 0, 0, 0];
    let [hz, depth, step] = [0, 0, 0];
    const rough = l.rough ?? 0;
    let pulse = 1;
    for (let i = 0; i < n; i++) {
      if (i % STEP === 0) {
        const t = i / RATE;
        hz = value(l.hz, t, true) * pitch;
        depth = l.fm ? value(l.fm.depth, t) : 0;
        if (l.vibrato) {
          const [rate, cents, after = 0] = l.vibrato;
          vib += (rate * STEP) / RATE;
          hz *= 2 ** ((Math.sin(2 * Math.PI * vib) * cents * Math.min(Math.max((t - after) / 0.4, 0), 1)) / 1200);
        }
        if (rough) {
          wander += (r.next() * 2 - 1 - wander) * 0.2;
          slow += (r.next() * 2 - 1 - slow) * 0.01;
          hz *= 1 + rough * (wander * 0.12 + slow * 0.5);
        }
        step = Math.min(hz / RATE, 0.45);
      }
      let p = phase;
      if (l.fm) {
        bend = (bend + step * l.fm.ratio) % 1;
        p = phase + (Math.sin(2 * Math.PI * bend) * depth) / (2 * Math.PI);
        p -= Math.floor(p);
      }
      const v = l.tone === 'sine' ? Math.sin(2 * Math.PI * p) : l.tone === 'saw' ? saw(p, step) : l.tone === 'square' ? saw(p, step) - saw((p + 0.5) % 1, step) : 1 - 4 * Math.abs(p - 0.5);
      x[i] = v * pulse * 0.5;
      phase += step;
      if (phase >= 1) {
        phase -= 1;
        // One beat in two, and by chance: what makes a growl.
        if (rough) pulse = 1 - rough * (pulse > 0.95 ? 0.35 + r.next() * 0.6 : r.next() * 0.3);
      }
    }
  } else if ('modes' in l) {
    const soft = l.soft ?? 0.0003;
    const sum = l.modes.reduce((s, m) => s + m[2], 0);
    for (const [f0, seconds, gain] of l.modes) {
      const f = f0 * pitch * (1 + (r.next() - 0.5) * 0.012);
      if (f > RATE * 0.45) continue;
      const w = (2 * Math.PI * f) / RATE;
      const fall = 0.001 ** (1 / (seconds * RATE));
      const [cos, sin] = [Math.cos(w) * fall, Math.sin(w) * fall];
      // A soft contact does not wake what is quicker than itself.
      let [re, im] = [0, ((gain / sum) * 1) / (1 + (f * soft * 2.2) ** 2)];
      for (let i = 0; i < n; i++) {
        const next = re * cos + im * sin;
        im = im * cos - re * sin;
        re = next;
        x[i]! += re;
      }
    }
    const rise = Math.max(Math.round(soft * RATE), 1);
    for (let i = 0; i < Math.min(rise, n); i++) x[i]! *= (1 - Math.cos((Math.PI * i) / rise)) / 2;
  } else if ('pluck' in l) {
    const hz = l.pluck * pitch;
    const period = RATE / hz;
    const damp = 0.5 - 0.42 * l.bright;
    const whole = Math.floor(period - damp - 0.2);
    const part = period - damp - whole;
    const tune = (1 - part) / (1 + part);
    const line = new Float32Array(whole);
    const loss = 0.001 ** (1 / (l.seconds * hz));
    const soft = 0.25 + 0.7 * l.bright;
    let y = 0;
    for (let i = 0; i < whole; i++) line[i] = y += (r.next() * 2 - 1 - y) * soft;
    const mean = line.reduce((s, v) => s + v, 0) / whole;
    const from = Math.max(Math.round(whole * (l.near ?? 0.18)), 1);
    const start = line.map((v, i) => v - mean - (line[(i + whole - from) % whole]! - mean) * 0.9);
    line.set(start);
    let [last, apIn, apOut, k] = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const out = line[k]!;
      x[i] = out * 0.6;
      const filtered = (out * (1 - damp) + last * damp) * loss;
      last = out;
      apOut = tune * (filtered - apOut) + apIn;
      apIn = filtered;
      line[k] = apOut;
      k = k + 1 === whole ? 0 : k + 1;
    }
  } else {
    // A few are made, and thrown many times: hundreds of drops cost as much as eight.
    const kinds = Array.from({ length: Math.min(l.n, 9) }, () => mix(l.grains, r, pitch * 2 ** ((r.next() - 0.5) * 2 * (l.pitch ?? 0.4))));
    for (let k = 0; k < l.n; k++) {
      const at = l.every === undefined ? r.next() * l.over : ((k + (r.next() - 0.5) * l.every) * l.over) / l.n;
      const grain = kinds[l.every === undefined ? r.int(0, kinds.length - 1) : k % kinds.length]!;
      const g = 1 - (l.uneven ?? 0.6) * r.next();
      const from = Math.max(Math.round(at * RATE), 0);
      for (let i = 0; i < grain.length && from + i < n; i++) x[from + i]! += grain[i]! * g;
    }
  }
}

/** State variable filter (Zavalishin), steady while it moves. */
function filter(x: Float32Array, f: Filter, pitch: number): void {
  let [s1, s2, g, k, a] = [0, 0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    if (i % STEP === 0) {
      g = Math.tan(Math.PI * Math.min((value(f.hz, i / RATE, true) * pitch) / RATE, 0.45));
      k = 1 / (f.q ?? Math.SQRT1_2);
      a = 1 / (1 + g * (g + k));
    }
    const high = (x[i]! - (k + g) * s1 - s2) * a;
    const band = g * high + s1;
    s1 = g * high + band;
    const low = g * band + s2;
    s2 = g * band + low;
    x[i] = f.kind === 'low' ? low : f.kind === 'high' ? high : band * k;
  }
}

function layer(l: Layer, r: Rng, pitch: number): Float32Array {
  const length = lasts({ ...l, at: 0 });
  const x = new Float32Array(Math.max(Math.ceil(length * RATE), 1));
  source(l, x, r, pitch);
  for (const f of l.filters ?? []) filter(x, f, pitch);
  if (l.formants) {
    const through = l.formants.map(([hz, width, gain]) => {
      const y = x.slice();
      filter(y, { kind: 'band', hz, q: hz / width }, pitch);
      return [y, gain] as const;
    });
    for (let i = 0; i < x.length; i++) x[i] = x[i]! * (l.dry ?? 0) + through.reduce((s, [y, g]) => s + y[i]! * g, 0);
  }
  if (l.drive) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * l.drive) / Math.tanh(l.drive);
  const [attack, hold] = [l.attack ?? 0.001, l.hold ?? 0];
  const gain = l.gain ?? 1;
  const turn = r.next() * 2 * Math.PI;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    let g = gain;
    if (t < attack) g *= (1 - Math.cos((Math.PI * t) / attack)) / 2;
    else if (l.decay && t > attack + hold) g *= 0.001 ** ((t - attack - hold) / l.decay);
    if (l.swell) g *= 1 - l.swell[1] * (0.5 + 0.5 * Math.sin(2 * Math.PI * l.swell[0] * t + turn));
    x[i]! *= g;
  }
  return x;
}

function mix(layers: readonly Layer[], r: Rng, pitch = 1): Float32Array {
  const out = new Float32Array(Math.ceil(Math.max(...layers.map(lasts)) * RATE) + 1);
  for (const l of layers) {
    const from = Math.round((l.at ?? 0) * RATE);
    const x = layer(l, r, pitch);
    for (let i = 0; i < x.length && from + i < out.length; i++) out[from + i]! += x[i]!;
  }
  return out;
}

export type Made = { layers: readonly Layer[]; /** Loudest moment, LUFS over 50 ms, before the volumes */ level: number; /** Seconds: it goes round, without a seam */ loop?: number; /** Two different sides */ wide?: boolean };
const SEAM = 0.35;
const FADE = 0.006;

/** What turns comes back to the same point at the end of the round: whole numbers of turns. */
const round = (l: Layer, loop: number): Layer => {
  const whole = (hz: number): number => Math.max(Math.round(hz * loop), 1) / loop;
  return { ...l, ...(l.swell && { swell: [whole(l.swell[0]), l.swell[1]] }), ...('tone' in l && typeof l.hz === 'number' && !l.rough && { hz: whole(l.hz) }) } as Layer;
};

/** The same seed gives the same samples. One channel, or two when it is `wide`. */
export function render({ layers, level, loop, wide }: Made, ...seed: number[]): Float32Array[] {
  const sides = (wide ? [0, 1] : [0]).map((side) => {
    let x = mix(loop ? layers.map((l) => round(l, loop)) : layers, rng(...seed, side));
    filter(x, { kind: 'high', hz: 28 }, 1);
    if (loop) {
      const [n, seam] = [Math.round(loop * RATE), Math.round(SEAM * RATE)];
      const ring = new Float32Array(n);
      // Starts late, once everything has risen; the end goes into the beginning at constant power.
      for (let i = 0; i < n; i++) ring[i] = x[seam + i] ?? 0;
      for (let i = 0; i < seam; i++) {
        const k = (i / seam) * (Math.PI / 2);
        ring[n - seam + i] = ring[n - seam + i]! * Math.cos(k) + (x[i] ?? 0) * Math.sin(k);
      }
      x = ring;
    } else {
      const fade = Math.min(Math.round(FADE * RATE), x.length);
      for (let i = 0; i < fade; i++) x[x.length - 1 - i]! *= i / fade;
    }
    return x;
  });
  const gain = Math.min(10 ** ((level - loudest(sides, 0.05)) / 20), PEAK / Math.max(peak(sides), 1e-6));
  for (const x of sides) for (let i = 0; i < x.length; i++) x[i]! *= gain;
  return sides;
}
/** No buffer goes above, whatever its level: -3 dB. */
const PEAK = 0.7;

export const peak = (sides: readonly Float32Array[]): number => sides.reduce((top, x) => x.reduce((a, v) => Math.max(a, Math.abs(v)), top), 0);

/** ITU-R BS.1770: the weighting of the ear, at any rate. */
function weighted(x: Float32Array, rate: number): Float32Array {
  const biquad = (y: Float32Array, b: number[], a: number[]): Float32Array => {
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    return y.map((v) => {
      const out = (b[0]! * v + b[1]! * x1 + b[2]! * x2 - a[1]! * y1 - a[2]! * y2) / a[0]!;
      [x2, x1, y2, y1] = [x1, v, y1, out];
      return out;
    });
  };
  const shelf = Math.tan((Math.PI * 1681.974450955533) / rate);
  const [vh, vb, q] = [10 ** (3.999843853973347 / 20), 10 ** ((3.999843853973347 / 20) * 0.4996667741545416), 0.7071752369554196];
  const up = biquad(x, [vh + (vb * shelf) / q + shelf ** 2, 2 * (shelf ** 2 - vh), vh - (vb * shelf) / q + shelf ** 2], [1 + shelf / q + shelf ** 2, 2 * (shelf ** 2 - 1), 1 - shelf / q + shelf ** 2]);
  const low = Math.tan((Math.PI * 38.13547087602444) / rate);
  const ql = 0.5003270373238773;
  const a0 = 1 + low / ql + low ** 2;
  return biquad(up, [1, -2, 1], [1, (2 * (low ** 2 - 1)) / a0, (1 - low / ql + low ** 2) / a0]);
}
/** Loudness of each window, in LUFS, a quarter of a window apart. */
function windows(sides: readonly Float32Array[], seconds: number, rate: number): number[] {
  const size = Math.round(seconds * rate);
  const hop = Math.max(Math.round(size / 4), 1);
  const powers = sides.map((x) => {
    const sums = new Float64Array(x.length + 1);
    weighted(x, rate).forEach((v, i) => (sums[i + 1] = sums[i]! + v * v));
    return sums;
  });
  const out: number[] = [];
  for (let from = 0; from === 0 || from + size <= (sides[0]?.length ?? 0); from += hop) {
    const power = powers.reduce((s, sums) => s + (sums[Math.min(from + size, sums.length - 1)]! - sums[from]!) / size, 0);
    out.push(-0.691 + 10 * Math.log10(Math.max(power, 1e-12)));
  }
  return out;
}
export const loudest = (sides: readonly Float32Array[], seconds: number, rate = RATE): number => Math.max(...windows(sides, seconds, rate));
/** Integrated loudness with its two gates, and the share of the time below -60 LUFS. */
export function loudness(sides: readonly Float32Array[], rate = RATE): { integrated: number; silent: number } {
  const all = windows(sides, 0.4, rate);
  const mean = (list: number[]): number => (list.length ? 10 * Math.log10(list.reduce((s, v) => s + 10 ** (v / 10), 0) / list.length) : -120);
  const heard = all.filter((v) => v > -70);
  const gate = mean(heard) - 10;
  return { integrated: mean(heard.filter((v) => v > gate)), silent: all.filter((v) => v < -60).length / all.length };
}
