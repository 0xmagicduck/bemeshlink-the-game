import { expect, test } from 'vitest';
import { WORLD_TILES } from '../coords.ts';
import { rng } from '../rules/rng.ts';
import * as p from './index.ts';

const roundTrip = <T>(codec: p.Codec<T>, value: T): T => {
  const w = new p.Writer();
  codec.write(w, value);
  const r = new p.Reader(w.finish());
  const out = codec.read(r);
  expect(r.left).toBe(0);
  return out;
};

test('numbers keep their value at the bounds and are refused outside', () => {
  const cases: [p.Codec<number>, number, number][] = [
    [p.u8, 0, 255], [p.u16, 0, 65_535], [p.u32, 0, 2 ** 32 - 1], [p.i8, -128, 127], [p.i16, -32_768, 32_767], [p.varint, 0, Number.MAX_SAFE_INTEGER],
  ];
  for (const [codec, min, max] of cases) {
    for (const v of [min, max, max - 1]) expect(roundTrip(codec, v)).toBe(v);
    for (const v of [min - 1, max + 1, 0.5, Number.NaN]) expect(() => codec.write(new p.Writer(), v)).toThrow(p.ProtocolError);
  }
});

test('a position keeps 1/256 tile over the whole world', () => {
  expect(roundTrip(p.position, { x: 2 ** 23 - 1 / 256, y: 12_345.5 })).toEqual({ x: 2 ** 23 - 1 / 256, y: 12_345.5 });
  for (const level of [-15, 0, 7]) expect(roundTrip(p.spot, { x: 1, y: 2, level })).toEqual({ x: 1, y: 2, level });
  for (const level of [-16, 8, 0.5]) expect(() => p.spot.write(new p.Writer(), { x: 1, y: 2, level })).toThrow(p.ProtocolError);
  expect(() => p.position.read(new p.Reader(new Uint8Array(8).fill(255)))).toThrow(p.ProtocolError);
});

test('strings, arrays and terrain are bounded on both sides', () => {
  expect(roundTrip(p.str(4), 'été!')).toBe('été!');
  expect(() => p.str(3).write(new p.Writer(), 'four')).toThrow(p.ProtocolError);
  expect(() => p.str(3).read(new p.Reader(Uint8Array.of(4, 65, 65, 65, 65)))).toThrow(p.ProtocolError);
  expect(() => p.str(3).read(new p.Reader(Uint8Array.of(2, 0xc3, 0x28)))).toThrow('UTF-8');
  expect(() => p.array(p.u8, 2).read(new p.Reader(Uint8Array.of(3, 1, 1, 1)))).toThrow(p.ProtocolError);
  const ground = new Uint8Array(p.CHUNK_AREA).fill(7, 100, 900);
  expect(roundTrip(p.groundLayer, ground)).toEqual(ground);
  expect(() => p.groundLayer.read(new p.Reader(Uint8Array.of(255, 127, 1)))).toThrow(p.ProtocolError);
});

test('a tile outside the world is refused, even where its column would wrap back beside the player', () => {
  const edge = { x: WORLD_TILES - 1, y: WORLD_TILES - 1 };
  expect(p.clientProtocol.decode(p.clientProtocol.encode('climb', edge)).data).toEqual(edge);
  for (const at of [{ x: 12 + 40 * WORLD_TILES, y: 5 }, { x: 12, y: WORLD_TILES }]) {
    const w = new p.Writer();
    w.u8(p.clientProtocol.id('door.toggle'));
    w.varint(at.x);
    w.varint(at.y);
    expect(() => p.clientProtocol.decode(w.finish())).toThrow('outside the world');
    expect(() => p.clientProtocol.encode('door.toggle', at)).toThrow('outside the world');
  }
});

