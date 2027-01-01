import { LOTS } from '@bml/shared';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const src = join(import.meta.dirname, '..');
const files = (folder: string): string[] => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.')).map((f) => join(folder, f));

/** Keys of the `fr` and `en` dictionaries of a source file, read as text: the features need a browser to be imported. */
function keys(source: string, lang: 'fr' | 'en'): string[] {
  const start = source.search(new RegExp(`\\b${lang}(: Dictionary = |: )\\{`));
  if (start < 0) return [];
  const body = source.slice(start, source.indexOf('}', source.slice(start).search(/\n\s*\}|\{\}|'\s*\}/) + start) + 1);
  return [...body.matchAll(/'([\w.-]+)': ['"`]/g)].map((m) => m[1]!).toSorted();
}

test('every lot has its client feature folder', () => {
  for (const lot of LOTS) expect(readdirSync(join(src, 'features', lot)).some((f) => /^index\.tsx?$/.test(f)), lot).toBe(true);
});

test('French and English have the same keys, and the keys written in the code exist', () => {
  const sources = [...files(join(src, 'core')), ...files(join(src, 'features'))].map((f) => readFileSync(f, 'utf8'));
  const all = new Set<string>();
  for (const source of sources) {
    const fr = keys(source, 'fr');
    expect(keys(source, 'en')).toEqual(fr);
    fr.forEach((k) => all.add(k));
  }
  expect(all.size).toBeGreaterThan(60);
  for (const source of sources) for (const [, key] of source.matchAll(/\bt\('([\w.]+)'/g)) expect(all.has(key!), key).toBe(true);
});
