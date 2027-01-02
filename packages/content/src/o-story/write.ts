import type { Def, Localized, Range, StoryChoice, StoryCondition, StoryDef, StoryEffect, StoryPlace, StoryStep } from '@bml/shared';
import { lotIds } from '../ids.ts';

/**
 * How the stories are written down: both languages side by side, next to what they do. It gives the definitions, where every
 * text is a key, and the dictionaries the client feature reads.
 */
export const id = lotIds('o-story');
export type Both = readonly [fr: string, en: string];
export const TEXTS: { fr: Record<string, string>; en: Record<string, string> } = { fr: {}, en: {} };
/** French punctuation keeps its space, and never starts a line. */
const spaced = (fr: string): string => fr.replaceAll(/ ([?!:;»])/g, '\u00a0$1').replaceAll('« ', '«\u00a0').replaceAll(/(\d) (h\b|[kM]Hz)(?: (?=\d))?/g, (m) => m.replaceAll(' ', '\u00a0'));
export function say(key: string, [fr, en]: Both): string {
  if (TEXTS.fr[key] !== undefined) throw new Error(`${key} is written twice`);
  TEXTS.fr[key] = spaced(fr);
  TEXTS.en[key] = en;
  return key;
}
export const named = ([fr, en]: Both): Localized => ({ fr: spaced(fr), en });

type Choice = { /** Short key */ k: string; say: Both; /** What is written down once it is done */ end?: Both; fx?: StoryEffect[]; when?: StoryCondition; /** Step that follows; absent = the end */ to?: string };
type Step = { k?: string; note?: Both; place?: StoryPlace; /** Absent: to be there if there is a place, nothing otherwise */ until?: StoryCondition; fx?: StoryEffect[]; choices?: Choice[] };
type Start = StoryDef['starts'] & { air?: Both };

export const AT: StoryCondition = { at: 'place' };
export const NIGHT: StoryCondition = { night: true };
export const has = (item: string, qty = 1): StoryCondition => ({ has: { item, qty } });
export const all = (...list: StoryCondition[]): StoryCondition => ({ all: list });
export const any = (...list: StoryCondition[]): StoryCondition => ({ any: list });
export const not = (c: StoryCondition): StoryCondition => ({ not: c });
export const recalls = (of: string, what: string): StoryCondition => ({ remembers: what, of });
export const done = (story: string): StoryCondition => ({ remembers: 'done', of: story });
export const answered = (beacon: string, count = 1): StoryCondition => ({ fact: 'radio.delivered', where: { beacon }, count });
export const heard = (beacon: string): StoryCondition => ({ fact: 'radio.received', where: { beacon } });
export const reached = (chapter: string): StoryCondition => any({ chapter, state: 'open' }, { chapter, state: 'done' });
/** Somewhere from where one stands, in tiles: 400 is a little under two minutes at a walk. */
export const near = (distance: Range, ...prefer: StoryPlace['prefer']): StoryPlace => ({ from: 'player', distance, prefer, radius: 10 });
export const back: StoryPlace = { from: 'previous', distance: [0, 2], prefer: [], radius: 8 };

export const give = (item: string, qty = 1): StoryEffect => ({ give: [{ item, qty }] });
export const take = (item: string, qty = 1): StoryEffect => ({ take: [{ item, qty }] });
export const puts = (structure: string): StoryEffect => ({ spawn: { structure }, qty: 1 });
export const beasts = (mob: string, qty: number): StoryEffect => ({ spawn: { mob }, qty });
export const stand = (faction: string, by: number): StoryEffect => ({ standing: faction, by });
export const told = (of: string, what: string): StoryEffect => ({ remember: what, of });

/** He is heard on the relay: `air` is what he says. Near him, he says it in person. */
export const voice = (character: string, air: Both, when: StoryCondition = { all: [] }): Start => ({ from: 'voice', character, when, air });
export const upon = (from: 'place' | 'object', when: StoryCondition): Start => ({ from, when });
export const entering = (kind: 'ruin' | 'cave' | 'camp' | 'mast' | 'dungeon' | 'village' | 'city' | 'boss'): Start => upon('place', { fact: 'place.entered', where: { kind } });

export function tale(n: number, key: string, name: Both, { air, ...starts }: Start, steps: Step[], more: Partial<Pick<StoryDef, 'kind' | 'chapter' | 'players' | 'againHours'>> = {}): StoryDef {
  const t = (what: string, text: Both): string => say(`story.${key}.${what}`, text);
  t('name', name);
  if (air) {
    t('air', air);
    // Face to face, nobody gives his callsign.
    const call = /^(Ici )?\p{Lu}[\p{L}-]*( [\p{L}\d-]+){0,3} ?[.!] /u;
    t('said', [air[0].replace(call, ''), air[1].replace(call, '')]);
  }
  const keyOf = (i: number): string => steps[i]?.k ?? `s${i + 1}`;
  return {
    id: id(n), key, name: named(name), kind: 'side', starts, ...more,
    steps: steps.map(({ note, place, until, fx, choices }, i): StoryStep => ({
      key: keyOf(i),
      until: until ?? (place ? AT : { all: [] }),
      ...(place && { place }),
      ...(note && { note: t(keyOf(i), note) }),
      ...(fx && { effects: fx }),
      ...(choices && { choices: choices.map((c): StoryChoice => ({ key: c.k, text: t(`${c.k}.say`, c.say), effects: [...(c.fx ?? []), ...(c.end ? [{ note: t(`${c.k}.end`, c.end) }] : [])], ...(c.when && { when: c.when }), ...(c.to && { next: c.to }) })) }),
      ...(!choices && i + 1 < steps.length && { next: keyOf(i + 1) }),
    })),
  };
}
export const def = (n: number, key: string, name: Both, desc: Both): Def => ({ id: id(n), key, name: named(name), desc: named(desc) });
