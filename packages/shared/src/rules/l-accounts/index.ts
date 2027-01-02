/** Pure rules of this lot needed by both the client and the server. Import it as '@bml/shared/rules/l-accounts/index'. */

export const NAME = { min: 3, max: 20 };
export const PASSWORD = { min: 10, max: 128 };

/** One name, one owner: accents, case, spaces and signs do not make another one. */
export const nameKey = (name: string): string => name.normalize('NFKD').toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');

/** Letters of one script only: an "a" from another alphabet would pass for somebody else. */
const SCRIPTS = ['Latin', 'Greek', 'Cyrillic', 'Arabic', 'Hebrew', 'Devanagari', 'Hangul', 'Han}\\p{sc=Hiragana}\\p{sc=Katakana'].map((s) => new RegExp(`^(?:[\\p{sc=${s}}ー]|\\P{L})+$`, 'u'));
/** Who speaks for the game: these begin no other name, and the next ones do ("Stafford"), so they count as a whole word, or beside a figure or the game. */
const OFFICIAL = /^(?:admin|moderat|bemeshlink)/;
const ROLE = /^(?:system|systeme|support|staff|server|serveur)(?:\d+|bml|team)?$/;
const words = (name: string): string[] => name.normalize('NFKD').toLowerCase().replaceAll(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u);
/** i18n key under `error.`, or nothing. */
export function nameProblem(name: string): string | undefined {
  if (name.length < NAME.min || name.length > NAME.max || nameKey(name).length < NAME.min) return 'error.nameLength';
  if (!/^[\p{L}\p{M}\p{N} '’_-]+$/u.test(name) || !SCRIPTS.some((s) => s.test(name))) return 'error.nameSigns';
  return OFFICIAL.test(nameKey(name)) || [nameKey(name), ...words(name)].some((w) => ROLE.test(w)) ? 'error.nameRefused' : undefined;
}

/** What everybody tries first. */
const KNOWN = /^(?:(?:azerty|qwerty|qwertz|password|motdepasse|bemeshlink|iloveyou|jetaime|letmein|welcome|bonjour|soleil|123|0123)[\w!.@*]{0,8})$/i;
export function passwordProblem(password: string, name: string): string | undefined {
  if (password.length < PASSWORD.min) return 'error.passwordShort';
  const key = nameKey(password);
  return new Set(password).size < 5 || KNOWN.test(password) || (key !== '' && nameKey(name).startsWith(key)) || (nameKey(name) !== '' && key.replace(nameKey(name), '').length < 4 && /^[\p{L}\p{N}]+$/u.test(key)) ? 'error.passwordKnown' : undefined;
}

/** Crockford: no letter that reads like a figure. 24 signs, 120 bits. */
const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 24;
export const recoveryCode = (random: Uint8Array): string => Array.from(random.subarray(0, CODE_LENGTH), (b) => SIGNS[b % 32]).join('');
/** By groups of four, as one dictates it. */
export const codeGroups = (code: string): string[] => code.match(/.{1,4}/g) ?? [];
/** What was typed, whatever the spaces, the case and the letters misread. */
export const readCode = (typed: string): string => typed.toUpperCase().replaceAll(/[^A-Z0-9]/g, '').replaceAll('O', '0').replaceAll(/[IL]/g, '1');

export const REPORT_REASONS = ['insult', 'harassment', 'cheating', 'privacy', 'other'] as const;
