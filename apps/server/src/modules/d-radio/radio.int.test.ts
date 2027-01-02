import { content } from '@bml/content';
import { type ServerMessageName, type ServerMessages, type Spoken, type Vec, ZONE_TILES, zoneIdAt } from '@bml/shared';
import { afterAll, beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { chain } from './air.fixture.ts';
import { Air } from './air.ts';

// Lightning follows the sky of the hour the test runs at, whatever `weather clear` says: here it falls only when `radio.test strike` asks.
vi.mock('@bml/shared/rules/d-radio/sky', async (real) => ({ ...(await real<object>()), strikes: () => 0 }));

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
async function send(c: TestClient, to: ServerMessages['radio.message']['to'], text: string, node?: number, ms?: number): Promise<ServerMessages['radio.progress'][]> {
  const mine = ++ref;
  c.send('radio.send', { node: node ?? (await lora(c)).id, ref: mine, to, text });
  return steps(c, mine, ms);
}
/** A channel acknowledges nothing: nobody tells its end, whence `ms`. */
const steps = async (c: TestClient, mine: number, ms = 60_000): Promise<ServerMessages['radio.progress'][]> => {
  const all = (): ServerMessages['radio.progress'][] => c.log.filter((m) => m.name === 'radio.progress').map((m) => m.data as ServerMessages['radio.progress']).filter((p) => p.ref === mine);
  await c.until('the end of the way', () => all().some((p) => p.result === 'delivered' || p.result === 'failed'), ms).catch(() => undefined);
  return all();
};
/** An answer of a room. A question lost on the way is asked again after 24 times its length and 4 s, 16 s for a login: longer than `next` waits. */
async function page(c: TestClient, test_: (r: ServerMessages['radio.room']) => boolean = () => true): Promise<ServerMessages['radio.room']> {
  await c.until('an answer of the room', () => c.log.some((m) => m.name === 'radio.room' && test_(m.data as ServerMessages['radio.room'])), 40_000);
  return c.next('radio.room', test_);
}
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
/** Uses the first of these he has on what stands there. */
async function useOn(c: TestClient, key: string, entity: number): Promise<void> {
  await c.until(key, () => c.count(item(key)) > 0);
  await wait(300);
  const [container, slot] = [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item(key) ? [[id, i] as const] : [])))[0]!;
  c.send('inv.useOn', { container, slot, entity });
}
/** Some minutes go by, and nobody starves: on a slow machine, this file lasts for days. */
async function pass(minutes: number): Promise<void> {
  for (const c of [ada!, bob!]) for (const [vital, n] of [['hunger', 100], ['thirst', 100], ['warmth', 50]] as const) await c.command('survival.test', 'vital', vital, n);
  await ada!.command('clock', 1, minutes);
}
const flush = async (): Promise<void> => void (await Promise.all(game.cores.map((core) => core.persistence.flush())));
const cables = async (): Promise<unknown[]> => (await game.cores[1]!.db.query('SELECT 1 FROM radio_cables')).rows;
/** After a restart, zones go home one at a time, and their players with them. */
const settled = (): Promise<boolean> =>
  ada!.until('every zone is home', () => game.cores.every((c) => [...c.world.zones.keys()].every((z) => c.zones.assigned(z) === c.config.id)) && [ada, bob].every((c) => game.cores.some((core) => core.world.players.has(c!.id))), 40_000);
/** The radio starts again from the database, in one process or the other. */
async function restart(): Promise<void> {
  await flush();
  await game.cores.find((core) => core.services.held().includes('radio'))!.services.stop();
  await ada!.until('it runs again', () => game.cores.some((core) => core.services.running().some((r) => r.name === 'radio')), 30_000);
  // Zones tell who stands where every five seconds.
  await wait(6000);
}

