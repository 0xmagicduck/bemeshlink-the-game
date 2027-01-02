import { readFileSync } from 'node:fs';
import { content } from '@bml/content';
import { LOOKS, PATTERNS, RADIO_RED, RAMPS, TINTS, TONES, validLook } from '@bml/shared/rules/f-art/index';
import { beforeAll, expect, test } from 'vitest';
import { isPerson, who } from '../../apps/client/src/features/f-art/cast.ts';
import type { Dress } from '../../apps/client/src/features/f-art/compose.ts';
import { patterned } from '../../apps/client/src/features/f-art/dye.ts';
import { WAYS } from '../../apps/client/src/features/f-art/figure.ts';
import { FOLDER, pack, trimmed } from './atlas.ts';
import { book, built } from './book.ts';
import { LOOK, id, person, repainted } from './crowd.ts';
import { PALETTE, Pic, RADIO, SHADOW } from './draw.ts';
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
/** Without its empty sides, standing in the middle of the bottom of a frame that holds anything: two frames of different sizes hide nothing. */
const standing = (p: Pic): Pic => {
  const { left, top, w, h } = trimmed('', p);
  return new Pic(200, 200).blit(p, 100 - Math.floor(w / 2) - left, 200 - h - top);
};
const differ = (a: Pic, b: Pic): number => a.px.reduce((n, v, i) => n + (v === b.px[i] ? 0 : 1), 0);
const changed = (a: Pic, b: Pic): number => (a.w === b.w && a.h === b.h ? differ(a, b) : differ(standing(a), standing(b)));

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

const ofAll = (...collections: (typeof COLLECTIONS)[number][]): string[] => collections.flatMap(keysOf).filter((key) => !isPerson(key));
test('what moves has its steps, its other side, and its blows; what is worn on the back is seen from the front too', () => {
  const needed = [
    ...ofAll('mobs', 'bosses', 'animals', 'vehicles').flatMap((key) => ['.l', '.walk.1', '.walk.1.l'].map((s) => key + s)),
    ...ofAll('mobs', 'bosses').flatMap((key) => ['.rest', '.attack.0', '.attack.1', '.dead'].flatMap((s) => (s === '.dead' ? [key + s] : [key + s, `${key}${s}.l`]))),
    ...ofAll('animals').map((key) => `${key}.dead`),
    ...content.items.list.filter((i) => i.bagSlots).flatMap((i) => WAYS.map((way) => `p.back.${i.key}.${way}`)),
  ];
  expect(needed.filter((key) => !all[key])).toEqual([]);
});

test('a creature at rest, walking or striking is not the same picture', () => {
  const frozen = ofAll('mobs', 'bosses').flatMap((key) => ['.rest', '.walk.1', '.attack.0', '.attack.1'].filter((s) => changed(all[key]!, all[key + s]!) < 12).map((s) => key + s));
  expect(frozen).toEqual([]);
});

test('somebody bent down or on his guard is not drawn like somebody who stands', () => {
  const dress: Dress = { look: LOOK, gear: [], held: id('sabre') };
  const frozen = WAYS.flatMap((way) => ([['low'], ['guard'], ['low', 'guard']] as const).filter((how) => changed(person(all, dress, way, 'stand'), person(all, dress, way, 'stand', Object.fromEntries(how.map((h) => [h, true])))) < 60).map((how) => `${way} ${how.join()}`));
  expect(frozen).toEqual([]);
});

/** Light, not an outline: on the side of a frame, it has been cut. */
const lit = (v: number): boolean => v > RADIO && (v - RADIO - 1) % TONES > 0;
test('no drawing is cut by the top or the sides of its frame', () => {
  const cut = Object.entries(all).flatMap(([key, p]) => {
    if (!/^(mobs|bosses|animals|vehicles|objects|structures)\./.test(key)) return [];
    const top = p.px.subarray(0, p.w).filter(lit).length;
    const [left, right] = [0, p.w - 1].map((x) => Array.from({ length: p.h }, (_, y) => p.get(x, y)).filter(lit).length) as [number, number];
    // What goes on in the next tile is made to meet it: a full tile, a fence, a hedge, a door, a window, a rail.
    const joins = [0, p.w - 1].every((x) => Array.from({ length: p.h }, (_, y) => p.get(x, y)).filter(lit).length > p.h * 0.6) || /fence|hedge|door|window|gate|rail/.test(key);
    return joins ? [] : Object.entries({ top, left, right }).filter(([, n]) => n).map(([side]) => `${key}: ${side}`);
  });
  expect(cut).toEqual([]);
});

