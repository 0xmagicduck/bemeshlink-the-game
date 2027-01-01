import { BEACONS, BEACON_LINES, type BeaconNetwork } from '@bml/content/d-radio/beacons';
import { type I18nText, type RadioDef, type Vec, WORLD_TILES, type Weather, hash, wrapX, zoneIdAt } from '@bml/shared';
import { type Path, pathLoss, shownSignal, weatherLoss } from '@bml/shared/rules/d-radio/index';
import { callsignKey } from '@bml/shared/rules/d-radio/callsign';
import type { Node, Signal } from './air.ts';

/** One of them speaks every forty seconds: whoever tunes in does not wait long. */
const PERIOD_MS = 40_000;
const SEED = 0xbea;
/** Towns that are on no map. */
const NAMES = ['Ormeval', 'Sainte-Aube', 'Le Guet', 'Hauterive', 'Port-Nacre', 'Grand-Vent', 'Les Aulnes', 'Combe-Noire', 'Ravelin', 'Clairpont', 'Trois-Feux', 'La Jetée', 'Sablonne', 'Pierrelune', 'Val-Serein', 'Mornelune'];

export type Beacon = { id: number; network: BeaconNetwork; pos: Vec; freq: number; callsign: string; voice: string };
/** Those of a band around a place. A few dozen at most. */
export function beaconsAround(band: RadioDef['band'], { x, y }: Vec): Beacon[] {
  const network = BEACONS.find((n) => n.band === band);
  if (!network) return [];
  const { grid, freq: [first, step, steps], voices } = network;
  const columns = WORLD_TILES / grid;
  // Short waves come from the whole world.
  const reach = band === 'hf' ? columns / 2 : 2;
  const [i, j] = [Math.floor(x / grid), Math.floor(y / grid)];
  const out: Beacon[] = [];
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx < reach + (band === 'hf' ? 0 : 1); dx++) {
      const [a, b] = [(i + dx + columns) % columns, j + dy];
      if (b < 0 || b >= columns) continue;
      const h = hash(SEED, grid, a, b);
      const jitter = (bits: number): number => ((((h >>> bits) & 255) - 128) / 256) * 0.3;
      const name = NAMES[h % NAMES.length]!;
      // Two neighbours never share a frequency, and the calling frequency stays free.
      const freq = first + ((a * 5 + b * 17) % steps) * step;
      out.push({ id: h, network, pos: { x: wrapX((a + 0.5 + jitter(0)) * grid), y: (b + 0.5 + jitter(8)) * grid }, freq: freq === 145_000 ? freq + 20 : freq, callsign: `${name} ${(h >>> 20) % 90 + 10}`, voice: voices[(h >>> 16) % voices.length]! });
    }
  }
  return out;
}

const losses = new Map<string, Path>();
/** What this set gets of a beacon. */
export function beaconSignal({ pos, network, freq }: Beacon, node: Node, now: number, storm: number, noise: number, sky: Weather['kind'] = 'clear'): Signal | undefined {
  const from = { pos: { ...pos, level: 0 }, height: network.height, gain: network.gain };
  const to = { pos: node.pos, height: node.height, gain: node.gain, clutter: node.clutter ?? 0, ...(node.radio.beam && { beam: node.radio.beam, azimuth: node.azimuth ?? 0 }) };
  const key = `${node.place}|${pos.x}|${pos.y}`;
  let path = network.band === 'vhf' ? losses.get(key) : undefined;
  if (network.band === 'vhf' && !path) {
    if (losses.size > 50_000) losses.clear();
    losses.set(key, (path = pathLoss(from, to, freq, now)));
  }
  return shownSignal({ from: { ...from, txPower: network.txPower }, to: { ...to, sensitivity: node.radio.sensitivity }, freq, now, storm, noise, loss: weatherLoss(from, to, ['clear', sky], freq), ...(path && { path }) });
}

/** Number of its turn to speak: it changes when it takes the microphone. */
export const turn = (b: Beacon, now: number): number => Math.floor((now + (b.id % PERIOD_MS)) / PERIOD_MS);

/** The sky first, when it is about to matter: whoever listens knows before the others. */
export function beaconLine(b: Beacon, now: number, storm: number, weather: (now: number, at: Vec) => Weather): I18nText {
  const n = turn(b, now);
  const name = { key: 'name', value: { t: 'text', v: b.callsign } } as const;
  if (storm > 40 && n % 2 === 0) return { key: 'beacon.storm', params: [name] };
  if (n % 3 === 0) {
    const soon = weather(now + 20 * 60_000, b.pos);
    return { key: 'beacon.weather', params: [name, { key: 'sky', value: { t: 'key', v: `beacon.sky.${soon.kind}` } }, { key: 'celsius', value: { t: 'number', v: soon.celsius } }] };
  }
  return { key: `beacon.${b.voice}.${(hash(b.id, n) % BEACON_LINES[b.voice]!) + 1}`, params: [name] };
}
/** Nobody may pass for a station of the game. */
export const isBeaconName = (callsign: string): boolean => NAMES.some((n) => callsignKey(callsign).startsWith(callsignKey(n)));
export const zoneOfBeacon = (b: Beacon): number => zoneIdAt(b.pos.x, b.pos.y);
