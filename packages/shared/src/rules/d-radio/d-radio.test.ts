import { expect, test } from 'vitest';
import { rng } from '../rng.ts';
import { ZONE_TILES, zoneIdAt, zoneOrigin } from '../../coords.ts';
import { SIGNAL_STEP } from '../../protocol/common.ts';
import { hearVoice, linkBudget, shownSignal } from './index.ts';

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

test('rock cuts a radio off: one level down only the nearest hear, deeper nobody does, a gallery carries a little', () => {
  const at = { x: 4_296_000, y: 2_813_000, level: 0 };
  const link = (from: typeof at, to: typeof at) =>
    linkBudget({ from: { pos: from, height: 1.5, gain: 0, txPower: 37 }, to: { pos: to, height: 1.5, gain: 0, sensitivity: -116 }, freq: 145_000, now: 0 });
  const near = { ...at, x: at.x + 20 };
  expect(link(at, near).ok).toBe(true);
  const far = { ...at, x: at.x + 1000 };
  expect(link(at, far).ok).toBe(true);
  expect(link({ ...at, level: -1 }, near).ok).toBe(true);
  expect(link({ ...at, level: -1 }, far)).toMatchObject({ ok: false, why: 'rock' });
  expect(link(at, { ...near, level: -3 })).toMatchObject({ ok: false, why: 'rock' });
  expect(link({ ...at, level: -2 }, { ...near, level: -2 }).ok).toBe(true);
  expect(link({ ...at, level: -2 }, { ...at, x: at.x + 300, level: -2 }).ok).toBe(false);
});

test('whatever the number of readings, they say no more than the zoom 14 cell of the transmitter', () => {
  const draw = rng(3);
  const cell = zoneOrigin(zoneIdAt(4_296_000, 2_813_000));
  const inCell = (level: number) => ({ x: cell.x + draw.next() * ZONE_TILES, y: cell.y + draw.next() * ZONE_TILES, level });
  for (let listener = 0; listener < 60; listener++) {
    const level = draw.int(-2, 0);
    const to = { pos: { x: cell.x + draw.int(-3000, 3000), y: cell.y + draw.int(-3000, 3000), level: draw.pick([0, level]) }, height: 1.5, gain: 0, sensitivity: -116 };
    const readings = Array.from({ length: 20 }, () => shownSignal({ from: { pos: inCell(level), height: 1.5, gain: 0, txPower: 37 }, to, freq: 145_000, now: 0 }));
    expect(new Set(readings.map((r) => JSON.stringify(r))).size).toBe(1);
    expect(readings[0]!.rssi % SIGNAL_STEP).toBeCloseTo(0);
    expect(readings[0]!.snr % SIGNAL_STEP).toBeCloseTo(0);
  }
});
