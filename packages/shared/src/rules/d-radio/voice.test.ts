import { expect, test } from 'vitest';
import { rng } from '../rng.ts';
import { hearVoice } from './index.ts';

const text = 'le pont tient encore et je laisse du cuivre au pied du mât';
const words = (parts: ReturnType<typeof hearVoice>): number => parts.reduce((n, p) => n + (p.t === 'lost' ? p.words : p.v.split(' ').length), 0);

test('a voice loses more words as the signal weakens, and every word is either said or counted', () => {
  const draw = rng(7);
  const lost = [30, 8, 0, -20].map((snr) => {
    const parts = hearVoice(text, snr, () => draw.next());
    expect(words(parts)).toBe(text.split(' ').length);
    return parts.reduce((n, p) => n + (p.t === 'lost' ? p.words : 0), 0);
  });
  expect(hearVoice(text, 30, () => 0)).toEqual([{ t: 'said', v: text }]);
  expect(lost[0]).toBe(0);
  expect(lost[1]).toBeGreaterThan(0);
  expect(lost[2]).toBeGreaterThan(lost[1]!);
  expect(lost[3]).toBe(13);
  let flip = 0;
  const broken = hearVoice('a '.repeat(80).trim(), 5, () => (flip++ % 2 ? 1 : 0));
  expect(broken).toHaveLength(64);
  expect(words(broken)).toBe(80);
});
