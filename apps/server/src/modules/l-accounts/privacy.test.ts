import { type AnyCodec, CLIENT_MESSAGES, COMPONENTS, SERVER_MESSAGES } from '@bml/shared';
import { expect, test } from 'vitest';
import { PLACES, SENT_PLACES, leaves, placeIn, samples } from './privacy.fixture.ts';

/** Every numeric field of a table, found by reading samples: a message added by another lot is here without anybody telling. */
function fields(table: Record<string, AnyCodec>, prefix = ''): Set<string> {
  const all = new Set<string>();
  for (const [name, codec] of Object.entries(table)) {
    const found = samples(codec, 300);
    expect(found.length, `no sample of ${name}`).toBeGreaterThan(30);
    for (const s of found) for (const [path, value] of leaves(prefix + name, s)) if (typeof value !== 'string' && typeof value !== 'boolean') all.add(path);
  }
  return all;
}
const judge = (paths: Iterable<string>): { places: string[]; unknown: string[] } => {
  const seen = [...paths].map(placeIn);
  return { places: [...new Set(seen.flatMap((p) => (p && 'at' in p ? [p.at] : [])))].toSorted(), unknown: seen.flatMap((p) => (p && 'unknown' in p ? [p.unknown] : [])) };
};

test('every place the server can send is listed with who may read it', () => {
  const { places, unknown } = judge([...fields(SERVER_MESSAGES), ...fields(COMPONENTS, 'comps.')]);
  expect(unknown, 'a new field: write its path in privacy.fixture.ts, as a place or as harmless').toEqual([]);
  expect(places).toEqual(Object.keys(PLACES).toSorted());
});

test('a browser sends tiles of the game, and one place of the real world, blurred', () => {
  const { places, unknown } = judge(fields(CLIENT_MESSAGES));
  expect(unknown, 'a new field: write its path in privacy.fixture.ts, as a place or as harmless').toEqual([]);
  expect(places).toEqual(SENT_PLACES.toSorted());
});

test('the walk would see a place wherever it is hidden', async () => {
  const { struct, array, optional, union, spot, varint } = await import('@bml/shared');
  const sly = { 'lot.thing': struct({ list: array(optional(union({ a: { who: varint }, b: { pos: spot, lat: varint } })), 4) }) };
  expect(judge(fields(sly))).toEqual({ places: ['lot.thing.list.lat', 'lot.thing.list.pos'], unknown: ['lot.thing.list.who'] });
});

test('a field that bears an ordinary name is not taken for an innocent one', async () => {
  const { bytes, spot, struct, varint } = await import('@bml/shared');
  const sly = { 'lot.at': struct({ at: varint }), 'lot.to': struct({ player: varint, to: varint, from: varint, station: varint, before: varint }), 'lot.v': struct({ base: varint, data: bytes(4) }), 'caravan.sent': struct({ from: spot, to: spot }) };
  expect(judge(fields(sly)).unknown.toSorted()).toEqual(['lot.at.at', 'lot.to.before', 'lot.to.from', 'lot.to.player', 'lot.to.station', 'lot.to.to', 'lot.v.base', 'lot.v.data']);
  expect(judge(fields(sly)).places).toEqual(['caravan.sent.from', 'caravan.sent.to', 'caravan.sent.to.level']);
});
