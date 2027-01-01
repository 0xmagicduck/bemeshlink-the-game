import { content } from '@bml/content';
import { type ServerMessageName, type ServerMessages, type Spoken, type Vec, zoneIdAt } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { chain } from './air.fixture.ts';

/** Two people too far for each other, a repeater on the ridge between them, and nobody there. */
let game: Game;
let ctx: ServerContext;
let [west, ridge, east]: Vec[] = [];
let [ada, bob]: TestClient[] = [];
let repeater = 0;
const everything: { who: string; name: string; data: unknown }[] = [];
const item = (key: string): number => content.items.need(key).id;
const said = (text: Spoken): string => text.map((p) => (p.t === 'said' ? p.v : '…')).join(' ');
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
type NodeView = ServerMessages['radio.nodes']['nodes'][number];

/** Last thing said on a subject, kept: `next` consumes what it finds. */
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
const set = (c: TestClient, test_: (n: NodeView) => boolean): Promise<NodeView> => c.until('the set', () => last(c, 'radio.nodes')?.nodes.find(test_));
const lora = (c: TestClient): Promise<NodeView> => set(c, (n) => n.role === 'companion');
let ref = 0;
async function send(c: TestClient, to: ServerMessages['radio.message']['to'], text: string, node?: number): Promise<ServerMessages['radio.progress'][]> {
  const mine = ++ref;
  c.send('radio.send', { node: node ?? (await lora(c)).id, ref: mine, to, text });
  return steps(c, mine);
}
const steps = async (c: TestClient, mine: number): Promise<ServerMessages['radio.progress'][]> => {
  const all = (): ServerMessages['radio.progress'][] => c.log.filter((m) => m.name === 'radio.progress').map((m) => m.data as ServerMessages['radio.progress']).filter((p) => p.ref === mine);
  await c.until('the end of the way', () => all().some((p) => p.result === 'delivered'), 60_000).catch(() => undefined);
  return all();
};
async function person(at: Vec, ...items: string[]): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[1]!, at);
  for (const key of items) await c.command('give', item(key), 1);
  return c;
}
/** Builds next to whoever asks, and gives its id. */
async function build(c: TestClient, key: string, dx = 1, dy = 0): Promise<number> {
  const before = new Set(c.entities.keys());
  await c.command('radio.test', 'place', key, dx, dy);
  return c.until(key, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
}

beforeAll(async () => {
  [west, ridge, east] = chain(1, 1);
  game = await startGame('radio', 2, { BML_ZONE_IDLE_MS: '1000', BML_LINGER_MS: '0' });
  ctx = createContext(game.cores[1]!, 'l-accounts');
  ada = await person(ridge!, 'mesh-companion');
  repeater = await build(ada, 'repeater');
  await set(ada, (n) => n.id === repeater);
  await ada.command('tp', west!.x, west!.y);
  bob = await person(east!, 'mesh-companion');
  await bob.until('the zone of the repeater sleeps', () => !game.cores.some((core) => core.world.zones.has(zoneIdAt(ridge!.x, ridge!.y))), 30_000);
  await Promise.all([ada, bob].map((c) => lora(c!)));
}, 120_000);
afterAll(async () => {
  await Promise.all([ada, bob].map((c) => c?.close()));
  await game.stop();
});

test('a message crosses an empty zone hop by hop, and the answer takes the learned way', async () => {
  const way = await send(ada!, { t: 'channel', channel: 1 }, 'ici Ada, quelqu’un ?');
  expect(way.map((p) => p.result)).toEqual(['sent', 'relayed', 'delivered']);
  // The repeater is public: its name, its cell, how well it heard. Nothing of who listens.
  expect(way[1]).toMatchObject({ hop: 1, cell: zoneIdAt(ridge!.x, ridge!.y) });
  expect(way[1]!.callsign).toBeTruthy();
  expect(way[2]).not.toHaveProperty('cell');
  const heard = await bob!.next('radio.message');
  expect(heard).toMatchObject({ hops: 1, to: { t: 'channel', channel: 1 } });
  expect(said(heard.text)).toBe('ici Ada, quelqu’un ?');

  const back = await send(bob!, { t: 'contact', contact: heard.contact! }, 'je vous reçois');
  expect(back.map((p) => [p.hop, p.result, p.of])).toEqual([[0, 'sent', 2], [1, 'relayed', 2], [2, 'delivered', 2]]);
  const answer = await ada!.next('radio.message');
  expect(answer).toMatchObject({ to: { t: 'contact' }, hops: 1, from: (await lora(bob!)).callsign });
  // They have now met: a card each, with a distance band and never a place.
  for (const c of [ada!, bob!]) expect(await c.next('radio.card')).toMatchObject({ band: 'lora', equipment: item('mesh-companion') });
  ada!.send('radio.map', {});
  expect((await ada!.next('radio.map')).repeaters).toMatchObject([{ id: repeater, cell: zoneIdAt(ridge!.x, ridge!.y) }]);
});

test('a relay under way survives the death of the process that runs the network', async () => {
  const holder = game.cores.findIndex((core) => core.services.held().includes('radio'));
  expect(holder).toBe(0);
  const contact = (await lora(bob!)).id;
  const mine = ++ref;
  ada!.send('radio.send', { node: (await lora(ada!)).id, ref: mine, to: { t: 'contact', contact }, text: 'le relais meurt' });
  await ada!.until('on its way', () => ada!.log.some((m) => m.name === 'radio.progress' && (m.data as { ref: number }).ref === mine));
  await game.cores[0]!.stop();
  await ada!.until('another process runs it', () => game.cores[1]!.services.held().includes('radio'), 30_000);
  expect((await steps(ada!, mine)).at(-1)?.result).toBe('delivered');
  expect(said((await bob!.next('radio.message', (m) => said(m.text) === 'le relais meurt')).text)).toBeTruthy();
  await game.start(0);
}, 90_000);

test('what the limits and the blocks of lot L refuse never leaves', async () => {
  let blocked = 0;
  ctx.guard('radio.send', (_p, text) => (text.includes('interdit') ? 'radio.tooFast' : undefined));
  ctx.guard('hear', (listener) => (listener === blocked ? 'blocked' : undefined));
  ada!.send('radio.send', { node: (await lora(ada!)).id, ref: 900, to: { t: 'channel', channel: 1 }, text: 'interdit' });
  expect((await ada!.next('toast')).text.key).toBe('radio.tooFast');
  blocked = bob!.id;
  await wait(2000);
  await send(ada!, { t: 'channel', channel: 1 }, 'pour personne');
  blocked = 0;
  await wait(2000);
  await send(ada!, { t: 'channel', channel: 1 }, 'pour tous');
  await bob!.until('the next one', () => bob!.log.some((m) => m.name === 'radio.message' && said((m.data as ServerMessages['radio.message']).text) === 'pour tous'));
  expect(bob!.log.some((m) => m.name === 'radio.message' && said((m.data as ServerMessages['radio.message']).text) === 'pour personne')).toBe(false);
  // Nobody takes a real callsign, nor the one of somebody else.
  const node = await lora(bob!);
  for (const [callsign, key] of [['ON4XYZ', 'real'], [(await lora(ada!)).callsign.toUpperCase(), 'taken']] as const) {
    bob!.send('radio.configure', { node: node.id, callsign, txPower: node.txPower, azimuth: 0, relay: false });
    expect((await bob!.next('toast')).text.key).toBe(`radio.callsign.${key}`);
  }
  bob!.send('radio.configure', { node: node.id, callsign: 'Bob du Ravin', txPower: node.txPower, azimuth: 0, relay: true });
  // And a companion relays nobody, whatever its client asks.
  await bob!.until('renamed', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.callsign === 'Bob du Ravin' && !n.relay));
}, 90_000);

