import { expect, test } from 'vitest';
import { type Line, type Progress, addLine, addStep, threadOf, wayOf } from './threads.ts';

const line = (id: number, at = id): Line => ({ id, at, text: [{ t: 'said', v: 'x' }] });
const step = (hop: number, result: Progress['result'], more: Partial<Progress> = {}): Progress => ({ ref: 1, hop, at: 0, result, ...more });

test('a message received twice is shown once, in the order of the clock', () => {
  let t = addLine({}, 'air', line(5));
  t = addLine(t, 'air', line(5));
  t = addLine(t, 'air', line(3));
  expect(t.air!.map((l) => l.id)).toEqual([3, 5]);
  for (let i = 0; i < 40; i++) t = addLine(t, `p:${i}`, line(i));
  expect(Object.keys(t)).toHaveLength(30);
  expect(t).not.toHaveProperty('air');
  expect(threadOf({ t: 'room', room: 4 })).toBe('r:4');
});

test('the way of a message: repeaters reached, then the end or the place where it stopped', () => {
  expect(wayOf()).toMatchObject({ done: 0, total: 1, state: 'waiting' });
  const relayed = [step(0, 'sent', { of: 3 }), step(1, 'relayed')];
  expect(wayOf(relayed)).toMatchObject({ done: 1, total: 3, state: 'relayed' });
  // Two repeaters at the same step count for one.
  expect(wayOf([step(0, 'sent'), step(1, 'relayed'), step(1, 'relayed'), step(2, 'relayed')])).toMatchObject({ done: 2, total: 3 });
  expect(wayOf([...relayed, step(3, 'delivered', { of: 3 })])).toMatchObject({ done: 3, total: 3, state: 'delivered' });
  expect(wayOf([...relayed, step(2, 'failed', { of: 3, why: 'relief' })])).toMatchObject({ done: 1, total: 3, state: 'failed' });
  // A new attempt erases the failure of the first.
  const again = addStep({ air: [{ ...line(1), ref: 1, steps: [step(0, 'sent'), step(1, 'failed')] }] }, step(0, 'sent'));
  expect(wayOf(again.air![0]!.steps)).toMatchObject({ state: 'sent', done: 0 });
});
