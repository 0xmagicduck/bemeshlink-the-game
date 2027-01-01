import { ZONE_TILES, rng } from '@bml/shared';
import { TRIES } from '@bml/shared/rules/d-radio/lora';
import { expect, test } from 'vitest';
import { Sky, chain, companion, repeater, HERE } from './air.fixture.ts';
import { Air, type Saved } from './air.ts';

const line = (hops: number): { sky: Sky; end: number } => {
  const sky = new Sky();
  const at = chain(hops);
  for (const [i, place] of at.entries()) sky.node(i + 1, place, i === 0 || i === at.length - 1 ? companion : repeater);
  return { sky, end: at.length };
};

test('the first message is flooded, the next one goes straight by the way it learned', () => {
  const { sky, end } = line(2);
  sky.air.send(sky.text(50, 1, { node: end }));
  sky.run(40_000);
  expect(sky.arrived).toMatchObject([{ node: end, path: [2, 3] }]);
  expect(sky.ended).toEqual([{ id: 50, done: true, path: [2, 3] }]);
  expect(sky.hops.map((h) => [h.hop, h.result, h.node])).toEqual([[0, 'sent', undefined], [1, 'relayed', 2], [2, 'relayed', 3], [3, 'delivered', undefined]]);
  const flooded = sky.air.sent;
  sky.air.send(sky.text(51, 1, { node: end }), [2, 3]);
  sky.run(40_000);
  // Three hops there, three back for the acknowledgement: nobody else spoke.
  expect(sky.air.sent - flooded).toBe(6);
  expect(sky.last(51)).toMatchObject({ result: 'delivered', hop: 3, of: 3 });
});

test('a companion never relays, and out of range the sender is told at which step it stopped', () => {
  const sky = new Sky();
  const at = chain(1);
  for (const [i, place] of at.entries()) sky.node(i + 1, place, companion, { gain: i === 1 ? 6 : 0, height: i === 1 ? 3 : 1.5 });
  sky.air.send(sky.text(50, 1, { node: 3 }));
  sky.run(120_000);
  expect(sky.arrived).toEqual([]);
  expect(sky.last(50)).toMatchObject({ result: 'failed', why: 'nobody', hop: 1 });
  expect(sky.ended).toEqual([{ id: 50, done: false, path: [] }]);
});

test('each repeater passes a packet once, and a channel acknowledges nothing', () => {
  const sky = new Sky();
  for (let i = 1; i <= 6; i++) sky.node(i, { x: HERE.x + i * 40, y: HERE.y }, repeater);
  sky.node(7, { x: HERE.x + 400, y: HERE.y }, companion);
  sky.node(8, { x: HERE.x + 500, y: HERE.y }, companion);
  sky.attended.add(8);
  sky.air.send(sky.text(50, 7, { channel: 1 }));
  sky.run(60_000);
  expect(sky.air.sent).toBe(7);
  expect(sky.arrived.map((a) => a.node)).toEqual([8]);
  expect(sky.last(50)?.result).toBe('delivered');
  expect(sky.air.flights.size).toBe(0);
});

test('a broken way is forgotten, and another one is learned', () => {
  const { sky, end } = line(1);
  const at = sky.air.nodes.get(2)!.pos;
  sky.node(9, { x: at.x + 30, y: at.y + 30 }, repeater);
  sky.air.remove(2);
  sky.air.send(sky.text(50, 1, { node: end }), [2]);
  sky.run(5000);
  expect(sky.why(50)).toBe('noRoute');
  sky.run(60_000);
  expect(sky.ended).toEqual([{ id: 50, done: true, path: [9] }]);
});

