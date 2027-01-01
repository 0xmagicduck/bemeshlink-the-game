import { content } from '@bml/content';
import { type Pos, WORLD_TILES, Writer, ZONE_TILES, chunkIdAt, clientProtocol, lonLatToTile, serverProtocol, wrapX, zoneIdAt, zoneOf } from '@bml/shared';
import { connect } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Core } from './core.ts';
import { type Game, TestClient, startGame } from './testing.ts';
import type { PlayerEnt } from './world.ts';

/** A player who wrote his own client: he sends what the real one never would, and reads every frame. */
class Attacker extends TestClient {
  raw(name: Parameters<typeof clientProtocol.id>[0], ...varints: number[]): void {
    const w = new Writer();
    w.u8(clientProtocol.id(name));
    for (const v of varints) w.varint(v);
    this.ws.send(w.finish());
  }
  /** From now on, the server may ask to close: nobody answers. */
  deaf(): void {
    // oxlint-disable-next-line no-underscore-dangle
    (this.ws as unknown as { _receiver: NodeJS.EventEmitter })._receiver.removeAllListeners('conclude');
  }
}
/** Status line of the answer, or '' when the socket is cut without one. */
const request = (port: number, path: string, headers: string[] = [], method = 'GET'): Promise<string> =>
  new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(`${[`${method} ${path} HTTP/1.1`, 'Host: x', 'Connection: close', ...headers].join('\r\n')}\r\n\r\n`));
    let answer = '';
    socket.on('data', (d) => (answer += d)).on('error', () => undefined).on('close', () => resolve(answer.split('\r\n')[0]!));
  });
const UPGRADE = ['Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ=='];
const settle = (ms = 400): Promise<void> => new Promise((r) => setTimeout(r, ms));
const object = (key: string): number => content.objects.need(key).id;

let game: Game;
let core: Core;
/** Middle of a zone: the house and the ramp of the generator. */
let middle: Pos;
const clients: TestClient[] = [];
const join = async (at: Pos): Promise<Attacker> => {
  const c = (await Attacker.guest(game.ports[0]!, at)) as Attacker;
  clients.push(c);
  return c;
};
const avatar = (c: TestClient): PlayerEnt => core.world.players.get(c.id)!;
/** Open ground around a point, without what the generator put there. */
const clear = (at: Pos, reach = 6): Pos => {
  const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) core.world.setTile({ x: x + dx, y: y + dy, level: 0, ground: content.grounds.need('meadow').id, object: 0 });
  return { x: x + 0.5, y: y + 0.5, level: 0 };
};

beforeAll(async () => {
  game = await startGame('attacker', 1);
  core = game.cores[0]!;
  const at = lonLatToTile({ lon: 3.72, lat: 51.05 });
  const zone = zoneOf(zoneIdAt(at.x, at.y));
  middle = { x: (zone.x + 0.5) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES, level: 0 };
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.ws.terminate()));
  await game.stop();
});

test('no HTTP request stops the process, and a refused upgrade gets an answer', async () => {
  const port = game.ports[0]!;
  for (const path of ['//[/../ws', '/api/x', '//[', '/ws/', '/%', '/wsx?a=//[']) expect(await request(port, path, UPGRADE), path).toBe('HTTP/1.1 404 Not Found');
  for (const path of ['/api/../metrics', '/api/..\\metrics', '/api/%2e%2e/healthz', '/"']) expect(await request(port, path), path).toBe('HTTP/1.1 400 Bad Request');
  for (const path of ['//[', '//api/healthz', '/%']) expect(await request(port, path), path).toBe('HTTP/1.1 404 Not Found');
  expect(await request(port, '*', [], 'OPTIONS')).toBe('HTTP/1.1 400 Bad Request');
  // Not a valid handshake, a connection cut in the middle of the answer.
  expect(await request(port, '/ws', ['Connection: Upgrade', 'Upgrade: nonsense'])).toContain('400');
  await Promise.all(
    Array.from({ length: 50 }, () => new Promise<void>((resolve) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write(`GET /api/x HTTP/1.1\r\nHost: x\r\n${UPGRADE.join('\r\n')}\r\n\r\n`);
        socket.resetAndDestroy();
        resolve();
      });
    })),
  );
  await settle(100);
  expect(await request(port, '/healthz')).toBe('HTTP/1.1 200 OK');
});