test('a channel is its key: who does not have it sees that somebody transmits, and a new key shuts out the old members', async () => {
  ada!.send('radio.channel.create', { name: 'Crête' });
  const first = await ada!.until('channel', () => last(ada!, 'radio.channels')?.list.find((c) => c.name === 'Crête'));
  await wait(1600);
  await send(ada!, { t: 'channel', channel: first.id }, 'secret un');
  await bob!.until('something on the air', () => last(bob!, 'radio.heard')?.kind === 'packet');
  expect(bob!.log.filter((m) => m.name === 'radio.heard').every((m) => !('text' in (m.data as object)))).toBe(true);
  bob!.send('radio.channel.join', { name: 'Crête', key: first.key! });
  await bob!.until('channel', () => last(bob!, 'radio.channels')?.list.some((c) => c.id === first.id));
  await wait(1600);
  await send(ada!, { t: 'channel', channel: first.id }, 'secret deux');
  await bob!.next('radio.message', (m) => said(m.text) === 'secret deux');
  ada!.send('radio.channel.create', { name: 'Crête' });
  const second = await ada!.until('new key', () => last(ada!, 'radio.channels')?.list.find((c) => c.name === 'Crête' && c.key !== first.key));
  await wait(1600);
  await send(ada!, { t: 'channel', channel: second.id }, 'secret trois');
  await wait(1500);
  for (const text of ['secret un', 'secret trois']) expect(JSON.stringify(bob!.log)).not.toContain(text);
}, 120_000);

