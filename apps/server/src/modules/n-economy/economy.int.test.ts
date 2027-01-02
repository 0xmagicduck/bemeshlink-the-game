import { content } from '@bml/content';
import { type ClientMessages, type Goods, type Replicas, type ServerMessageName, type ServerMessages, type Vec, ZONE_TILES, distance, lonLatToTile, rng, zoneIdAt, zoneOf } from '@bml/shared';
import { TOWNS, nearestTown, placeOfTown } from '@bml/shared/rules/n-economy/places';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** Two processes, and a border between them in the middle of the market. */
let game: Game;
let ctx: ServerContext;
let [ada, bob, eve]: TestClient[] = [];
let stall = 0;
/** In the place of lot G: chests that only their owner opens. */
const locked = new Set<number>();
const item = (key: string): number => content.items.need(key).id;
const [CELL, WOOD, STONE, APPLE] = [item('charged-cell'), item('wood'), item('stone'), item('apple')];
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const column = zoneOf(zoneIdAt(liege.x, liege.y));
/** Even column: process 0. */
const MARKET: Vec = { x: (column.x - (column.x % 2)) * ZONE_TILES + 300.5, y: column.y * ZONE_TILES + 300.5 };
const HERE = placeOfTown(nearestTown(MARKET));
const g = (...list: [number, number][]): Goods[] => list.map(([i, qty]) => ({ item: i, qty }));
const last = <K extends ServerMessageName>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
/** The last thing said to him about it, `next` would consume the first. */
const told = async (c: TestClient, key: string): Promise<void> => void (await c.next('toast', (t) => t.text.key === key));
const slotOf = (c: TestClient, kind: string, i: number): { container: number; slot: number } => {
  for (const [container, b] of c.containers) if (b.kind === kind) for (const [slot, s] of b.slots.entries()) if (s?.item === i) return { container, slot };
  throw new Error(`no ${i} in ${kind}`);
};
const inside = (c: TestClient, kind: string): Goods[] => [...c.containers.values()].filter((b) => b.kind === kind).flatMap((b) => b.slots.flatMap((s) => (s ? [{ item: s.item, qty: s.qty }] : [])));
const carried = (c: TestClient, i: number): number => [...c.containers.values()].filter((b) => b.kind === 'bag' || b.kind === 'hotbar').reduce((n, b) => n + b.slots.reduce((m, s) => m + (s?.item === i ? s.qty : 0), 0), 0);
const flush = async (): Promise<void> => void (await Promise.all(game.cores.map((core) => core.persistence.flush())));

