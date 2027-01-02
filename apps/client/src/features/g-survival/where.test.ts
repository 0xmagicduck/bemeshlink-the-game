import { content } from '@bml/content';
import { expect, test } from 'vitest';
import { wayTo } from './where.ts';

const nobody = (): boolean => false;

const beginner = (r: { known?: boolean }): boolean => !!r.known;

test('whatever one builds or makes, each thing it takes has a next step for who begins', () => {
  const takes = new Set([...content.structures.list, ...content.vehicles.list].flatMap((d) => d.cost.map((c) => c.item)).concat(content.recipes.list.flatMap((r) => r.input.map((c) => c.item))));
  expect([...takes].filter((item) => !wayTo(item, beginner, nobody))).toEqual([]);
});

test('what one picks up by hand comes before what takes a tool, and the tool is told', () => {
  const stone = wayTo('stone', nobody, nobody);
  expect(stone?.by).toBe('gather');
  const from = stone?.by === 'gather' ? stone.from : [];
  expect(from[0]!.def.gather!.tool).toBeUndefined();
  expect(from.find((f) => f.def.gather!.tool)?.tool).toBe('pickaxe');
  const armed = wayTo('stone', nobody, () => true);
  expect(armed?.by === 'gather' && armed.from.some((f) => f.tool)).toBe(false);
});

test('a recipe one does not know says where it is learnt', () => {
  expect(wayTo('variable-capacitor', nobody, nobody)).toMatchObject({ by: 'learn', skill: { key: 'electronics' }, level: 3 });
  expect(wayTo('relay-board', nobody, nobody)?.by).toBe('plan');
  expect(wayTo('variable-capacitor', () => true, nobody)?.by).toBe('craft');
});
