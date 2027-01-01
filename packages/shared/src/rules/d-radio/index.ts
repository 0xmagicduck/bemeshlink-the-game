import { type Pos, type Vec, deltaX, zoneIdAt } from '../../coords.ts';
import { type Heard, coarse } from '../../protocol/common.ts';
import { heightAt } from '../relief.ts';
import { middleOf, reliefOf, siteAt } from './site.ts';
import { lid, noiseFloor, wetLeaves } from './sky.ts';
import { NEAREST_M, bySky, clutter, freeSpace, groundWave, metresBetween, overGround } from './waves.ts';

/** Pure and symmetric: the server decides with it, and the client previews a site with it before a mast is built. */
export type Antenna = {
  pos: Pos;
  /** Metres above the ground */
  height: number;
  /** dBi */
  gain: number;
  /** Half angle of a directional antenna and its aim, 256 per turn. */
  beam?: number;
  azimuth?: number;
  /** Woods or ruins around it, dB per km at 145 MHz: mean of `BiomeDef.radioLoss` in its cell. */
  clutter?: number;
};
export type LinkInput = {
  from: Antenna & { /** dBm */ txPower: number };
  to: Antenna & { /** dBm */ sensitivity: number };
  /** kHz */
  freq: number;
  /** Game time: HF depends on day and night. */
  now: number;
  /** Extra loss in dB: rain on the leaves, a filter. Negative for a gain. */
  loss?: number;
  /** Noise floor in dBm: thunderstorm, jamming. That of a quiet band by default. */
  noise?: number;
  /** Solar storm, 0 calm to 1 blackout. */
  storm?: number;
  /** Result of `pathLoss` for these two places, when it is already known. */
  path?: Path;
};
export type Link = { rssi: number; snr: number; ok: boolean; /** Dominant reason when it fails */ why?: 'distance' | 'relief' | 'rock' | 'noise' };
/** What lies between two antennas, whatever they are connected to. */
export type Path = { loss: number; /** Parts of it */ relief: number; rock: number };

/** Rock stops the waves: dB for each level crossed, and for each metre of gallery. */
const ROCK_DB_PER_LEVEL = 70;
const ROCK_DB_PER_METRE = 0.8;
const FLOOR_METRES = 3;
/** A packet is still read 10 dB under the noise; a voice drowns sooner. */
const leastSnr = (freq: number): number => (freq > 400_000 ? -10 : -5);

/** `a` and `b`: where the waves leave from, and the altitude of the ground there. `near`: see `overGround`. */
function across(from: Antenna, to: Antenna, a: Vec & { altitude: number }, b: Vec & { altitude: number }, metres: number, near: number, freq: number, now: number, storm: number): Path {
  const mhz = freq / 1000;
  const raised = (x: Antenna): number => x.height + Math.max(x.pos.level, 0) * FLOOR_METRES;
  // Up through the rock and down again, unless both stand in the same gallery.
  const levels = Math.max(-from.pos.level, 0) + Math.max(-to.pos.level, 0);
  const through = levels * ROCK_DB_PER_LEVEL;
  const rock = levels > 0 && from.pos.level === to.pos.level ? Math.min(metres * ROCK_DB_PER_METRE, through) : through;
  // Neither hills nor trees in there.
  if (levels > 0 && from.pos.level === to.pos.level) return { loss: freeSpace(metres, mhz) + rock, relief: 0, rock };
  const around = clutter(from.clutter ?? 0, raised(from), mhz) + clutter(to.clutter ?? 0, raised(to), mhz);
  if (mhz < 30) return { loss: Math.min(groundWave(metres, mhz), bySky(a, b, metres, mhz, now, storm)) + rock, relief: 0, rock };
  const { loss, relief } = overGround({ ...a, height: raised(from) }, { ...b, height: raised(to) }, metres, mhz, near);
  return { loss: loss + around + rock, relief, rock };
}

/** Between the cells of two antennas, and the class of their sites: what the radio of the game goes by. */
export function pathLoss(from: Antenna, to: Antenna, freq: number, now: number, storm = 0): Path {
  const [a, b] = [from, to].map(({ pos }) => ({ ...middleOf(pos), altitude: reliefOf(zoneIdAt(pos.x, pos.y))[siteAt(pos.x, pos.y)] })) as [Vec & { altitude: number }, Vec & { altitude: number }];
  return across(from, to, a, b, Math.max(metresBetween(a, b), NEAREST_M), 256, freq, now, storm);
}