async function person(port: number, ...goods: [number, number][]): Promise<TestClient> {
  const c = await TestClient.guest(port, MARKET);
  for (const [i, qty] of goods) await c.command('give', i, qty);
  await c.command('tp', MARKET.x, MARKET.y);
  await c.until('at the market', () => distance(c.pos, MARKET) < 1);
  return c;
}
/** A stall of his own, next to him, on the side asked. */
async function build(c: TestClient, key: string, dx: number, dy: number): Promise<number> {
  const before = new Set(c.entities.keys());
  await c.command('radio.test', 'place', key, dx, dy);
  return c.until(key, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
}
async function look(c: TestClient, entity = stall): Promise<ServerMessages['stall.state']> {
  c.log = c.log.filter((m) => m.name !== 'stall.state');
  c.send('stall.open', { entity });
  return c.next('stall.state');
}
async function sell(c: TestClient, entity: number, give: Goods, price: Goods[], stock: number): Promise<number> {
  const before = (await look(c, entity)).offers.map((o) => o.id);
  const box = await c.until('the stock', () => [...c.containers].find(([, b]) => b.kind === 'stall')?.[0]);
  const from = slotOf(c, 'bag', give.item);
  c.send('inv.move', { from, to: { container: box, slot: c.containers.get(box)!.slots.findIndex((s) => !s) }, qty: stock });
  c.send('stall.offer', { entity, sale: { give, price } });
  return c.until('the offer', () => last(c, 'stall.state')?.offers.find((o) => !before.includes(o.id) && o.left > 0)?.id);
}
/** What lot I publishes once it is there: here, by hand, in every process. */
function publish<T extends 'clan' | 'member' | 'pact'>(topic: T, key: string | number, value: Replicas[T] | undefined): void {
  for (const core of game.cores) {
    const map = core.services.topic(topic);
    if (value === undefined) map.delete(String(key));
    else map.set(String(key), value);
  }
}
/** Every item that exists, in one look at the database: bags, stalls, escrows, mail on its way, things on the ground. */
async function totals(): Promise<Record<number, number>> {
  const { rows } = await game.cores[0]!.db.query<{ item: number; qty: number }>(`
    SELECT (s->>'item')::int AS item, sum((s->>'qty')::int)::int AS qty FROM (
      SELECT jsonb_array_elements(slots) AS s FROM containers
      UNION ALL SELECT data->'core'->'stack' FROM entities WHERE kind = 'item'
      UNION ALL SELECT jsonb_array_elements(payload->'stacks') FROM mail
    ) piles WHERE jsonb_typeof(s) = 'object' GROUP BY 1`);
  return Object.fromEntries(rows.filter((r) => [CELL, WOOD, STONE, APPLE].includes(r.item)).map((r) => [r.item, r.qty]));
}
/** In the place of lot G, if it is not there: what a fallen structure held lies on the ground. */
function ruins(core: Game['cores'][number]): void {
  const g = createContext(core, 'g-survival');
  g.events.on('structure.removed', ({ entity, at }) => {
    for (const box of g.entities.get(entity)?.containers ?? []) for (const [slot, s] of box.slots.entries()) if (s) g.inventory.drop(at, [g.inventory.takeSlot(box, slot, s.qty)!]);
  });
}

beforeAll(async () => {
  game = await startGame('economy', 2, { BML_LINGER_MS: '300', BML_FLUSH_MS: '150' });
  game.cores.forEach(ruins);
  ctx = createContext(game.cores[0]!, 'l-accounts');
  ctx.guard('container.open', (p, e) => (locked.has(e.id) && e.comps.build?.owner !== p.id ? 'error.locked' : undefined));
  ada = await person(game.ports[0]!, [WOOD, 60], [CELL, 50], [APPLE, 30]);
  bob = await person(game.ports[1]!, [CELL, 100], [STONE, 60]);
  eve = await person(game.ports[0]!, [STONE, 20]);
  stall = await build(ada, 'market-stall', 1, 1);
}, 90_000);
afterAll(async () => {
  await Promise.all([ada, bob, eve].map((c) => c?.close()));
  await game?.stop();
});

/** What was said in a test is not an answer in the next. */
beforeEach(() => void [ada, bob, eve].forEach((c) => (c!.log.length = 0)));

test('two hands exchange only what both have seen: the slightest change takes both agreements back', async () => {
  ada!.send('trade.ask', { player: bob!.id });
  expect(await bob!.next('trade.asked')).toMatchObject({ player: ada!.id });
  bob!.send('trade.answer', { player: ada!.id, accept: true });
  await Promise.all([ada!.next('trade.state'), bob!.next('trade.state')]);
  ada!.send('trade.offer', { items: [{ ...slotOf(ada!, 'bag', WOOD), qty: 10 }] });
  bob!.send('trade.offer', { items: [{ ...slotOf(bob!, 'bag', CELL), qty: 8 }] });
  const agreed = await ada!.next('trade.state', (t) => t.mine.length > 0 && t.theirs.length > 0);
  expect(agreed).toMatchObject({ mine: [{ item: WOOD, qty: 10 }], theirs: [{ item: CELL, qty: 8 }], myLock: false });
  ada!.send('trade.lock', { revision: agreed.revision });
  await bob!.next('trade.state', (t) => t.theirLock);
  // He takes cells off the table at the last moment: her agreement falls, and the old revision is worth nothing.
  bob!.send('trade.offer', { items: [{ ...slotOf(bob!, 'bag', CELL), qty: 1 }] });
  const changed = await ada!.next('trade.state', (t) => t.revision > agreed.revision);
  expect(changed).toMatchObject({ myLock: false, theirs: [{ qty: 1 }] });
  ada!.send('trade.lock', { revision: agreed.revision });
  await told(ada!, 'trade.changed');
  // The same when what he shows leaves his bag.
  bob!.send('inv.drop', { ...slotOf(bob!, 'bag', CELL), qty: 100 });
  expect(await ada!.next('trade.state', (t) => t.revision > changed.revision)).toMatchObject({ theirs: [] });
  const cells = await bob!.until('his cells on the ground', () => [...bob!.entities].find(([, e]) => e.kind === 'item' && e.comps.stack?.item === CELL)?.[0]);
  bob!.send('inv.pickup', { entity: cells });
  await bob!.until('his cells', () => carried(bob!, CELL) === 100);

  bob!.send('trade.offer', { items: [{ ...slotOf(bob!, 'bag', CELL), qty: 8 }] });
  const final = await bob!.next('trade.state', (t) => t.mine[0]?.qty === 8 && t.revision > changed.revision);
  await flush();
  const before = await totals();
  for (const c of [ada!, bob!]) c.send('trade.lock', { revision: final.revision });
  await ada!.next('trade.end', (e) => e.done);
  await Promise.all([ada!.until('cells', () => carried(ada!, CELL) === 58), bob!.until('wood', () => carried(bob!, WOOD) >= 10)]);
  await flush();
  expect(await totals()).toEqual(before);
  const { rows } = await game.cores[0]!.db.query("SELECT how, from_id, to_id FROM transfers WHERE how = 'trade' ORDER BY id");
  expect(rows).toEqual([{ how: 'trade', from_id: ada!.id, to_id: bob!.id }, { how: 'trade', from_id: bob!.id, to_id: ada!.id }]);
});

test('forged trades are refused: the bag of another, twice the same slot, more than there is, out of reach, twice in a hurry', async () => {
  eve!.send('trade.ask', { player: eve!.id });
  await told(eve!, 'error.gone');
  ada!.send('trade.ask', { player: bob!.id });
  await bob!.next('trade.asked');
  // Somebody else cannot answer in his place, and nobody trades with who has not accepted.
  eve!.send('trade.answer', { player: ada!.id, accept: true });
  ada!.send('trade.offer', { items: [{ ...slotOf(ada!, 'bag', WOOD), qty: 1 }] });
  bob!.send('trade.ask', { player: ada!.id });
  await ada!.next('trade.state');
  const wood = slotOf(ada!, 'bag', WOOD);
  for (const items of [[{ ...slotOf(bob!, 'bag', CELL), qty: 5 }], [{ ...wood, qty: 1 }, { ...wood, qty: 1 }], [{ ...wood, qty: 60_000 }], [{ ...wood, qty: 0 }]]) {
    ada!.send('trade.offer', { items });
    await told(ada!, 'error.cannotMove');
  }
  eve!.send('trade.ask', { player: ada!.id });
  await told(eve!, 'trade.busy');
  await bob!.command('tp', MARKET.x + 12, MARKET.y);
  expect(await ada!.next('trade.end', (e) => !e.done)).toMatchObject({ text: { key: 'trade.left' } });
  eve!.send('trade.ask', { player: bob!.id });
  await told(eve!, 'error.tooFar');
  await bob!.command('tp', MARKET.x, MARKET.y);
});

test('a newcomer is warned of a fool’s bargain, and cannot be milked', async () => {
  await ada!.command('give', CELL, 200);
  const deal = async (qty: number): Promise<number> => {
    ada!.send('trade.ask', { player: eve!.id });
    await eve!.next('trade.asked');
    eve!.send('trade.answer', { player: ada!.id, accept: true });
    await ada!.next('trade.state', (t) => t.player === eve!.id);
    const from = [...ada!.containers].flatMap(([container, b]) => (b.kind === 'bag' ? b.slots.flatMap((s, slot) => (s?.item === CELL ? [{ container, slot, qty: s.qty }] : [])) : []));
    let left = qty;
    ada!.send('trade.offer', { items: from.flatMap((s) => { const n = Math.min(left, s.qty); left -= n; return n ? [{ ...s, qty: n }] : []; }) });
    return (await ada!.next('trade.state', (t) => t.mine.length > 0)).revision;
  };
  const revision = await deal(40);
  eve!.send('trade.lock', { revision });
  await ada!.next('trade.state', (t) => t.theirLock);
  const had = carried(eve!, CELL);
  ada!.send('trade.lock', { revision });
  await told(ada!, 'trade.lopsided');
  expect(carried(eve!, CELL)).toBe(had);
  ada!.send('trade.lock', { revision });
  await eve!.until('the gift', () => carried(eve!, CELL) === had + 40);
  // 40 given already: 150 in a day is the most.
  const more = await deal(140);
  ada!.send('trade.lock', { revision: more });
  await told(ada!, 'trade.giftLimit');
  ada!.send('trade.cancel', {});
  await eve!.next('trade.end', (e) => !e.done);
  await flush();
  expect(((await game.cores[1]!.hooks.commands.get('transfers.odd')!.handler(undefined as never, [])) as string[]).join()).toContain(`${ada!.id} > ${eve!.id}: 40 cells`);
});

test('a stall sells while its owner is away, keeps its takings for him, and a clan takes its share on its land', async () => {
  const offer = await sell(ada!, stall, { item: WOOD, qty: 5 }, g([CELL, 10]), 40);
  publish('clan', 7, { id: 7, name: 'Les Relais', tag: 'REL', color: 0, leader: eve!.id, cells: [zoneIdAt(MARKET.x, MARKET.y)], tax: 15 });
  publish('member', eve!.id, { clan: 7, role: 1, permissions: 0xffff, rank: 0 });
  await ada!.close();
  await bob!.until('she has left', () => !bob!.entities.has(ada!.id));
  const shown = await look(bob!);
  expect(shown).toMatchObject({ entity: stall, mine: false, offers: [{ id: offer, give: { item: WOOD, qty: 5 }, left: 8 }] });
  await flush();
  const [before, wood, cells] = [await totals(), carried(bob!, WOOD), carried(bob!, CELL)];
  bob!.send('stall.buy', { entity: stall, offer, times: 3, revision: shown.revision });
  await bob!.until('the wood', () => carried(bob!, WOOD) === wood + 15 && carried(bob!, CELL) === cells - 30);
  expect(await bob!.next('stall.state', (s) => s.offers[0]!.left === 5)).toBeDefined();
  await flush();
  expect(await totals()).toEqual(before);

  // The clan: its share, and nothing else of what is there.
  await look(eve!);
  await eve!.until('the tax', () => inside(eve!, 'tax').length > 0);
  expect([inside(eve!, 'tax'), inside(eve!, 'takings')]).toEqual([g([CELL, 4]), g([CELL, 26])]);
  const bag = [...eve!.containers].find(([, b]) => b.kind === 'bag')!;
  const free = { container: bag[0], slot: bag[1].slots.findIndex((s) => !s) };
  eve!.send('inv.move', { from: slotOf(eve!, 'takings', CELL), to: free, qty: 26 });
  await told(eve!, 'stall.notYours');
  eve!.send('inv.move', { from: slotOf(eve!, 'stall', WOOD), to: free, qty: 1 });
  await told(eve!, 'stall.notYours');
  eve!.send('inv.move', { from: slotOf(eve!, 'tax', CELL), to: free, qty: 4 });
  await eve!.until('the tax in her bag', () => inside(eve!, 'tax').length === 0);

  ada = await TestClient.resume(game.ports[1]!, ada!.token);
  expect(await look(ada)).toMatchObject({ mine: true });
  ada.send('stall.log', { entity: stall });
  expect(await ada.next('stall.log')).toMatchObject({ more: false, sales: [{ give: { item: WOOD, qty: 15 }, price: g([CELL, 30]), tax: g([CELL, 4]) }] });
  const own = carried(ada, CELL);
  const room = [...ada.containers].find(([, b]) => b.kind === 'bag')!;
  ada.send('inv.move', { from: slotOf(ada, 'takings', CELL), to: { container: room[0], slot: room[1].slots.findIndex((s) => !s) }, qty: 26 });
  await ada.until('her takings', () => carried(ada!, CELL) === own + 26);
  // By hand, nobody adds to what is counted, and a stall that holds something is not taken down.
  ada.send('inv.move', { from: slotOf(ada, 'bag', CELL), to: { container: [...ada.containers].find(([, b]) => b.kind === 'takings')![0], slot: 0 }, qty: 1 });
  await told(ada, 'stall.noDeposit');
  expect(ctx.allowed('structure.remove', ctx.players.get(ada.id)!, ctx.entities.get(stall)!)).toBe('stall.notEmpty');
  publish('clan', 7, undefined);
  publish('member', eve!.id, undefined);
});

test('forged purchases are refused: a price changed at the last moment, a closed stall, too far, sold out, too dear, one’s own', async () => {
  const shown = await look(bob!);
  const offer = shown.offers[0]!;
  const buy = (change: Partial<ClientMessages['stall.buy']> = {}): void => bob!.send('stall.buy', { entity: stall, offer: offer.id, times: 1, revision: shown.revision, ...change });
  await flush();
  const before = await totals();
  const mine = [carried(bob!, CELL), carried(bob!, WOOD)];
  await look(ada!);
  ada!.send('stall.offer', { entity: stall, offer: offer.id, sale: { give: offer.give, price: g([CELL, 60]) } });
  await ada!.next('stall.state', (s) => s.revision !== shown.revision);
  buy();
  await told(bob!, 'stall.changed');
  const { revision } = await bob!.next('stall.state', (s) => s.revision !== shown.revision);
  buy({ revision, times: 9 });
  await told(bob!, 'stall.soldOut');
  buy({ revision, times: 2 });
  await told(bob!, 'stall.cannotPay');
  buy({ revision, offer: 999_999 });
  await told(bob!, 'stall.changed');
  buy({ revision, times: 0 });
  bob!.send('stall.offer', { entity: stall, sale: { give: { item: WOOD, qty: 1 }, price: g([STONE, 1]) } });
  await told(bob!, 'stall.notYours');
  bob!.send('stall.access', { entity: stall, access: 'clan' });
  await told(bob!, 'stall.notYours');
  bob!.send('stall.log', { entity: stall });
  await told(bob!, 'stall.notYours');
  bob!.send('container.open', { entity: stall });
  await told(bob!, 'stall.notYours');
  for (const sale of [{ give: { item: 65_000, qty: 1 }, price: g([CELL, 1]) }, { give: { item: WOOD, qty: 0 }, price: g([CELL, 1]) }, { give: { item: WOOD, qty: 1 }, price: [] }, { give: { item: WOOD, qty: 1 }, price: g([WOOD, 1]) }]) {
    ada!.send('stall.offer', { entity: stall, sale });
    await told(ada!, 'stall.badOffer');
  }
  ada!.send('stall.buy', { entity: stall, offer: offer.id, times: 1, revision });
  await told(ada!, 'stall.own');
  ada!.send('stall.access', { entity: stall, access: 'clan' });
  const closed = await bob!.next('stall.state', (s) => s.access === 'clan');
  buy({ revision: closed.revision });
  await told(bob!, 'stall.closed');
  ada!.send('stall.access', { entity: stall, access: 'everyone' });
  const again = await bob!.next('stall.state', (s) => s.access === 'everyone' && s.revision > closed.revision);
  await bob!.command('tp', MARKET.x + 15, MARKET.y);
  buy({ revision: again.revision });
  await told(bob!, 'error.tooFar');
  await bob!.command('tp', MARKET.x, MARKET.y);
  expect([carried(bob!, CELL), carried(bob!, WOOD)]).toEqual(mine);
  await flush();
  expect(await totals()).toEqual(before);
});

const contract = (c: TestClient, test_: (v: ServerMessages['contract.state']) => boolean): Promise<ServerMessages['contract.state']> => c.next('contract.state', test_);
test('a delivery is signed, honoured and paid at the stall, and neither party learns from afar what he has not seen', async () => {
  await Promise.all([look(ada!), look(bob!)]);
  await flush();
  const before = await totals();
  ada!.send('contract.offer', { entity: stall, terms: { t: 'delivery', goods: g([STONE, 30]), to: HERE }, pay: g([CELL, 12]), deposit: g([CELL, 5]), hours: 24 });
  const open = await contract(bob!, (v) => v.state === 'open');
  expect(open).toMatchObject({ role: 'reader', at: HERE, pay: g([CELL, 12]), deposit: g([CELL, 5]) });
  expect(JSON.stringify(open)).not.toMatch(/"x"|"y"|"pos"|"entity"|"stall"/);
  expect(ctx.allowed('structure.remove', ctx.players.get(ada!.id)!, ctx.entities.get(stall)!)).toBeDefined();
  // Nobody is paid for what he has not signed, nor signs his own.
  bob!.send('contract.prove', { contract: open.id });
  await told(bob!, 'error.gone');
  ada!.send('contract.sign', { contract: open.id });
  await told(ada!, 'economy.contract.tooLate');
  bob!.send('contract.collect', { contract: open.id });
  await told(bob!, 'economy.contract.nothing');
  const cells = carried(bob!, CELL);
  bob!.send('contract.sign', { contract: open.id });
  await contract(ada!, (v) => v.state === 'signed');
  expect(await contract(bob!, (v) => v.state === 'signed')).toMatchObject({ role: 'signer' });
  // What the service says may come before what leaves the bag, which waits for the tick.
  await bob!.until('the deposit left', () => carried(bob!, CELL) === cells - 5);
  // Too late to take it back.
  ada!.send('contract.cancel', { contract: open.id });
  // She walks away: what happens at the stall is no longer hers to know.
  await ada!.command('tp', MARKET.x + 20, MARKET.y);
  await ada!.until('away', () => distance(ada!.pos, MARKET) > 10);
  const stones = carried(bob!, STONE);
  bob!.send('contract.prove', { contract: open.id });
  await told(bob!, 'economy.contract.done');
  await contract(bob!, (v) => v.state === 'kept');
  await bob!.until('the stones handed over', () => carried(bob!, STONE) === stones - 30);
  ada!.send('contract.list', {});
  const far = (await ada!.next('contract.list')).list.find((v) => v.id === open.id)!;
  expect(far).toMatchObject({ state: 'signed' });
  expect([far.progress, far.due]).toEqual([undefined, undefined]);
  // His pay waits at the stall, for him alone.
  eve!.send('contract.collect', { contract: open.id });
  await told(eve!, 'economy.contract.nothing');
  bob!.send('contract.collect', { contract: open.id });
  await bob!.until('his pay and his deposit', () => carried(bob!, CELL) === cells + 12);
  await ada!.command('tp', MARKET.x, MARKET.y);
  await ada!.until('back', () => distance(ada!.pos, MARKET) < 1);
  // What he brought waits there too, for her.
  ada!.send('contract.list', {});
  expect((await ada!.next('contract.list')).list.find((v) => v.id === open.id)).toMatchObject({ state: 'kept', due: true, progress: { done: g([STONE, 30]) } });
  const hers = carried(ada!, STONE);
  ada!.send('contract.collect', { contract: open.id });
  await ada!.until('the stones', () => carried(ada!, STONE) === hers + 30);
  await flush();
  expect(await totals()).toEqual(before);
});

test('a contract nobody signs gives its pay back; a stall that falls drops what it kept', async () => {
  const other = await build(ada!, 'trading-post', -1, 1);
  await look(ada!, other);
  const cells = carried(ada!, CELL);
  await flush();
  const before = await totals();
  for (const [pay, deposit] of [[20, 0], [7, 3]] as const) ada!.send('contract.offer', { entity: other, terms: { t: 'energy', wh: 20, to: HERE }, pay: g([CELL, pay]), deposit: deposit ? g([CELL, deposit]) : [], hours: 1 });
  const first = await contract(ada!, (v) => v.pay[0]!.qty === 20);
  const second = await contract(ada!, (v) => v.pay[0]!.qty === 7);
  await ada!.until('both pays left', () => carried(ada!, CELL) === cells - 27);
  ada!.send('contract.cancel', { contract: first.id });
  await contract(ada!, (v) => v.id === first.id && v.state === 'cancelled');
  ada!.send('contract.collect', { contract: first.id });
  await ada!.until('her pay', () => carried(ada!, CELL) === cells - 7);
  await look(bob!, other);
  bob!.send('contract.sign', { contract: second.id });
  await contract(bob!, (v) => v.id === second.id && v.state === 'signed');
  await ada!.command('radio.test', 'destroy', other);
  await ada!.until('pay and deposit on the ground', () => [...ada!.entities.values()].filter((e) => e.kind === 'item' && e.comps.stack?.item === CELL).reduce((n, e) => n + e.comps.stack!.qty, 0) === 10);
  await flush();
  expect(await totals()).toEqual(before);
  expect((await game.cores[0]!.db.query('SELECT 1 FROM contracts WHERE stall_id = $1', [other])).rowCount).toBe(0);
  for (const [id, e] of ada!.entities) if (e.kind === 'item') ada!.send('inv.pickup', { entity: id });
  await ada!.until('picked up', () => carried(ada!, CELL) === cells + 3);
});

/** Another town, on the same process: there, a delivery needs a chest. */
const there = (() => {
  const town = TOWNS.find((t) => t.name === 'Verviers')!;
  const zone = zoneOf(zoneIdAt(town.x, town.y));
  return { x: (zone.x - (zone.x % 2)) * ZONE_TILES + 300.5, y: zone.y * ZONE_TILES + 300.5 };
})();
const go = async (c: TestClient, to: Vec): Promise<void> => {
  await c.command('tp', to.x, to.y);
  await c.until('there', () => distance(c.pos, to) < 1);
};
/** Written at the market, signed by him there. */
async function signed(by: TestClient, who: TestClient, terms: ClientMessages['contract.offer']['terms'], pay: Goods[], deposit: Goods[]): Promise<number> {
  await Promise.all([look(by), look(who)]);
  by.log.length = who.log.length = 0;
  by.send('contract.offer', { entity: stall, terms, pay, deposit, hours: 24 });
  const { id } = await contract(who, (v) => v.state === 'open');
  who.send('contract.sign', { contract: id });
  await contract(who, (v) => v.id === id && v.state === 'signed');
  return id;
}
async function read(c: TestClient, id: number): Promise<ServerMessages['contract.state'] | undefined> {
  c.send('contract.list', {});
  return (await c.next('contract.list')).list.find((v) => v.id === id);
}
/** The service looks for a chest before it says whose fault it is. */
async function becomes(c: TestClient, id: number, state: string): Promise<void> {
  for (let n = 0; n < 50 && (await read(c, id))?.state === 'signed'; n++) await wait(100);
  expect((await read(c, id))?.state).toBe(state);
}

test('goods count once: what he could take back is refused, what does not fit stays with him, and a full chest is not his fault', async () => {
  const PLACE = placeOfTown(nearestTown(there));
  await look(ada!);
  // Where she has nothing, nobody could deliver: a deposit there would be hers for nothing.
  ada!.send('contract.offer', { entity: stall, terms: { t: 'delivery', goods: g([STONE, 30]), to: PLACE }, pay: g([CELL, 12]), deposit: g([CELL, 20]), hours: 24 });
  await told(ada!, 'economy.contract.noChest');
  await go(ada!, there);
  const crate = await build(ada!, 'crate', 1, 0);
  const e = ctx.entities.get(crate)!;
  ctx.inventory.resize(e, 'chest', 2);
  ctx.touch(e);
  await go(ada!, MARKET);
  await bob!.command('give', STONE, 60);
  const cells = carried(bob!, CELL);
  const id = await signed(ada!, bob!, { t: 'delivery', goods: g([STONE, 30]), to: PLACE }, g([CELL, 12]), g([CELL, 20]));
  await go(bob!, there);
  const stones = carried(bob!, STONE);
  // Nothing keeps him from opening it: he would put in and take out the same stone thirty times.
  bob!.send('contract.prove', { contract: id, entity: crate });
  await told(bob!, 'economy.contract.openBox');
  expect(carried(bob!, STONE)).toBe(stones);
  locked.add(crate);
  const box = ctx.inventory.of(e, 'chest')!;
  const pile = content.items.need('stone').stack!;
  ctx.inventory.add(box, { item: WOOD, qty: 1 });
  ctx.inventory.add(box, { item: STONE, qty: pile - 10 });
  bob!.send('contract.prove', { contract: id, entity: crate });
  await told(bob!, 'economy.contract.brought');
  await bob!.until('ten stones less', () => carried(bob!, STONE) === stones - 10);
  await wait(300);
  expect(await read(bob!, id)).toMatchObject({ state: 'signed', progress: { done: g([STONE, 10]) } });
  bob!.send('contract.prove', { contract: id, entity: crate });
  await told(bob!, 'economy.contract.full');
  expect(carried(bob!, STONE)).toBe(stones - 10);
  await wait(500);
  await go(bob!, MARKET);
  bob!.send('contract.cancel', { contract: id });
  await becomes(bob!, id, 'expired');
  bob!.send('contract.collect', { contract: id });
  await bob!.until('his deposit', () => carried(bob!, CELL) === cells);
  ada!.send('contract.collect', { contract: id });

  // With room somewhere, giving up costs the deposit; once she has taken her chest away, it does not.
  ctx.inventory.takeSlot(box, 1, 1);
  ctx.inventory.takeSlot(box, 0, 1);
  await flush();
  for (const [gone, state] of [[false, 'broken'], [true, 'expired']] as const) {
    const next = await signed(ada!, bob!, { t: 'delivery', goods: g([STONE, 30]), to: PLACE }, g([CELL, 2]), g([CELL, 3]));
    if (gone) {
      ctx.entities.remove(e);
      await flush();
    }
    bob!.send('contract.cancel', { contract: next });
    await becomes(bob!, next, state);
    for (const c of [ada!, bob!]) c.send('contract.collect', { contract: next });
    await wait(200);
  }
});

test('handed over at the stall, goods wait for their author and cannot be proved twice', async () => {
  await flush();
  const before = await totals();
  const stones = carried(bob!, STONE);
  const id = await signed(ada!, bob!, { t: 'delivery', goods: g([STONE, stones + 40]), to: HERE }, g([CELL, 20]), []);
  bob!.send('contract.prove', { contract: id });
  await told(bob!, 'economy.contract.brought');
  await bob!.until('no stone left', () => carried(bob!, STONE) === 0);
  await wait(300);
  bob!.send('contract.prove', { contract: id });
  await told(bob!, 'economy.contract.empty');
  // She need not wait for the rest; he has no right to them.
  bob!.send('contract.collect', { contract: id });
  await told(bob!, 'economy.contract.nothing');
  const hers = carried(ada!, STONE);
  ada!.send('contract.collect', { contract: id });
  await ada!.until('the stones', () => carried(ada!, STONE) === hers + stones);
  expect(await read(ada!, id)).toMatchObject({ state: 'signed', due: false, progress: { done: g([STONE, stones]) } });
  bob!.send('contract.cancel', { contract: id });
  await contract(ada!, (v) => v.id === id && v.state === 'broken');
  ada!.send('contract.collect', { contract: id });
  await wait(300);
  await flush();
  expect(await totals()).toEqual(before);
});

test('far from the stall, an author does not learn who has signed', async () => {
  await Promise.all([look(ada!), look(bob!)]);
  bob!.log.length = 0;
  ada!.send('contract.offer', { entity: stall, terms: { t: 'energy', wh: 20, to: HERE }, pay: g([CELL, 11]), deposit: [], hours: 24 });
  const { id } = await contract(bob!, (v) => v.state === 'open' && v.pay[0]!.qty === 11);
  await ada!.until('her own copy', () => ada!.log.some((m) => m.name === 'contract.state' && (m.data as { id: number }).id === id));
  await go(ada!, { x: MARKET.x + 20, y: MARKET.y });
  bob!.send('contract.sign', { contract: id });
  await contract(bob!, (v) => v.id === id && v.state === 'signed');
  const far = await read(ada!, id);
  expect([far?.state, far?.signedBy]).toEqual(['open', undefined]);
  await go(ada!, MARKET);
  expect(await read(ada!, id)).toMatchObject({ state: 'signed', signedBy: expect.any(String) });
  bob!.send('contract.cancel', { contract: id });
  await becomes(bob!, id, 'broken');
  ada!.send('contract.collect', { contract: id });
  await wait(300);
});

test('a newcomer is not milked by a contract, a deposit or his own stall, and the moderators see all three', async () => {
  await Promise.all([ada!, bob!, eve!].map((c) => c.command('give', CELL, 700)));
  const offer = (c: TestClient, pay: number, stones = 1): void => c.send('contract.offer', { entity: stall, terms: { t: 'delivery', goods: g([STONE, stones]), to: HERE }, pay: g([CELL, pay]), deposit: [], hours: 24 });
  await look(ada!);
  offer(ada!, 400);
  await told(ada!, 'trade.giftLimit');
  const young = createContext(game.cores[0]!, 'n-economy').data<{ given: number }>(ctx.players.get(ada!.id)!, () => ({ given: 0 }));
  young.given = 0;
  offer(ada!, 60);
  await told(ada!, 'trade.lopsided');
  offer(ada!, 60);
  await told(ada!, 'economy.contract.posted');
  const { id } = await contract(ada!, (v) => v.pay[0]!.qty === 60);
  await eve!.command('give', STONE, 5);
  await look(eve!);
  eve!.send('contract.sign', { contract: id });
  await contract(eve!, (v) => v.id === id && v.state === 'signed');
  eve!.send('contract.prove', { contract: id });
  await contract(eve!, (v) => v.id === id && v.state === 'kept');
  eve!.send('contract.collect', { contract: id });
  await told(eve!, 'economy.contract.nothing').catch(() => undefined);

  // What he would leave as a deposit is at risk as well.
  young.given = 0;
  ada!.send('contract.offer', { entity: stall, terms: { t: 'delivery', goods: g([STONE, 30]), to: HERE }, pay: g([CELL, 10]), deposit: g([CELL, 200]), hours: 24 });
  const dear = await contract(eve!, (v) => v.state === 'open' && v.deposit[0]?.qty === 200);
  eve!.send('contract.sign', { contract: dear.id });
  await told(eve!, 'trade.giftLimit');
  ada!.send('contract.cancel', { contract: dear.id });

  // His stall sells for him while he is away: it knows that he is new.
  young.given = 0;
  const post = (cells: number): void => ada!.send('stall.offer', { entity: stall, sale: { give: { item: CELL, qty: cells }, price: g([STONE, 1]) } });
  const box = [...ada!.containers].find(([, b]) => b.kind === 'stall')!;
  for (const n of [100, 200]) {
    ada!.send('inv.move', { from: slotOf(ada!, 'bag', CELL), to: { container: box[0], slot: box[1].slots.findIndex((s) => !s) }, qty: 100 });
    await ada!.until('cells on the shelf', () => inside(ada!, 'stall').reduce((m, s) => m + (s.item === CELL ? s.qty : 0), 0) === n);
  }
  post(250);
  await told(ada!, 'trade.giftLimit');
  post(90);
  await told(ada!, 'trade.lopsided');
  post(90);
  const line = await ada!.until('on the slate', () => last(ada!, 'stall.state')?.offers.find((o) => o.give.item === CELL && o.left === 2));
  const shown = await look(eve!);
  eve!.send('stall.buy', { entity: stall, offer: line.id, times: 1, revision: shown.revision });
  await told(eve!, 'stall.bought');
  eve!.send('stall.buy', { entity: stall, offer: line.id, times: 1, revision: shown.revision });
  await told(eve!, 'stall.giftLimit');
  ada!.send('stall.offer', { entity: stall, offer: line.id });
  young.given = 0;
  await flush();
  const odd = ((await game.cores[1]!.hooks.commands.get('transfers.odd')!.handler(undefined as never, [])) as string[]).find((l) => l.startsWith(`${ada!.id} > ${eve!.id}`));
  // 60 by contract and 90 over the counter at least, whatever else was given by hand.
  expect(Number(/: (\d+) cells of goods, \d back/.exec(odd ?? '')?.[1])).toBeGreaterThanOrEqual(150);
});

test('ids tell nothing of who is far away, and what is in a till is not burnt by others', async () => {
  await go(bob!, there);
  for (const player of [bob!.id, 987_654]) {
    eve!.send('trade.ask', { player });
    await told(eve!, 'error.gone');
    ada!.send('contract.offer', { entity: stall, terms: { t: 'energy', wh: 20, to: HERE }, pay: g([CELL, 5]), deposit: [], hours: 1, to: { t: 'near', player } });
    await told(ada!, 'economy.contract.nobody');
  }
  await go(bob!, MARKET);
  // A collector of the clan opens the till for the share of the clan. The rest is not hers, not even as current.
  publish('clan', 7, { id: 7, name: 'Les Relais', tag: 'REL', color: 0, leader: eve!.id, cells: [zoneIdAt(MARKET.x, MARKET.y)], tax: 0 });
  publish('member', eve!.id, { clan: 7, role: 1, permissions: 0xffff, rank: 0 });
  const e = ctx.entities.get(stall)!;
  ctx.inventory.add(ctx.inventory.of(e, 'takings')!, { item: CELL, qty: 20 });
  await eve!.command('give', item('mesh-companion'), 1);
  await eve!.until('a set', () => eve!.count(item('mesh-companion')) === 1);
  await eve!.command('radio.test', 'charge', 10);
  await look(eve!);
  await eve!.until('the till', () => inside(eve!, 'takings').some((s) => s.item === CELL));
  const till = (): number => ctx.inventory.of(e, 'takings')!.slots.reduce((n, s) => n + (s?.item === CELL ? s.qty : 0), 0);
  const held = till();
  eve!.send('inv.use', slotOf(eve!, 'takings', CELL));
  await wait(400);
  expect(till()).toBe(held);
  for (const slot of [...eve!.containers].flatMap(([container, b]) => (b.kind === 'bag' ? b.slots.flatMap((s, i) => (s?.item === item('mesh-companion') ? [{ container, slot: i, qty: 1 }] : [])) : []))) eve!.send('inv.drop', slot);
  publish('clan', 7, undefined);
  publish('member', eve!.id, undefined);
});

test('a deleted author takes nobody’s deposit with him, and leaves no stall locked behind', async () => {
  publish('member', eve!.id, { clan: 7, role: 1, permissions: 0, rank: 1 });
  publish('member', ada!.id, { clan: 7, role: 1, permissions: 0, rank: 0 });
  const cells = carried(bob!, CELL);
  const id = await signed(eve!, bob!, { t: 'energy', wh: 200, to: HERE }, g([CELL, 11]), g([CELL, 50]));
  publish('member', eve!.id, undefined);
  publish('member', ada!.id, undefined);
  await game.cores[0]!.services.call('economy', 'forget', { player: eve!.id });
  await contract(bob!, (v) => v.id === id && v.state === 'expired');
  bob!.send('contract.collect', { contract: id });
  await bob!.until('his deposit', () => carried(bob!, CELL) === cells);
  await wait(1500);
  expect(ctx.replica('contract').get(id)).toBeUndefined();
});

test('a charged cell feeds the set he carries, and leaves its case', async () => {
  await eve!.command('give', item('mesh-companion'), 1);
  await eve!.until('the set', () => eve!.count(item('mesh-companion')) === 1);
  await eve!.command('radio.test', 'charge', 10);
  // His receiver of the first day is as flat: one cell feeds one of them.
  const load = (): number => [...eve!.containers.values()].flatMap((b) => b.slots).reduce((n, s) => n + (s?.load ?? 0), 0);
  await eve!.until('nearly flat', () => load() === 20);
  const cells = carried(eve!, CELL);
  eve!.send('inv.use', slotOf(eve!, 'bag', CELL));
  await eve!.until('two watt-hours more', () => load() === 40 && carried(eve!, CELL) === cells - 1 && eve!.count(item('empty-cell')) === 1);
});

test('a merchant tires, and remembers who came', () => {
  const at = ctx.players.get(ada!.id)!.pos;
  const npc = ctx.entities.spawn({ kind: 'structure', def: content.structures.need('crate').id, pos: { ...at, x: at.x + 3 } })!;
  const ask = (side: 'buy' | 'sell'): number => ctx.ask('price', { npc: npc.id, player: ada!.id, item: 'iron-ingot', qty: 1, side })!;
  const [buy, pay] = [ask('buy'), ask('sell')];
  ctx.events.emit('goods.moved', { how: 'merchant', from: { entity: npc.id }, to: { player: ada!.id }, stacks: [{ item: CELL, qty: 75 }] });
  ctx.events.emit('goods.moved', { how: 'merchant', from: { entity: npc.id }, to: { player: ada!.id }, stacks: [{ item: item('iron-ingot'), qty: 15 }] });
  expect(ask('sell')).toBeCloseTo(pay / 2, 2);
  expect(ask('buy')).toBeCloseTo(buy * 1.5, 2);
  expect(ctx.ask('price', { npc: 1, player: ada!.id, item: 'iron-ingot', qty: 1, side: 'buy' })).toBe(1);
  ctx.entities.remove(npc);
});

/**
 * Everything at once, half of it absurd, with sockets that fall, people who cross the border and a process that loses its memory. The
 * database is counted at every instant: each transaction holds both sides of what moves.
 */
test('thirty seconds of a fair in disorder: not one item is created or lost', { timeout: 120_000 }, async () => {
  const seed = Number(process.env.BML_CHAOS_SEED ?? Date.now() % 1_000_000);
  process.stdout.write(`economy ${seed}\n`);
  const r = rng(seed);
  const people = [ada!, bob!, eve!];
  for (const c of people) for (const i of [CELL, WOOD, STONE, APPLE]) await c.command('give', i, 60);
  const posts = [stall, await build(bob!, 'trading-post', 1, -2), await build(eve!, 'market-stall', -2, 1)];
  await flush();
  await wait(1000);
  await flush();
  const expected = await totals();
  const any = <T>(list: readonly T[]): T | undefined => list[r.int(0, list.length - 1)];
  const some = (): Goods[] => g([any([CELL, WOOD, STONE, APPLE])!, r.int(1, 12)]);
  const done: Record<string, number> = {};
  const watch = (c: TestClient): void => {
    for (const m of c.log.splice(0)) {
      const key = m.name === 'trade.end' ? `trade ${(m.data as ServerMessages['trade.end']).done}` : m.name === 'toast' ? (m.data as ServerMessages['toast']).text.key : m.name === 'contract.state' ? `contract ${(m.data as ServerMessages['contract.state']).state}` : '';
      if (key) done[key] = (done[key] ?? 0) + 1;
      if (m.name === 'stall.state') stalls.set(c, m.data as never);
      if (m.name === 'trade.state') deals.set(c, m.data as never);
      if (m.name === 'contract.state') papers.add((m.data as ServerMessages['contract.state']).id);
    }
  };
  const [stalls, deals, papers] = [new Map<TestClient, ServerMessages['stall.state']>(), new Map<TestClient, ServerMessages['trade.state']>(), new Set<number>()];
  const pile = (c: TestClient, kinds: string[]): { container: number; slot: number; qty: number } | undefined => any([...c.containers].flatMap(([container, b]) => (kinds.includes(b.kind) ? b.slots.flatMap((s, slot) => (s ? [{ container, slot, qty: r.int(1, s.qty) }] : [])) : [])));
  const until = Date.now() + 30_000;
  /** Between two processes, nobody has him. */
  const between = (e: Error): void => expect(e.message).toMatch(/no player|player not here|timeout/);
  const play = async (n: number): Promise<void> => {
    while (Date.now() < until) {
      const c = people[n]!;
      watch(c);
      const [entity, other, paper] = [any(posts)!, any(people)!, any([...papers]) ?? 1];
      const shown = stalls.get(c);
      const deal = deals.get(c);
      const gestures: (() => void)[] = [
        () => c.send('trade.ask', { player: other.id }),
        () => c.send('trade.answer', { player: other.id, accept: r.chance(0.9) }),
        () => c.send('trade.offer', { items: [pile(c, ['bag', 'hotbar', 'stall'])].flatMap((i) => i ?? []) }),
        ...Array.from({ length: 4 }, () => () => deal && c.send('trade.lock', { revision: deal.revision })),
        () => c.send('stall.open', { entity }),
        () => c.send('stall.offer', { entity, ...(shown?.offers.length && r.chance(0.7) && { offer: any(shown.offers)!.id }), ...(r.chance(0.9) && { sale: { give: some()[0]!, price: some() } }) }),
        ...Array.from({ length: 4 }, () => () => shown?.offers.length && c.send('stall.buy', { entity: shown.entity, offer: any(shown.offers)!.id, times: r.int(1, 3), revision: shown.revision })),
        ...Array.from({ length: 3 }, () => () => {
          const from = pile(c, ['bag', 'stall', 'takings', 'tax']);
          const to = any([...c.containers.keys()]);
          if (from && to) c.send('inv.move', { from, to: { container: to, slot: r.int(0, 7) }, qty: from.qty });
        }),
        () => { const from = pile(c, ['bag']); if (from && r.chance(0.3)) c.send('inv.drop', from); },
        () => { for (const [id, e] of c.entities) if (e.kind === 'item') c.send('inv.pickup', { entity: id }); },
        () => c.send('contract.offer', { entity, terms: r.chance(0.5) ? { t: 'delivery', goods: some(), to: HERE } : { t: 'energy', wh: r.int(1, 20), to: HERE }, pay: some(), deposit: r.chance(0.5) ? some() : [], hours: 1 }),
        () => c.send('contract.sign', { contract: paper }),
        () => c.send('contract.sign', { contract: paper }),
        () => c.send('contract.prove', { contract: paper }),
        () => c.send('contract.cancel', { contract: paper }),
        () => c.send('contract.collect', { contract: paper }),
      ];
      any(gestures)!();
      if (r.chance(0.02)) {
        // A reload, in the other process.
        if (r.chance(0.5)) await c.close();
        people[n] = await TestClient.resume(any(game.ports)!, c.token);
        await c.close();
      }
      if (r.chance(0.02)) await people[n]!.command('tp', MARKET.x + any([0, ZONE_TILES, 1])!, MARKET.y).catch(between);
      if (r.chance(0.05)) await people[n]!.command('tp', MARKET.x, MARKET.y).catch(between);
      await wait(15);
    }
  };
  const count = async (): Promise<void> => {
    while (Date.now() < until) {
      expect(await totals()).toEqual(expected);
      await wait(200);
    }
  };
  const disturb = async (): Promise<void> => {
    const holder = () => game.cores.find((core) => core.services.held().includes('economy'));
    await wait(7000);
    // What a crash does: everything in memory is gone, and read again. Then the other process, after a save.
    holder()?.reset('crash of the test');
    await wait(10_000);
    await holder()?.restart('change of hands of the test');
  };
  await Promise.all([count(), disturb(), ...people.map((_, n) => play(n))]);
  for (const c of people) watch(c);
  process.stdout.write(`economy ${seed}: ${JSON.stringify(Object.fromEntries(Object.entries(done).toSorted((a, b) => b[1] - a[1])))}\n`);
  [ada, bob, eve] = people;
  expect(done['trade true'] ?? 0).toBeGreaterThan(0);
  expect(done['stall.bought'] ?? 0).toBeGreaterThan(0);
  expect(done['contract kept'] ?? 0).toBeGreaterThan(0);
  await flush();
  expect(await totals()).toEqual(expected);
});
