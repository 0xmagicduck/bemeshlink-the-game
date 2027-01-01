import { expect, test } from 'vitest';
import { ploughed } from './fields.ts';

const GROUNDS: Record<string, string> = { F: 'furrows', d: 'dirt', t: 'track', a: 'asphalt', m: 'meadow' };
/** `=` where furrows are drawn. */
const draw = (row: string): string => [...row].map((c, x) => (ploughed((dx) => GROUNDS[row[x + dx] ?? '']) ? '=' : c)).join('');

test('a field is ploughed over its bare rows, and what crosses it is not', () => {
  expect(draw('FFdFFddFF')).toBe('=========');
  for (const way of ['t', 'tt', 'a', 'aa', 'm', 'mm', 'dt', 'td', 'ma', 'ddd']) expect(draw(`FF${way}FF`)).toBe(`==${way}==`);
  // At the edge of a field, bare earth stays bare. The first tile of a chunk looks at the one before it.
  expect(draw('dFFdd')).toBe('d==dd');
});