beforeAll(async () => {
  [west, ridge, east] = chain(1, 1);
  game = await startGame('radio', 2, { BML_ZONE_IDLE_MS: '1000', BML_LINGER_MS: '0', BML_REBALANCE_MS: '500' });
  ctx = createContext(game.cores[1]!, 'l-accounts');
  ada = await person(ridge!, 'mesh-companion');
  // Rain takes some dB off: here the distance and the relief alone decide.
  await ada.command('weather', 'clear', 0);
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

  // What she said to everybody taught him no way: his first message looks for one, and the next takes it.
  const back = await send(bob!, { t: 'contact', contact: heard.contact! }, 'je vous reçois');
  expect(back.map((p) => [p.hop, p.result])).toEqual([[0, 'sent'], [1, 'relayed'], [2, 'delivered']]);
  expect(back[0]).not.toHaveProperty('of');
  const answer = await ada!.next('radio.message');
  await wait(1600);
  const again = await send(bob!, { t: 'contact', contact: heard.contact! }, 'toujours là ?');
  expect(again.map((p) => [p.hop, p.result, p.of])).toEqual([[0, 'sent', 2], [1, 'relayed', 2], [2, 'delivered', 2]]);
  await ada!.next('radio.message');
  expect(answer).toMatchObject({ to: { t: 'contact' }, hops: 1, from: (await lora(bob!)).callsign });
  // They have now met: a card each, with a distance band and never a place.
  for (const c of [ada!, bob!]) expect(await c.next('radio.card')).toMatchObject({ band: 'lora', equipment: item('mesh-companion') });
  ada!.send('radio.map', {});
  expect((await ada!.next('radio.map')).repeaters).toMatchObject([{ id: repeater, cell: zoneIdAt(ridge!.x, ridge!.y) }]);
});

/** Its orderly stop. `radio.kill.int.test.ts` kills it. */
test('a relay under way survives the stop of the process that runs the network', async () => {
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
  await ada!.until('both know each other', () => game.cores.every((c) => c.bus.peers.length === 2));
  await settled();
}, 90_000);

test('whoever arrives before the radio knows where to write to him still gets his sets and his channels', async () => {
  const holder = game.cores.find((core) => core.services.held().includes('radio'))!;
  const at = [0, 1].map((n) => ({ x: west!.x - n * ZONE_TILES, y: west!.y })).find((p) => holder.zones.assigned(zoneIdAt(p.x, p.y)) !== holder.config.id)!;
  // His presence is late on a busy machine: seen on a slow CI, where the dial never came.
  const { directory } = holder.players;
  const get = directory.get.bind(directory);
  const late = vi.spyOn(directory, 'get').mockImplementation((id) => ([ada!.id, bob!.id].includes(id) ? get(id) : undefined));
  // By the other process: only the one that runs the radio is late.
  const carl = await TestClient.guest(game.ports[game.cores.findIndex((core) => core !== holder)]!, at);
  await carl.command('give', item('mesh-companion'), 1).finally(() => wait(2500)).finally(() => late.mockRestore());
  await lora(carl);
  await carl.until('his channels', () => last(carl, 'radio.channels'));
  await carl.close();
}, 60_000);

test('what the limits and the blocks of lot L refuse never leaves', async () => {
  let blocked = 0;
  for (const core of game.cores) {
    const lot = createContext(core, 'l-accounts');
    lot.guard('radio.send', (_p, text) => (text.includes('interdit') ? 'radio.tooFast' : undefined));
    lot.guard('hear', (listener) => (listener === blocked ? 'blocked' : undefined));
  }
  ada!.send('radio.send', { node: (await lora(ada!)).id, ref: 900, to: { t: 'channel', channel: 1 }, text: 'interdit' });
  expect((await ada!.next('toast')).text.key).toBe('radio.tooFast');
  blocked = bob!.id;
  await wait(2000);
  await send(ada!, { t: 'channel', channel: 1 }, 'pour personne', undefined, 8000);
  blocked = 0;
  await wait(2000);
  await send(ada!, { t: 'channel', channel: 1 }, 'pour tous');
  await bob!.until('the next one', () => bob!.log.some((m) => m.name === 'radio.message' && said((m.data as ServerMessages['radio.message']).text) === 'pour tous'));
  expect(bob!.log.some((m) => m.name === 'radio.message' && said((m.data as ServerMessages['radio.message']).text) === 'pour personne')).toBe(false);
  // Nobody takes a real callsign, nor the one of somebody else.
  const node = await lora(bob!);
  for (const [callsign, key] of [['ON4XYZ', 'real'], [(await lora(ada!)).callsign.toUpperCase(), 'taken']] as const) {
    bob!.send('radio.configure', { node: node.id, callsign, txPower: node.txPower, relay: false });
    expect((await bob!.next('toast')).text.key).toBe(`radio.callsign.${key}`);
  }
  bob!.send('radio.configure', { node: node.id, callsign: 'Bob du Ravin', txPower: node.txPower, relay: true });
  // And a companion relays nobody, whatever its client asks.
  await bob!.until('renamed', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.callsign === 'Bob du Ravin' && !n.relay));
}, 90_000);