test('smoke leaves from a chimney: there is a drawing just under it', () => {
  const vents = Object.entries(all).filter(([, p]) => p.vent);
  expect(vents.length).toBeGreaterThan(8);
  const adrift = vents.filter(([, p]) => {
    const [x, y] = p.vent!;
    return ![0, 1, 2, 3, 4].some((d) => p.get(x, y + d) > SHADOW);
  });
  expect(adrift.map(([key]) => key)).toEqual([]);
});

test('a tile that fills its frame goes on around it in the atlas, the others have nothing around them', () => {
  const tile = new Pic(4, 4).f(0, 0, 4, 4, 'wood', 3).f(0, 0, 1, 4, 'lamp', 5);
  const { image, manifest, size } = pack({ tile, dot: new Pic(4, 4).f(1, 1, 2, 2, 'coal', 2) });
  const px = pixels(Buffer.from(image));
  const { frames } = JSON.parse(manifest) as { frames: Record<string, number[]> };
  const at = (key: string, dx: number, dy: number): number => px[(frames[key]![1]! + dy) * size[0] + frames[key]![0]! + dx]!;
  for (const y of [-1, 0, 3, 4]) expect([at('tile', -1, y), at('tile', 4, y)]).toEqual([at('tile', 0, 0), at('tile', 3, 0)]);
  expect([at('dot', -1, 0), at('dot', 2, 0), at('dot', 0, -1), at('dot', 0, 2)]).toEqual([0, 0, 0, 0]);
});

test('the icon and the ground of another lot are made as ours', () => {
  const fill = { w: 32, h: 32, paint: (g: Pic) => void g.f(4, 4, 8, 8, 'wood', 3) };
  expect(built('grounds.moss', fill).get(3, 5)).toBe(0);
  expect(built('items.peg', { ...fill, shadow: false }).get(3, 5)).toBeGreaterThan(SHADOW);
  expect(built('objects.peg', fill).px.includes(SHADOW)).toBe(true);
  expect(built('items.peg', fill).px.includes(SHADOW)).toBe(false);
});

test('each pattern of paint shows on a wall', () => {
  const wall = all['structures.plank-wall'] ?? all[Object.keys(all).find((k) => /^structures\..*wall$/.test(k))!]!;
  const painted = PATTERNS.map(({ key }) => repainted(wall, (data) => patterned({ data, width: wall.w }, 0, 0, RAMPS.woad, key)));
  painted.forEach((p, i) => [wall, ...painted.slice(0, i)].forEach((other) => expect(changed(p, other), PATTERNS[i]!.key).toBeGreaterThan(40)));
});

test('no two keys look alike', () => {
  const pairs: string[] = [];
  const groups = [['items'], ['objects', 'structures'], ['mobs', 'bosses', 'vehicles', 'animals', 'merchants', 'characters'], ['skills'], ['grounds']] as const;
  for (const group of groups) {
    const drawn = group.flatMap(keysOf).map((key) => [key, drawingOf(key)!] as const);
    const stood = drawn.map(([key, p]) => [key, standing(p), p.px.filter((v) => v).length] as const);
    stood.forEach(([a, pa, na], i) => {
      // Pixels that one has more than the other are as many that differ: most pairs stop there.
      for (const [b, pb, nb] of stood.slice(i + 1)) if (Math.abs(na - nb) < 24 && differ(pa, pb) < (group[0] === 'grounds' ? 6 : 24)) pairs.push(`${a} = ${b}`);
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
