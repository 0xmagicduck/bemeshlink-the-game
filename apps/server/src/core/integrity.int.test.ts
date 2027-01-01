import { content } from '@bml/content';
import { type Effects, type ItemStack, type Pos, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContext } from './context.ts';
import type { Core } from './core.ts';
import { type Game, TestClient, startGame } from './testing.ts';

/** What must survive borders, restarts and cuts. The players of a game that fails are closed by `afterEach`. */
const [stone, wood] = ['stone', 'wood'].map((key) => content.items.need(key).id) as [number, number];
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const corner = zoneOf(zoneIdAt(liege.x, liege.y));
/** In the gallery that crosses from process 0 to process 1. */
const border: Pos = { x: (corner.x - (corner.x % 2) + 1) * ZONE_TILES, y: (corner.y + 0.5) * ZONE_TILES + 0.5, level: -1 };
const off = (dx: number): Pos => ({ ...border, x: border.x + dx });
const open = { games: [] as Game[], clients: [] as TestClient[] };

const start = async (...args: Parameters<typeof startGame>): Promise<Game> => {
  const game = await startGame(...args);
  open.games.push(game);
  return game;
};
const enter = async (game: Game, process: number, at: Pos): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, at);
  open.clients.push(c);
  await c.command('tp', at.x, at.y, at.level);
  await c.until('level', () => c.pos.level === at.level);
  return c;
};
const hosts = (game: Game, id: number): Core[] => game.cores.filter((core) => core.world.entities.get(id)?.ghost === false);
/** Every stack of an item in the database, wherever it is. */
async function saved(core: Core, item: number): Promise<number> {
  const { rows } = await core.db.query<{ qty: number | null }>(
    `SELECT sum((s->>'qty')::int)::int AS qty FROM (SELECT jsonb_array_elements(slots) AS s FROM containers UNION ALL SELECT data->'core'->'stack' FROM entities WHERE kind = 'item' UNION ALL SELECT jsonb_array_elements(payload->'stacks') FROM mail) piles
     WHERE jsonb_typeof(s) = 'object' AND (s->>'item')::int = $1`,
    [item],
  );
  return rows[0]!.qty ?? 0;
}
afterEach(async () => {
  await Promise.all(open.clients.splice(0).map((c) => c.close()));
  await Promise.all(open.games.splice(0).map((g) => g.stop()));
});

test('two players on both sides of a border hit each other, and both see the wounds', async () => {
  const game = await start('strike');
  // What lot H will do: the owner of the target applies the damage, whoever sends it.
  const struck: [process: number, Effects['damage']][] = [];
  const ctx = game.cores.map((core, n) => {
    const c = createContext(core, 'h-combat');
    c.onEffect('damage', (target, damage) => {
      const { hp } = target.comps;
      if (!hp) return;
      struck.push([n, damage]);
      c.entities.set(target, { hp: { ...hp, now: Math.max(hp.now - damage.amount, 0) } });
    });
    return c;
  });
  const [west, east] = [await enter(game, 0, off(-1.5)), await enter(game, 1, off(1.5))];
  await west.until('see each other', () => west.entities.has(east.id) && east.entities.has(west.id));
  expect([hosts(game, west.id), hosts(game, east.id)]).toEqual([[game.cores[0]], [game.cores[1]]]);
  const hp = (who: TestClient, of: TestClient): number => who.entities.get(of.id)?.comps.hp?.now ?? -1;
  ctx[0]!.effect(east.id, 'damage', { amount: 30, kind: 'blunt', player: west.id });
  ctx[1]!.effect(west.id, 'damage', { amount: 45, kind: 'blunt', player: east.id });
  for (const c of [west, east]) await c.until('wounds', () => hp(c, east) === 70 && hp(c, west) === 55);
  expect(struck.map(([process, d]) => [process, d.player, d.amount]).toSorted()).toEqual([[0, east.id, 45], [1, west.id, 30]]);

  // One who crosses while he is hit loses neither the blow nor his life.
  west.step(0, 0);
  const walk = west.walk(off(3));
  for (let i = 0; i < 20; i++) {
    ctx[1]!.effect(west.id, 'damage', { amount: 1, kind: 'blunt', player: east.id });
    await pause(50);
  }
  await walk;
  await west.until('over there', () => hosts(game, west.id)[0] === game.cores[1]);
  for (const c of [west, east]) await c.until('each blow once', () => hp(c, west) === 35);
});