test('a repeater told to keep quiet, or without power, breaks the way and says so', () => {
  const { sky, end } = line(1);
  sky.node(2, sky.air.nodes.get(2)!.pos, repeater, { relay: false });
  sky.air.send(sky.text(50, 1, { node: end }), [2]);
  sky.run(4500);
  // Not over: he tries again, and knows why the last time did not do.
  expect(sky.last(50)).toMatchObject({ result: 'sent', why: 'noRoute', node: 2 });
  sky.node(2, sky.air.nodes.get(2)!.pos, repeater, { power: { installation: 2, chargeWh: 0, capacityWh: 10, load: { drawW: 1, supplyW: 0, solarW: 0, windW: 0 }, at: sky.now } });
  sky.air.send(sky.text(51, 1, { node: end }), [2]);
  sky.run(4500);
  expect(sky.last(51)).toMatchObject({ result: 'sent', why: 'power', node: 2 });
  sky.run(120_000);
  for (const id of [50, 51]) {
    const told = sky.hops.filter((h) => h.id === id);
    expect(told.filter((h) => h.result === 'sent')).toHaveLength(TRIES.direct + TRIES.flood);
    expect(told.filter((h) => h.result === 'failed')).toHaveLength(1);
    expect(told.at(-1)).toMatchObject({ result: 'failed' });
  }
});

test('nothing of a message stays in the database once it is over, whenever the saves fall', () => {
  const { sky, end } = line(2);
  let most = 0;
  for (let id = 50; id < 90; id++) {
    sky.air.send(sky.text(id, 1, { node: end }), id % 2 ? [2, 3] : undefined);
    for (let t = 0; t < 12; t++) {
      sky.run(700);
      sky.flush();
      most = Math.max(most, sky.stored.size);
    }
  }
  sky.run(120_000);
  sky.flush();
  expect(sky.ended.filter((e) => e.done).length).toBeGreaterThan(30);
  expect(most).toBeGreaterThan(0);
  expect([...sky.stored.keys()]).toEqual([]);
});

test('among many repeaters, the first answer is not covered by the message that still spreads', () => {
  const sky = new Sky();
  const draw = rng(3);
  for (let i = 1; i <= 90; i++) sky.node(i, { x: HERE.x + Math.floor((draw.next() - 0.5) * 30 * ZONE_TILES), y: HERE.y + Math.floor((draw.next() - 0.5) * 30 * ZONE_TILES) }, i <= 40 ? repeater : companion);
  let [got, known] = [0, 0];
  for (let i = 1; i <= 20; i++) {
    sky.air.send(sky.text(i, 40 + i, { node: 90 - i }));
    sky.run(120_000);
    if (!sky.arrived.some((a) => a.p.id === i)) continue;
    got++;
    if (sky.ended.some((e) => e.id === i && e.done)) known++;
  }
  expect(got).toBeGreaterThan(15);
  expect(known).toBeGreaterThanOrEqual(got * 0.9);
});

test('a channel never says that a stranger without its key stands there', () => {
  const sky = new Sky();
  sky.node(1, HERE, companion);
  sky.node(2, { x: HERE.x + 200, y: HERE.y }, companion);
  sky.attended.add(2);
  sky.strangers.add(2);
  sky.air.send(sky.text(50, 1, { channel: 4242 }));
  sky.run(5000);
  expect(sky.last(50)).toMatchObject({ result: 'failed', why: 'nobody' });
  sky.strangers.clear();
  sky.air.send(sky.text(51, 1, { channel: 4242 }));
  sky.run(5000);
  expect(sky.last(51)?.result).toBe('delivered');
});

test('two people in one gallery hear each other across the border of their cells, and no farther than rock allows', () => {
  const sky = new Sky();
  const border = (Math.floor(HERE.x / ZONE_TILES) + 1) * ZONE_TILES;
  const at = (x: number) => ({ pos: { x, y: HERE.y, level: -1 } });
  sky.node(1, HERE, companion, at(border - 300));
  sky.node(2, HERE, companion, at(border + 4));
  const hears = (): object => sky.air.hears(sky.air.nodes.get(1)!, sky.air.nodes.get(2)!);
  expect(hears()).toHaveProperty('why');
  // He walks: nothing says he changed cell.
  sky.node(1, HERE, companion, at(border - 4));
  expect(hears()).toHaveProperty('signal');
  sky.node(2, HERE, companion, at(border + 300));
  expect(hears()).toHaveProperty('why');
});

test('rain in the woods takes some of a link', () => {
  const sky = new Sky();
  sky.node(1, HERE, companion, { clutter: 6 });
  sky.node(2, { x: HERE.x + 200, y: HERE.y }, companion, { clutter: 6 });
  const rssi = (): number => (sky.air.hears(sky.air.nodes.get(1)!, sky.air.nodes.get(2)!) as { signal: { rssi: number } }).signal.rssi;
  const dry = rssi();
  sky.kind = 'rain';
  expect(rssi()).toBeLessThan(dry);
});

