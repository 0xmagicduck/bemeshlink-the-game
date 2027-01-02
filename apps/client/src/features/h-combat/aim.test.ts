import { expect, test } from 'vitest';
import { TELLS, struck } from '@bml/shared/rules/h-combat/index';
import { type Body, CELL, aim, ground, touched } from './aim.ts';

const body = (id: number, x: number, y: number, more: Partial<Body> = {}): Body => ({ id, at: { x, y }, radius: 0.35, ...more });
const me = { x: 0, y: 0 };

test('the hand finds the creature within reach, in front first, and never a person by mistake', () => {
  // 0 is east, 64 south.
  expect(aim(me, 0, 2, [body(1, -1, 0), body(2, 1.2, 0)])).toMatchObject({ id: 2, dir: 0 });
  // Alone behind: one turns round.
  expect(aim(me, 0, 2, [body(1, -1, 0)])).toMatchObject({ id: 1, dir: 128 });
  expect(aim(me, 0, 2, [body(1, 5, 0)])).toEqual({ dir: 0 });
  expect(aim(me, 64, 2, [body(1, 1, 0, { spared: true })])).toEqual({ dir: 64 });
  expect(aim(me, 0, 2, [body(1, 1, 0.2, { spared: true })])).toMatchObject({ id: 1 });
});
test('with a mouse one aims oneself; an arrow goes where its target will be', () => {
  expect(aim(me, 64, 20, [body(1, 10, 0)], { pointed: true })).toEqual({ dir: 64 });
  expect(aim(me, 0, 20, [body(1, 10, 0, { moving: { x: 0, y: 5 } })], { speed: 20 }).at).toEqual({ x: 10, y: 2.5 });
});
test('the ground that is drawn is the ground that is struck', () => {
  for (const [key, tell] of Object.entries(TELLS)) {
    const cells = ground(tell, 40, 6);
    expect(cells.length, key).toBeGreaterThan(8);
    for (const c of cells) expect(struck(tell, me, 40, 6, c, 0), key).toBe(true);
    expect(Math.max(...cells.map((c) => c.when)), key).toBeGreaterThan(0.8);
  }
  // The hole of the feedback is left open: that is where one is safe.
  expect(ground(TELLS.feedback!, 0, 10).some((c) => Math.hypot(c.x, c.y) < 4)).toBe(false);
  expect(CELL).toBe(0.5);
});
test('a shot stops on the first body, not on the one who fired it', () => {
  const bodies = [body(1, 0, 0), body(2, 1, 0.1)];
  expect(touched(me, 0, 2, bodies, 1)?.id).toBe(2);
  expect(touched(me, 128, 2, bodies, 1)).toBeUndefined();
});