test('a lot can refuse an address before it gets a socket, and a refusal that fails is only a refusal', async () => {
  const port = game.ports[0]!;
  const asked: string[] = [];
  core.hooks.guards.set('connect', [(...[ip]: string[]) => (asked.push(ip!), 'error.tooMany')]);
  expect(await request(port, '/ws', [...UPGRADE, 'X-Forwarded-For: 203.0.113.9'])).toBe('HTTP/1.1 429 Too Many Requests');
  expect(asked).toEqual(['203.0.113.9']);
  core.hooks.guards.set('connect', [() => { throw new Error('bug of a module'); }]);
  expect(await request(port, '/ws', UPGRADE)).toBe('');
  core.hooks.guards.delete('connect');
  expect(await request(port, '/healthz')).toBe('HTTP/1.1 200 OK');
});

test('a socket that never says hello is hung up, and one that floods too', async () => {
  const silent = new TestClient(game.ports[0]!);
  const polite = new TestClient(game.ports[0]!);
  await polite.hello();
  await silent.until('open', () => silent.ws.readyState === 1);
  for (let i = 0; i < 2; i++) {
    for (const s of core.gateway.sessions.values()) s.pulse();
    await settle(200);
  }
  expect(silent.closed).toBe(true);
  expect(polite.closed).toBe(false);
  for (let i = 0; i < 20; i++) polite.send('session.resume', { token: 'x' });
  await polite.until('closed', () => polite.closed);
});

test('who is banned stops acting at once, even if his client refuses to close', async () => {
  const at = clear({ ...middle, x: middle.x - 100 });
  const c = await join(at);
  const witness = await join({ ...at, x: at.x + 2 });
  c.deaf();
  const { account } = avatar(c);
  core.bus.broadcast('session.kick', { account, reason: 'banned' });
  expect((await c.next('session.ended')).reason).toBe('banned');
  const before = { ...avatar(c).pos };
  for (let i = 0; i < 10; i++) c.step(127, 0);
  c.send('talk', { text: 'encore la' });
  await settle();
  expect(c.closed).toBe(false);
  expect(avatar(c).pos).toEqual(before);
  expect(witness.log.some((m) => m.name === 'talk')).toBe(false);
});

test('a banned guest keeps his token, and a token does not outlive its logout', async () => {
  const c = await join(clear({ ...middle, x: middle.x - 120 }));
  const { token } = c;
  const { account } = avatar(c);
  await c.close();
  const resume = async (): Promise<string> => {
    const back = new TestClient(game.ports[0]!);
    clients.push(back);
    await back.hello();
    back.send('session.resume', { token });
    return back.until('answer', () => {
      const m = back.log.find((l) => l.name === 'error' || l.name === 'welcome');
      return m && (m.name === 'error' ? (m.data as { code: string }).code : m.name);
    });
  };
  await core.db.query(`UPDATE accounts SET banned_until = now() + interval '1 hour' WHERE id = $1`, [account]);
  expect(await resume()).toBe('error.banned');
  const suspended = clients.at(-1)!;
  suspended.log = [];
  suspended.send('session.guest', {});
  expect((await suspended.next('error')).code).toBe('error.banned');
  await core.db.query('UPDATE accounts SET banned_until = NULL WHERE id = $1', [account]);
  expect(await resume()).toBe('welcome');
  clients.at(-1)!.send('session.logout', { everywhere: false });
  await clients.at(-1)!.next('session.ended');
  expect(await resume()).toBe('error.sessionExpired');
});

