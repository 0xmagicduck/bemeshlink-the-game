import { content } from '@bml/content';
import { BEACONS, BEACON_LINES } from '@bml/content/d-radio/beacons';
import { type Vec, DAY_MS, lonLatToTile, rng, weatherAt } from '@bml/shared';
import { callsignError } from '@bml/shared/rules/d-radio/callsign';
import { noiseFloor } from '@bml/shared/rules/d-radio/sky';
import { expect, test } from 'vitest';
import { fr, en } from '../../../../client/src/features/d-radio/texts.ts';
import { Sky } from './air.fixture.ts';
import { beaconLine, beaconSignal, beaconsAround, isBeaconName, turn } from './beacons.ts';

/** How many a set hears there at that time. */
function heard(item: string, at: Vec, now: number): number {
  const sky = new Sky();
  const node = sky.node(1, at, content.items.need(item).radio!);
  return beaconsAround(node.radio.band, at).filter((b) => beaconSignal(b, node, now, 0, noiseFloor(b.freq, { x: at.x, now }))).length;
}

test('anywhere in the world, day or night, the sets of the first hour find a voice', () => {
  const draw = rng(11);
  const places = [
    ...Array.from({ length: 150 }, () => lonLatToTile({ lon: draw.next() * 360 - 180, lat: draw.next() * 130 - 60 })),
    // Where the metres of a tile are the longest, and in the middle of nowhere.
    ...[0, 30, 90, -140].map((lon) => lonLatToTile({ lon, lat: 0 })), lonLatToTile({ lon: 5.6, lat: 50.2 }),
  ];
  const share = (item: string): number => places.filter((p) => heard(item, p, 0.5 * DAY_MS) > 0 && heard(item, p, 0) > 0).length / places.length;
  const [crystal, vhf] = [share('crystal-receiver'), share('vhf-receiver')];
  console.log(`heard day and night: crystal receiver ${Math.round(crystal * 100)}% of places, VHF receiver ${Math.round(vhf * 100)}%`);
  expect(crystal).toBe(1);
  expect(vhf).toBeGreaterThan(0.8);
});

test('on short waves, the world comes and goes with the sun', () => {
  const at = lonLatToTile({ lon: 5.6, lat: 50.2 });
  // Each longitude has its own hour: at 0 it is noon in Europe.
  const day = heard('regenerative-receiver', at, 0);
  const night = heard('regenerative-receiver', at, 0.5 * DAY_MS);
  expect(night).toBeGreaterThan(day);
  expect(night).toBeGreaterThan(3);
});

test('every line exists in both languages, and no beacon carries a callsign somebody may have', () => {
  const at = lonLatToTile({ lon: 5.6, lat: 50.2 });
  for (const n of BEACONS) for (const voice of n.voices) for (let i = 1; i <= BEACON_LINES[voice]!; i++) for (const d of [fr, en]) expect(d, `beacon.${voice}.${i}`).toHaveProperty([`beacon.${voice}.${i}`]);
  for (const band of ['crystal', 'vhf', 'hf'] as const) {
    for (const b of beaconsAround(band, at)) {
      expect(callsignError(b.callsign)).toBeUndefined();
      expect(isBeaconName(b.callsign)).toBe(true);
      for (let t = 0; t < 20; t++) expect(fr).toHaveProperty([beaconLine(b, t * 40_000, t * 10, (now, { x, y }) => weatherAt(now, x, y)).key]);
      expect(turn(b, 40_000)).toBe(turn(b, 0) + 1);
    }
  }
});
