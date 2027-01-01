import { content } from '@bml/content';
import { expect, test } from 'vitest';
import atlas from '../f-art/atlas.json' with { type: 'json' };
import { coatKey, poseKey, says, wayOf } from './look.ts';
import type { Info } from './stock.ts';
import { en, fr } from './texts.ts';

const info = (needs: Partial<Info['needs']>, more: Partial<Info> = {}): Info => ({ entity: 1, trust: 80, needs: { food: 90, water: 90, warmth: 90, health: 90, ...needs }, traits: { hardiness: 50, yield: 50, temper: 50 }, bornAt: 0, parents: [], harvest: [], ...more });
const here = { near: true, young: false, night: false };

test('the sheet says what is most pressing', () => {
  expect(says(info({ water: 10, food: 5 }), here)).toBe('animals.says.water');
  expect(says(info({ health: 49, water: 10 }), here)).toBe('animals.says.ill');
  expect(says(info({}, { trust: 20 }), here)).toBe('animals.says.shy');
  expect(says(info({}), here)).toBe(undefined);
  expect(says(undefined, { ...here, near: false })).toBe('animals.says.far');
  expect(says(undefined, { ...here, theirs: true })).toBe('animals.says.theirs');
});

test('every picture the renderer asks for is in the atlas, whatever the species, the coat, the side and the step', () => {
  const frames = atlas.frames as Record<string, unknown>;
  const ways = [0, 64, 128, 192].map(wayOf);
  expect(ways).toEqual(['right', 'down', 'left', 'up']);
  const asked = content.animals.list.flatMap((def) => ways.flatMap((way) => [
    ...[0, 1, 2, 3, 7].flatMap((coat) => ['', '.rest', '.walk.1', '.walk.3'].map((state) => poseKey(coatKey(def, coat), way, state))),
    ...(def.carrier ? ['saddle', 'bags', ...(def.carrier.tows ? ['harness'] : [])].map((gear) => poseKey(`${def.key}.${gear}`, way, '')) : []),
  ]));
  expect(asked.filter((key) => !frames[key])).toEqual([]);
});

test('a name or a species never falls where French wants an article', () => {
  expect(Object.keys(fr).toSorted()).toEqual(Object.keys(en).toSorted());
  for (const [key, text] of Object.entries(fr)) if (text.includes('{who}') && !key.startsWith('animals.slaughter')) expect(text, key).toMatch(/^\{who\} : |: \{who\}\.$/);
});
