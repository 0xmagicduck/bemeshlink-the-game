import { RAMPS } from '@bml/shared/rules/f-art/index';

/** One ramp in the place of another, tone for tone. */
export type Swap = readonly [from: readonly number[], to: readonly number[]];
/** `px`: red, green, blue, alpha, as a canvas gives them. */
export function recolour(px: Uint8ClampedArray, swaps: readonly Swap[]): void {
  const to = new Map<number, number>();
  // The first one that names a colour decides.
  for (const [from, tones] of swaps) from.forEach((c, i) => to.has(c) || to.set(c, tones[i]!));
  for (let i = 0; i < px.length; i += 4) {
    const c = px[i + 3] ? to.get((px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!) : undefined;
    if (c !== undefined) [px[i], px[i + 1], px[i + 2]] = [c >> 16, (c >> 8) & 255, c & 255];
  }
}

/** In pixels of a wall, from its top left: one tone lighter or darker than plain. */
const SHIFT: Record<string, (x: number, y: number) => number> = {
  plain: () => 0,
  dado: (_, y) => (y > 20 ? -1 : 0),
  stripes: (x) => (x % 8 < 4 ? 1 : 0),
  chevrons: (x, y) => ((y + Math.abs((x % 16) - 8)) % 10 < 4 ? 1 : 0),
};
/** Paint on a wall: it covers what the wall is mostly made of, and leaves the rest, a frame or a bolt, as it was. */
export function patterned({ data: px, width }: { data: Uint8ClampedArray; width: number }, left: number, top: number, tones: readonly number[], pattern: string): void {
  const at = (i: number): number => (px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!;
  const counts = new Map<number, number>();
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) counts.set(at(i), (counts.get(at(i)) ?? 0) + 1);
  const size = (ramp: readonly number[]): number => ramp.reduce((sum, c) => sum + (counts.get(c) ?? 0), 0);
  const wall = Object.values(RAMPS).reduce<readonly number[]>((best, ramp) => (size(ramp) > size(best) ? ramp : best), RAMPS.stone);
  const shift = SHIFT[pattern] ?? SHIFT.plain!;
  for (let i = 0; i < px.length; i += 4) {
    const tone = px[i + 3] ? wall.indexOf(at(i)) : -1;
    if (tone < 0) continue;
    const n = (i / 4) | 0;
    const c = tones[Math.min(Math.max(tone + (tone ? shift((n % width) + left, Math.floor(n / width) + top) : 0), 0), tones.length - 1)]!;
    [px[i], px[i + 1], px[i + 2]] = [c >> 16, (c >> 8) & 255, c & 255];
  }
}
