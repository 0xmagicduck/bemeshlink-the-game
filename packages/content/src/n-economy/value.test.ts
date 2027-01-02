import { expect, test } from 'vitest';
import { LOT_CONTENT, content } from '../index.ts';

test('what people trade has a price: a thing without one would be given away unseen', () => {
  const lots = ['a-world', 'd-radio', 'e-content', 'n-economy'] as const;
  expect(lots.flatMap((lot) => LOT_CONTENT[lot].items ?? []).filter((i) => !((i.value ?? 0) > 0)).map((i) => i.key)).toEqual([]);
  const value = (key: string): number => content.items.need(key).value!;
  // The ladder of the radio is one of prices too.
  expect([value('crystal-receiver') < value('vhf-receiver'), value('vhf-receiver') < value('vhf-handheld'), value('vhf-handheld') < value('mesh-companion')]).toEqual([true, true, true]);
});