test('a channel is its key: who does not have it sees that somebody transmits, and a new key shuts out the old members', async () => {
  ada!.send('radio.channel.create', { name: 'Crête' });
  const first = await ada!.until('channel', () => last(ada!, 'radio.channels')?.list.find((c) => c.name === 'Crête'));
  await wait(1600);
  // Bob's set caught it and could make nothing of it: to Ada, a repeater passed it on, and nothing more.
  expect((await send(ada!, { t: 'channel', channel: first.id }, 'secret un', undefined, 8000)).map((p) => p.result)).toEqual(['sent', 'relayed']);
  await bob!.until('something on the air', () => bob!.log.some((m) => m.name === 'radio.heard' && (m.data as { kind: string }).kind === 'packet'));
  expect(bob!.log.filter((m) => m.name === 'radio.heard').every((m) => !('text' in (m.data as object)))).toBe(true);
  bob!.send('radio.channel.join', { name: 'Crête', key: first.key! });
  await bob!.until('channel', () => last(bob!, 'radio.channels')?.list.some((c) => c.id === first.id));
  await wait(1600);
  await send(ada!, { t: 'channel', channel: first.id }, 'secret deux');
  await bob!.next('radio.message', (m) => said(m.text) === 'secret deux');
  ada!.send('radio.channel.create', { name: 'Crête' });
  const second = await ada!.until('new key', () => last(ada!, 'radio.channels')?.list.find((c) => c.name === 'Crête' && c.key !== first.key));
  await wait(1600);
  await send(ada!, { t: 'channel', channel: second.id }, 'secret trois', undefined, 8000);
  await wait(1500);
  for (const text of ['secret un', 'secret trois']) expect(JSON.stringify(bob!.log)).not.toContain(text);
}, 120_000);