test('a tile is given back to the generator: here, next door, in the database, and after a reload', async () => {
  const game = await start('restore');
  const [west, east] = game.cores as [Core, Core];
  const c = await enter(game, 0, off(-4));
  const twin = await enter(game, 1, off(4));
  const at = { x: Math.floor(border.x) - 2, y: Math.floor(border.y), level: -1 };
  const sand = content.grounds.need('sand').id;
  const tiles = createContext(west, 'g-survival').tiles;
  await twin.until('neighbour', () => east.world.tile(at.x, at.y, at.level));
  const first = { ...tiles.get(at.x, at.y, at.level)! };
  const rows = async (): Promise<number> => (await west.db.query('SELECT 1 FROM tile_changes')).rowCount!;
  expect(tiles.restore(at.x, at.y, at.level)).toBe(true);
  expect(tiles.restore(at.x, at.y, -5)).toBe(false);
  expect(createContext(east, 'g-survival').tiles.restore(at.x, at.y, at.level)).toBe(false);

  tiles.set({ ...at, ground: sand });
  tiles.set({ ...at, object: content.objects.need('boulder').id });
  await twin.until('changed next door', () => east.world.tile(at.x, at.y, at.level)?.object === content.objects.need('boulder').id);
  await west.persistence.flush();
  expect(await rows()).toBe(1);
  // Read again from PostgreSQL: what was there first must still be known.
  west.reset('test');
  await c.next('welcome', () => true);
  await c.until('back', () => tiles.get(at.x, at.y, at.level)?.ground === sand);
  expect(tiles.restore(at.x, at.y, at.level)).toBe(true);
  expect(tiles.get(at.x, at.y, at.level)).toEqual(first);
  await twin.until('restored next door', () => east.world.tile(at.x, at.y, at.level)?.ground === first.ground);
  await west.persistence.flush();
  expect(await rows()).toBe(0);

  // Restored while the neighbour was not looking: what he kept is out of date.
  tiles.set({ ...at, ground: sand });
  await twin.until('changed again', () => east.world.tile(at.x, at.y, at.level)?.ground === sand);
  tiles.restore(at.x, at.y, at.level);
  west.world.tileEvents.clear();
  await twin.command('tp', off(200).x, border.y, -1);
  await twin.until('nobody looks', () => !east.world.foreignChunks.size);
  await twin.command('tp', off(4).x, border.y, -1);
  await twin.until('looks again', () => east.world.tile(at.x, at.y, at.level));
  expect(east.world.tile(at.x, at.y, at.level)).toEqual(first);
});

test('riders are back in the saddle when their process stops, and when a handoff never arrives', async () => {
  const game = await start('saddle', 2, { BML_LINGER_MS: '20000' });
  const [west, east] = game.cores as [Core, Core];
  // Both are connected to the process that stays.
  const [driver, passenger] = [await enter(game, 1, off(-8)), await enter(game, 1, off(-8))];
  const horse = west.spawn({ kind: 'animal', def: content.animals.need('horse').id, pos: off(-8), containers: [{ kind: 'bag', slots: [{ item: stone, qty: 5 }] }] }, 'r-animals')!;
  const cart = west.spawn({ kind: 'vehicle', def: content.vehicles.need('handcart').id, pos: off(-8), containers: [{ kind: 'vehicle', slots: [{ item: stone, qty: 7 }] }] }, 'g-survival')!;
  await driver.until('see them', () => driver.entities.has(horse.id) && driver.entities.has(cart.id));
  driver.send('ride.mount', { entity: horse.id });
  await driver.until('mounted', () => driver.entities.get(driver.id)?.comps.ride);
  passenger.send('ride.mount', { entity: horse.id });
  driver.send('ride.hitch', { carrier: horse.id, cart: cart.id });
  const group = [driver.id, passenger.id, horse.id, cart.id].toSorted();
  const together = (core: Core): boolean => {
    const e = core.world.entities.get(horse.id);
    return e?.ghost === false && JSON.stringify(core.riding.group(e).map((m) => m.id).toSorted()) === JSON.stringify(group);
  };
  await driver.until('together', () => together(west));

  // The message is lost for good: PostgreSQL alone knows that they have crossed.
  const call = west.bus.call.bind(west.bus);
  const lost = { count: 0 };
  west.bus.call = ((to: string, kind: string, ...rest: [unknown, number?]) => (kind === 'entity.adopt' ? (lost.count++, Promise.reject(new Error('lost'))) : call(to, kind, ...rest))) as typeof west.bus.call;
  for (let i = 0; i < 100 && !lost.count; i++) {
    driver.step(127, 0);
    await pause(50);
  }
  await driver.until('together on the other side', () => together(east), 20_000);
  west.bus.call = call;
  await Promise.all([driver.alive(), passenger.alive()]);

  // The process that simulates them stops: they ride on in the other one.
  await east.persistence.flush();
  const third = await game.start(1);
  await driver.until('known', () => west.bus.peers.length === 3);
  // They are connected to the one that stops: same account, new socket.
  await east.stop();
  const back = await Promise.all([driver, passenger].map((c) => TestClient.resume(game.ports[1]!, c.token)));
  open.clients.push(...back);
  await back[0]!.until('together again', () => together(west) || together(third), 20_000);
  expect(await saved(west, stone)).toBe(12);
});

