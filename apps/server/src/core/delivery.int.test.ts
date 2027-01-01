import { type Pos, type ServerMessages, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '@bml/shared';
import { afterEach, expect, test, vi } from 'vitest';
import { createContext } from './context.ts';
import type { Core } from './core.ts';
import { type Game, TestClient, plainWorld, startGame } from './testing.ts';

/** What a global service says to a player while his zone, or he alone, goes from a process to another. */
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const liege = lonLatToTile({ lon: 5.57, lat: 50.63 });
const corner = zoneOf(zoneIdAt(liege.x, liege.y));
/** Between process 0 (west) and process 1 (east), in the gallery. */
const border: Pos = { x: (corner.x - (corner.x % 2) + 1) * ZONE_TILES, y: (corner.y + 0.5) * ZONE_TILES + 0.5, level: -1 };

let game: Game | undefined;
const clients: TestClient[] = [];
/** Effects applied, in order, whatever the process. */
let applied: number[] = [];
/** One of the two runs it: the director, who knows nothing of processes. */
let speak: ((player: number, n: number) => void) | undefined;
const setup = async (core: Core): Promise<void> => {
  await plainWorld(core);
  const ctx = createContext(core, 'j-director');
  ctx.onEffect('xp', (_target, { amount }) => void applied.push(amount));
  ctx.defineService('probe' as never, {
    methods: {}, stop: () => undefined,
    start: async () => void (speak = (player, n) => {
      ctx.toast(player, 'info', 'test.said', { n });
      ctx.effect(player, 'xp', { skill: 'probe', amount: n });
    }),
  } as never);
};
const open = async (c: Promise<TestClient>): Promise<TestClient> => (clients.push(await c), clients.at(-1)!);
const arrive = async (name: string): Promise<{ first: Core; second: () => Promise<Core>; c: TestClient }> => {
  applied = [];
  speak = undefined;
  game = await startGame(name, 1, { BML_REBALANCE_MS: '500' }, setup);
  const first = game.cores[0]!;
  const c = await open(TestClient.guest(game.ports[0]!, border));
  await c.command('tp', border.x + 3, border.y, border.level);
  await c.until('there, and the service too', () => c.pos.level === border.level && speak);
  return { first, second: () => game!.start(1), c };
};
/** The next owner takes its time to draw a zone. */
const slow = (core: Core, ms: number): (() => void) => {
  const ensure = core.zones.ensure.bind(core.zones);
  const spy = vi.spyOn(core.zones, 'ensure').mockImplementation(async (id) => {
    if (!core.world.zones.has(id)) await pause(ms);
    return ensure(id);
  });
  return () => spy.mockRestore();
};
const host = (id: number): Core | undefined => game!.cores.find((core) => core.world.players.get(id)?.frozen === false);
const said = (c: TestClient): number[] =>
  c.log.flatMap((m) => {
    const { text } = m.data as ServerMessages['toast'];
    const n = m.name === 'toast' && text.key === 'test.said' ? text.params[0]?.value : undefined;
    return n?.t === 'number' ? [n.v] : [];
  });
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  await game?.stop();
});

test('a service speaks to a player without a pause while his zone moves, he crosses, he teleports and his process stops: he gets everything, in order, once', async () => {
  const { first, second, c } = await arrive('spoken');
  let n = 0;
  let alone = 0;
  const talking = setInterval(() => {
    speak!(c.id, n++);
    if (!host(c.id)) alone++;
  }, 4);
  const whole = async (what: string, gap = 10): Promise<void> => {
    await c.alive();
    const last = n;
    await c.until(`${what}: everything arrives`, () => said(c).length > last && applied.length > last);
    const order = Array.from({ length: last }, (_, i) => i);
    expect(said(c).slice(0, last), `${what}: messages`).toEqual(order);
    expect(applied.slice(0, last), `${what}: effects`).toEqual(order);
    // Without a moment when nobody simulates him, this proves nothing.
    expect(alone, what).toBeGreaterThanOrEqual(gap);
    alone = 0;
  };
  try {
    // A process comes, and gets the zone it would have had.
    const next = await second();
    const restore = slow(next, 300);
    await c.until('zone given', () => host(c.id) === next);
    restore();
    await whole('zone given');

    // On foot, back and forth: the process he goes to is also the one that speaks, then it is not.
    for (const [x, to] of [[-2, first], [2, next], [-2, first], [3, next]] as const) {
      await c.walk({ x: border.x + x, y: border.y });
      await c.until('over there', () => host(c.id) === to);
    }
    await whole('border crossed', 0);

    // He goes alone to a zone of the other.
    const back = slow(first, 300);
    await c.command('tp', border.x - 2.5 * ZONE_TILES, border.y, -1);
    await c.until('teleported', () => host(c.id) === first);
    back();
    await whole('teleported');

    await c.command('tp', border.x + 3, border.y, -1);
    await c.until('east again', () => host(c.id) === next);
    const again = slow(first, 300);
    alone = 0;
    await next.stop();
    await c.until('taken back', () => host(c.id) === first);
    again();
    await whole('process stopped');
  } finally {
    clearInterval(talking);
  }
}, 60_000);

