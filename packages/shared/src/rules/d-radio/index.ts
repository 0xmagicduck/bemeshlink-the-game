import type { Pos } from '../../coords.ts';
import { deltaX, metresPerTile } from '../../coords.ts';
import type { Heard } from '../../protocol/common.ts';
import { heightAt } from '../relief.ts';

/**
 * Owned by lot D, who replaces the body. The signature is the contract: pure, symmetric in terrain, usable by the
 * server to decide and by the client to preview a site before building a mast.
 */
export type Antenna = { pos: Pos; /** Metres above the ground */ height: number; /** dBi */ gain: number };
export type LinkInput = {
  from: Antenna & { /** dBm */ txPower: number };
  to: Antenna & { /** dBm */ sensitivity: number };
  /** kHz */
  freq: number;
  /** Game time: HF depends on day and night. */
  now: number;
  /** Extra loss in dB: rain, vegetation. */
  loss?: number;
  /** Noise floor in dBm: thunderstorm, jamming, solar storm. */
  noise?: number;
};
export type Link = { rssi: number; snr: number; ok: boolean; /** Dominant reason when it fails */ why?: 'distance' | 'relief' | 'rock' | 'noise' };

/** Rock stops the waves: dB for each level crossed, and for each metre of gallery. */
const ROCK_DB_PER_LEVEL = 70;
const ROCK_DB_PER_METRE = 0.8;
const FLOOR_METRES = 3;
const QUIET_NOISE = -117;
/** Radius of the Earth with standard refraction, 4/3. */
const EFFECTIVE_RADIUS_M = 8_495_000;

// shortcut: free space + one knife edge per obstacle class, no HF sky wave; lot D replaces it.
export function linkBudget({ from, to, freq, loss = 0, noise = QUIET_NOISE }: LinkInput): Link {
  const dx = deltaX(from.pos.x, to.pos.x);
  const dy = to.pos.y - from.pos.y;
  const metres = Math.max(Math.hypot(dx, dy) * metresPerTile((from.pos.y + to.pos.y) / 2), 1);
  const mhz = freq / 1000;
  const a = heightAt(from.pos.x, from.pos.y) + from.height + Math.max(from.pos.level, 0) * FLOOR_METRES;
  const b = heightAt(to.pos.x, to.pos.y) + to.height + Math.max(to.pos.level, 0) * FLOOR_METRES;
  // Highest obstacle above the line of sight, Earth curvature included.
  let worst = 0;
  const samples = Math.min(Math.max(Math.ceil(metres / 250), 2), 64);
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const bulge = (metres * t * metres * (1 - t)) / (2 * EFFECTIVE_RADIUS_M);
    worst = Math.max(worst, heightAt(from.pos.x + dx * t, from.pos.y + dy * t) + bulge - (a + (b - a) * t));
  }
  const freeSpace = 20 * Math.log10(metres / 1000) + 20 * Math.log10(mhz) + 32.45;
  const relief = worst > 0 ? Math.min(6 + worst * 0.6, 60) : 0;
  // Up through the rock and down again, unless both stand in the same gallery.
  const levels = Math.max(-from.pos.level, 0) + Math.max(-to.pos.level, 0);
  const through = levels * ROCK_DB_PER_LEVEL;
  const rock = levels > 0 && from.pos.level === to.pos.level ? Math.min(metres * ROCK_DB_PER_METRE, through) : through;
  const rssi = from.txPower + from.gain + to.gain - freeSpace - relief - rock - loss;
  const snr = rssi - noise;
  const ok = rssi >= to.sensitivity && rssi >= noise - 10;
  return ok ? { rssi, snr, ok } : { rssi, snr, ok, why: rock > 20 ? 'rock' : relief > 20 ? 'relief' : noise > QUIET_NOISE ? 'noise' : 'distance' };
}

/** SNR in dB above which a voice is whole, and below which nothing is understood. */
const CLEAR_SNR = 15;
const LOST_SNR = -5;
/** What is left of a spoken text. `draw` gives numbers in 0..1. Runs on the server for a player: his listeners get the gaps, not the words. Runs in the client for a character, whose text it translates (`line`), unless the line is `whole`. */
export function hearVoice(text: string, snr: number, draw: () => number): Heard {
  const loss = Math.min(Math.max((CLEAR_SNR - snr) / (CLEAR_SNR - LOST_SNR), 0), 1);
  const out: Heard = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = out.at(-1);
    if (draw() < loss) {
      if (last?.t === 'lost') last.words++;
      else out.push({ t: 'lost', words: 1 });
    } else if (last?.t === 'said') last.v += ` ${word}`;
    else out.push({ t: 'said', v: word });
  }
  // The protocol carries 64 parts: the rest of a very broken message is one last gap.
  if (out.length > 64) out.splice(63, Infinity, { t: 'lost', words: out.slice(63).reduce((n, p) => n + (p.t === 'lost' ? p.words : p.v.split(' ').length), 0) });
  return out;
}