test('a tile named by a column beyond the world is refused, and nothing is written', async () => {
  const at = clear({ ...middle, x: middle.x - 140 });
  const c = await join(at);
  const door = { x: Math.floor(at.x) + 1, y: Math.floor(at.y) };
  core.world.setTile({ ...door, level: 0, object: object('door-closed') });
  const changes = core.world.zones.get(zoneIdAt(at.x, at.y))!.changes.size;
  c.raw('door.toggle', door.x + 40 * WORLD_TILES, door.y);
  expect((await c.next('error')).code).toBe('error.protocol');
  expect(core.world.tile(door.x, door.y, 0)?.object).toBe(object('door-closed'));
  expect(core.world.zones.get(zoneIdAt(at.x, at.y))!.changes.size).toBe(changes);
});

test('a change of tile is told inside the view only, and learnt when coming back', async () => {
  const at = clear({ ...middle, x: middle.x - 200 });
  const c = await join(at);
  await c.until('view', () => avatar(c).sentChunks.size === 25);
  const far = { x: wrapX(at.x + 32 * 3), y: at.y };
  const walk = async (x: number): Promise<void> => {
    core.world.place(avatar(c), { ...at, x });
    await settle(700);
  };
  const about = (chunk: number): string[] => c.log.filter((m) => ['tiles', 'chunk', 'chunk.drop'].includes(m.name) && JSON.stringify(m.data).includes(String(chunk))).map((m) => m.name);
  const chunk = chunkIdAt(far.x, far.y, 0);
  // Was in view, and is now just outside of it.
  await walk(at.x + 32);
  await walk(at.x);
  c.log = [];
  core.world.setTile({ x: Math.floor(far.x), y: Math.floor(far.y), level: 0, object: object('boulder') });
  await settle();
  expect(about(chunk)).toEqual([]);
  await walk(at.x + 32);
  expect(about(chunk)).toEqual(['chunk']);
  core.world.setTile({ x: Math.floor(far.x), y: Math.floor(far.y), level: 0, object: 0 });
  await c.next('tiles');
  // In a straight line, what is left behind is dropped.
  await walk(at.x - 32 * 2);
  expect(avatar(c).sentChunks.has(chunk)).toBe(false);
  expect(about(chunk)).toContain('chunk.drop');
});

test('nobody takes a stair, a door or a saddle through a wall, a window or a fence', async () => {
  const at = clear({ ...middle, y: middle.y - 60 });
  const c = await join(at);
  await c.until('spot', () => c.pos.x !== 0);
  core.world.place(avatar(c), at);
  const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
  const put = (dx: number, dy: number, key: string, ground = 'meadow'): boolean => core.world.setTile({ x: x + dx, y: y + dy, level: 0, object: key ? object(key) : 0, ground: content.grounds.need(ground).id });
  const ring = (key: string, ground: string): void => {
    for (let dx = 1; dx <= 3; dx++) for (let dy = -1; dy <= 1; dy++) put(dx, dy, dx === 2 && dy === 0 ? 'stair-down' : key, ground);
  };
  const climb = async (): Promise<string> => {
    c.send('climb', { x: x + 2, y });
    return (await c.next('toast')).text.key;
  };
  // A closed room, a room with a window, a courtyard without a roof.
  for (const [wall, ground] of [['house-wall', 'floorboards'], ['window', 'floorboards'], ['boulder', 'meadow']] as const) {
    ring(wall, ground);
    expect(await climb(), wall).toBe('error.tooFar');
  }
  // Four walls that touch by their corners only, and the player on one of these corners.
  ring('house-wall', 'floorboards');
  for (const [dx, dy] of [[1, -1], [3, -1], [1, 1], [3, 1]] as const) put(dx, dy, '');
  const corner = { x: x + 1.5, y: y - 0.5, level: 0 };
  core.world.place(avatar(c), corner);
  expect(core.world.roomOf({ x: x + 2.5, y: y + 0.5, level: 0 })).toBeGreaterThan(0);
  expect(core.world.canPerceive(avatar(c), { x: x + 2.5, y: y + 0.5, level: 0 })).toBe(false);
  expect(await climb(), 'corner').toBe('error.tooFar');
  // One wall less, and the way is open.
  put(2, -1, '');
  expect(core.world.sight(corner, { x: x + 2.5, y: y + 0.5, level: 0 }, 'blocked')).toBe(true);
  core.world.place(avatar(c), at);
  ring('boulder', 'meadow');
  const horse = core.spawn({ kind: 'animal', def: content.animals.need('horse').id, pos: { x: x + 2.5, y: y + 0.5, level: 0 } }, 'r-animals')!;
  await c.until('see the horse', () => c.entities.has(horse.id));
  c.send('ride.mount', { entity: horse.id });
  expect((await c.next('toast')).text.key).toBe('error.wayBlocked');
  expect(avatar(c).pos).toEqual(at);

  // A door inside a closed house, one wall away from the player.
  ring('house-wall', 'floorboards');
  put(2, 0, 'door-closed', 'floorboards');
  put(1, 0, 'house-wall', 'floorboards');
  core.world.setTile({ x, y, level: 0, ground: content.grounds.need('meadow').id, object: 0 });
  c.send('door.toggle', { x: x + 2, y });
  expect((await c.next('toast')).text.key).toBe('error.tooFar');
  expect(core.world.tile(x + 2, y, 0)?.object).toBe(object('door-closed'));
  put(1, 0, '');
  c.send('door.toggle', { x: x + 2, y });
  await c.until('open', () => core.world.tile(x + 2, y, 0)?.object === object('door-open'));
});

