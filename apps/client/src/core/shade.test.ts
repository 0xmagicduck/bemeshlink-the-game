import { expect, test } from 'vitest';
import { RAYS, type Walls, cast } from './shade.ts';

const room = (rows: string[]): Walls => ({ x: 10, y: 20, w: rows[0]!.length, h: rows.length, cells: Uint8Array.from(rows.join(''), (c) => Number(c === '#')) });
const towards = (out: Float32Array, turn: number): number => out[Math.floor(turn * RAYS)]!;

test('a lamp lights the walls of its room and nothing behind them, except through the door', () => {
  const out = new Float32Array(RAYS);
  expect(cast(room(['#####', '#...#', '#....', '#...#', '#####']), 12.5, 22.5, 5, out)).toBe(true);
  // East is the door, then south, west, north: the wall is one tile thick.
  expect(towards(out, 0)).toBe(5);
  expect(towards(out, 0.25)).toBeCloseTo(2.5, 2);
  expect(towards(out, 0.5)).toBeCloseTo(2.5, 2);
  expect(towards(out, 0.75)).toBeCloseTo(2.5, 2);
  // At a slant, along the wall: as deep as straight ahead.
  const slant = 0.32;
  expect(towards(out, slant) * Math.sin(((Math.floor(slant * RAYS) + 0.5) / RAYS) * 2 * Math.PI)).toBeCloseTo(2.5, 2);
});

test('nothing around: no shadow to compute; a lamp on a wall lights around it', () => {
  const out = new Float32Array(RAYS);
  expect(cast(room(['#']), 30, 30, 5, out)).toBe(false);
  expect(cast(room(['#']), 10.5, 20.5, 5, out)).toBe(false);
});