test('who leaves while he changes process gets nothing of what was said without him, and nobody waits for him', async () => {
  const { first, second, c } = await arrive('unheard');
  const next = await second();
  const restore = slow(next, 1500);
  await c.until('nobody has him', () => !host(c.id));
  await c.until('everybody knows', () => game!.cores.every((core) => !core.players.directory.get(c.id)?.host));
  speak!(c.id, 1);
  await c.until('he is told', () => said(c).includes(1));
  await c.close();
  await pause(50);
  expect(game!.cores.map((core) => core.players.directory.has(c.id))).toEqual([false, false]);
  speak!(c.id, 2);
  const back = await open(TestClient.resume(game!.ports[0]!, c.token));
  restore();
  speak!(c.id, 3);
  await back.until('told again', () => said(back).includes(3) && applied.includes(3));
  expect([said(back), applied]).toEqual([[3], [3]]);
  expect(first.gateway.sessions.size).toBe(1);
});

test('what waits for a player is bounded', async () => {
  const { second, c } = await arrive('bounded');
  const restore = slow(await second(), 1000);
  await c.until('everybody knows', () => game!.cores.every((core) => core.players.directory.has(c.id) && !core.players.directory.get(c.id)?.host));
  for (let n = 0; n < 1000; n++) speak!(c.id, n);
  await c.until('back', () => host(c.id));
  restore();
  await c.alive();
  expect(applied).toEqual(Array.from({ length: 200 }, (_, i) => i));
  // Messages do not wait: his socket has not moved.
  expect(said(c)).toHaveLength(1000);
});

test('a service of another process answers the arrival of a player: he hears it, whoever holds his socket', async () => {
  game = await startGame('greeted', 2, {}, async (core) => {
    await plainWorld(core);
    const ctx = createContext(core, 'j-director');
    ctx.bus.on('greet' as never, (player: number) => ctx.toast(player, 'info', 'test.said', { n: 1 }));
    ctx.events.on('player.connected', ({ player }) => {
      // Not `core.bus.peers`: the first process hears of the second a second late.
      for (const { config } of game!.cores) if (config.id !== core.config.id) ctx.bus.send({ process: config.id }, 'greet' as never, player as never);
    });
  });
  for (const port of game.ports) {
    const c = await open(TestClient.guest(port, border));
    await c.until('greeted', () => said(c).length);
  }
});

test('a player who leaves again as soon as he has arrived gets the effects of each sender in order, once', async () => {
  const got = new Map<string, number[]>();
  const senders: ((player: number, n: number) => void)[] = [];
  game = await startGame('hopping', 3, {}, async (core) => {
    await plainWorld(core);
    const ctx = createContext(core, 'j-director');
    ctx.onEffect('xp', (_target, { skill, amount }) => void (got.get(skill) ?? got.set(skill, []).get(skill)!).push(amount));
    senders.push((player, n) => ctx.effect(player, 'xp', { skill: core.config.id, amount: n }));
  });
  const c = await open(TestClient.guest(game.ports[2]!, border));
  await c.command('tp', border.x + 3, border.y, -1);
  await c.until('there', () => host(c.id) === game!.cores[1]);
  await pause(500);
  let n = 0;
  const talking = setInterval(() => {
    for (const say of senders) say(c.id, n);
    n++;
  }, 25);
  try {
    for (let i = 0; i < 12; i++) {
      const to = i % 2;
      const at = { x: border.x + (to ? 3 : -2.5 * ZONE_TILES), y: border.y, level: -1 };
      const from = host(c.id)!;
      // No wait for him to settle: the next departure comes within the time his effects are put in order.
      void from.players.teleport(from.world.players.get(c.id)!, at);
      await c.until('over there', () => host(c.id) === game!.cores[to]);
    }
    const last = n;
    await c.until('all applied', () => got.size === 3 && [...got.values()].every((list) => list.includes(last)));
    for (const [sender, list] of got) expect(list.slice(0, last), sender).toEqual(Array.from({ length: last }, (_, i) => i));
  } finally {
    clearInterval(talking);
  }
});
