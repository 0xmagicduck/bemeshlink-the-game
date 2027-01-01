import { readFileSync } from 'node:fs';
import { content } from '@bml/content';
import { LOOKS, RADIO_RED, TINTS, validLook } from '@bml/shared/rules/f-art/index';
import { beforeAll, expect, test } from 'vitest';
import { isPerson, who } from '../../apps/client/src/features/f-art/cast.ts';
import type { Dress } from '../../apps/client/src/features/f-art/compose.ts';
import { WAYS } from '../../apps/client/src/features/f-art/figure.ts';
import { FOLDER, pack } from './atlas.ts';
import { book } from './book.ts';
import { LOOK, id, person } from './crowd.ts';
import { PALETTE, type Pic, RADIO } from './draw.ts';
import { pixels } from './png.ts';

const PNG = readFileSync(new URL('atlas.png', FOLDER));
let all: Record<string, Pic>;
beforeAll(async () => void (all = await book()), 60_000);

const COLLECTIONS = ['items', 'objects', 'structures', 'vehicles', 'animals', 'mobs', 'bosses', 'merchants', 'characters', 'skills', 'grounds'] as const;
/** The void is where nothing is drawn. */
const keysOf = (c: (typeof COLLECTIONS)[number]): string[] => content[c].list.filter((d) => d.key !== 'void').map((d) => ('sprite' in d && d.sprite) || `${c}.${d.key}`);
/** What stands for a key: a drawing, or somebody put together. */
const drawingOf = (key: string): Pic | undefined => (isPerson(key) ? person(all, who(key), 'down', 'stand') : (all[key] ?? all[`${key}.h`]));
const pictures = (pictures: (Pic | undefined)[]): string[] => pictures.map((p) => `${p!.w}x${p!.h}:${Buffer.from(p!.px).toString('base64')}`);
const changed = (a: Pic, b: Pic): number => (a.w === b.w && a.h === b.h ? a.px.reduce((n, v, i) => n + (v === b.px[i] ? 0 : 1), 0) : Infinity);

test('the committed atlas is what the script draws, twice the same bytes, and under a megabyte', () => {
  const [once, again] = [pack(all), pack(all)];
  expect(again.image.every((b, i) => b === once.image[i])).toBe(true);
  // Pixels and not files: another processor may pack them otherwise.
  const same = Buffer.compare(pixels(Buffer.from(once.image)), pixels(PNG)) === 0 && `${once.manifest}\n` === readFileSync(new URL('atlas.json', FOLDER), 'utf8');
  expect(same, 'run `node tools/f-art/atlas.ts` and commit its two files').toBe(true);
  expect(PNG.length).toBeLessThan(1_000_000);
}, 60_000);

test('two runs draw the same pictures', async () => {
  const other = await book();
  expect(pictures(Object.values(other))).toEqual(pictures(Object.values(all)));
}, 60_000);

test('every key of the content has its drawing', () => {
  const missing = COLLECTIONS.flatMap(keysOf).filter((key) => !drawingOf(key));
  expect(missing, 'draw them in tools/<lot>/sprites.ts: see tools/f-art/README.md').toEqual([]);
});

test('no two keys look alike', () => {
  const pairs: string[] = [];
  const groups = [['items'], ['objects', 'structures'], ['mobs', 'bosses', 'vehicles', 'animals', 'merchants', 'characters'], ['skills'], ['grounds']] as const;
  for (const group of groups) {
    const drawn = group.flatMap(keysOf).map((key) => [key, drawingOf(key)!] as const);
    drawn.forEach(([a, pa], i) => {
      for (const [b, pb] of drawn.slice(i + 1)) if (changed(pa, pb) < (group[0] === 'grounds' ? 6 : 24)) pairs.push(`${a} = ${b}`);
    });
  }
  expect(pairs).toEqual([]);
}, 60_000);

test('the red of the radio is only on what transmits or receives', () => {
  expect(PALETTE[RADIO]![0]).toBe(RADIO_RED);
  const red = Object.entries(all).filter(([, p]) => p.px.includes(RADIO)).map(([key]) => key.replace(/^small\./, 'items.'));
  const radio = /radio|vhf|hf-|lora|repeater|antenna|beacon|station|room-server|transmi|companion|signal|message|crystal|mast|yagi|dipole|direction|listener|network|receiver|relay-/;
  expect([...new Set(red.filter((key) => !radio.test(key)))]).toEqual([]);
});

const dressed = (dress: Partial<Dress>, way: (typeof WAYS)[number] = 'down', pose: 'stand' | 'a' | 'b' = 'stand'): Pic => person(all, { look: LOOK, gear: [], held: 0, ...dress }, way, pose);

test('each piece of armour shows, from each side, and takes a dye', () => {
  for (const set of content.armorSets.list) {
    set.pieces.forEach((piece, slot) => {
      const gear = (tint: number): Dress['gear'] => [...Array.from({ length: slot }, () => undefined), { item: id(piece), tint }];
      for (const way of WAYS) expect(changed(dressed({}, way), dressed({ gear: gear(0) }, way)), `${piece} from ${way}`).toBeGreaterThan(5);
      expect(changed(dressed({ gear: gear(0) }), dressed({ gear: gear(set.key === 'watcher' ? 1 : 5) })), `${piece} dyed`).toBeGreaterThan(3);
    });
  }
  const worn = content.armorSets.list.map((s) => dressed({ gear: s.pieces.map((p) => ({ item: id(p), tint: 0 })) }));
  expect(new Set(pictures(worn)).size).toBe(worn.length);
}, 60_000);

test('every option of a character changes him, and he walks in four directions', () => {
  for (const [part, options] of Object.entries(LOOKS)) {
    const seen = options.map((_, i) => dressed({ look: { ...LOOK, hair: 1, [part]: i } }));
    expect(new Set(pictures(seen)).size, part).toBe(options.length);
  }
  const steps = WAYS.flatMap((way) => (['stand', 'a', 'b'] as const).map((pose) => dressed({}, way, pose)));
  expect(new Set(pictures(steps)).size).toBe(steps.length);
});

test('a look outside of the tables is refused, and each dye of the content has its colour', () => {
  expect(validLook(LOOK)).toBe(true);
  for (const [part, options] of Object.entries(LOOKS)) expect(validLook({ ...LOOK, [part]: options.length }), part).toBe(false);
  expect(TINTS.flatMap((t) => t.item ?? []).filter((item) => !content.items.get(item))).toEqual([]);
});
