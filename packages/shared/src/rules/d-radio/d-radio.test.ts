import { expect, test } from 'vitest';
import { rng } from '../rng.ts';
import { ZONE_TILES, zoneIdAt, zoneOrigin } from '../../coords.ts';
import { SIGNAL_STEP } from '../../protocol/common.ts';
import { siteAt } from './site.ts';
import { acknowledged, hearVoice, linkBudget, shownSignal } from './index.ts';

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

test('whatever the number of readings, heard or silent, they say no more than the zoom 14 cell of the transmitter and the class of his site', () => {
  const draw = rng(3);
  const cell = zoneOrigin(zoneIdAt(4_296_000, 2_813_000));
  const inCell = (level: number) => ({ x: cell.x + draw.next() * ZONE_TILES, y: cell.y + draw.next() * ZONE_TILES, level });
  const handheld = { height: 1.5, gain: 0, txPower: 37, sensitivity: -116 };
  const [heard, answered] = [new Set<boolean>(), new Set<boolean>()];
  for (let listener = 0; listener < 200; listener++) {
    const level = draw.int(-1, 0);
    const to = { ...handheld, pos: { x: cell.x + draw.int(-6000, 6000), y: cell.y + draw.int(-6000, 6000), level: 0 } };
    const places = Array.from({ length: 20 }, () => inCell(level));
    const classes = new Set(places.map((p) => siteAt(p.x, p.y)));
    const readings = places.map((pos) => ({ site: siteAt(pos.x, pos.y), got: shownSignal({ from: { ...handheld, pos }, to, freq: 145_000, now: 0 }) }));
    expect(new Set(readings.map((r) => JSON.stringify(r))).size).toBe(classes.size);
    for (const r of readings) heard.add(!!r.got);
    expect((readings[0]?.got?.rssi ?? 0) % SIGNAL_STEP).toBeCloseTo(0);
    expect((readings[0]?.got?.snr ?? 0) % SIGNAL_STEP).toBeCloseTo(0);
    // The other way round: who calls learns no more about those who listen.
    const answers = new Map(places.map((pos) => [`${siteAt(pos.x, pos.y)}:${acknowledged({ from: to, to: { ...handheld, pos }, freq: 145_000, now: 0 })}`, acknowledged({ from: to, to: { ...handheld, pos }, freq: 145_000, now: 0 })]));
    expect(answers.size).toBe(classes.size);
    for (const a of answers.values()) answered.add(a);
  }
  // The listeners stood on both sides of the edge, or this proves nothing.
  expect([heard.size, answered.size]).toEqual([2, 2]);
});

test('in one gallery, one hears who is near, always as well, and nobody further', () => {
  const at = { x: 4_296_000, y: 2_813_000, level: -2 };
  const link = (tiles: number) => ({ from: { pos: { ...at, x: at.x + tiles }, height: 1.5, gain: 0, txPower: 37 }, to: { pos: at, height: 1.5, gain: 0, sensitivity: -116 }, freq: 145_000, now: 0 });
  expect(shownSignal(link(5))).toBeDefined();
  expect(shownSignal(link(30))).toEqual(shownSignal(link(5)));
  expect(acknowledged(link(30))).toBe(true);
  expect(shownSignal(link(64))).toBeUndefined();
  expect(acknowledged(link(64))).toBe(false);
});