// A second try: some frames are lost by chance, that is the game, and a channel does not say them again.
test('whoever changes process while his message travels still learns what became of it', { retry: 1, timeout: 60_000 }, async () => {
  await wait(1600);
  const zone = zoneIdAt(west!.x, west!.y);
  const home = game.cores.find((core) => core.world.players.has(ada!.id))!;
  const other = game.cores.find((core) => core !== home)!;
  // Her zone goes to the other process, as after a restart, and takes its time: meanwhile nobody knows her.
  const ensure = other.zones.ensure.bind(other.zones);
  const slow = vi.spyOn(other.zones, 'ensure').mockImplementation(async (id) => {
    if (id === zone) await wait(3000);
    return ensure(id);
  });
  let gone = 0;
  createContext(home, 'l-accounts').events.on('player.left', ({ player }) => void (player === ada!.id && (gone = Date.now())));
  const mine = ++ref;
  const news = (): { at: number; result: string }[] => ada!.log.filter((m) => m.name === 'radio.progress' && (m.data as { ref: number }).ref === mine).map((m) => m.data as { at: number; result: string });
  ada!.send('radio.send', { node: (await lora(ada!)).id, ref: mine, to: { t: 'channel', channel: 1 }, text: 'je change de main '.repeat(8).trim() });
  await ada!.until('on its way', () => news().length);
  // On the air, and for more than a second: a set that is put away before it speaks says nothing.
  await wait(200);
  const moved = game.cores.map(({ zones }) => {
    const assigned = zones.assigned.bind(zones);
    return vi.spyOn(zones, 'assigned').mockImplementation((id) => (id === zone ? other.config.id : assigned(id)));
  });
  // Whatever becomes of it: left there, they would delay the zones of the next tests.
  onTestFinished(async () => {
    for (const spy of [slow, ...moved]) spy.mockRestore();
    await settled();
  }, 50_000);
  await ada!.until('the relay', () => news().some((p) => p.result === 'relayed'), 30_000);
  expect(gone).toBeGreaterThan(0);
  expect(news().find((p) => p.result === 'relayed')!.at).toBeGreaterThan(gone);
});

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
  await page(ada!);
  expect((await send(ada!, { t: 'room', room }, 'rendez-vous à l’aube')).at(-1)?.result).toBe('delivered');
  await ask(bob!, 'mousse');
  const posts = await page(bob!, (r) => r.messages.length > 0);
  expect(posts.messages).toMatchObject([{ text: 'rendez-vous à l’aube', from: (await lora(ada!)).callsign }]);
  // Gone, then back.
  await bob!.close();
  await wait(2500);
  expect((await send(ada!, { t: 'room', room }, 'changement de plan')).at(-1)?.result).toBe('delivered');
  bob = await TestClient.resume(game.ports[1]!, bob!.token);
  expect((await page(bob, (r) => r.messages.length > 0)).messages).toMatchObject([{ text: 'changement de plan' }]);
  // His set is off for two messages: he gets both, in order, and the one that follows does not hide them.
  const muted = await lora(bob);
  bob.send('radio.power', { node: muted.id, on: false });
  await bob.until('off', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.id === muted.id && !n.on));
  for (const text of ['au pont', 'non, au gué']) {
    await wait(1600);
    expect((await send(ada!, { t: 'room', room }, text)).at(-1)?.result).toBe('delivered');
  }
  bob.send('radio.power', { node: muted.id, on: true });
  await bob.until('on', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.id === muted.id && n.on));
  const had: string[] = [];
  const all = async (): Promise<void> => {
    while (had.length < 2) had.push(...(await page(bob!, (r) => r.messages.length > 0)).messages.map((m) => m.text));
  };
  bob.send('radio.room.history', { node: muted.id, room, after: bob.log.reduce((n, m) => (m.name === 'radio.room' ? (m.data as ServerMessages['radio.room']).messages.at(-1)?.id ?? n : n), 0) });
  await all();
  expect(had).toEqual(['au pont', 'non, au gué']);

  // Who only reads, after a restart, starts with the last page. Who never entered may not write, and is told so.
  bob.send('radio.room.configure', { room, password: 'mousse', guests: true });
  await bob.next('toast', (t) => t.text.key === 'radio.room.set');
  const top = 9_000_000_000_000;
  for (let i = 0; i < 14; i++) await game.cores[1]!.db.query("INSERT INTO radio_messages (id, sent_at, from_node, from_callsign, target_kind, target_id, body, seq) VALUES ($1, 1, 0, 'Zoé', 'room', $2, $3, $1)", [top + i, room, `note ${i}`]);
  await restart();
  const eve = await person({ x: bob.pos.x + 3, y: bob.pos.y }, 'mesh-companion');
  bob.send('radio.advert', { node: room, flood: true });
  await eve.until('the room is a contact', () => last(eve, 'radio.contacts')?.list.some((x) => x.id === room), 40_000);
  const refused = await send(eve, { t: 'room', room }, 'laissez-moi entrer');
  expect(refused.at(-1)).toMatchObject({ result: 'failed', why: 'refused', callsign: name });
  expect(refused.at(-1)).not.toHaveProperty('cell');
  await ask(eve, 'fougère');
  expect((await page(eve)).messages.map((m) => m.text)).toEqual(Array.from({ length: 12 }, (_, i) => `note ${i + 2}`));
  await eve.close();

  // Taken, then read again from the database: nothing is left for its new owner.
  await bob.command('radio.test', 'give', room, ada!.id);
  await bob.until('no longer his', () => !last(bob!, 'radio.nodes')?.nodes.some((n) => n.id === room));
  await restart();
  expect((await game.cores[1]!.db.query("SELECT 1 FROM radio_messages WHERE target_kind = 'room'")).rows).toEqual([]);
}, 240_000);

