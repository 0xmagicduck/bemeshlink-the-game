import type { RadioBand } from '@bml/shared';

/**
 * Stations nobody has ever visited and that everybody hears. They are on a grid that covers the world, seas and deserts
 * included, so that a first set finds a voice anywhere, without depending on the map. What they say: keys `beacon.<voice>.<n>`.
 */
export type BeaconNetwork = {
  /** Given in `radio.received`, for the quests and the story. */
  key: string;
  band: Exclude<RadioBand, 'lora'>;
  /** Tiles between two of them: a power of two. */
  grid: number;
  /** dBm, dBi, metres. */
  txPower: number;
  gain: number;
  height: number;
  /** kHz: the first one, and how many steps follow. */
  freq: readonly [first: number, step: number, steps: number];
  voices: readonly string[];
};
export const BEACONS: readonly BeaconNetwork[] = [
  { key: 'broadcast', band: 'crystal', grid: 65_536, txPower: 74, gain: 3, height: 120, freq: [180, 10, 80], voices: ['almanac', 'teacher', 'lighthouse'] },
  { key: 'watch', band: 'vhf', grid: 16_384, txPower: 47, gain: 6, height: 40, freq: [144_150, 50, 36], voices: ['watch', 'valley', 'lighthouse'] },
  { key: 'far', band: 'hf', grid: 1_048_576, txPower: 57, gain: 6, height: 30, freq: [3600, 50, 73], voices: ['ship', 'almanac', 'teacher'] },
];
/** Lines of each voice: some make one laugh, all give a reason to listen again. */
export const BEACON_LINES: Record<string, number> = { almanac: 6, teacher: 7, lighthouse: 5, watch: 6, valley: 5, ship: 6 };
/** A pure tone at the bottom of every band, from everywhere at once (docs/STORY.md). */
export const CARRIER = 'carrier';
