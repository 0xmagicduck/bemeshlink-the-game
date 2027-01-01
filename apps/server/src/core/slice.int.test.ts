import { content } from '@bml/content';
import { type Vec, WORLD_TILES, ZONE_TILES, indexInZone, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { tileSolid } from '@bml/content';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { proceduralTerrain } from '../modules/a-world/procedural.ts';
import { type Game, TestClient, clearRow, startGame } from './testing.ts';

let game: Game;
/** On the border between an even zone column (process 0) and the next one (process 1). */
let border: Vec;
const item = (key: string): number => content.items.need(key).id;
const clients: TestClient[] = [];
const join = async (process: number, at: Vec): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at);
  clients.push(c);
  return c;
};

beforeAll(async () => {
  game = await startGame('slice');
  const brussels = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
  const column = zoneOf(zoneIdAt(brussels.x, brussels.y)).x;
  const x = (column % 2 ? column + 1 : column) * ZONE_TILES + ZONE_TILES;
  const y = (zoneOf(zoneIdAt(brussels.x, brussels.y)).y + 0.5) * ZONE_TILES;
  const west = await proceduralTerrain(zoneIdAt(x - 1, y), 1, 0);
  const east = await proceduralTerrain(zoneIdAt(x, y), 1, 0);
  const row = clearRow((tx, ty) => {
    const t = tx < x ? west : east;
    const i = indexInZone(tx, ty);
    return tileSolid(t.ground[i]!, t.objects[i]!);
  }, x, y, 10);
  border = { x, y: row + 0.5 };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('two players in two processes see each other, and one crosses the border both ways', async () => {
  const walker = await join(0, { x: border.x - 6.5, y: border.y });
  const watcher = await join(1, { x: border.x - 4.5, y: border.y + 1 });
  const farSide = await join(1, { x: border.x + 5.5, y: border.y });
  expect(game.cores[0]!.world.players.get(walker.id)).toBeDefined();
  expect(game.cores[1]!.world.players.get(farSide.id)).toBeDefined();
  for (const other of [watcher, farSide]) await walker.until('see the others', () => walker.entities.has(other.id));
  for (const other of [watcher, farSide]) await other.until('be seen', () => other.entities.has(walker.id));

  await walker.command('give', item('wood'), 7);
  const before = await walker.until('wood', () => walker.count(item('wood')) >= 7 && JSON.stringify([...walker.containers.values()]));
  const socket = walker.ws;
  const seenAt = (c: TestClient): number => c.entities.get(walker.id)?.comps.pos?.x ?? 0;

  for (const [x, owner] of [[border.x + 3.5, 1], [border.x - 3.5, 0], [border.x + 3.5, 1]] as const) {
    await walker.walk({ x, y: border.y });
    await walker.until('handed over', () => game.cores[owner]!.world.players.has(walker.id));
    expect(game.cores[1 - owner]!.world.players.has(walker.id)).toBe(false);
    for (const c of [watcher, farSide]) await c.until('follow him', () => Math.abs(seenAt(c) - walker.pos.x) < 0.5);
  }
  for (const c of [watcher, farSide]) expect(c.left).not.toContain(walker.id);
  expect(walker.ws).toBe(socket);
  expect(walker.closed).toBe(false);
  expect(JSON.stringify([...walker.containers.values()])).toBe(before);
  // The copy the server would send to a new client is the same.
  const live = game.cores[1]!.world.players.get(walker.id)!;
  expect(live.containers.flatMap((c) => c.slots).reduce((n, s) => n + (s?.item === item('wood') ? s.qty : 0), 0)).toBe(walker.count(item('wood')));
});

test('a structure and an item on the ground cross the border as ghosts; talk reaches the neighbour', async () => {
  const west = await join(0, { x: border.x - 3.5, y: border.y });
  const east = await join(0, { x: border.x + 2.5, y: border.y });
  const bag = [...west.containers].find(([, c]) => c.kind === 'bag')!;
  const slot = bag[1].slots.findIndex((s) => s?.item === item('wood'));
  const had = west.count(item('wood'));
  west.send('inv.drop', { container: bag[0], slot, qty: 2 });
  const [dropped] = await east.until('see the item', () => [...east.entities].find(([, e]) => e.kind === 'item'));
  expect(west.count(item('wood'))).toBe(had - 2);
  east.send('inv.pickup', { entity: dropped });
  expect((await east.next('toast')).text.key).toBe('error.acrossBorder');
  west.send('inv.pickup', { entity: dropped });
  await east.until('item gone', () => !east.entities.has(dropped));
  await west.until('wood back', () => west.count(item('wood')) === had);
  west.send('talk', { text: 'bonjour' });
  expect(await east.next('talk')).toMatchObject({ from: west.id, text: 'bonjour' });
});

test('radio: received far away through the global service, lost out of range', async () => {
  const sender = await join(0, { x: border.x - 200, y: border.y });
  const far = await join(1, { x: border.x + 2 * ZONE_TILES, y: border.y });
  const abroad = await join(0, { x: (border.x + WORLD_TILES / 4) % WORLD_TILES, y: border.y });
  sender.send('radio.send', { node: sender.id, ref: 1, to: { t: 'channel', channel: 1 }, text: 'avant' });
  expect((await sender.next('toast')).text.key).toBe('radio.noTransmitter');
  await sender.command('give', item('vhf-handheld'), 1);
  for (const c of [far, abroad]) await c.command('give', item('vhf-receiver'), 1);
  // Receivers declare themselves every two seconds.
  await new Promise((r) => setTimeout(r, 2500));
  expect(sender.entities.has(far.id)).toBe(false);
  sender.send('radio.send', { node: sender.id, ref: 2, to: { t: 'channel', channel: 1 }, text: 'ici la station' });
  const message = await far.next('radio.message');
  expect(message.text).toEqual([{ t: 'said', v: 'ici la station' }]);
  expect((await sender.next('radio.progress', (p) => p.ref === 2 && p.hop === 1)).result).toBe('delivered');
  expect(abroad.log.some((m) => m.name === 'radio.message')).toBe(false);

  far.send('radio.tune', { node: far.id, band: 'vhf', freq: 145_500 });
  for (const c of clients) if (c !== sender && c !== abroad && !c.closed) c.send('radio.tune', { node: c.id, band: 'vhf', freq: 145_500 });
  await new Promise((r) => setTimeout(r, 2500));
  sender.send('radio.send', { node: sender.id, ref: 3, to: { t: 'channel', channel: 1 }, text: 'personne' });
  expect(await sender.next('radio.progress', (p) => p.ref === 3 && p.hop === 1)).toMatchObject({ result: 'failed', why: 'nobody' });
});

test('a chest on the other side opens after one more step, and an effect on a ghost reaches its owner', async () => {
  const c = await join(0, { x: border.x - 1.5, y: border.y });
  const east = game.cores[1]!;
  const crate = east.spawn({ kind: 'structure', def: content.structures.need('crate').id, pos: { x: Math.floor(border.x) + 1.5, y: border.y - 1, level: 0 }, containers: [{ kind: 'chest', slots: [{ item: item('stone'), qty: 3 }] }] }, 'g-survival')!;
  await c.until('see the crate', () => c.entities.has(crate.id));
  c.send('container.open', { entity: crate.id });
  expect((await c.next('toast')).text.key).toBe('error.acrossBorder');

  const healed = new Promise((resolve) => east.hooks.effects.set('heal', [(target, payload) => resolve([target.id, payload])]));
  expect(game.cores[0]!.world.entities.get(crate.id)?.ghost).toBe(true);
  game.cores[0]!.players.effect(crate.id, 'heal', { amount: 4 });
  expect(await healed).toEqual([crate.id, { amount: 4 }]);

  await c.walk({ x: border.x + 0.5, y: border.y });
  await c.until('handed over', () => east.world.players.has(c.id));
  c.send('container.open', { entity: crate.id });
  const [id] = await c.until('open', () => [...c.containers].find(([, b]) => b.kind === 'chest'));
  const [bag] = [...c.containers].find(([, b]) => b.kind === 'bag')!;
  const had = c.count(item('stone'));
  c.send('inv.move', { from: { container: id, slot: 0 }, to: { container: bag, slot: 20 }, qty: 2 });
  await c.until('moved', () => c.containers.get(bag)!.slots[20]?.qty === 2);
  await c.until('left in the chest', () => c.containers.get(id)!.slots[0]?.qty === 1);
  expect(c.count(item('stone'))).toBe(had);
});

test('reconnection takes the same avatar back, through another process, with its items', async () => {
  const c = await join(0, { x: border.x - 30, y: border.y });
  const { id, token } = c;
  await c.command('give', item('stone'), 4);
  await c.until('stone', () => c.count(item('stone')) === 4);
  await c.close();
  const back = await TestClient.resume(game.ports[1]!, token);
  clients.push(back);
  expect(back.id).toBe(id);
  await back.until('inventory', () => back.count(item('stone')) === 4);
  // Once more, after the avatar has left the world.
  await back.close();
  await new Promise((r) => setTimeout(r, 1500));
  expect(game.cores.some((core) => core.world.players.has(id))).toBe(false);
  const again = await TestClient.resume(game.ports[0]!, token);
  clients.push(again);
  expect(again.id).toBe(id);
  await again.until('inventory', () => again.count(item('stone')) === 4);
  // A second socket on the same account replaces the first.
  const twin = await TestClient.resume(game.ports[1]!, token);
  clients.push(twin);
  expect((await again.next('session.ended')).reason).toBe('replaced');
});

test('a teleport to a zone of the other process keeps the socket', async () => {
  const c = await join(0, { x: border.x - 40, y: border.y });
  const target = { x: border.x + 5 * ZONE_TILES, y: border.y };
  await c.command('tp', target.x, target.y);
  await c.until('arrived', () => Math.abs(c.pos.x - target.x) < 30 && c.entities.has(c.id));
  expect(c.closed).toBe(false);
});

test('malformed frames and early messages close the socket, not the server', async () => {
  const c = new TestClient(game.ports[0]!);
  await new Promise((resolve) => c.ws.once('open', resolve));
  c.ws.send(Uint8Array.of(250, 1, 2));
  expect((await c.next('error')).code).toBe('error.protocol');
  await c.until('closed', () => c.closed);
  const health = await fetch(`http://127.0.0.1:${game.ports[0]}/healthz`);
  expect(health.status).toBe(200);
  const metrics = await fetch(`http://127.0.0.1:${game.ports[0]}/metrics`);
  expect(await metrics.text()).toContain('bml_tick_ms_p95');
  expect((await fetch(`http://127.0.0.1:${game.ports[0]}/metrics`, { headers: { 'x-forwarded-for': '1.2.3.4' } })).status).toBe(403);
});