/** Half the power at `beam`, then less and less: behind, 20 dB fewer. */
function aimed({ gain, beam, azimuth = 0, pos }: Antenna, at: Vec): number {
  if (!beam) return gain;
  const here = middleOf(pos);
  const there = middleOf(at);
  const towards = (Math.atan2(there.y - here.y, deltaX(here.x, there.x)) / Math.PI) * 128;
  const off = Math.abs(((towards - azimuth + 640) % 256) - 128);
  return gain - Math.min(3 * (off / beam) ** 2, 20);
}

function received({ from, to, freq, loss = 0, noise = noiseFloor(freq) }: LinkInput, path: Path): Link {
  const rssi = from.txPower + aimed(from, to.pos) + aimed(to, from.pos) - path.loss - loss;
  const snr = rssi - noise;
  const ok = rssi >= to.sensitivity && snr >= leastSnr(freq);
  return ok ? { rssi, snr, ok } : { rssi, snr, ok, why: path.rock > 20 ? 'rock' : path.relief > 15 ? 'relief' : noise > noiseFloor(freq) + 3 ? 'noise' : 'distance' };
}

/** From tile to tile: the truth, for a preview of one's own site. What a player learns of others is `shownSignal`. */
export function linkBudget(input: LinkInput): Link {
  const { from, to, freq, now, storm = 0 } = input;
  const [a, b] = [from, to].map(({ pos }) => ({ x: pos.x, y: pos.y, altitude: heightAt(pos.x, pos.y) })) as [Vec & { altitude: number }, Vec & { altitude: number }];
  return received(input, across(from, to, a, b, Math.max(metresBetween(a, b), 1), 0, freq, now, storm));
}

/** The same link as the game will judge it, with its reason. Never to a client that does not own both ends. */
export const gameLink = (input: LinkInput): Link => received(input, input.path ?? pathLoss(input.from, input.to, input.freq, input.now, input.storm));

/**
 * In one gallery rock kills the waves within some forty tiles, less than what one sees around: the exact place decides,
 * a cell would be far too wide.
 */
const inGallery = ({ from, to }: LinkInput): boolean => from.pos.level < 0 && from.pos.level === to.pos.level;

/**
 * What the listener gets, undefined when he hears nothing. Both the fact of hearing and the strength, in coarse steps, depend on
 * the cell and the class of both sites and on nothing else of where they are (see `site.ts`): the edge of a listening area is as
 * good a measure as a needle, and any error drawn at random wears off with enough readings.
 */
export function shownSignal(input: LinkInput): { snr: number; rssi: number } | undefined {
  const { from, to, noise = noiseFloor(input.freq) } = input;
  const gallery = inGallery(input);
  if (gallery && !linkBudget(input).ok) return undefined;
  const open = <A extends Antenna>(x: A): A => ({ ...x, pos: { ...x.pos, level: 0 } });
  // In a gallery, the strength would measure the distance: it is the one they would have in the open.
  const { rssi, ok } = gameLink(gallery ? { ...input, from: open(from), to: open(to), path: undefined } : input);
  if (!gallery && !ok) return undefined;
  const shown = coarse(Math.min(Math.max(rssi, to.sensitivity, noise + leastSnr(input.freq)), 0));
  return { rssi: shown, snr: coarse(shown - noise) };
}

/** Whether the sender is told that this listener heard him. Both places are already blurred, so his calls do not locate who listens. */
export const acknowledged = (input: LinkInput): boolean => shownSignal(input) !== undefined;

/**
 * What the weather adds to a dry `path`, as a `loss`: wet leaves around each end drink more, the lid of warm air of a foggy day
 * carries far waves further.
 */
export function weatherLoss(from: Antenna, to: Antenna, skies: readonly [from: Parameters<typeof lid>[0], to: Parameters<typeof lid>[0]], freq: number): number {
  const wet = [from, to].map((a, i) => (freq < 30_000 || a.pos.level < 0 ? 0 : clutter((a.clutter ?? 0) * (wetLeaves(skies[i]!) - 1), a.height + a.pos.level * FLOOR_METRES, freq / 1000)));
  return wet[0]! + wet[1]! - lid(skies[1], metresBetween(middleOf(from.pos), middleOf(to.pos)), freq);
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
