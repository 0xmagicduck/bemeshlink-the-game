import { content } from '@bml/content';
import { BIOME_KEYS } from '@bml/shared';
import { expect, test } from 'vitest';
import { type Around, LIVES, bedsOf, humOf, livesOf, motorOf, placeOf, workOf } from './around.ts';
import { CUES } from './cues.ts';
import { speak } from './voices.ts';

const DAY: Around = { biome: 'forest', time: 'day', season: 'summer', weather: { kind: 'clear', intensity: 0, wind: 5, celsius: 18 }, below: false, indoors: false };
const rain = { kind: 'rain', intensity: 200, wind: 5, celsius: 14 } as const;

test('every sound of the country exists, and no country is mute', () => {
  for (const biome of BIOME_KEYS) for (const time of ['day', 'night'] as const) {
    const beds = bedsOf({ ...DAY, biome, time });
    if (biome !== 'underground') expect(Object.keys(beds).length, `${biome} ${time}`).toBeGreaterThan(0);
    for (const [key, v] of Object.entries(beds)) {
      expect(CUES[key]?.loop, key).toBeDefined();
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  }
  for (const { cue } of LIVES) expect(CUES[cue], cue).toBeDefined();
});
test('one hears where, when and under what sky one is', () => {
  expect(bedsOf({ ...DAY, biome: 'coast' })).toHaveProperty(['air.surf']);
  expect(bedsOf({ ...DAY, biome: 'plain', time: 'night' })).toHaveProperty(['air.crickets']);
  expect(bedsOf({ ...DAY, biome: 'plain', time: 'night', season: 'winter' })).not.toHaveProperty(['air.crickets']);
  expect(bedsOf({ ...DAY, biome: 'plain', time: 'night', weather: rain })).not.toHaveProperty(['air.crickets']);
  expect(bedsOf({ ...DAY, season: 'winter' })['air.leaves']!).toBeLessThan(bedsOf(DAY)['air.leaves']!);
  expect(bedsOf({ ...DAY, weather: { ...DAY.weather, wind: 18 } })['air.wind']!).toBeGreaterThan(bedsOf(DAY)['air.wind']! * 2);
});
test('the scenery never speaks with the voice of a creature that may be there', () => {
  const text = (layers: unknown): string => JSON.stringify(layers);
  const voices = new Set([...content.mobs.list, ...content.bosses.list, ...content.animals.list].map((d) => text(speak(d.key, 'call'))));
  for (const { cue } of LIVES) expect(voices.has(text(CUES[cue]!.make({ intensity: 1, material: '', signal: 1, variant: '' }))), cue).toBe(false);
});
test('a roof stops the wind and drums under the rain; rock stops everything', () => {
  const [out, inside] = [bedsOf({ ...DAY, weather: rain }), bedsOf({ ...DAY, weather: rain, indoors: true })];
  expect(inside['air.rain']!).toBeLessThan(out['air.rain']! / 2);
  expect(inside['air.wind']!).toBeLessThan(out['air.wind']! / 2);
  expect(inside['air.roof']).toBeGreaterThan(0);
  expect(out).not.toHaveProperty(['air.roof']);
  expect(bedsOf({ ...DAY, weather: rain, below: true })).toEqual({ 'air.cave': 1 });
  expect([{}, { indoors: true }, { below: true }, { biome: 'plain' as const }].map((a) => placeOf({ ...DAY, ...a }))).toEqual(['wood', 'room', 'cave', 'open']);
});
test('birds have their hours, their season and their country, and keep quiet under the rain', () => {
  const who = (a: Partial<Around>): string[] => livesOf({ ...DAY, ...a }).map(([cue]) => cue);
  expect(who({ time: 'dawn' })).toContain('life.blackbird');
  expect(who({ time: 'night' })).toEqual(['life.owl']);
  expect(who({ time: 'night' })).not.toContain('life.blackbird');
  expect(who({ season: 'winter', time: 'dawn' })).not.toContain('life.blackbird');
  expect(who({ season: 'spring' })).toContain('life.cuckoo');
  expect(who({ biome: 'coast' })).toContain('life.gull');
  expect(who({ weather: rain })).toEqual([]);
  expect(who({ below: true })).toEqual(['life.drip', 'life.pebble']);
  // Never a din: something every few seconds at most.
  for (const biome of BIOME_KEYS) for (const time of ['dawn', 'day', 'dusk', 'night'] as const) expect(livesOf({ ...DAY, biome, time }).reduce((s, [, p]) => s + p, 0), `${biome} ${time}`).toBeLessThan(0.25);
});
test('each machine and each carrier of the game has the sound of what it is', () => {
  for (const key of ['wood-heater', 'campfire', 'wind-mast', 'water-wheel', 'engine-generator', 'radio-node']) if (content.structures.get(key)) expect(CUES[humOf(key) ?? '']?.loop, key).toBeDefined();
  for (const s of content.structures.list) expect(CUES[workOf(s.key)]?.loop, s.key).toBeDefined();
  for (const v of content.vehicles.list) expect(CUES[motorOf(v.key)]?.loop, v.key).toBeDefined();
  expect(humOf('wooden-wall')).toBeUndefined();
});
