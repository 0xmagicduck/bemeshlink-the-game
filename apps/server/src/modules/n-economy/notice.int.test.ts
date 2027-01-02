import { content } from '@bml/content';
import { type ClientMessages, FLAG, type Goods, type ServerMessageName, type ServerMessages, type Vec, distance, zoneIdAt } from '@bml/shared';
import { TOWNS, nearestTown, placeOfTown } from '@bml/shared/rules/n-economy/places';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { chain } from '../d-radio/air.fixture.ts';

/** A seller in one valley, a buyer in the next, and the repeater of the seller on the ridge between them. */
let game: Game;
let [west, ridge, east]: Vec[] = [];
let [ada, bob]: TestClient[] = [];
let [repeater, stall] = [0, 0];
const item = (key: string): number => content.items.need(key).id;
const [CELL, IRON] = [item('charged-cell'), item('iron-ingot')];
const g = (i: number, qty: number): Goods => ({ item: i, qty });
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
const told = async (c: TestClient, key: string): Promise<void> => void (await c.next('toast', (t) => t.text.key === key));
const publish = (c: TestClient, what: ClientMessages['notice.publish']): void => c.send('notice.publish', what);
const set = (c: TestClient): Promise<number> => c.until('the set', () => nodes.get(c)?.find((n) => n.role === 'companion')?.id);
const nodes = new Map<TestClient, ServerMessages['radio.nodes']['nodes']>();
const carried = (c: TestClient, i: number): number => [...c.containers.values()].filter((b) => b.kind === 'bag' || b.kind === 'hotbar').reduce((n, b) => n + b.slots.reduce((m, s) => m + (s?.item === i ? s.qty : 0), 0), 0);
/** No number that says where anybody is: only the name of a town. */
const placeless = (what: unknown): void => expect(JSON.stringify(what)).not.toMatch(/"(x|y|pos|level|entity|stall|node|author|cell)"/);
async function person(at: Vec, ...goods: [number, number][]): Promise<TestClient> {
  const c = await TestClient.guest(game.ports[0]!, at);
  for (const [i, qty] of [[item('mesh-companion'), 1], ...goods]) await c.command('give', i!, qty!);
  return c;
}
async function go(c: TestClient, to: Vec): Promise<void> {
  await c.command('tp', to.x, to.y);
  await c.until('there', () => distance(c.pos, to) < 1.5);
}
async function build(c: TestClient, key: string, dx: number, dy: number): Promise<number> {
  const before = new Set(c.entities.keys());
  await c.command('radio.test', 'place', key, dx, dy);
  return c.until(key, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
}
const paper = (c: TestClient, test_: (v: ServerMessages['contract.state']) => boolean): Promise<ServerMessages['contract.state']> => c.next('contract.state', test_);
const list = async (c: TestClient): Promise<ServerMessages['contract.list']['list']> => {
  c.send('contract.list', {});
  return (await c.next('contract.list')).list;
};

/** What he has is told when it changes: it is kept from one test to the next. */
const remember = (c: TestClient): void => void c.ws.on('message', () => { const n = last(c, 'radio.nodes'); if (n) nodes.set(c, n.nodes); });
beforeAll(async () => {
  [west, ridge, east] = chain(1, 1);
  game = await startGame('notice', 1, { BML_FLUSH_MS: '150' });
  ada = await person(ridge!, [CELL, 100], [IRON, 10]);
  remember(ada);
  await ada.command('weather', 'clear', 0);
  repeater = await build(ada, 'repeater', 1, 0);
  await go(ada, west!);
  stall = await build(ada, 'market-stall', 1, 1);
  bob = await person(east!, [CELL, 60]);
  remember(bob);
  await Promise.all([set(ada), set(bob)]);
  // Their cells know where they stand every few seconds.
  await new Promise((r) => setTimeout(r, 3000));
}, 90_000);
afterAll(async () => {
  await Promise.all([ada, bob].map((c) => c?.close()));
  await game?.stop();
});
beforeEach(() => void [ada, bob].forEach((c) => (c!.log.length = 0)));

test('a notice crosses the ridge and says a town, never a position', async () => {
  const town = nearestTown(west!);
  // The name is ours: nobody writes what he likes in it.
  ada!.send('notice.publish', { node: await set(ada!), to: { t: 'channel', channel: 1 }, kind: 'sell', goods: g(IRON, 2), price: [g(CELL, 9)], place: { t: 'city', city: town.id, name: 'chez moi, 50.123 4.567' }, hours: 24 });
  const { notice, signal } = await bob!.next('notice.heard');
  const call = nodes.get(ada!)!.find((n) => n.role === 'companion')!.callsign;
  expect(notice).toMatchObject({ from: call, kind: 'sell', goods: g(IRON, 2), price: [g(CELL, 9)], place: placeOfTown(town), mine: false });
  expect(Math.abs(signal.snr % 6)).toBe(0);
  placeless(notice);
  // A second relay repeats it: he has it already.
  await game.cores[0]!.services.call('economy', 'notice.heard', { notice: notice.id, player: bob!.id, ...signal });
  await new Promise((r) => setTimeout(r, 200));
  expect(bob!.log.filter((m) => m.name === 'notice.heard')).toEqual([]);
  expect((await ada!.next('notice.list', (l) => l.list.length > 0)).list).toMatchObject([{ id: notice.id, mine: true }]);
  // What is on the air cannot be called back: he keeps it until it expires.
  ada!.send('notice.withdraw', { notice: notice.id });
  await ada!.next('notice.end');
  for (const [c, n] of [[ada!, 0], [bob!, 1]] as const) {
    c.send('notice.list', {});
    expect((await c.next('notice.list')).list.length).toBe(n);
  }
});

test('a forged notice does not leave: the set of another, a strange channel, no place, nonsense, one after the other', async () => {
  const sell = { to: { t: 'channel', channel: 1 }, kind: 'sell', goods: g(IRON, 2), price: [g(CELL, 9)], place: placeOfTown(TOWNS[0]!), hours: 24 } satisfies Omit<Parameters<typeof publish>[1], 'node'>;
  bob!.send('notice.publish', { ...sell, node: await set(ada!) });
  await told(bob!, 'radio.notHere');
  const node = await set(bob!);
  bob!.send('notice.publish', { ...sell, node, to: { t: 'channel', channel: 4242 } });
  await told(bob!, 'radio.unknownChannel');
  bob!.send('notice.publish', { ...sell, node, to: { t: 'clear' } });
  await told(bob!, 'economy.notice.target');
  for (const bad of [{ place: { t: 'city', city: 9999, name: 'x' } }, { place: { t: 'territory', clan: 3, name: 'x' } }, { goods: g(65_000, 1) }, { price: [] }, { price: [g(IRON, 1)] }, { hours: 0 }, { hours: 200 }] as const) {
    bob!.send('notice.publish', { ...sell, node, ...(bad as object) });
    await told(bob!, 'economy.notice.bad');
  }
  bob!.send('notice.publish', { ...sell, node });
  await told(bob!, 'economy.notice.sent');
  bob!.send('notice.publish', { ...sell, node });
  await told(bob!, 'economy.notice.wait');
});

test('a contract offered by radio to one contact: he reads it far away, and signs it at the stall', async () => {
  bob!.send('radio.advert', { node: await set(bob!), flood: true });
  const callsign = nodes.get(bob!)!.find((n) => n.role === 'companion')!.callsign;
  await ada!.until('she knows him', () => last(ada!, 'radio.contacts')?.list.some((x) => x.callsign === callsign));
  const terms = { t: 'energy', wh: 20, to: placeOfTown(nearestTown(west!)) } as const;
  ada!.send('contract.offer', { entity: stall, terms, pay: [g(CELL, 15)], deposit: [], hours: 48, to: { t: 'radio', callsign: 'Personne 0' } });
  await told(ada!, 'economy.contract.nobody');
  ada!.send('contract.offer', { entity: stall, terms, pay: [g(CELL, 15)], deposit: [], hours: 48, to: { t: 'radio', callsign } });
  const offered = await paper(bob!, (v) => v.state === 'open');
  expect(offered).toMatchObject({ role: 'reader', pay: [g(CELL, 15)] });
  placeless(offered);
  bob!.send('contract.sign', { contract: offered.id });
  await told(bob!, 'economy.contract.atStall');
  await go(bob!, west!);
  bob!.send('stall.open', { entity: stall });
  bob!.send('contract.sign', { contract: offered.id });
  await paper(bob!, (v) => v.state === 'signed');
  const cells = carried(bob!, CELL);
  bob!.send('contract.prove', { contract: offered.id });
  await paper(bob!, (v) => v.state === 'kept');
  // Twenty watt-hours are ten cells, and not one more.
  await bob!.until('ten cells less', () => carried(bob!, CELL) === cells - 10);
  bob!.send('contract.collect', { contract: offered.id });
  await bob!.until('his pay', () => carried(bob!, CELL) === cells + 5);
});

test('an escort: together at the start, together at the end; if who is escorted falls, each takes back his own', async () => {
  const [from, to] = [nearestTown(west!), TOWNS.find((t) => t.name === 'Liège')!];
  const offer = async (): Promise<number> => {
    ada!.send('contract.offer', { entity: stall, terms: { t: 'escort', from: placeOfTown(from), to: placeOfTown(to) }, pay: [g(CELL, 6)], deposit: [], hours: 24 });
    const { id } = await paper(bob!, (v) => v.state === 'open' && v.terms.t === 'escort');
    bob!.send('contract.sign', { contract: id });
    await paper(bob!, (v) => v.id === id && v.state === 'signed');
    return id;
  };
  bob!.send('stall.open', { entity: stall });
  ada!.send('contract.offer', { entity: stall, terms: { t: 'escort', from: placeOfTown(from), to: placeOfTown(to) }, pay: [g(CELL, 6)], deposit: [g(CELL, 1)], hours: 24 });
  await told(ada!, 'economy.contract.bad');
  const id = await offer();
  bob!.send('contract.prove', { contract: id });
  await told(bob!, 'economy.contract.escorting');
  await new Promise((r) => setTimeout(r, 1200));
  await go(bob!, to);
  bob!.send('contract.prove', { contract: id });
  await told(bob!, 'economy.contract.apart');
  await go(ada!, to);
  bob!.send('contract.prove', { contract: id });
  await go(bob!, west!);
  bob!.send('stall.open', { entity: stall });
  await expect.poll(async () => (await list(bob!)).some((v) => v.id === id && v.state === 'kept'), { timeout: 10_000 }).toBe(true);
  await go(ada!, west!);

  const second = await offer();
  bob!.send('contract.prove', { contract: second });
  await told(bob!, 'economy.contract.escorting');
  await new Promise((r) => setTimeout(r, 1200));
  game.cores[0]!.emit('player.died', { player: ada!.id, cause: { key: 'x', params: [] } });
  await paper(bob!, (v) => v.id === second && v.state === 'expired');
  // She gets up, comes back with empty hands, and finds her pay where she had left it.
  const down = (): boolean => !!((ada!.entities.get(ada!.id)?.comps.flags ?? 0) & FLAG.dead);
  await ada!.until('on the ground', down);
  await ada!.until('up again', () => (ada!.send('respawn', { at: 'here' }), !down()));
  await go(ada!, west!);
  await ada!.command('give', CELL, 60);
  await ada!.until('cells again', () => carried(ada!, CELL) >= 60);
  const cells = carried(ada!, CELL);
  ada!.send('contract.collect', { contract: second });
  await ada!.until('her pay back', () => carried(ada!, CELL) === cells + 6);
});

test('a repeater is paid by the hour it answers, and a word not kept costs the deposit', async () => {
  const bobs = await (async () => {
    await go(bob!, ridge!);
    await go(ada!, ridge!);
    return build(bob!, 'market-stall', -2, 1);
  })();
  for (const c of [ada!, bob!]) c.send('stall.open', { entity: bobs });
  bob!.send('contract.offer', { entity: bobs, terms: { t: 'relay', cell: zoneIdAt(ridge!.x, ridge!.y), hours: 2 }, pay: [g(CELL, 10)], deposit: [], hours: 24 });
  bob!.send('contract.offer', { entity: bobs, terms: { t: 'delivery', goods: [g(IRON, 500)], to: placeOfTown(nearestTown(ridge!)) }, pay: [g(CELL, 3)], deposit: [g(CELL, 4)], hours: 24 });
  const relay = await paper(ada!, (v) => v.terms.t === 'relay');
  const impossible = await paper(ada!, (v) => v.terms.t === 'delivery');
  for (const { id } of [relay, impossible]) ada!.send('contract.sign', { contract: id });
  await paper(ada!, (v) => v.id === relay.id && v.state === 'signed');
  await paper(ada!, (v) => v.id === impossible.id && v.state === 'signed');
  ada!.send('contract.prove', { contract: relay.id, entity: bobs });
  await told(ada!, 'economy.contract.noRepeater');
  ada!.send('contract.prove', { contract: relay.id, entity: repeater });
  await told(ada!, 'economy.contract.relaying');
  await new Promise((r) => setTimeout(r, 1000));
  // Ten real minutes are two hours of the game: here, a few seconds.
  await ada!.command('clock', 60);
  await paper(ada!, (v) => v.id === relay.id && v.state === 'kept');
  await ada!.command('clock', 60, 25 * 60);
  await paper(ada!, (v) => v.id === impossible.id && v.state === 'broken');
  await ada!.command('clock', 1);
  ada!.send('contract.collect', { contract: impossible.id });
  await told(ada!, 'economy.contract.nothing');
  const cells = carried(bob!, CELL);
  bob!.send('contract.collect', { contract: impossible.id });
  await bob!.until('the pay and the deposit', () => carried(bob!, CELL) === cells + 7);
});

test('a silent repeater of the author is worth a pay once it answers again; one that worked is not', async () => {
  const ctx = createContext(game.cores[0]!, 'l-accounts');
  const cell = zoneIdAt(ridge!.x, ridge!.y);
  const mine = ctx.entities.get(repeater)!.comps.build!.owner;
  expect(mine).toBe(ada!.id);
  const power = async (on: boolean): Promise<void> => {
    const node = ctx.entities.get(repeater)!.comps.node!.id;
    ada!.send('radio.power', { node, on });
    await expect.poll(() => game.cores[0]!.services.call('radio', 'linked', { from: [repeater], to: [repeater] }), { timeout: 10_000 }).toBe(on);
  };
  const post = await build(ada!, 'market-stall', 2, 2);
  for (const c of [ada!, bob!]) c.send('stall.open', { entity: post });
  const sign = async (): Promise<number> => {
    ada!.send('contract.offer', { entity: post, terms: { t: 'relay', cell, hours: 2 }, pay: [g(CELL, 9)], deposit: [], hours: 24 });
    const { id } = await paper(bob!, (v) => v.state === 'open' && v.terms.t === 'relay');
    bob!.send('contract.sign', { contract: id });
    await bob!.until('what answers is noted', () => ctx.replica('contract').get(id)?.working);
    return id;
  };
  await power(true);
  const idle = await sign();
  bob!.send('contract.prove', { contract: idle, entity: repeater });
  await told(bob!, 'economy.contract.answering');
  bob!.send('contract.cancel', { contract: idle });
  await power(false);
  const broken = await sign();
  await power(true);
  bob!.send('contract.prove', { contract: broken, entity: repeater });
  await told(bob!, 'economy.contract.relaying');
  await paper(bob!, (v) => v.id === broken && v.progress?.started === true);
  await ada!.command('clock', 60);
  await paper(bob!, (v) => v.id === broken && v.state === 'kept');
  await ada!.command('clock', 1);
});

test('whoever deletes his account leaves no name behind', async () => {
  const core = game.cores[0]!;
  await core.persistence.flush();
  await core.db.query(`INSERT INTO stall_sales (id, stall_id, at, buyer_id, buyer, give, price, tax) VALUES ($1, $2, 0, $3, 'Ada', '{}', '[]', '[]')`, [core.ids.next(), stall, ada!.id]);
  await core.services.call('economy', 'forget', { player: ada!.id });
  await core.persistence.flush();
  const { rows } = await core.db.query<{ n: number }>(`SELECT (SELECT count(*) FROM notices WHERE author_id = $1) + (SELECT count(*) FROM notice_receptions WHERE player_id = $1) + (SELECT count(*) FROM contracts WHERE author_id = $1 OR signer_id = $1 OR progress->>'by' = $2 OR progress->>'signedBy' = $2) + (SELECT count(*) FROM stall_sales WHERE buyer_id = $1) AS n`, [ada!.id, core.world.players.get(ada!.id)!.name]);
  expect(Number(rows[0]!.n)).toBe(0);
});
