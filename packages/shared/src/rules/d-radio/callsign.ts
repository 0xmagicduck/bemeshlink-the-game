import type { Rng } from '../rng.ts';

/** Words of the land and a number. Proper names: they are not translated. */
const WORDS = ['Ajonc', 'Ardoise', 'Aulne', 'Belette', 'Braise', 'Brume', 'Bruyère', 'Chardon', 'Corneille', 'Fougère', 'Genêt', 'Givre', 'Grès', 'Hêtre', 'Houx', 'Lichen', 'Loutre', 'Marne', 'Merle', 'Mousse', 'Ortie', 'Pinson', 'Ronce', 'Roseau', 'Sillon', 'Sorbier', 'Tambour', 'Tourbe', 'Vanneau', 'Verglas'];
export const drawCallsign = (rng: Rng): string => `${rng.pick(WORDS)} ${rng.int(2, 999)}`;

/** One callsign, one owner: accents, case, spaces and signs do not make another one. */
export const callsignKey = (callsign: string): string => callsign.normalize('NFKD').toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');

/**
 * Real amateur callsigns are a prefix of one to three signs, a digit, and one to four signs that end with a letter (ITU Radio
 * Regulations, article 19), sometimes with a suffix after a slash. Nothing here may be mistaken for one, nor for a distress call.
 */
const REAL = /^(?:[a-z]{1,2}|[a-z]\d|\d[a-z]{1,2})\d{1,4}[a-z]{1,4}(?:m|p|mm|am|qrp|\d)?$/;
const RESERVED = new Set(['sos', 'mayday', 'panpan', 'cqcq', 'admin', 'moderator', 'moderateur', 'bemeshlink']);
export function callsignError(callsign: string): 'short' | 'real' | 'reserved' | undefined {
  const key = callsignKey(callsign);
  if (key.length < 3) return 'short';
  // A real one is often followed by a first name, and may itself be cut: each run of words counts, whatever separates them.
  const words = callsign.normalize('NFKC').split(/[^\p{L}\p{N}]+/u).map(callsignKey);
  const runs = words.flatMap((_, from) => words.slice(from).map((_w, n) => words.slice(from, from + n + 1).join('')));
  if (runs.some((run) => RESERVED.has(run))) return 'reserved';
  return runs.some((run) => REAL.test(run)) ? 'real' : undefined;
}