test('a room keeps what was said for who comes back, and its password keeps the others out', async () => {
  const room = await build(bob!, 'room-server', 1, 1);
  await set(bob!, (n) => n.id === room);
  bob!.send('radio.room.configure', { room, password: 'mousse', guests: false });
  await bob!.next('toast', (t) => t.text.key === 'radio.room.set');
  bob!.send('radio.advert', { node: room, flood: true });
  const name = (await set(bob!, (n) => n.id === room)).callsign;
  for (const c of [ada!, bob!]) await c.until('the room is a contact', () => last(c, 'radio.contacts')?.list.some((x) => x.callsign === name), 40_000);
  const ask = async (c: TestClient, password: string): Promise<void> => c.send('radio.room.login', { node: (await lora(c)).id, room, password });
  await ask(ada!, 'fougère');
  await ada!.next('toast', (t) => t.text.key === 'radio.room.refused');
  await ask(ada!, 'mousse');
  await ada!.next('radio.room');
  expect((await send(ada!, { t: 'room', room }, 'rendez-vous à l’aube')).at(-1)?.result).toBe('delivered');
  await ask(bob!, 'mousse');
  const posts = await bob!.next('radio.room', (r) => r.messages.length > 0);
  expect(posts.messages).toMatchObject([{ text: 'rendez-vous à l’aube', from: (await lora(ada!)).callsign }]);
  // Gone, then back.
  await bob!.close();
  await wait(2500);
  expect((await send(ada!, { t: 'room', room }, 'changement de plan')).at(-1)?.result).toBe('delivered');
  bob = await TestClient.resume(game.ports[1]!, bob!.token);
  expect((await bob.next('radio.room', (r) => r.messages.length > 0)).messages).toMatchObject([{ text: 'changement de plan' }]);
}, 150_000);

test('a cable, a captured repeater, then a destroyed one', async () => {
  // Bob goes there: it is not his.
  const before = last(ada!, 'radio.contacts')!.list.find((c) => c.id === repeater)!.callsign;
  await bob!.command('tp', ridge!.x, ridge!.y);
  await bob!.until('see it', () => bob!.entities.has(repeater));
  await wait(1500);
  expect(last(bob!, 'radio.nodes')!.nodes.some((n) => n.id === repeater)).toBe(false);
  bob!.send('radio.power', { node: repeater, on: false });
  await bob!.next('toast', (t) => t.text.key === 'radio.notHere');
  await bob!.command('radio.test', 'give', repeater, bob!.id);
  const taken = await set(bob!, (n) => n.id === repeater);
  expect(taken.callsign).not.toBe(before);
  bob!.send('radio.power', { node: repeater, on: false });
  await bob!.until('off', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.id === repeater && !n.on));
  const go = async (to: Vec): Promise<void> => {
    await bob!.command('tp', to.x, to.y);
    await bob!.until('there', () => Math.abs(bob!.pos.x - to.x) < 20);
    await wait(1500);
  };
  await go(east!);
  const off = await send(ada!, { t: 'contact', contact: (await lora(bob!)).id }, 'le répéteur est éteint');
  expect(off.at(-1)).toMatchObject({ result: 'failed', why: 'power', cell: zoneIdAt(ridge!.x, ridge!.y) });
  await go(ridge!);
  await bob!.until('see it again', () => bob!.entities.has(repeater));
  await bob!.command('radio.test', 'destroy', repeater);
  await bob!.until('gone', () => !bob!.entities.has(repeater));
  await go(east!);
  const lost = await send(ada!, { t: 'contact', contact: (await lora(bob!)).id }, 'il n’y a plus rien');
  expect(lost.at(-1)).toMatchObject({ result: 'failed', why: 'nobody', hop: 1 });
  expect((await game.cores[1]!.db.query('SELECT 1 FROM radio_nodes WHERE id = $1', [repeater])).rows).toEqual([]);

  // Two stations joined by wire.
  await go({ x: ridge!.x + 40, y: ridge!.y });
  await bob!.command('give', item('field-cable'), 3);
  const [a, b] = [await build(bob!, 'repeater', 1, 0), await build(bob!, 'repeater', 0, 2)];
  for (const entity of [a, b]) {
    await wait(300);
    const [container, slot] = [...bob!.containers].flatMap(([id, c]) => c.slots.flatMap((s, i) => (s?.item === item('field-cable') ? [[id, i] as const] : [])))[0]!;
    bob!.send('inv.useOn', { container, slot, entity });
  }
  await bob!.next('toast', (t) => t.text.key === 'radio.cable.laid');
  await bob!.until('one cable less', () => bob!.count(item('field-cable')) === 2);
  await game.cores[1]!.persistence.flush();
}, 200_000);

