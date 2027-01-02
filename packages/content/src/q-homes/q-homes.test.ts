import { PROGRAMS } from '@bml/shared/rules/q-homes/programs';
import { expect, test } from 'vitest';
import { LOT_CONTENT, content } from '../index.ts';
import { STYLES } from './furniture.ts';
import { YIELDS } from './index.ts';

const mine = LOT_CONTENT['q-homes'];
const pieces = mine.structures!.filter((s) => s.furniture && s.key !== 'house-sign');

test('at least 120 pieces in eight styles, each style a whole home', () => {
  expect(pieces.length).toBeGreaterThanOrEqual(120);
  for (const style of Object.keys(STYLES)) {
    const of = pieces.filter((p) => p.furniture!.style === style);
    expect(new Set(of.map((p) => p.furniture!.use)).size, style).toBeGreaterThanOrEqual(8);
    expect(of.some((p) => p.category === 'floor') && of.some((p) => p.category === 'decor'), style).toBe(true);
  }
});

test('no filler: each has its own name and its own line, in both languages', () => {
  const things = [...mine.items!, ...mine.objects!, ...mine.structures!.filter((s) => s.key === 'old-trunk')];
  for (const lang of ['fr', 'en'] as const) {
    for (const what of ['name', 'desc'] as const) {
      const words = things.flatMap((t) => t[what]?.[lang] ?? []);
      expect(words.filter((w, i) => words.indexOf(w) !== i || !w.trim())).toEqual([]);
    }
  }
});

test('a piece does what it is for', () => {
  for (const p of pieces) {
    const { use } = p.furniture!;
    if (use === 'store') expect(p.slots, p.key).toBeGreaterThan(0);
    if (use === 'light') expect(p.light, p.key).toBeGreaterThan(0);
    if (use === 'heat') expect(p.warmth, p.key).toBeGreaterThan(0);
    if (use === 'grow') expect(content.items.get(YIELDS.get(p.key)?.item ?? ''), p.key).toBeDefined();
    // Taken back it is whole again: placing and removing never makes nor loses matter.
    expect(p.cost).toEqual([{ item: p.key, qty: 1 }]);
    expect(content.items.need(p.key).places).toBe(p.key);
  }
});

test('the radio desk is a station, and costs the set that is in it', () => {
  const [desk, set] = [content.structures.need('radio-desk'), content.structures.need('vhf-base')];
  expect([desk.radio?.role, desk.radio?.txPower, desk.radio?.band]).toEqual([set.radio!.role, set.radio!.txPower, set.radio!.band]);
  expect(desk.radio!.gain).toBe(content.items.need('vhf-manpack').radio!.gain);
  expect(mine.recipes!.find((r) => r.key === 'radio-desk')!.input).toContainEqual({ item: 'vhf-manpack', qty: 1 });
});

test('every room of a building of the map is furnished with things that exist', () => {
  const keys = Object.values(PROGRAMS).flatMap((p) => [...p.rooms, ...(p.above ?? []), ...p.under].flatMap((r) => [...r.walls, ...(r.centre ?? []), ...(r.rows ? [r.rows.key] : [])]));
  expect(keys.filter((k) => !content.objects.get(k)?.solid)).toEqual([]);
  expect(Object.values(PROGRAMS).flatMap((p) => p.find ?? []).filter((k) => !content.loot.get(k))).toEqual([]);
  // And nothing is drawn for nowhere.
  expect(mine.objects!.map((o) => o.key).filter((k) => !keys.includes(k))).toEqual([]);
});
