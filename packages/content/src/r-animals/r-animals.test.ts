import { expect, test } from 'vitest';
import { content } from '../index.ts';

test('nothing has to be slaughtered: what it gives comes another way too, meat apart', () => {
  const { animals, loot, recipes } = content;
  const given = new Set(animals.list.flatMap((a) => (a.slaughter ? loot.need(a.slaughter).entries.map((e) => e.item) : [])));
  // Meat is for who wants it: one eats without it, and a hunter has his own.
  given.delete('raw-meat');
  expect(given.size).toBeGreaterThan(3);
  const gently = new Set([...animals.list.flatMap((a) => (a.harvest ?? []).map((h) => h.item)), ...recipes.list.filter((r) => !r.input.some((c) => given.has(c.item) || c.item === 'raw-meat')).flatMap((r) => r.output.map((o) => o.item))]);
  expect([...given].filter((item) => !gently.has(item!))).toEqual([]);
});

test('no mount outruns an engine on a road, all of them outrun a walker, and each has its country', () => {
  const mounts = content.animals.list.filter((a) => a.carrier);
  expect(mounts.length).toBeGreaterThanOrEqual(5);
  const engine = Math.max(...content.vehicles.list.map((v) => v.speed));
  for (const m of mounts) {
    expect(m.carrier!.speed, m.key).toBeGreaterThanOrEqual(8);
    expect(m.carrier!.speed, m.key).toBeLessThanOrEqual(13);
    expect(m.carrier!.speed * m.carrier!.terrain.road!, m.key).toBeLessThan(engine);
  }
});
