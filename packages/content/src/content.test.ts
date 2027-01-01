import { LOTS } from '@bml/shared';
import { expect, test } from 'vitest';
import { BYTE_RANGES, LOT_CONTENT, LOT_IDS, content, firstId, populate } from './index.ts';

test('keys are unique in each collection, and ids in all of them: a message may carry an item or a structure', () => {
  for (const [kind, { list }] of Object.entries(content)) {
    expect(new Set(list.map((d) => d.id)).size, `${kind} ids`).toBe(list.length);
    expect(new Set(list.map((d) => d.key)).size, `${kind} keys`).toBe(list.length);
  }
  const ids = Object.entries(content).flatMap(([kind, { list }]) => (kind === 'grounds' || kind === 'biomes' ? [] : list.map((d) => d.id)));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

test('each lot numbers inside its range; grounds and biomes are bytes', () => {
  for (const lot of LOTS) {
    for (const [kind, list] of Object.entries(LOT_CONTENT[lot])) {
      if (kind === 'biomeMobs') continue;
      const byte = kind === 'grounds' || kind === 'biomes';
      const [first, last] = byte ? (BYTE_RANGES[lot] ?? [0, -1]) : [firstId(lot) + 1, firstId(lot) + LOT_IDS - 1];
      for (const { id, key } of list as { id: number; key: string }[]) expect(id >= first && id <= last, `${kind} ${key} (${id})`).toBe(true);
    }
  }
  expect(firstId(LOTS.at(-1)!) + LOT_IDS).toBeLessThanOrEqual(65_536);
});

test('a lot populates the biomes of another, by key', () => {
  const plain = { id: 1, key: 'plain' as const, name: { fr: '', en: '' }, celsius: 0, ground: {}, objects: {}, day: { hare: 2 }, color: 0 };
  populate([plain], [{ biome: 'plain', day: { deer: 1 }, night: { wolf: 3 } }]);
  expect(plain).toMatchObject({ day: { hare: 2, deer: 1 }, night: { wolf: 3 } });
  expect(() => populate([plain], [{ biome: 'forest' }])).toThrow('forest');
});
