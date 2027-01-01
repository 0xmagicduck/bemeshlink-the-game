import { expect, test } from 'vitest';
import { type Line, type Progress, addLine, addStep, isLost, isRefused, threadOf, wayOf } from './threads.ts';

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
  // The way that made it replaces the one that was followed.
  const other = [step(0, 'sent'), step(1, 'relayed', { callsign: 'a' }), step(2, 'relayed', { callsign: 'b' }), step(1, 'relayed', { callsign: 'c' }), step(2, 'delivered')];
  expect(wayOf(other).through.map((s) => s.callsign)).toEqual(['c']);
});

test('a new attempt starts from home, counts, and says why the last one stopped', () => {
  let t = addStep({ air: [{ ...line(1), ref: 1 }] }, step(0, 'sent', { of: 2 }));
  t = addStep(t, step(1, 'relayed', { of: 2 }));
  t = addStep(t, step(0, 'sent', { of: 2, why: 'collision' }));
  expect(t.air![0]).toMatchObject({ tries: 2, most: 5, steps: [{ why: 'collision' }] });
  expect(wayOf(t.air![0]!.steps)).toMatchObject({ state: 'sent', done: 0 });
  // Flooded from the start: fewer.
  expect(addStep({ air: [{ ...line(1), ref: 1 }] }, step(0, 'sent')).air![0]).toMatchObject({ tries: 1, most: 2 });
});

test('a message without news is lost, except in a channel, where nobody answers', () => {
  const l: Line = { ...line(1, 0), steps: [step(0, 'sent'), step(1, 'relayed')] };
  expect([isLost('p:1', l, 60_000), isLost('p:1', l, 200_000), isLost('c:1', l, 200_000)]).toEqual([false, true, false]);
  expect(isLost('p:1', { ...l, steps: [...l.steps!, step(2, 'delivered')] }, 1e9)).toBe(false);
  // Neither sent nor refused: the page was closed, or the process died.
  expect(isLost('c:1', line(1, 0), 200_000)).toBe(true);
});

test('a room that refuses is not a failure of the waves', () => {
  expect(isRefused('r:4', step(2, 'failed', { why: 'refused', callsign: 'Salle' }))).toBe(true);
  // It came back directly, although a repeater also took the message up.
  expect(wayOf([step(0, 'sent'), step(1, 'relayed', { cell: 9 }), step(1, 'failed', { of: 1, why: 'refused', callsign: 'Salle' })])).toMatchObject({ through: [], done: 0, total: 1 });
  expect(isRefused('r:4', step(2, 'failed', { why: 'power', callsign: 'Relais', cell: 9 }))).toBe(false);
  expect(isRefused('r:4', step(2, 'failed', { why: 'noRoute', callsign: 'x' }))).toBe(false);
});
