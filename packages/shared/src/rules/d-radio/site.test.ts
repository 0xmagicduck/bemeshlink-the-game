import { expect, test } from 'vitest';
import { WORLD_ZONES, ZONE_AREA, ZONE_TILES, zoneIdAt, zoneOrigin } from '../../index.ts';
import { rng } from '../rng.ts';
import { gameLink, shownSignal } from './index.ts';
import { SITES, type Site, reliefOf, siteAt } from './site.ts';

const draw = rng(11);
const cells = Array.from({ length: 150 }, () => zoneIdAt(draw.int(0, WORLD_ZONES - 1) * ZONE_TILES, draw.int(2000, 14_000) * ZONE_TILES));
const STEP = 8;
const places = (zone: number): { x: number; y: number; site: Site }[] => {
  const { x, y } = zoneOrigin(zone);
  return Array.from({ length: (ZONE_TILES / STEP) ** 2 }, (_, i) => ({ x: x + (i % (ZONE_TILES / STEP)) * STEP + 3, y: y + Math.floor(i / (ZONE_TILES / STEP)) * STEP + 5 })).map((p) => ({ ...p, site: siteAt(p.x, p.y) }));
};

test('what an attacker learns of a place beyond its cell: less than three bits, and never where to walk', () => {
  let [smallest, bits] = [1, 0];
  for (const zone of cells) {
    const all = places(zone);
    for (const site of SITES) {
      const same = all.filter((p) => p.site === site);
      const share = same.length / all.length;
      smallest = Math.min(smallest, share);
      bits += -share * Math.log2(share) / cells.length;
      // His best guess is a tile of the densest spot: even there, he sees somebody in front of him less than once in forty.
      const best = Math.max(...same.filter((_, i) => i % 7 === 0).map((g) => same.filter((p) => Math.hypot(p.x - g.x, p.y - g.y) <= 16).length));
      expect(best / same.length).toBeLessThan(0.04);
    }
  }
  expect(smallest).toBeGreaterThan(0.15);
  // On average, one and a half bits out of the eighteen that separate a cell from a tile.
  expect(bits).toBeLessThan(1.6);
  expect(Math.log2(ZONE_AREA)).toBe(18);
});

test('two places of one cell and one class give the same reading everywhere, whatever the station', () => {
  for (const zone of cells.slice(0, 12)) {
    const all = places(zone);
    const origin = zoneOrigin(zone);
    for (const site of SITES) {
      const same = all.filter((p) => p.site === site);
      for (let k = 0; k < 40; k++) {
        const to = { pos: { x: origin.x + draw.int(-9000, 9000), y: origin.y + draw.int(-9000, 9000), level: 0 }, height: draw.int(1, 30), gain: draw.int(0, 12), sensitivity: -132, beam: 13, azimuth: draw.int(0, 255) };
        const read = (p: { x: number; y: number }) => shownSignal({ from: { pos: { ...p, level: 0 }, height: 3, gain: 6, txPower: 22 }, to, freq: 869_618, now: 0 });
        expect(read(draw.pick(same))).toEqual(read(draw.pick(same)));
      }
    }
  }
});

test('higher ground is almost never worse, and a crest reaches clearly more people than a hollow', () => {
  const heard = { hollow: 0, slope: 0, crest: 0 };
  const gained: number[] = [];
  let worse = 0;
  for (const zone of cells) {
    const r = reliefOf(zone);
    expect(r.hollow).toBeLessThanOrEqual(r.slope);
    expect(r.slope).toBeLessThanOrEqual(r.crest);
    const all = places(zone);
    for (let k = 0; k < 6; k++) {
      const to = { pos: { x: all[0]!.x + draw.int(-6000, 6000), y: all[0]!.y + draw.int(-6000, 6000), level: 0 }, height: 1.5, gain: 0, sensitivity: -129 };
      const levels = SITES.map((site) => gameLink({ from: { pos: { ...all.find((p) => p.site === site)!, level: 0 }, height: 3, gain: 6, txPower: 22 }, to, freq: 869_618, now: 0 }));
      SITES.forEach((site, i) => (heard[site] += levels[i]!.ok ? 1 : 0));
      // The obstacle that counts may change with the height: a few dB, rarely.
      if (levels[2]!.rssi < levels[0]!.rssi - 1) worse++;
      gained.push(levels[2]!.rssi - levels[0]!.rssi);
    }
  }
  expect(worse / gained.length).toBeLessThan(0.05);
  expect(gained.toSorted((a, b) => a - b)[gained.length >> 1]).toBeGreaterThan(4);
  expect(heard.crest).toBeGreaterThan(heard.hollow * 1.15);
});
