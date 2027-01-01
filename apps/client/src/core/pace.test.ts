import { expect, test } from 'vitest';
import { Pace } from './pace.ts';

const run = (pace: Pace, seconds: number, ms: number): void => {
  for (let i = 0; i < (seconds * 1000) / ms; i++) pace.frame(ms);
};

test('a slow machine draws less, step by step; one hitch changes nothing', () => {
  const pace = new Pace();
  run(pace, 5, 16);
  pace.frame(1000);
  run(pace, 5, 16);
  expect(pace.saved).toBe(0);
  run(pace, 5, 70);
  expect(pace.saved).toBe(1);
  run(pace, 20, 70);
  expect(pace.saved).toBe(2);
});

test('a few slow seconds are forgotten after a long calm, and each time more slowly', () => {
  const pace = new Pace();
  run(pace, 10, 70);
  expect(pace.saved).toBe(2);
  run(pace, 25, 16);
  expect(pace.saved).toBe(2);
  run(pace, 10, 16);
  expect(pace.saved).toBe(1);
  run(pace, 50, 16);
  expect(pace.saved).toBe(1);
  run(pace, 15, 16);
  expect(pace.saved).toBe(0);
  // Neither slow nor calm: nothing to gain.
  run(pace, 10, 70);
  run(pace, 600, 33);
  expect(pace.saved).toBe(2);
});
