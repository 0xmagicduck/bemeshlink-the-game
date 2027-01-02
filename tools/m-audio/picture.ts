import { writeFileSync } from 'node:fs';
import { png } from '../f-art/png.ts';

/** In place, `re.length` a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j]!, re[i]!, im[j]!, im[i]!];
  }
  for (let size = 2; size <= n; size *= 2) {
    const turn = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos(turn * k), Math.sin(turn * k)];
      for (let i = k; i < n; i += size) {
        const j = i + size / 2;
        const [x, y] = [re[j]! * c - im[j]! * s, re[j]! * s + im[j]! * c];
        [re[j], im[j], re[i], im[i]] = [re[i]! - x, im[i]! - y, re[i]! + x, im[i]! + y];
      }
    }
  }
}
const SIZE = 2048;
/** Power per frequency around one moment. */
export function spectrum(x: Float32Array, at: number, size = SIZE): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[at - size / 2 + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  return Float64Array.from({ length: size / 2 }, (_, k) => (re[k]! ** 2 + im[k]! ** 2) / (size / 4) ** 2);
}
/** Centre of gravity of the spectrum, in Hz: how bright it is. */
export function brightness(x: Float32Array, rate: number): number {
  let [sum, power] = [0, 0];
  for (let at = 0; at < x.length; at += SIZE / 2) spectrum(x, at).forEach((p, k) => ((sum += (p * k * rate) / SIZE), (power += p)));
  return power ? sum / power : 0;
}

/** Night ink to lamp: the louder, the lighter. */
const INK = Array.from({ length: 64 }, (_, i): [number, number] => {
  const stops = [[8, 33, 42], [18, 59, 66], [79, 143, 136], [242, 182, 92], [255, 246, 224]];
  const at = (i / 63) * (stops.length - 1);
  const k = Math.min(Math.floor(at), stops.length - 2);
  const mixed = stops[k]!.map((v, c) => Math.round(v + (stops[k + 1]![c]! - v) * (at - k)));
  return [(mixed[0]! << 16) | (mixed[1]! << 8) | mixed[2]!, 255];
});
type Strip = { x: Float32Array; rate: number };
/** One strip per sound: its waveform, then its spectrogram from 40 Hz to 16 kHz on a log scale, 90 dB deep. A light line every second. */
export function picture(file: string, strips: readonly Strip[], width = 1200, height = 150, seconds?: number): void {
  const wave = 36;
  const gap = 6;
  const h = strips.length * (height + wave + gap);
  const px = new Uint8Array(width * h);
  strips.forEach(({ x, rate }, s) => {
    const top = s * (height + wave + gap);
    const long = seconds ?? x.length / rate;
    for (let col = 0; col < width; col++) {
      const at = Math.round((col / width) * long * rate);
      let high = 0;
      for (let i = at; i < at + (long * rate) / width; i++) high = Math.max(high, Math.abs(x[i] ?? 0));
      const tall = Math.min(Math.round(high * wave), wave);
      for (let y = 0; y < tall; y++) px[(top + wave - 1 - y) * width + col] = 44;
      const power = spectrum(x, at);
      for (let y = 0; y < height; y++) {
        const hz = 40 * 400 ** (1 - y / height);
        const k = (hz * SIZE) / rate;
        const p = power[Math.floor(k)]! + (power[Math.floor(k) + 1] ?? 0);
        px[(top + wave + y) * width + col] = Math.min(Math.max(Math.round(((10 * Math.log10(p + 1e-12) + 100) / 90) * 63), 0), 63);
      }
      if (Math.floor(((col + 1) / width) * long) > Math.floor((col / width) * long)) for (let y = 0; y < wave; y += 3) px[(top + y) * width + col] = 24;
    }
  });
  writeFileSync(file, png(width, h, px, INK));
}

export function wav(file: string, sides: readonly Float32Array[], rate: number): void {
  const n = sides[0]!.length;
  const out = Buffer.alloc(44 + n * sides.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + n * sides.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(sides.length, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * sides.length * 2, 28);
  out.writeUInt16LE(sides.length * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(n * sides.length * 2, 40);
  for (let i = 0; i < n; i++) sides.forEach((x, c) => out.writeInt16LE(Math.round(Math.max(Math.min(x[i]!, 1), -1) * 32_767), 44 + (i * sides.length + c) * 2));
  writeFileSync(file, out);
}
