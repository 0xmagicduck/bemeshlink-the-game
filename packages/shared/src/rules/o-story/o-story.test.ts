import { expect, test } from 'vitest';
import { ZONE_TILES, zoneIdAt } from '../../coords.ts';
import type { FragmentDef } from '../../story.ts';
import { type Ballot, type Seen, bearing, meets, playersOf, readable, regional, tally, verdict } from './index.ts';

const seen = (more: Partial<Seen> = {}): Seen => ({
  counts: [], inPlace: false, companions: 0, night: false, cities: 0, count: () => 0, readout: () => false, standing: () => 0, remembers: () => false, fragment: () => false, chapter: () => undefined, chose: () => false, ...more,
});

test('counts follow the order of the text, even behind an answer that is already known', () => {
  const c = { all: [{ any: [{ night: false }, { fact: 'mob.killed' as const, count: 2 }] }, { fact: 'trade.done' as const }] };
  expect(meets(c, seen({ counts: [0, 1] }))).toBe(true);
  expect(meets(c, seen({ counts: [1, 0] }))).toBe(false);
  expect(meets({ any: [{ all: [{ night: true }, { fact: 'mob.killed' }] }, { fact: 'trade.done' }] }, seen({ counts: [1, 0] }))).toBe(false);
  expect(meets({ fact: 'mob.killed', count: 2 }, seen({ counts: [1] }))).toBe(false);
  expect(meets({ not: { any: [] } }, seen())).toBe(true);
  expect(meets({ standing: 'mutes', max: -40 }, seen({ standing: () => -40 }))).toBe(true);
  expect(meets({ chapter: 'voice', state: 'closed' }, seen())).toBe(true);
});
test('an event is about those it names', () => {
  expect(playersOf('trade.done', { a: 1, b: 2 } as never)).toEqual([1, 2]);
  expect(playersOf('city.linked', { city: 'x' } as never)).toEqual([]);
});
test('a place is said as a side of the sky and a length of walk', () => {
  expect(bearing({ x: 1000, y: 1000 }, { x: 1000, y: 700 })).toEqual({ dir: 'story.dir.n', far: 'story.far.2' });
  expect(bearing({ x: 1000, y: 1000 }, { x: 970, y: 1030 })).toEqual({ dir: 'story.dir.sw', far: 'story.far.0' });
  // Across the antimeridian, by the short way.
  expect(bearing({ x: 4, y: 1000 }, { x: 65536 * ZONE_TILES - 50, y: 1000 }).dir).toBe('story.dir.w');
});
test('two regions side by side never hold the same half', () => {
  const half = (id: number, key: string, other: string): FragmentDef => ({ id, key, name: { fr: '', en: '' }, chapter: 'c', place: { from: 'player', distance: [0, 1], prefer: [], radius: 1 }, text: 't', needs: [other] });
  const both = new Map([['n', half(1, 'n', 's')], ['s', half(2, 's', 'n')]]);
  const at = (zx: number, zy: number, key = 'n'): string => regional(both.get(key)!, zoneIdAt(zx * ZONE_TILES, zy * ZONE_TILES), (k) => both.get(k)).key;
  for (const [x, y] of [[8480, 5504], [160, 160], [8496, 5520]] as const) {
    expect(at(x, y)).toBe(at(x + 15, y + 15));
    expect(at(x, y, 's')).toBe(at(x, y));
    expect(at(x + 16, y)).not.toBe(at(x, y));
    expect(at(x, y + 16)).not.toBe(at(x, y));
  }
  expect(readable(both.get('n')!, (k) => k === 'n')).toBe(false);
});
test('one voice per cell, the oldest: a field of stations is one place on the map', () => {
  const b = (node: number, zone: number, option: string, at = node): Ballot => ({ node, zone, option, at });
  const many = Array.from({ length: 50 }, (_, i) => b(100 + i, 7, 'relight'));
  const counted = tally([...many, b(1, 7, 'keep'), b(2, 8, 'keep'), b(3, 9, 'relight')]);
  expect(counted.stations).toBe(3);
  expect(Object.fromEntries(counted.shares)).toEqual({ keep: 2, relight: 1 });
  expect(verdict(counted, 3)).toBe('keep');
  expect(verdict(counted, 4)).toBeUndefined();
  expect(verdict(tally([b(1, 1, 'keep'), b(2, 2, 'relight')]), 2)).toBeUndefined();
});
