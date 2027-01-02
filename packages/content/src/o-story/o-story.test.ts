import type { StoryCondition, StoryDef, StoryEffect } from '@bml/shared';
import { factsOf } from '@bml/shared/rules/o-story/index';
import { expect, test } from 'vitest';
import { content } from '../index.ts';
import { AIR, DRESS, GONE, SCENES, SCENE_OF, SIGNS, TEXTS } from './index.ts';

const stories = content.stories.list;
const parts = (c: StoryCondition): StoryCondition[] => ('all' in c ? c.all.flatMap(parts) : 'any' in c ? c.any.flatMap(parts) : 'not' in c ? parts(c.not) : [c]);
const effectsOf = (s: StoryDef): StoryEffect[] => s.steps.flatMap((p) => [...(p.effects ?? []), ...(p.choices ?? []).flatMap((c) => c.effects ?? [])]);
const spoken = content.dialogues.list.flatMap((d) => d.lines.flatMap((l) => l.choices));
const conditions = [
  ...stories.flatMap((s) => [s.starts.when, ...s.steps.flatMap((p) => [p.until, ...(p.choices ?? []).flatMap((c) => c.when ?? [])])]),
  ...content.dialogues.list.flatMap((d) => d.lines.flatMap((l) => [...(l.when ? [l.when] : []), ...l.choices.flatMap((c) => c.when ?? [])])),
].flatMap(parts);
const effects = [...stories.flatMap(effectsOf), ...spoken.flatMap((c) => c.effects ?? [])];

test('every way through every story comes to an end, and every step can be reached', () => {
  for (const s of stories) {
    const at = new Map(s.steps.map((p) => [p.key, p]));
    expect(at.size, `${s.key}: steps with the same key`).toBe(s.steps.length);
    const reached = new Set<string>();
    const walk = (key: string, path: string[]): void => {
      const step = at.get(key);
      expect(step, `${s.key}: no step ${key}`).toBeDefined();
      expect(path, `${s.key} goes round in circles`).not.toContain(key);
      reached.add(key);
      for (const next of step!.choices ? step!.choices.map((c) => c.next) : [step!.next]) if (next) walk(next, [...path, key]);
    };
    walk(s.steps[0]!.key, []);
    expect([...reached], s.key).toHaveLength(s.steps.length);
  }
});

test('whoever holds what a story asked for can always choose, and what a choice takes is what it asks for', () => {
  const owned = (c: StoryCondition | undefined): Map<string, number> => new Map((c ? parts(c) : []).flatMap((p) => ('has' in p ? [[p.has.item, p.has.qty] as const] : [])));
  for (const s of stories) {
    const asked = new Map(s.steps.flatMap((p) => [...owned(p.until)]));
    for (const p of s.steps.filter((x) => x.choices)) {
      expect(p.choices!.length, `${s.key}: a single answer is not a choice`).toBeGreaterThan(1);
      const open = p.choices!.filter((c) => [...owned(c.when)].every(([item, qty]) => (asked.get(item) ?? 0) >= qty));
      expect(open.length, `${s.key}: dead end at ${p.key}`).toBeGreaterThan(0);
      for (const c of p.choices!) for (const fx of c.effects ?? []) if ('take' in fx) for (const t of fx.take) expect(owned(c.when).get(t.item) ?? 0, `${s.key}.${c.key} takes ${t.item}`).toBeGreaterThanOrEqual(t.qty);
    }
  }
});

test('everything a story names exists, and what it expects to be remembered is said somewhere', () => {
  const memory = new Set([...effects.flatMap((e) => ('remember' in e ? [`${e.of}:${e.remember}`] : [])), ...stories.map((s) => `${s.key}:done`), ...content.characters.list.map((c) => `${c.key}:met`)]);
  for (const c of conditions) {
    if ('has' in c) content.items.need(c.has.item);
    if ('remembers' in c) expect(memory, JSON.stringify(c)).toContain(`${c.of}:${c.remembers}`);
    if ('chapter' in c) content.chapters.need(c.chapter);
    if ('fragment' in c) content.fragments.need(c.fragment);
    if ('standing' in c) content.factions.need(c.standing);
    if ('chose' in c) expect(content.chapters.get(c.in)?.choice?.options.map((o) => o.key) ?? content.stories.need(c.in).steps.flatMap((p) => p.choices ?? []).map((x) => x.key)).toContain(c.chose);
    if ('fact' in c) {
      const w = c.where as Record<string, string> | undefined;
      if (w?.item) content.items.need(w.item);
      if (w?.recipe) content.recipes.need(w.recipe);
      if (w?.mob) expect(content.mobs.get(w.mob) ?? content.bosses.get(w.mob), w.mob).toBeDefined();
      if (w?.beacon && w.beacon !== 'carrier') content.characters.need(w.beacon);
    }
  }
  for (const e of effects) {
    if ('give' in e) for (const g of e.give) content.items.need(g.item);
    if ('take' in e) for (const g of e.take) content.items.need(g.item);
    if ('standing' in e) content.factions.need(e.standing);
    if ('fragment' in e) content.fragments.need(e.fragment);
    if ('teach' in e) content.recipes.need(e.teach);
    if ('spawn' in e && e.spawn.structure) content.structures.need(e.spawn.structure);
    if ('spawn' in e && e.spawn.mob) content.mobs.need(e.spawn.mob);
  }
  for (const s of stories) if (s.starts.character) content.characters.need(s.starts.character);
  for (const p of stories.flatMap((s) => s.steps.flatMap((x) => x.place?.prefer ?? []))) {
    if ('biome' in p) content.biomes.need(p.biome);
    if ('ground' in p) content.grounds.need(p.ground);
    if ('object' in p) content.objects.need(p.object);
  }
  for (const f of content.fragments.list) for (const n of f.needs ?? []) expect(content.fragments.need(n).needs).toEqual([f.key]);
  for (const key of Object.values(SCENES).flat()) content.objects.need(key);
  for (const c of content.characters.list) {
    content.dialogues.need(c.dialogue);
    for (const n of c.needs) content.items.need(n.item);
    for (const worn of `${DRESS[c.key]!.gear} ${DRESS[c.key]!.held ?? ''}`.split(' ')) if (worn && worn !== '-') content.items.need(worn.split(':')[0]!);
  }
});

