import { expect, test } from 'vitest';
import { ZONE_TILES, zoneIdAt } from '../../coords.ts';
import type { FragmentDef } from '../../story.ts';
import { type Ballot, type Seen, WINDS, bearing, lacking, meets, playersOf, readable, regional, stale, tally, verdict } from './index.ts';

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
test('what is missing is said when it is only goods', () => {
  const count = (item: string): number => (item === 'hay' ? 3 : 0);
  expect(lacking({ all: [{ has: { item: 'rope', qty: 1 } }, { has: { item: 'hay', qty: 5 } }] }, count)).toEqual([{ item: 'rope', qty: 1 }, { item: 'hay', qty: 2 }]);
  expect(lacking({ has: { item: 'hay', qty: 3 } }, count)).toEqual([]);
  expect(lacking({ all: [{ has: { item: 'rope', qty: 1 } }, { night: true }] }, count)).toEqual([]);
});
test('an event is about those it names', () => {
  expect(playersOf('trade.done', { a: 1, b: 2 } as never)).toEqual([1, 2]);
  expect(playersOf('city.linked', { city: 'x' } as never)).toEqual([]);
});
test('a place is said as a side of the sky and a length of walk', () => {
  expect(bearing({ x: 1000, y: 1000 }, { x: 1000, y: 700 })).toEqual({ dir: 'story.dir.n', far: 'story.far.3' });
  expect(bearing({ x: 1000, y: 1000 }, { x: 970, y: 1030 })).toEqual({ dir: 'story.dir.sw', far: 'story.far.1' });
  // Across the antimeridian, by the short way.
  expect(bearing({ x: 4, y: 1000 }, { x: 65536 * ZONE_TILES - 50, y: 1000 }).dir).toBe('story.dir.w');
});
test('whoever walks where the words say, and asks again when they have changed, arrives', () => {
  // He has no map and no numbers: one of eight sides of the sky, straight on, until he is told something else.
  for (let turn = 0; turn < 64; turn++) for (const far of [60, 400, 1200]) {
    const to = { x: 5000 + Math.cos((turn * Math.PI) / 32) * far, y: 5000 + Math.sin((turn * Math.PI) / 32) * far };
    let me = { x: 5000, y: 5000 };
    let way = { ...bearing(me, to), d: far };
    let walked = 0;
    while (Math.hypot(to.x - me.x, to.y - me.y) > 10 && walked < 3 * far) {
      const a = (WINDS.indexOf(way.dir.slice('story.dir.'.length) as 'n') * Math.PI) / 4;
      me = { x: me.x + Math.cos(a), y: me.y + Math.sin(a) };
      walked++;
      const d = Math.hypot(to.x - me.x, to.y - me.y);
      if (stale(way.d, d)) way = { ...bearing(me, to), d };
    }
    expect(walked, `${turn}/64 of a turn, ${far} tiles`).toBeLessThan(1.6 * far);
  }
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