test('a process that comes gets its occupied zones, one that stops gives them back; the sockets elsewhere stay open', async () => {
  const game = await start('balance', 1, { BML_REBALANCE_MS: '500' });
  const first = game.cores[0]!;
  const players = [await enter(game, 0, off(-3)), await enter(game, 0, off(3))] as const;
  for (const c of players) await c.command('give', stone, 10);
  await players[0].until('one process', () => hosts(game, players[1].id)[0] === first);
  await first.persistence.flush();
  const total = await saved(first, stone);

  const gone = async (c: TestClient, to: () => Core | undefined): Promise<number> => {
    const from = performance.now();
    await c.until('moved', () => to()?.world.players.get(c.id)?.frozen === false);
    await c.alive();
    return performance.now() - from;
  };
  const second = await game.start(1);
  await gone(players[1], () => second);
  // His own side has not moved.
  expect(first.world.players.has(players[0].id)).toBe(true);
  for (const [a, b] of [players, [...players].toReversed()] as const) await a!.until('see each other', () => a!.entities.has(b!.id));
  expect(players[1].count(stone)).toBe(10);

  const stopping = second.stop();
  const wait = await gone(players[1], () => first);
  await stopping;
  expect(wait).toBeLessThan(3000);
  expect(players.map((c) => c.closed)).toEqual([false, false]);
  expect(players.map((c) => c.count(stone))).toEqual([10, 10]);
  await first.persistence.flush();
  expect(await saved(first, stone)).toBe(total);
});

test('health says no as soon as the process stops, and the figures name nobody', async () => {
  const game = await start('health', 1);
  const core = game.cores[0]!;
  const c = await enter(game, 0, off(-3));
  const url = `http://127.0.0.1:${game.ports[0]}`;
  expect((await fetch(`${url}/healthz`)).status).toBe(200);
  const text = await (await fetch(`${url}/metrics?ticks=20`)).text();
  for (const name of ['tick_ms_p50', 'tick_ms_p95', 'tick_ms_p99', 'loop_delay_ms_p95', 'rss_bytes', 'sent_bytes_total', 'flush_pending']) expect(text).toMatch(new RegExp(`^bml_${name} [0-9.e+-]+$`, 'm'));
  expect(text.trim().split('\n').every((line) => /^bml_[a-z0-9_]+ -?[0-9.e+-]+$/.test(line))).toBe(true);
  const { rows } = await core.db.query<{ name: string }>('SELECT name FROM players WHERE id = $1', [c.id]);
  for (const secret of [String(c.id), rows[0]!.name, c.token]) expect(text).not.toContain(secret);
  const stopped = core.stop();
  expect((await fetch(`${url}/healthz`)).status).toBe(503);
  await stopped;
});

