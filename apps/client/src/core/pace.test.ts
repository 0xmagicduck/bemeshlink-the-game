import { expect, test } from 'vitest';
import { Pace } from './pace.ts';

const run = (pace: Pace, frames: number, ms: number): void => {
  for (let i = 0; i < frames; i++) pace.frame(ms);
};

test('a slow machine draws less, step by step; one hitch changes nothing', () => {
  const pace = new Pace(0);
  run(pace, 300, 16);
  pace.frame(1000);
  run(pace, 59, 16);
  expect(pace.saved).toBe(0);
  run(pace, 60, 70);
  expect(pace.saved).toBe(1);
  run(pace, 300, 70);
  expect(pace.saved).toBe(2);
  run(pace, 300, 5);
  expect(pace.saved).toBe(2);
});
