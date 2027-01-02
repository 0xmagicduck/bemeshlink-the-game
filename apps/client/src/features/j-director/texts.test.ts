import { content } from '@bml/content/j-director/index';
import { ways } from '@bml/shared/rules/j-director/index';
import { expect, test } from 'vitest';
import { en, fr } from './texts.ts';

test('everything is said in both languages, in as many ways, with the same facts', () => {
  expect(Object.keys(en)).toEqual(Object.keys(fr));
  for (const [key, text] of Object.entries(fr)) expect(new Set(en[key]!.match(/\{\w+\}/g)), key).toEqual(new Set(text.match(/\{\w+\}/g)));
  for (const key of Object.keys(fr)) if (/^chronicle.*\.1$/.test(key)) {
    const fact = key.slice(0, -2);
    expect(Object.keys(fr).filter((k) => k.slice(0, -2) === fact), key).toEqual(Array.from({ length: ways(fact) }, (_, n) => `${fact}.${n + 1}`));
  }
  for (const e of content.events!.filter((d) => fr[`chronicle.event.${d.key}.1`] === undefined || fr[`city.air.soon.${d.key}`] === undefined)) expect.fail(e.key);
});
test('a town is never after a word that changes before a vowel', () => {
  for (const [key, text] of Object.entries(fr)) expect(text, key).not.toMatch(/\b(de|que|le|la|jusque) \{(city|other)\}/i);
});
test('no French sign can begin a line alone', () => {
  for (const [key, text] of Object.entries(fr)) expect(text, key).not.toMatch(/ [:;?!»]|« /);
  expect(fr['event.end']).toBe('{name}\u00a0: c’est passé.');
});