test('voice, jamming and bearings: who speaks is heard, silenced and found', async () => {
  const cat = await person({ x: west!.x + 300, y: west!.y }, 'vhf-handheld', 'direction-loop');
  const dan = await person({ x: west!.x + 1200, y: west!.y + 700 }, 'vhf-handheld', 'vhf-jammer', 'voltaic-pile');
  const loop = await set(cat, (n) => n.txPower === 0 && n.band === 'vhf' && n.freq === 145_000);
  const talk = await set(dan, (n) => n.txPower === 37);
  await wait(1500);
  expect((await send(dan, { t: 'clear' }, 'un deux trois', talk.id)).at(-1)?.result).toBe('delivered');
  const heard = await cat.next('radio.heard', (h) => h.kind === 'voice');
  const bearings = [];
  for (let i = 0; i < 3; i++) {
    cat.send('radio.bearing', { node: loop.id, heard: heard.id });
    bearings.push(await cat.next('radio.bearing'));
  }
  // Repeating it teaches nothing, and the cone holds the truth.
  expect(new Set(bearings.map((b) => b.dir)).size).toBe(1);
  const truth = (Math.atan2(dan.pos.y - cat.pos.y, dan.pos.x - cat.pos.x) / Math.PI) * 128;
  expect(Math.abs(((bearings[0]!.dir - truth + 384) % 256) - 128)).toBeLessThan(bearings[0]!.spread + 40);
  expect(bearings[0]!.from).toMatchObject({ level: 0 });
  const jammer = await set(dan, (n) => n.txPower === 47);
  dan.send('radio.jam', { node: jammer.id, on: true });
  expect(await cat.next('radio.signal', (s) => s.jammed)).toMatchObject({ jammed: true });
  await cat.next('radio.heard', (h) => h.kind === 'jam');
  dan.send('radio.jam', { node: talk.id, on: true });
  await dan.next('toast', (t) => t.text.key === 'radio.noJammer');
  dan.send('radio.jam', { node: jammer.id, on: false });
  // An empty battery, then a salt pile.
  await dan.command('radio.test', 'charge', 0);
  await dan.until('empty', () => last(dan, 'radio.nodes')?.nodes.every((n) => n.battery === 0), 90_000).catch(() => undefined);
  const [container, slot] = [...dan.containers].flatMap(([id, c]) => c.slots.flatMap((s, i) => (s?.item === item('voltaic-pile') ? [[id, i] as const] : [])))[0]!;
  dan.send('inv.use', { container, slot });
  await dan.next('toast', (t) => t.text.key === 'radio.battery.filled');
  await dan.until('the pile is used', () => dan.count(item('voltaic-pile')) === 0);
  for (const c of [cat, dan]) {
    everything.push(...c.log.map((m) => ({ who: c === cat ? 'cat' : 'dan', name: m.name, data: m.data })));
    await c.close();
  }
}, 150_000);

test('no frame tells where anybody is, nor who is behind a callsign', () => {
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 600;
  const numbers = (v: unknown, found: number[] = []): number[] => {
    if (typeof v === 'number') found.push(v);
    else if (v && typeof v === 'object') for (const x of Object.values(v)) numbers(x, found);
    return found;
  };
  const radio = [...ada!.log, ...bob!.log].filter((m) => m.name.startsWith('radio.'));
  expect(radio.length).toBeGreaterThan(50);
  const forAda = ada!.log.filter((m) => m.name.startsWith('radio.'));
  const cells = new Set([ridge!].map((p) => zoneIdAt(p.x, p.y)));
  for (const m of forAda) {
    for (const n of numbers(m.data)) {
      expect(near(n, east!.x) || near(n, east!.y), m.name).toBe(false);
      expect(n === bob!.id, m.name).toBe(false);
      if (n === zoneIdAt(east!.x, east!.y)) throw new Error(`cell of a player in ${m.name}`);
    }
    const cell = (m.data as { cell?: number }).cell;
    if (cell !== undefined) expect(cells.has(cell)).toBe(true);
  }
  // Same for who was only found by a bearing: from there, his own place and a cone.
  for (const { who, name, data } of everything) if (who === 'cat' && name.startsWith('radio.')) for (const n of numbers(data)) expect(near(n, west!.x + 1200), name).toBe(false);
});
