import { expect, test } from 'vitest';
import { carrierSpeed } from './riding.ts';

test('a mount beats a vehicle off the road and loses on it', () => {
  const car = { speed: 18, terrain: { road: 1, mud: 0.1 }, elsewhere: 0.35, seats: 4, slots: 24 };
  const horse = { speed: 11, terrain: { road: 1, mud: 0.7 }, elsewhere: 0.85, seats: 1, slots: 8 };
  const on = (def: typeof car, step: string): number => carrierSpeed(def as never, { step });
  expect(on(car, 'road')).toBeGreaterThan(on(horse as never, 'road'));
  for (const ground of ['mud', 'grass']) expect(on(horse as never, ground)).toBeGreaterThan(on(car, ground));
  expect(carrierSpeed(horse, { step: 'sand', speed: 0.5 })).toBeCloseTo(11 * 0.85 * 0.5);
});