test('every fragment can be found: a story gives it, or its other half', () => {
  const given = new Set(effects.flatMap((e) => ('fragment' in e ? [e.fragment] : [])));
  for (const f of content.fragments.list) expect(given.has(f.key) || (f.needs ?? []).some((n) => given.has(n)), f.key).toBe(true);
});

test('the numbers of the lot', () => {
  const side = stories.filter((s) => s.kind === 'side');
  expect(side.length).toBeGreaterThanOrEqual(40);
  // Impossible alone: some step waits for somebody else.
  const together = side.filter((s) => s.players === 2);
  for (const s of together) expect(s.steps.some((p) => parts(p.until).some((c) => 'with' in c || ('fact' in c && c.fact === 'trade.done'))), s.key).toBe(true);
  expect(together.length).toBeGreaterThanOrEqual(10);
  expect(content.characters.list.length).toBeGreaterThanOrEqual(12);
  expect(content.factions.list.length).toBe(4);
  expect(content.chapters.list.map((c) => c.key)).toEqual(['voice', 'carrier', 'watchers', 'register', 'answer', 'choice']);
  for (const c of content.chapters.list) expect(stories.filter((s) => s.chapter === c.key), c.key).toHaveLength(1);
  // A choice is real: each of its answers leaves something different behind.
  for (const s of stories) for (const p of s.steps) if (p.choices) expect(new Set(p.choices.map((c) => JSON.stringify((c.effects ?? []).filter((e) => !('note' in e))))).size, `${s.key}.${p.key}`).toBe(p.choices.length);
});

test('a place asked for always resolves by its distance alone, and a story that starts far is within a walk', () => {
  for (const s of stories) for (const p of s.steps) if (p.place) {
    expect(p.place.distance[1], s.key).toBeGreaterThanOrEqual(p.place.distance[0]);
    expect(p.place.distance[1], s.key).toBeLessThanOrEqual(1200);
    expect(p.place.radius, s.key).toBeGreaterThanOrEqual(3);
  }
});

test('at every place there is something to see, and the notebook says what', () => {
  for (const s of stories) for (const p of s.steps) {
    const sign = SIGNS[s.key]?.[p.key];
    expect(Boolean(sign), `${s.key}.${p.key}`).toBe(Boolean(p.place));
    if (!sign) continue;
    expect(TEXTS.fr[sign.hint], sign.hint).toBeDefined();
    if (sign.structure) expect(content.structures.need(sign.structure)).toMatchObject({ solid: false, cost: [] });
    if (sign.character) content.characters.need(sign.character);
  }
  for (const gone of GONE) {
    const [story = '', key] = gone.split('.');
    expect(content.stories.need(story).steps.flatMap((p) => [p.key, ...(p.choices ?? []).map((c) => c.key)]), gone).toContain(key);
  }
});
test('a story told by a place starts beside the thing it is about, and what is laid down has a place', () => {
  for (const [story, scene] of Object.entries(SCENE_OF)) {
    const when = content.stories.need(story).starts.when as { where: { kind: keyof typeof SCENES } };
    expect(SCENES[when.where.kind], story).toContain(scene);
  }
  for (const s of stories) for (const p of s.steps) for (const c of p.choices ?? []) if (c.effects?.some((e) => 'spawn' in e)) {
    const start = factsOf(s.starts.when)[0]?.fact;
    expect(s.steps.some((x) => x.place) || start === 'place.entered' || start === 'mob.killed', `${s.key}.${c.key}`).toBe(true);
  }
});
test('what a note says was handed over is in the bag', () => {
  for (const [story, key, item] of [['two-bowls', 'lie', 'bread'], ['false-map', 'fix', 'broad-bean'], ['headaches', 'both', 'whip-antenna']] as const) {
    const choice = content.stories.need(story).steps.flatMap((p) => p.choices ?? []).find((c) => c.key === key);
    expect(choice?.effects?.flatMap((e) => ('give' in e ? e.give.map((g) => g.item) : [])), story).toContain(item);
  }
});