test('a post never takes the place of the post of another room, and a member out of reach is not called for ever', async () => {
  const [r, s] = [await build(bob!, 'room-server', 2, 1), await build(bob!, 'room-server', 2, -1)];
  for (const room of [r, s]) {
    await set(bob!, (n) => n.id === room);
    bob!.send('radio.advert', { node: room, flood: true });
    await wait(3000);
  }
  for (const c of [ada!, bob!]) await c.until('both rooms are contacts', () => [r, s].every((room) => last(c, 'radio.contacts')?.list.some((x) => x.id === room)), 40_000);
  // Their ids come from the block of another process, higher than ours, and follow each other.
  const top = 9_100_000_000_000;
  for (const [i, room, body] of [[0, r, 'R un'], [1, s, 'S un']] as const) await game.cores[1]!.db.query("INSERT INTO radio_messages (id, sent_at, from_node, from_callsign, target_kind, target_id, body, seq) VALUES ($1, 1, 0, 'Zoé', 'room', $2, $3, $1)", [top + i, room, body]);
  await restart();
  const enter = async (c: TestClient, room: number): Promise<void> => c.send('radio.room.login', { node: (await lora(c)).id, room, password: '' });
  await enter(ada!, r);
  await page(ada!, (m) => m.room === r && m.messages.length > 0);
  await wait(1600);
  expect((await send(ada!, { t: 'room', room: r }, 'R deux')).at(-1)?.result).toBe('delivered');
  await flush();
  const kept = (await game.cores[1]!.db.query<{ body: string }>('SELECT body FROM radio_messages WHERE target_id = ANY($1) ORDER BY body', [[r, s]])).rows;
  expect(kept.map((x) => x.body)).toEqual(['R deux', 'R un', 'S un']);
  // The order is that of arrival, whatever the ids, after a restart too.
  await restart();
  await enter(bob!, r);
  const both = await page(bob!, (m) => m.room === r && m.messages.length > 0);
  expect(both.messages.map((m) => m.text)).toEqual(['R un', 'R deux']);
  // His set says what it has: nothing comes twice.
  await wait(1600);
  bob!.send('radio.room.history', { node: (await lora(bob!)).id, room: r, after: both.messages[1]!.id });
  expect((await page(bob!, (m) => m.room === r)).messages).toEqual([]);

  // Bob goes far away with his set, and stays online.
  const him = (await lora(bob!)).id;
  const calls = vi.spyOn(Air.prototype, 'send');
  const called = (): number => calls.mock.calls.filter(([p]) => p.kind === 'posts' && typeof p.to === 'object' && 'node' in p.to && p.to.node === him).length;
  await bob!.command('tp', east!.x + 200 * ZONE_TILES, east!.y);
  await wait(3000);
  await send(ada!, { t: 'room', room: r }, 'R trois');
  for (let i = 0; i < 7; i++) {
    await wait(2500);
    await pass(45);
  }
  await wait(2500);
  expect(called()).toBeGreaterThan(0);
  expect(called()).toBeLessThanOrEqual(3);
  calls.mockRestore();
  // Back, he only has to be heard.
  await bob!.command('tp', east!.x, east!.y);
  await wait(3000);
  bob!.send('radio.advert', { node: him, flood: false });
  expect((await page(bob!, (m) => m.room === r && m.messages.length > 0)).messages.map((m) => m.text)).toEqual(['R trois']);
}, 240_000);