test('no strength leaves the server finer than its step, hops, contacts and history included', () => {
  const signal = { snr: 13, rssi: -70 };
  const coarse = { snr: 12, rssi: -72 };
  const sent = <K extends p.ServerMessageName>(name: K, data: p.ServerMessages[K]): string => JSON.stringify(p.serverProtocol.decode(p.serverProtocol.encode(name, data)).data);
  const card = { id: 1, callsign: 'a', at: 1, distance: 'near', band: 'vhf', signal, equipment: 1 } as const;
  for (const text of [
    sent('radio.message', { id: 1, at: 1, node: 1, from: 'a', to: { t: 'clear' }, text: [], signal, hops: 0 }),
    sent('radio.progress', { ref: 1, hop: 1, at: 1, result: 'relayed', signal }),
    sent('radio.heard', { id: 1, at: 1, band: 'vhf', freq: 1, signal, kind: 'voice' }),
    sent('radio.signal', { node: 1, noise: -117, signal, jammed: false }),
    sent('radio.contacts', { list: [{ id: 1, callsign: 'a', role: 'handheld', lastHeard: 1, signal, unread: 0 }] }),
    sent('radio.cards', { cards: [card], more: false }),
    sent('radio.map', { repeaters: [], links: [{ a: 1, b: 2, kind: 'air', snr: 13 }] }),
  ]) {
    for (const [, v] of text.matchAll(/"(?:snr|rssi|noise)":(-?\d+)/g)) expect(Number(v) % p.SIGNAL_STEP).toBeCloseTo(0);
    expect(text.includes(JSON.stringify(coarse)) || text.includes('"snr":12')).toBe(true);
  }
});

test('an absent optional field does not come back as a key', () => {
  const stack = roundTrip(p.itemStack, { item: 3, qty: 2 });
  expect(Object.keys(stack)).toEqual(['item', 'qty']);
});

test('components: a mask limits a delta, and a removed one is distinct from an unchanged one', () => {
  const w = new p.Writer();
  p.writeComponents(w, { dir: 4, name: 'Ada', clan: undefined }, p.COMPONENT_BIT.dir | p.COMPONENT_BIT.clan);
  const out = p.readComponents(new p.Reader(w.finish()));
  expect('name' in out).toBe(false);
  expect('clan' in out).toBe(true);
  expect(out.dir).toBe(4);
  expect(Object.keys(p.COMPONENTS).length).toBeLessThanOrEqual(31);
});

test('a character is heard as a key to translate, and a person on the air is named by his callsign only', () => {
  const line: p.Spoken = [{ t: 'line', text: { key: 'story.keeper.hello', params: [{ key: 'who', value: { t: 'character', v: 7 } }] }, whole: true }];
  expect(roundTrip(p.spoken, line)).toEqual(line);
  const report = { who: { t: 'radio', callsign: 'K7-Ada' }, reason: 'insult', text: '', message: 12 } as const;
  expect(p.clientProtocol.decode(p.clientProtocol.encode('report.send', report)).data).toEqual(report);
});

test('a frame is a list of messages', () => {
  const { encode, decodeAll } = p.serverProtocol;
  const a = encode('pong', { t: 5 });
  const b = encode('hello', { version: 1, test: false });
  expect(decodeAll(Uint8Array.from([...a, ...b])).map((m) => m.name)).toEqual(['pong', 'hello']);
  expect(() => p.clientProtocol.decode(Uint8Array.from([...p.clientProtocol.encode('reload', {}), 0]))).toThrow('trailing');
});

test('fuzz: random and corrupted frames only ever throw a ProtocolError', () => {
  const random = rng(20_260_101);
  const samples = [
    p.clientProtocol.encode('radio.send', { node: 9, ref: 1, to: { t: 'channel', channel: 4 }, text: 'salut' }),
    p.clientProtocol.encode('inv.move', { from: { container: 1, slot: 2 }, to: { container: 3, slot: 4 }, qty: 5 }),
    p.serverProtocol.encode('snapshot', { tick: 1, reset: true, self: { seq: 1, pos: { x: 1, y: 1, level: 0 }, speed: 4 }, enter: [{ id: 1, kind: 'player', def: 0, comps: { pos: { x: 1, y: 2, level: -4 }, name: 'x', gear: [{ item: 1, tint: 0 }] } }], change: [], leave: [4] }),
  ];
  let refused = 0;
  for (let i = 0; i < 40_000; i++) {
    let frame: Uint8Array;
    if (i % 2) frame = Uint8Array.from({ length: random.int(0, 60) }, () => random.int(0, 255));
    else {
      frame = random.pick(samples).slice();
      frame[random.int(0, frame.length - 1)] = random.int(0, 255);
      if (random.chance(0.3)) frame = frame.slice(0, random.int(0, frame.length));
    }
    for (const protocol of [p.clientProtocol, p.serverProtocol]) {
      try {
        protocol.decode(frame);
      } catch (e) {
        if (!(e instanceof p.ProtocolError)) throw e;
        refused++;
      }
    }
  }
  expect(refused).toBeGreaterThan(10_000);
});