test('nobody appears inside a closed house', async () => {
  const c = await join(middle);
  expect(core.world.roomOf(middle)).toBeGreaterThan(0);
  expect(core.world.roomOf(avatar(c).pos)).toBe(0);
});

test('an entity out of sight answers like one that does not exist', async () => {
  const at = clear({ ...middle, y: middle.y + 60 });
  const c = await join(at);
  const victim = await join(clear({ ...at, x: at.x + 150 }));
  expect(avatar(victim)).toBeDefined();
  const answers = async (entity: number): Promise<string[]> => {
    const out: string[] = [];
    for (const ask of [() => c.send('inv.pickup', { entity }), () => c.send('container.open', { entity }), () => c.send('ride.mount', { entity })]) {
      ask();
      out.push((await c.next('toast')).text.key);
    }
    return out;
  };
  expect(await answers(victim.id)).toEqual(await answers(999_999_999_999));
});

test('the poles and the antimeridian do not break the server', async () => {
  for (const at of [{ x: 0, y: 0 }, { x: WORLD_TILES - 1, y: WORLD_TILES - 1 }]) {
    const c = await join({ ...at, level: 0 });
    for (const [dx, dy] of [[-127, -127], [127, 127]] as const) for (let i = 0; i < 20; i++) c.step(dx, dy);
    c.send('climb', at);
    c.send('door.toggle', at);
    await c.until('acknowledged', () => avatar(c).seq >= 20);
  }
});

test('in production, the client chooses a cell and not a tile, and is not told the seed', async () => {
  const live = await startGame('attacker_live', 1, { BML_TEST_MODE: '' });
  try {
    const at = { x: Math.floor(middle.x), y: Math.floor(middle.y) };
    const c = await TestClient.guest(live.ports[0]!, at);
    const { rows } = await live.cores[0]!.db.query<{ x: number; y: number }>('SELECT x, y FROM players WHERE id = $1', [c.id]);
    expect(rows[0]).not.toEqual(at);
    expect(zoneIdAt(rows[0]!.x, rows[0]!.y)).toBe(zoneIdAt(at.x, at.y));
    expect(Object.keys(serverProtocol.decode(serverProtocol.encode('welcome', { player: 1, name: 'a', pos: { ...at, level: 0 }, now: 1, scale: 1 })).data)).not.toContain('seed');
    await c.close();
  } finally {
    await live.stop();
  }
});