test('a relay under way survives a restart', () => {
  const { sky, end } = line(2);
  sky.air.send(sky.text(50, 1, { node: end }));
  while (!sky.hops.some((h) => h.result === 'relayed')) sky.run(100);
  const saved = JSON.parse(JSON.stringify(sky.air.save(50))) as Saved;
  const nodes = [...sky.air.nodes.values()];
  const after = new Air(sky.world);
  for (const n of nodes) after.set(n);
  sky.air = after;
  after.resume(saved);
  sky.run(60_000);
  expect(sky.arrived.filter((a) => a.p.id === 50)).toMatchObject([{ node: end }]);
  expect(sky.ended).toEqual([{ id: 50, done: true, path: [2, 3] }]);
});

test('the hour on the air is limited, and comes back with silence', () => {
  const sky = new Sky();
  sky.node(1, HERE, { ...companion, dutyCycle: 1 });
  let id = 50;
  while (!sky.why(id - 1)?.startsWith('air') && id < 200) {
    sky.air.send(sky.text(id++, 1, { channel: 1 }));
    sky.run(3000);
  }
  expect(sky.why(id - 1)).toBe('airtime');
  expect(id).toBeLessThan(150);
  sky.run(3_600_000);
  sky.air.send(sky.text(id, 1, { channel: 1 }));
  sky.run(3000);
  expect(sky.why(id)).toBe('nobody');
});

test('two packets at once cover each other, unless one is much stronger', () => {
  const sky = new Sky();
  const [a, r, b] = chain(1) as [typeof HERE, typeof HERE, typeof HERE];
  sky.node(1, a, companion);
  sky.node(2, r, repeater);
  sky.node(3, b, companion);
  // They do not hear each other, so neither waits.
  sky.air.send(sky.text(50, 1, { channel: 1 }));
  sky.air.send(sky.text(51, 3, { channel: 1 }));
  sky.run(20_000);
  expect(sky.hops.filter((h) => h.result === 'relayed').length).toBeLessThan(2);
});

test('a jammer silences its frequency, a filter takes some of it off, and it empties a battery', () => {
  const sky = new Sky();
  const near = { x: HERE.x + 300, y: HERE.y };
  sky.node(1, HERE, companion);
  sky.node(2, near, companion);
  const hears = (): object => sky.air.hears(sky.air.nodes.get(1)!, sky.air.nodes.get(2)!);
  expect(hears()).toHaveProperty('signal');
  sky.node(3, { x: HERE.x + 500, y: HERE.y }, companion, { jamming: true, txPower: 36 });
  expect(hears()).toEqual({ why: 'jammed' });
  sky.node(2, near, companion, { rejects: 60 });
  expect(hears()).toHaveProperty('signal');
  const before = sky.air.banks.get(1)!.chargeWh;
  sky.air.send(sky.text(50, 1, { channel: 1 }));
  sky.run(2000);
  expect(sky.air.banks.get(1)!.chargeWh).toBeLessThan(before);
  expect(sky.air.power({ installation: 1, chargeWh: 100, capacityWh: 100, load: { drawW: 0, supplyW: 0, solarW: 0, windW: 0 }, at: sky.now })).toBeGreaterThan(0);
});

test('a cable ignores rock, and links two networks', () => {
  const sky = new Sky();
  sky.node(1, HERE, repeater, { pos: { ...HERE, level: -3 } });
  sky.node(2, HERE, repeater);
  sky.node(3, { x: HERE.x + 200, y: HERE.y }, companion);
  expect(sky.air.linked([1], [3])).toBe(false);
  expect(sky.air.hears(sky.air.nodes.get(1)!, sky.air.nodes.get(2)!)).toHaveProperty('why');
  sky.air.cable(1, 2, true);
  expect(sky.air.linked([1], [3])).toBe(true);
  sky.air.cable(1, 2, false);
  expect(sky.air.linked([1], [3])).toBe(false);
});