test('a member a room gave up on gets what follows without asking: after its own silence, his own, or a lasting one', async () => {
  const room = await build(bob!, 'room-server', 2, 2);
  await set(bob!, (n) => n.id === room);
  bob!.send('radio.advert', { node: room, flood: true });
  for (const c of [ada!, bob!]) {
    await c.until('the room is a contact', () => last(c, 'radio.contacts')?.list.some((x) => x.id === room), 40_000);
    c.send('radio.room.login', { node: (await lora(c)).id, room, password: '' });
    await page(c, (m) => m.room === room);
  }
  const him = (await lora(bob!)).id;
  const sends = vi.spyOn(Air.prototype, 'send');
  const called = (): number => sends.mock.calls.filter(([p]) => p.origin === room && p.kind === 'posts' && typeof p.to === 'object' && 'node' in p.to && p.to.node === him).length;
  const post = async (text: string): Promise<void> => {
    await wait(1600);
    expect((await send(ada!, { t: 'room', room }, text)).at(-1)?.result).toBe('delivered');
  };
  const air = (): Air => sends.mock.contexts.at(-1) as Air;
  const calling = (): boolean => [...air().flights.values()].some((f) => f.p.origin === room);
  /** Longer than the longest wait between two calls, then until nobody answers any more to the one that left. */
  const later = async (): Promise<void> => {
    for (let skip = 21; skip === 21 || calling(); skip = 1) {
      await pass(skip);
      await wait(1500);
    }
  };
  /** Three calls, and no more. */
  const givenUp = async (): Promise<void> => {
    while (called() < 3) await later();
    for (let i = 0; i < 2; i++) await later();
    expect(called()).toBe(3);
  };
  const got = async (...texts: string[]): Promise<void> => {
    const had: string[] = [];
    while (had.length < texts.length) had.push(...(await page(bob!, (m) => m.room === room && m.messages.length > 0)).messages.map((m) => m.text));
    expect(had).toEqual(texts);
    // His acknowledgement comes back before anything else happens to him.
    while (calling()) await wait(200);
  };

  // The room has little airtime left: an acknowledgement fits, a page does not.
  const long = 'le relais de la crête tombe chaque nuit quand la pluie commence et personne ne sait pourquoi, venez voir avec des outils demain';
  await send(ada!, { t: 'clear' }, 'pour savoir quelle radio tourne', undefined, 3000);
  const spend = (usedMs: number): void => void (air().nodes.get(room)!.duty = { usedMs, at: ctx.clock.now() });
  let busy = setInterval(() => spend(359_650), 50);
  await post(long);
  while (called() <= 3) await later();
  clearInterval(busy);
  spend(0);
  await later();
  await got(long);

  // His set is off for an hour, then on.
  const power = async (on: boolean): Promise<void> => {
    bob!.send('radio.power', { node: him, on });
    await bob!.until('switched', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.id === him && n.on === on));
  };
  await power(false);
  sends.mockClear();
  await post('au pont');
  await givenUp();
  await power(true);
  await got('au pont');

  // Unheard for a while, and nothing says that he is back: what is said next is worth one call more, and brings the rest.
  const tune = async (freq: number): Promise<void> => {
    bob!.send('radio.tune', { node: him, band: 'lora', freq });
    await bob!.until('tuned', () => last(bob!, 'radio.nodes')?.nodes.some((n) => n.id === him && n.freq === freq));
  };
  const { freq } = await lora(bob!);
  await tune(freq - 100);
  sends.mockClear();
  await post('au gué');
  await givenUp();
  await tune(freq);
  // That call is not used up either by a room that cannot make it.
  busy = setInterval(() => spend(359_650), 50);
  await post('à l’aube');
  while (called() < 5) await later();
  clearInterval(busy);
  spend(0);
  await later();
  await got('au gué', 'à l’aube');
  sends.mockRestore();
}, 240_000);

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
  for (const entity of [a, b]) await useOn(bob!, 'field-cable', entity);
  await bob!.next('toast', (t) => t.text.key === 'radio.cable.laid');
  await bob!.until('one cable less', () => bob!.count(item('field-cable')) === 2);
  await flush();
  expect((await cables()).length).toBe(1);

  // Laid then destroyed before it was saved: the save passes, and the cable is gone with its end.
  const c = await build(bob!, 'repeater', 2, 2);
  for (const entity of [a, c]) await useOn(bob!, 'field-cable', entity);
  await bob!.next('toast', (t) => t.text.key === 'radio.cable.laid');
  await bob!.command('radio.test', 'destroy', a);
  await bob!.until('gone', () => !bob!.entities.has(a));
  await flush();
  expect(await cables()).toEqual([]);

  // The end he fixed is gone when he reaches the other one: the roll comes back.
  await useOn(bob!, 'field-cable', b);
  await bob!.command('radio.test', 'destroy', b);
  await useOn(bob!, 'field-cable', c);
  await bob!.next('toast', (t) => t.text.key === 'radio.cable.lost');
  await bob!.until('the roll is back', () => bob!.count(item('field-cable')) === 1);
}, 200_000);

