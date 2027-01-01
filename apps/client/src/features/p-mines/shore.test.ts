import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { rockShare } from './shore.ts';

test('the line of the wall stays near the tiles that were dug, and a hole of one tile shows', () => {
  for (const x of [5.5, 1029.5, 4_000_003.5]) {
    const gallery = (_x: number, y: number): boolean => y !== 10;
    expect(rockShare(gallery, x, 10.5)).toBeLessThan(0.5);
    for (const y of [8.9, 12.1]) expect(rockShare(gallery, x, y)).toBeGreaterThan(0.5);
    const X = Math.floor(x);
    // The outline wanders by a third of a tile: somewhere in the tile, the hole is open.
    const hole = (a: number, b: number): boolean => a !== X || b !== 10;
    expect(Math.min(...[0.2, 0.35, 0.5, 0.65, 0.8].flatMap((i) => [0.2, 0.35, 0.5, 0.65, 0.8].map((j) => rockShare(hole, X + i, 10 + j))))).toBeLessThan(0.5);
  }
});

test('it is still the outline of the shader', () => {
  const shader = readFileSync(new URL('../../core/ground.ts', import.meta.url), 'utf8');
  for (const line of ['p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13);', 'vec2 q = p - .5 + (vec2(wave(world * .9), wave(world * .9 + 37.)) - .5) * .7;', 'rock = 1. - (1. - rock) * 1.3;', 'origin.x % 1024, origin.y % 1024']) expect(shader).toContain(line);
});
