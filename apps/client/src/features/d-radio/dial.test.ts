import { expect, test } from 'vitest';
import { riseAt } from './dial.tsx';

test('the dial rises at a station that was heard, more for a stronger one, and nowhere else', () => {
  const at = performance.now();
  const peaks = [{ freq: 145_000, quality: 1, at }, { freq: 145_500, quality: 0.2, at }];
  expect(riseAt([], 145_000, 10)).toBe(0);
  expect(riseAt(peaks, 145_250, 10)).toBeLessThan(0.01);
  expect(riseAt(peaks, 145_000, 10)).toBeGreaterThan(0.95);
  expect(riseAt(peaks, 145_020, 10)).toBeLessThan(riseAt(peaks, 145_010, 10));
  expect(riseAt(peaks, 145_500, 10)).toBeCloseTo(0.44, 1);
});
