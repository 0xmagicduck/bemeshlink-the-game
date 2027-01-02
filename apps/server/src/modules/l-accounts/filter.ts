/** What takes the place of a word. Nobody can use it in a name. */
export const MASK = '…';

/**
 * Hatred of a group, calls to suicide, and the crudest sexual insults, in French and English. Swearing is not here: people
 * who stay out in the rain swear. A word with an innocent meaning in either language is not here either ("retard", "raton"), but
 * in `SEVERAL`, beside what makes an insult of it.
 */
const WORDS = new Set(
  `nigger nigga negre negresse bougnoule bougnoul bicot youpin youpine youtre chinetoque niakoue sandnigger kike gook wetback towelhead raghead paki
  pede tarlouze tafiole gouine faggot travelo shemale retarded
  encule enculee salope pute pouffiasse connasse fdp ntm niquetamere filsdepute cunt whore slut motherfucker
  kys killyourself suicidetoi vatependre heilhitler siegheil gazezles`.split(/\s+/),
);
const SIGNS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
/** Accents, figures for letters and stretched letters do not hide a word. */
const plain = (word: string): string => word.normalize('NFKD').toLowerCase().replaceAll(/[013457@$!]/g, (c) => SIGNS[c]!).replaceAll(/[^\p{L}]/gu, '').replaceAll(/(.)\1{2,}/gu, '$1$1');
const bad = (word: string): boolean => {
  const key = plain(word);
  return WORDS.has(key) || (/[sx]$/.test(key) && WORDS.has(key.slice(0, -1)));
};

const WORD = /[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}@$]|!(?=[\p{L}\p{N}]))*/gu;
/** "e n c u l é", "f.d.p". */
const SPELLED = /(?<![\p{L}\p{N}])[\p{L}\p{N}@$](?:[ ._*-]+[\p{L}\p{N}@$]){2,}(?![\p{L}\p{N}])/gu;
/** Written in several words. */
const SEVERAL = /(?<!\p{L})(?:nique ta m[eè]re|fils de pute|kill your ?self|suicide[ -]toi|va te pendre|heil hitler|sieg heil|gazez[ -]les|(?:sales?|esp[eè]ces? de|grosses?) (?:p[eé]dale|mongolien|bamboula)s?|(?:you|dirty|fucking|stupid|ugly) (?:fag|dyke|spic|tranny|trannie)s?)(?!\p{L})/giu;

/**
 * The world follows the real map, so a player may say too much about himself, or about somebody else: an address of e-mail, a phone
 * number, a pair of precise coordinates. The key of a radio channel, 32 hexadecimal signs, is dictated by voice and must pass, and so
 * must the day and the hour of a meeting, which read like a phone number.
 */
const FINE = String.raw`(?:[0-9a-f]{4}[ -]?){8}|(?<!\d)[0-3]?\d(?<cut>[/.-])[0-3]?\d\k<cut>(?:19|20)\d\d(?!\d)(?:[ ,]+[0-2]?\d(?:[ :h.][0-5]\d){0,2}(?![ ./-]?\d))?`;
const PRIVATE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|[-+]?\d{1,3}[.,]\d{4,}°?\s*[NS]?[,;\s/]+[-+]?\d{1,3}[.,]\d{4,}|(?<![\p{L}\p{N}])(?:\+|00?)[1-9](?:[ .()/-]{0,2}\d){7,13}(?!\d)/iu;
const FINE_OR_PRIVATE = new RegExp(`(?<fine>${FINE})|${PRIVATE.source}`, 'giu');

export const filterText = (text: string): string =>
  text
    .replaceAll(FINE_OR_PRIVATE, (...m) => ((m.at(-1) as { fine?: string }).fine ?? MASK))
    .replaceAll(SEVERAL, MASK)
    .replaceAll(SPELLED, (found) => (bad(found) ? MASK : found))
    .replaceAll(WORD, (found) => (bad(found) ? MASK : found));
