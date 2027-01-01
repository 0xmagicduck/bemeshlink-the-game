import { LOTS } from '@bml/shared';
import { expect, test } from 'vitest';
import { LOT_CONTENT, LOT_IDS, content, firstId } from './index.ts';

test('ids and keys are unique in each collection', () => {
  for (const [kind, { list }] of Object.entries(content)) {
    expect(new Set(list.map((d) => d.id)).size, `${kind} ids`).toBe(list.length);
    expect(new Set(list.map((d) => d.key)).size, `${kind} keys`).toBe(list.length);
  }
});

test('each lot numbers inside its range; grounds and biomes are bytes', () => {
  for (const lot of LOTS) {
    for (const [kind, list] of Object.entries(LOT_CONTENT[lot])) {
      const byte = kind === 'grounds' || kind === 'biomes';
      for (const { id, key } of list) {
        const first = byte ? 0 : firstId(lot);
        expect(id >= first && id < first + (byte ? 256 : LOT_IDS), `${kind} ${key} (${id})`).toBe(true);
      }
    }
  }
  expect(firstId(LOTS.at(-1)!) + LOT_IDS).toBeLessThanOrEqual(65_536);
});
