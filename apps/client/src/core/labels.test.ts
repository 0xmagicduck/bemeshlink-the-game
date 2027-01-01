import { expect, test } from 'vitest';
import { hides, placeLabels, type Wanted } from './labels.ts';

const overlap = (wanted: Wanted[]): boolean => {
  const at = placeLabels(wanted);
  const shown = wanted.filter((w) => at.has(w.id)).map((w) => ({ ...w, y: at.get(w.id)! }));
  return shown.some((a, i) => shown.slice(i + 1).some((b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 && a.y > b.y - b.height && b.y > a.y - a.height));
};
const name = (id: number, x: number, y: number): Wanted => ({ id, x, y, width: 90, height: 16 });

test('the names of two players side by side do not overlap, and the one who is alone keeps his place', () => {
  const two = [name(2, 20, 0), name(1, 0, 3), name(3, 400, 0)];
  expect(overlap(two)).toBe(false);
  const at = placeLabels(two);
  expect(at.get(1)).toBe(3);
  expect(at.get(3)).toBe(0);
  expect(at.get(2)).toBeLessThan(3 - 16);
});

test('in a crowd, what is shown never overlaps, and nobody is named far above his head', () => {
  const crowd = Array.from({ length: 40 }, (_, i) => name(i, (i * 37) % 200, (i * 53) % 90));
  expect(overlap(crowd)).toBe(false);
  const at = placeLabels(crowd);
  expect(at.size).toBeGreaterThan(4);
  for (const w of crowd) if (at.has(w.id)) expect(w.y - at.get(w.id)!).toBeLessThanOrEqual(4 * 18);
});

test('the name of somebody who stands just below does not hide one’s own character', () => {
  const body = { left: -12, right: 12, top: -44, bottom: 0 };
  expect(hides(name(1, 0, -3), body, 0)).toBe(true);
  expect(hides(name(1, 0, -50), body, 0)).toBe(false);
  expect(hides(name(1, 80, -3), body, 0)).toBe(false);
});
