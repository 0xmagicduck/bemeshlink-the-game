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

test('a pillar of one tile shows, and so does the last rock left between two galleries', () => {
  for (let i = 0; i < 200; i++) {
    const [X, Y] = [1000 + i * 7, 500 + i * 3];
    const inner = [0.25, 0.5, 0.75].flatMap((a) => [0.25, 0.5, 0.75].map((b) => [X + a, Y + b] as const)).filter(([x, y]) => Math.hypot(x - X - 0.5, y - Y - 0.5) < 0.3);
    for (const left of [(x: number, y: number) => x === X && y === Y, (_x: number, y: number) => y === Y]) for (const [x, y] of inner) expect(rockShare(left, x, y)).toBeGreaterThan(0.5);
    // And does not spread over the floor beside it.
    expect(rockShare((x, y) => x === X && y === Y, X + 1.5, Y + 0.5)).toBeLessThan(0.5);
  }
});

test('it is still the outline of the shader', () => {
  const shader = readFileSync(new URL('../../core/ground.ts', import.meta.url), 'utf8');
  for (const line of ['p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13);', 'vec2 q = p - .5 + (vec2(wave(world * .9), wave(world * .9 + 37.)) - .5) * .7;', 'rock = 1. - (1. - rock) * 1.3;', 'vec2 d = fract(p) - .5 + (q - p + .5) * .3;', 'rock = max(rock, .95 - length(d));', 'origin.x % 1024, origin.y % 1024']) expect(shader).toContain(line);
});