// ---- Texts -------------------------------------------------------------------------------------------------------------
const keys = Object.keys(TEXTS.fr);
test('both languages, keys that fit in a message, and no key without its text', () => {
  expect(Object.keys(TEXTS.en)).toEqual(keys);
  for (const key of keys) {
    expect(key.length, key).toBeLessThanOrEqual(64);
    for (const lang of ['fr', 'en'] as const) {
      expect(TEXTS[lang][key]!.trim(), key).not.toBe('');
      expect(TEXTS[lang][key], key).not.toMatch(/\.\.\.|'| {2}/);
    }
    expect(TEXTS.fr[key], key).not.toMatch(/ [?!:;»]|« |\d (h|[kM]Hz)\b|\d\u00a0h \d/);
    expect([...TEXTS.fr[key]!.matchAll(/\{\w+\}/g)].map(String).toSorted(), key).toEqual([...TEXTS.en[key]!.matchAll(/\{\w+\}/g)].map(String).toSorted());
  }
  const used = [...stories.flatMap((s) => s.steps.flatMap((p) => [p.note, ...(p.choices ?? []).map((c) => c.text)])), ...effects.map((e) => ('note' in e ? e.note : 'chronicle' in e ? e.chronicle : undefined)), ...spoken.map((c) => c.text), ...content.dialogues.list.flatMap((d) => d.lines.map((l) => l.text)), ...content.fragments.list.map((f) => f.text), ...content.chapters.list.flatMap((c) => c.choice?.options.map((o) => o.text) ?? [])];
  for (const key of used) if (key) expect(TEXTS.fr[key], key).toBeDefined();
  for (const s of stories) for (const k of [s.key, ...s.steps.flatMap((p) => [p.key, ...(p.choices ?? []).map((c) => c.key)])]) expect(k.length).toBeLessThanOrEqual(48);
});

/** The call that opens a transmission, and what is said in one breath (« Bon. », « Onze fenêtres. »), are not sentences. */
const sentences = (text: string): number => text.replaceAll(/\d[.,]\d/g, '0').split(/[.!?]+(?=[\s”»)]|$)/).filter((s) => (s.match(/[\p{L}\d]+/gu) ?? []).length > 5).length;
test('a text is short: 270 signs for a note, and only a found document is longer', () => {
  for (const key of keys) if (!key.startsWith('fragment.')) for (const lang of ['fr', 'en'] as const) expect(TEXTS[lang][key]!.length, `${lang} ${key}`).toBeLessThanOrEqual(270);
});
test('no text holds in more than three sentences, except a found document', () => {
  const long = keys.filter((k) => !k.startsWith('fragment.')).flatMap((k) => (['fr', 'en'] as const).filter((l) => sentences(TEXTS[l][k]!.replace(/^(Ici )?[^.!]{3,20}( here)?[.!] /, '')) > 3).map((l) => `${l} ${k} (${sentences(TEXTS[l][k]!)}) ${TEXTS[l][k]}`));
  expect(long).toEqual([]);
});
test('the notebook never decides who holds the pen: no agreement that gives a gender', () => {
  const agreed = keys.filter((k) => k.startsWith('story.') && /\b(je|me) suis \w+(é|i|u)e?\b|\b(on|nous) (est|s’est|sommes) \w+(é|i|u)e?s\b|\b(seul|prêt|content|sûr)e? (ici|pour|de)\b/iu.test(TEXTS.fr[k]!.replaceAll(/«[^»]*»/g, '')));
  expect(agreed).toEqual([]);
});
test('a voice has the callsign it gives itself, in both languages', () => {
  for (const c of content.characters.list.filter((x) => x.callsign)) {
    expect(TEXTS.fr[`callsign.${c.callsign}`], c.key).toBe(c.callsign);
    const en = TEXTS.en[`callsign.${c.callsign}`]!;
    // Slate never speaks herself, and Last Time never says his name twice the same way.
    if (c.key !== 'tove' && c.key !== 'dario') expect([1, 2, 3].some((i) => TEXTS.en[`air.${c.key}.${i}`]?.startsWith(en)), `${c.key}: ${en}`).toBe(true);
  }
});
test('every air line and every story heard on the air has its words', () => {
  for (const [who, n] of Object.entries(AIR)) for (let i = 1; i <= n; i++) expect(TEXTS.fr[`air.${who}.${i}`], who).toBeDefined();
  for (const s of stories) if (s.starts.from === 'voice') expect(TEXTS.fr[`story.${s.key}.air`], s.key).toBeDefined();
  for (const s of stories) expect(factsOf(s.starts.when).length, s.key).toBeLessThanOrEqual(1);
});
