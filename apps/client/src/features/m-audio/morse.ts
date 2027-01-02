import type { Layer } from './dsp.ts';

const CODE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '?': '..--..', '/': '-..-.',
  /** Two letters without a pause: the last sign of an operator. */
  '#': '...-.-',
};
export type Beat = { /** In dots, from the start */ at: number; dots: number };
/** Timing as on the air: a dash is three dots, one between two signs, three between two letters, seven between two words. */
export function morse(text: string): { beats: Beat[]; dots: number } {
  const beats: Beat[] = [];
  let at = 0;
  for (const letter of text.normalize('NFD').toUpperCase().replace(/[^A-Z0-9?/# ]/g, '')) {
    if (letter === ' ') {
      at += 4;
      continue;
    }
    for (const sign of CODE[letter]!) {
      const dots = sign === '-' ? 3 : 1;
      beats.push({ at, dots });
      at += dots + 1;
    }
    at += 2;
  }
  return { beats, dots: beats.length ? beats.at(-1)!.at + beats.at(-1)!.dots : 0 };
}
/** Keyed by hand: soft edges, no click. `dot` in seconds; 0.06 is twenty words a minute. */
export const keyed = (text: string, hz: number, dot = 0.066): Layer[] => morse(text).beats.map(({ at, dots }) => ({ tone: 'sine', hz, at: at * dot, attack: 0.006, hold: dots * dot - 0.012, decay: 0.03 }));
