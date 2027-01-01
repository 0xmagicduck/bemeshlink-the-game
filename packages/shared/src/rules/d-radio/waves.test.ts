import { expect, test } from 'vitest';
import { lonLatToTile, metresPerTile } from '../../index.ts';
import { rng } from '../rng.ts';
import { DAY_MS } from '../time.ts';
import { callsignError, callsignKey, drawCallsign } from './callsign.ts';
import { type LinkInput, gameLink, weatherLoss } from './index.ts';
import { airtime, airtimeLeft, dutyNow } from './lora.ts';
import { noiseFloor, solarStorm, strikes } from './sky.ts';
import { clutter, freeSpace, planeEarth } from './waves.ts';

const here = { ...lonLatToTile({ lon: 4.35, lat: 50.85 }), level: 0 };
/** Local noon is half a day after midnight, at this longitude. */
const noon = DAY_MS - (here.x / 2 ** 23) * DAY_MS + DAY_MS / 2;
const midnight = noon + DAY_MS / 2;
const west = (km: number) => ({ ...here, x: here.x - (km * 1000) / metresPerTile(here.y) });
const hf = (km: number, khz: number, now: number, storm = 0) => gameLink({ from: { pos: here, height: 8, gain: 2, txPower: 50 }, to: { pos: west(km), height: 8, gain: 2, sensitivity: -121 }, freq: khz, now, storm, noise: noiseFloor(khz) }).snr;
const mesh = (change: Partial<LinkInput['from']>, to: Partial<LinkInput['to']> = {}, rest: Partial<LinkInput> = {}) =>
  gameLink({ from: { pos: here, height: 8, gain: 6, txPower: 22, ...change }, to: { pos: west(20), height: 8, gain: 6, sensitivity: -129, ...to }, freq: 869_618, now: 0, ...rest });

test('the laws one can check by hand: 6 dB for each double of distance in free space, 12 over the ground, height is worth power', () => {
  expect(freeSpace(1000, 1000)).toBeCloseTo(92.45);
  expect(freeSpace(2000, 145) - freeSpace(1000, 145)).toBeCloseTo(6.02);
  expect(planeEarth(20_000, 2, 2) - planeEarth(10_000, 2, 2)).toBeCloseTo(12.04);
  expect(planeEarth(10_000, 2, 2) - planeEarth(10_000, 20, 2)).toBeCloseTo(20);
});

test('power, gain, aim, height, woods, rain and noise each count, and by how much', () => {
  const base = mesh({});
  expect(mesh({ txPower: 25 }).rssi - base.rssi).toBeCloseTo(3);
  expect(mesh({ gain: 12 }).rssi - base.rssi).toBeCloseTo(6);
  // West is 128. A beam 13 wide loses half its power at its edge, and nearly everything behind.
  expect(mesh({ beam: 13, azimuth: 128 }).rssi - base.rssi).toBeCloseTo(0, 0);
  expect(mesh({ beam: 13, azimuth: 115 }).rssi - base.rssi).toBeCloseTo(-3, 0);
  expect(mesh({ beam: 13, azimuth: 0 }).rssi - base.rssi).toBeCloseTo(-20);
  expect(mesh({ height: 25 }).rssi).toBeGreaterThan(base.rssi + 3);
  expect(mesh({ height: 2, clutter: 10 }).rssi).toBeLessThan(mesh({ height: 2 }).rssi - 10);
  expect(clutter(10, 18, 868)).toBe(0);
  expect(mesh({}, {}, { noise: -90 }).snr).toBeCloseTo(base.snr - 29);
  expect(mesh({ pos: { ...here, level: -2 } })).toMatchObject({ ok: false, why: 'rock' });
  // The same both ways.
  expect(mesh({ pos: west(20) }, { pos: here }).rssi).toBeCloseTo(base.rssi);
});

test('rain on the leaves costs a step in the woods, nothing in the open, nothing on a mast above them, and fog carries', () => {
  const at = (clutter_: number, height = 1.5) => ({ pos: here, height, gain: 0, clutter: clutter_ });
  const far = { pos: west(20), height: 1.5, gain: 0, clutter: 14 };
  const rain = weatherLoss(at(14), far, ['rain', 'rain'], 869_618);
  expect(rain).toBeGreaterThan(6);
  expect(weatherLoss(at(14), far, ['snow', 'snow'], 869_618)).toBeCloseTo(rain / 2);
  expect(weatherLoss(at(14), far, ['clear', 'clear'], 869_618)).toBe(0);
  expect(weatherLoss(at(0), { ...far, clutter: 0 }, ['rain', 'rain'], 869_618)).toBe(0);
  expect(weatherLoss(at(14, 20), { ...far, height: 20 }, ['rain', 'rain'], 869_618)).toBe(0);
  expect(weatherLoss(at(14), far, ['rain', 'rain'], 7000)).toBe(0);
  expect(weatherLoss(at(14), far, ['fog', 'fog'], 145_000)).toBeCloseTo(-6);
});

