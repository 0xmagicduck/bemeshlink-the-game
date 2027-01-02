import { content } from '@bml/content';
import { type Pos, type Vec, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

let game: Game;
/** West of it process 0 decides, east of it process 1. */
let border: Vec;
const clients: TestClient[] = [];
beforeAll(async () => {
  game = await startGame('homes_border', 2);
  const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const zone = zoneOf(zoneIdAt(liege.x, liege.y));
  border = { x: (zone.x - (zone.x % 2) + 1) * ZONE_TILES, y: Math.floor((zone.y + 0.25) * ZONE_TILES) };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await game.stop();
});

test('a key given on one side of a border opens a door on the other, and is taken back there too', async () => {
  const { x, y } = border;
  const join = async (at: Vec): Promise<TestClient> => {
    const c = await TestClient.guest(game.ports[0]!, at);
    clients.push(c);
    return c;
  };
  const go = async (c: TestClient, to: Vec): Promise<void> => {
    await c.command('tp', to.x + 0.5, to.y + 0.5, 0);
    await c.until('there', () => Math.hypot(c.pos.x - to.x - 0.5, c.pos.y - to.y - 0.5) < 0.6);
  };
  const [host, guest, stranger] = [await join({ x: x - 6, y }), await join({ x: x - 7, y }), await join({ x: x - 8, y })];
  for (const [i, c] of [host, guest, stranger].entries()) await go(c, { x: x - 6 - i, y });
  const [west, east] = game.cores.map((c) => c.world);
  for (const world of [west!, east!]) for (let dy = -6; dy < 7; dy++) for (let dx = -12; dx < 12; dx++) if (dx < 0 === (world === west)) world.setTile({ x: x + dx, y: y + dy, level: 0, ground: content.grounds.need('meadow').id, object: 0 });
  const put = async (key: string, at: Vec, world: typeof west) => {
    for (const { item, qty } of content.structures.need(key).cost) await host.command('give', content.items.need(item).id, qty);
    host.send('build.place', { structure: content.structures.need(key).id, x: at.x, y: at.y, rot: 0 });
    return host.until(key, () => world!.structuresAt(at.x, at.y, 0).find((e) => e.def === content.structures.need(key).id && !e.ghost));
  };
  host.send('claim.acknowledge', {});
  host.send('home.edit', { on: true });
  await host.next('home.edit', (d) => d.on);
  const claim = await put('claim-post', { x: x - 3, y: y + 1 }, west);
  await go(host, { x: x + 2, y });
  // The crate is open in his browser, not here: he is told, and opens it again.
  await host.next('home.edit', (d) => !d.on && d.undo === 0);
  const door = await put('plank-door', { x: x + 1, y }, east);
  await go(host, { x: x - 5, y });
  host.send('home.rights', { claim: claim.id, who: { t: 'player', id: guest.id }, rights: 1 });
  await host.next('home.rights', (d) => d.list.length === 1);

  await go(guest, { x: x + 2, y });
  await go(stranger, { x: x + 2, y: y + 1 });
  // Carried there at once, they are ahead of what the neighbour tells of his side, and lot G looks for new claims there once a second.
  const land = game.cores[1]!.hooks.answers.get('claim') as (at: Pos) => { entity: number } | undefined;
  await guest.until('the claim known from here', () => land(door.pos)?.entity === claim.id);
  expect(east!.entities.get(claim.id)?.ghost).toBe(true);
  stranger.send('build.toggle', { entity: door.id, on: true });
  expect((await stranger.next('toast', (d) => d.level === 'warning')).text.key).toBe('build.notYours');
  guest.send('build.toggle', { entity: door.id, on: true });
  await guest.until('open', () => door.comps.open);
  host.send('home.rights', { claim: claim.id, who: { t: 'player', id: guest.id }, rights: 0 });
  await host.next('home.rights', (d) => !d.list.length);
  // A zone beside it wakes up there meanwhile, and reads the key that is not erased yet.
  const key = await game.cores[1]!.db.query('SELECT 1 FROM home_rights WHERE claim_id = $1', [claim.id]);
  for (const read of game.cores[1]!.hooks.zonePreload) await read(zoneIdAt(x - 3, y + 1));
  expect(key.rowCount).toBe(1);
  // The news takes a moment to reach the other process: until then he still has his key.
  const refused = (): boolean => guest.log.some((m) => m.name === 'toast' && (m.data as { text: { key: string } }).text.key === 'build.notYours');
  for (let on = false; !refused(); on = !on) {
    guest.send('build.toggle', { entity: door.id, on });
    await guest.until('moved or refused', () => door.comps.open === on || refused());
  }
  const was = door.comps.open;
  guest.send('build.toggle', { entity: door.id, on: !was });
  await guest.until('refused again', () => guest.log.filter((m) => m.name === 'toast').length > 1);
  expect(door.comps.open).toBe(was);
});