test('parts wait on a mast nobody visits, lightning goes through an arrester first, and lot G feeds what it says', async () => {
  const at = { x: ridge!.x + 40, y: ridge!.y };
  await bob!.command('give', item('mesh-collinear'), 1);
  await bob!.command('give', item('surge-arrester'), 1);
  await bob!.command('give', item('mast-preamplifier'), 1);
  const mast = await build(bob!, 'wooden-mast', -2, 0);
  await useOn(bob!, 'mesh-collinear', mast);
  await bob!.until('fitted', () => bob!.count(item('mesh-collinear')) === 0);
  await wait(1500);
  await bob!.command('tp', east!.x, east!.y);
  await bob!.until('the zone sleeps', () => !game.cores.some((core) => core.world.zones.has(zoneIdAt(at.x, at.y))), 30_000);
  await bob!.command('tp', at.x, at.y);
  await bob!.until('the mast', () => bob!.entities.has(mast));
  await bob!.command('radio.test', 'destroy', mast);
  await bob!.until('the antenna on the ground', () => [...bob!.entities.values()].some((e) => e.kind === 'item' && e.comps.stack?.item === item('mesh-collinear')));

  const station = await build(bob!, 'repeater', 0, -2);
  for (const key of ['surge-arrester', 'mast-preamplifier']) {
    await useOn(bob!, key, station);
    await bob!.until(key, () => bob!.count(item(key)) === 0);
  }
  await wait(1100);
  const on = (): boolean | undefined => last(bob!, 'radio.nodes')?.nodes.find((n) => n.id === station)?.on;
  for (let i = 0; i < 2 && on() !== false; i++) {
    await bob!.command('radio.test', 'strike', station);
    await wait(1500);
  }
  expect(on()).toBe(false);
  await bob!.next('toast', (t) => t.text.key === 'radio.struck');
  // Nothing falls from it: both burnt.
  await bob!.command('radio.test', 'destroy', station);
  await wait(500);
  expect([...bob!.entities.values()].some((e) => e.kind === 'item' && e.comps.stack?.item === item('mast-preamplifier'))).toBe(false);

  const empty = { installation: 77, chargeWh: 0, capacityWh: 100, load: { drawW: 1, supplyW: 0, solarW: 0, windW: 0 }, at: ctx.clock.now() };
  for (const core of game.cores) core.hooks.answers.set('power', () => empty);
  const fed = await build(bob!, 'repeater', 0, -2);
  await set(bob!, (n) => n.id === fed && n.battery === 0);
}, 120_000);

test('voice, jamming and bearings: who speaks is heard, silenced and found', async () => {
  const cat = await person({ x: west!.x + 300, y: west!.y }, 'vhf-handheld', 'direction-loop');
  const dan = await person({ x: west!.x + 1200, y: west!.y + 700 }, 'vhf-handheld', 'vhf-jammer', 'voltaic-pile', 'mesh-companion');
  const loop = await set(cat, (n) => n.txPower === 0 && n.band === 'vhf' && n.freq === 145_000);
  const talk = await set(dan, (n) => n.txPower === 37);
  await wait(1500);
  expect((await send(dan, { t: 'clear' }, 'un deux trois', talk.id)).at(-1)?.result).toBe('delivered');
  const heard = await cat.next('radio.heard', (h) => h.kind === 'voice');
  const bearings = [];
  for (let i = 0; i < 3; i++) {
    // One step aside, and into the next cell: it is still the same transmission.
    if (i === 2) await cat.command('tp', west!.x + 300, west!.y + 400);
    cat.send('radio.bearing', { node: loop.id, heard: heard.id });
    bearings.push(await cat.next('radio.bearing'));
  }
  // Repeating it teaches nothing, and the cone holds the truth.
  expect(new Set(bearings.map((b) => `${b.dir} ${b.from.x} ${b.from.y}`)).size).toBe(1);
  await cat.command('tp', west!.x + 300, west!.y);
  const truth = (Math.atan2(700, 900) / Math.PI) * 128;
  expect(Math.abs(((bearings[0]!.dir - truth + 384) % 256) - 128)).toBeLessThan(bearings[0]!.spread + 40);
  expect(bearings[0]!.from).toMatchObject({ level: 0 });
  // A loop cut for one band says nothing of another.
  await cat.command('give', item('mesh-companion'), 1);
  await lora(cat);
  await wait(1500);
  dan.send('radio.advert', { node: (await lora(dan)).id, flood: false });
  const other = await cat.next('radio.heard', (h) => h.band === 'lora');
  cat.send('radio.bearing', { node: loop.id, heard: other.id });
  await cat.next('toast', (t) => t.text.key === 'radio.noLoop');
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