test('lightning looks for the tallest masts, only in a thunderstorm, and tells the same story twice', () => {
  const week = 7 * 24 * 3_600_000;
  const count = (metres: number): number => Array.from({ length: 40 }, (_, id) => strikes(id, metres, { x: here.x + id * 20_000, y: here.y }, 0, week)).reduce((a, b) => a + b, 0);
  const [low, high] = [count(4), count(25)];
  expect(high).toBeGreaterThan(low);
  expect(low).toBeGreaterThan(0);
  // A tall mast is struck now and then, not every evening.
  expect(high / 40).toBeLessThan(20);
  expect(strikes(3, 25, here, 0, week)).toBe(strikes(3, 25, here, 0, week / 2) + strikes(3, 25, here, week / 2, week));
  expect(strikes(3, 25, here, week, week)).toBe(0);
});

test('short waves: near ones by day on the low band, a continent by night, nothing in a solar storm', () => {
  expect(hf(300, 3500, noon)).toBeGreaterThan(0);
  expect(hf(3000, 3500, noon)).toBeLessThan(-20);
  expect(hf(3000, 3500, midnight)).toBeGreaterThan(10);
  // The zone of silence: too far for the ground, too near for the sky.
  expect(hf(400, 7000, midnight)).toBeLessThan(-20);
  expect(hf(3000, 7000, midnight)).toBeGreaterThan(10);
  expect(hf(3000, 14_000, noon)).toBeGreaterThan(5);
  expect(hf(3000, 14_000, midnight)).toBeLessThan(-20);
  expect(hf(3000, 14_000, noon, 1)).toBeLessThan(-20);
});

test('the sun has its moods: most hours are calm, each storm rises, and ends', () => {
  const hours = Array.from({ length: 24 * 60 }, (_, i) => solarStorm(i * 3_600_000 + 1_000_000));
  const loud = hours.filter((h) => h.storm > 40).length / hours.length;
  expect(loud).toBeGreaterThan(0.02);
  expect(loud).toBeLessThan(0.25);
  for (const [i, h] of hours.entries()) if (h.storm) expect(h.until).toBeGreaterThan(i * 3_600_000 + 1_000_000);
  expect(noiseFloor(3600, { weather: { kind: 'storm', intensity: 200 } })).toBeGreaterThan(noiseFloor(3600) + 10);
});

test('a packet takes its time, and an hour on the air is given back slowly', () => {
  expect(airtime(40)).toBeGreaterThan(300);
  expect(airtime(180)).toBeGreaterThan(1200);
  expect(airtime(180)).toBeLessThan(2000);
  expect(airtime(400)).toBeGreaterThan(airtime(184) * 2);
  const duty = { usedMs: 360_000, at: 0 };
  expect(airtimeLeft(duty, 0, 10)).toBe(0);
  expect(dutyNow(duty, 1_800_000, 10)).toBe(180_000);
  expect(dutyNow(duty, 3_600_000, 10)).toBe(0);
});

test('callsigns are words of the land, and nothing that looks like a real one passes', () => {
  const draw = rng(5);
  for (let i = 0; i < 2000; i++) expect(callsignError(drawCallsign(draw))).toBeUndefined();
  for (const real of ['ON4ABC', 'on4abc', 'F5XYZ', 'K1A', 'W1AW/P', 'ON4ABC-7', 'O N 4 A B C', '2E0AAA', '3DA0RS', 'JA1AAA', 'VP8/F5XYZ', 'F4KLM-P']) expect(callsignError(real), real).toBe('real');
  for (const fine of ['Brume 27', 'Crête du Tambour', 'Nomad-12345', 'La meunière', 'Genêt 4', '12 apôtres', 'Ajonc 12', 'Poste 7 du col']) expect(callsignError(fine), fine).toBeUndefined();
  for (const real of ['F4ABC Paul', 'de F4ABC', 'ON4ABC (Jean)', 'F4ABC_Jo', 'ON4ABC, Jo', 'F4ABC’Jo', 'Ｆ４ＡＢＣ Jo', 'F4 ABC Paul', 'F4-ABC Jo', 'de F-4-ABC Jo']) expect(callsignError(real), real).toBe('real');
  for (const cry of ['S.O.S.', 'MAYDAY MAYDAY', 'pan pan', 'Pan-Pan du ravin', 'Admin du ravin']) expect(callsignError(cry), cry).toBe('reserved');
  expect(callsignError('..')).toBe('short');
  expect(callsignKey('Brúme  27')).toBe(callsignKey('BRUME-27'));
});
