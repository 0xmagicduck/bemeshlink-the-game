import { content } from '@bml/content';
import type { I18nText, Localized } from '@bml/shared';
import { signal } from '@preact/signals';
import type { Dictionary, Params } from './api.ts';

const stored = localStorage.getItem('bml.lang');
export const lang = signal<'fr' | 'en'>(stored === 'fr' || stored === 'en' ? stored : navigator.language.startsWith('fr') ? 'fr' : 'en');
const dictionaries: { fr: Dictionary; en: Dictionary } = { fr: {}, en: {} };

lang.subscribe((l) => {
  localStorage.setItem('bml.lang', l);
  document.documentElement.lang = l;
});

/** One owner per text, as for keys: otherwise the last feature loaded would speak for the other. */
export function addTexts(texts: { fr: Dictionary; en: Dictionary }): void {
  const taken = Object.keys(texts.fr).filter((key) => (dictionaries.fr[key] ?? texts.fr[key]) !== texts.fr[key]);
  if (taken.length) throw new Error(`texts given twice: ${taken.join(', ')}`);
  Object.assign(dictionaries.fr, texts.fr);
  Object.assign(dictionaries.en, texts.en);
}
/** A missing key shows itself: it is a bug to see, not to hide. */
export function t(key: string, params: Params = {}): string {
  const raw = dictionaries[lang.value][key];
  if (raw === undefined) return key;
  return raw.replaceAll(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
}
export const nameOf = (def: { name: Localized } | undefined): string => def?.name[lang.value] ?? '?';

export function text({ key, params }: I18nText): string {
  const values: Params = {};
  for (const { key: name, value: v } of params) {
    values[name] =
      v.t === 'text' ? v.v
      : v.t === 'number' ? v.v.toLocaleString(lang.value, { maximumFractionDigits: 1 })
      : v.t === 'time' ? new Date(v.v).toLocaleString(lang.value, { dateStyle: 'short', timeStyle: 'short' })
      : v.t === 'key' ? t(v.v)
      : v.t === 'mob' ? nameOf(content.mobs.byId(v.v) ?? content.bosses.byId(v.v))
      : nameOf({ item: content.items, recipe: content.recipes, structure: content.structures, skill: content.skills, event: content.events, animal: content.animals, vehicle: content.vehicles, character: content.characters, faction: content.factions, fragment: content.fragments }[v.t].byId(v.v));
  }
  return t(key, values);
}