test('a commit whose answer is lost is not written twice: the mail it sent may already be read', async () => {
  const game = await start('unsure');
  const [core, east] = game.cores as [Core, Core];
  const [from, to] = [await enter(game, 0, off(-3)), await enter(game, 0, off(5))];
  await from.command('give', stone, 9);
  await Promise.all([core, east].map((c) => c.persistence.flush()));
  const total = await saved(core, stone);
  const connect = core.db.connect.bind(core.db) as (...args: unknown[]) => Promise<{ query: (sql: string, ...args: unknown[]) => Promise<unknown> }>;
  let cut = false;
  core.db.connect = ((...args: unknown[]) => args.length ? connect(...args) : connect().then((tx) => {
    const { query } = tx;
    let mail = false;
    tx.query = async (sql, ...rest) => {
      const answer = await query.call(tx, sql, ...rest);
      mail ||= sql.startsWith('INSERT INTO mail');
      if (sql === 'ROLLBACK' || sql === 'COMMIT') tx.query = query;
      if (sql !== 'COMMIT' || !mail) return answer;
      // Read and erased by its target before the sender tries again.
      for (let i = 0; i < 2; i++) {
        await east.mailbox.poll();
        await east.persistence.flush();
      }
      await east.mailbox.poll();
      cut = true;
      throw new Error('connection cut');
    };
    return tx;
  })) as unknown as typeof core.db.connect;
  await from.command('mail', to.id, stone, 9);
  await to.until('received', () => to.count(stone) === 9);
  core.db.connect = connect as unknown as typeof core.db.connect;
  expect(cut).toBe(true);
  await pause(2000);
  await Promise.all([core, east].map((c) => c.persistence.flush()));
  expect([await saved(core, stone), (await core.db.query('SELECT 1 FROM mail')).rowCount]).toEqual([total, 0]);
});

test('PostgreSQL then Valkey restart under players who exchange items: none is lost, none is copied', { timeout: 120_000 }, async () => {
  const game = await start('outage', 2, { BML_LINGER_MS: '60000' });
  const [west, east] = game.cores as [Core, Core];
  const players = [await enter(game, 0, off(-3)), await enter(game, 1, off(-5)), await enter(game, 0, off(3)), await enter(game, 1, off(5))];
  for (const c of players) for (const item of [stone, wood]) await c.command('give', item, 40);
  await Promise.all([west, east].map((core) => core.persistence.flush()));
  const expected = await Promise.all([stone, wood].map((item) => saved(west, item)));
  const playing = { on: true };
  const play = players.map(async (c, n) => {
    for (let i = 0; playing.on; i++) {
      c.step(i % 80 < 40 ? 127 : -127, 0);
      const bag = [...c.containers].find(([, b]) => b.kind === 'bag');
      const slot = bag?.[1].slots.findIndex((s) => s) ?? -1;
      const near = [...c.entities].find(([, e]) => e.kind === 'item')?.[0];
      if (i % 7 === 0 && bag && slot >= 0) c.send('inv.drop', { container: bag[0], slot, qty: 3 });
      if (i % 7 === 3 && near) c.send('inv.pickup', { entity: near });
      if (i % 20 === 10) c.send('admin.command', { name: 'mail', args: [players[(n + 1) % 4]!.id, stone, 2].map(String) });
      await pause(50);
    }
  });
  const root = join(import.meta.dirname, '../../../..');
  for (const service of ['postgres', 'valkey']) {
    await pause(1500);
    // Not `spawnSync`: the game must run meanwhile.
    const child = spawn(process.execPath, [join(root, 'tools/infra.ts'), 'restart', '-t', '1', service], { cwd: root, stdio: 'ignore' });
    expect(await new Promise((done) => child.once('exit', done))).toBe(0);
    await pause(2500);
    for (const c of players) await c.alive(40_000);
  }
  playing.on = false;
  await Promise.all(play);
  expect(players.map((c) => c.closed)).toEqual([false, false, false, false]);
  const shown = (c: TestClient, item: number): number => [...c.containers.values()].filter((b) => b.kind === 'bag' || b.kind === 'hotbar').reduce((n, b) => n + b.slots.reduce((m, s: ItemStack | undefined) => m + (s?.item === item ? s.qty : 0), 0), 0);
  await pause(1500);
  await Promise.all([west, east].map((core) => core.persistence.flush()));
  expect(await Promise.all([stone, wood].map((item) => saved(west, item)))).toEqual(expected);
  for (const c of players) {
    const core = hosts(game, c.id)[0]!;
    expect(shown(c, stone)).toBe(core.inventory.api.count(core.world.players.get(c.id)!, stone));
  }
});
