import { STATIONS } from '@bml/content/j-director/cities';
import { lonLatToTile, zoneIdAt } from '@bml/shared';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { expect, test } from 'vitest';
import { APART, layout } from './around.ts';

test('on every sheet, the town to reach is away from the station, and both are named', () => {
  const towns = STATIONS.map(([name, lat, lon]) => {
    const pos = lonLatToTile({ lat, lon });
    return { name, pos, cell: zoneIdAt(pos.x, pos.y), state: 'speaks', second: 'parle, sans liaison' };
  });
  for (const here of towns) for (const width of [360, 390, 430]) {
    const near = towns.filter((t) => t !== here).toSorted((a, b) => metresBetween(a.pos, here.pos) - metresBetween(b.pos, here.pos)).slice(0, 8);
    const { marks, names } = layout([{ ...here, second: '' }, ...near], width);
    const what = `${here.name}, ${width}`;
    expect(marks.slice(0, 2).map((m) => m.name), what).toEqual([here.name, near[0]!.name]);
    expect(Math.hypot(marks[1]!.x - marks[0]!.x, marks[1]!.y - marks[0]!.y), what).toBeGreaterThanOrEqual(APART);
    expect(names.map((n) => n.name), what).toEqual(expect.arrayContaining([here.name, near[0]!.name]));
  }
});
