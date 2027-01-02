import { type Vec, ZONE_TILES, blurPosition, lonLatToTile, zoneIdAt, zoneOrigin } from '@bml/shared';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** As on the real server: no test mode, and everything it writes is read again. */
const HOME = { lon: 4.352_345_6, lat: 50.846_712_3 };
const PASSWORD = 'le-phare-du-bout-du-monde';
let game: Game;
let core: Core;
const lines: string[] = [];
const clients: TestClient[] = [];
/** From another address, as Caddy says it. */
const visitor = async (ip?: string): Promise<TestClient> => {
  const c = new TestClient(game.ports[0]!, ip ? { 'x-forwarded-for': ip } : undefined);
  clients.push(c);
  await c.hello();
  return c;
};
const refusal = async (c: TestClient): Promise<string> => (await c.next('error')).code;

beforeAll(async () => {
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, level).mockImplementation((...args) => void lines.push(args.map(String).join(' ')));
  game = await startGame('live', 1, { BML_TEST_MODE: '' });
  core = game.cores[0]!;
});
afterAll(async () => {
  for (const c of clients) c.ws.terminate();
  await game.stop();
  vi.restoreAllMocks();
});

test('a life in the game leaves no real place, no secret and no word in the logs nor in the database', async () => {
  const exact = lonLatToTile(HOME);
  const chosen: Vec = blurPosition(HOME, Math.random);
  const c = await visitor('203.0.113.77');
  c.send('session.guest', { name: 'Ismael' });
  const first = (await c.next('session.ok')).token!;
  c.send('spawn.choose', { pos: chosen });
  await c.ready();
  // In the cell he chose, and not on the point he sent.
  expect(zoneIdAt(c.pos.x, c.pos.y)).toBe(zoneIdAt(chosen.x, chosen.y));
  const born = { ...c.pos };
  c.send('talk', { text: 'je-suis-rue-du-secret' });
  await c.next('talk');
  c.send('session.convert', { name: 'Ismael', password: PASSWORD });
  const { code } = await c.next('session.recovery');
  const v = await visitor('203.0.113.78');
  v.send('session.login', { name: 'Ismael', password: 'mot-de-passe-rate' });
  expect(await refusal(v)).toBe('error.badLogin');
  v.send('session.login', { name: 'Ismael', password: PASSWORD });
  const second = (await v.next('session.ok')).token!;
  await v.ready();
  v.send('admin.command', { name: 'mod.ban', args: ['1'] });
  await v.next('admin.result');
  await core.persistence.flush();

  const { rows } = await core.db.query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'");
  let base = '';
  for (const { t } of rows) base += `${t}: ${(await core.db.query<{ r: string }>(`SELECT to_jsonb(line)::text AS r FROM "${t}" line`)).rows.map((r) => r.r).join('\n')}\n`;
  const log = lines.join('\n');
  expect(base).toContain('Ismael');
  expect(log).toContain('"level":"info"');
  // To a tenth of a tile, and as the browser gives them.
  const real = [String(HOME.lon), String(HOME.lat), '4.3523', '50.8467', exact.x.toFixed(1), exact.y.toFixed(1)];
  const secret = [PASSWORD, 'mot-de-passe-rate', code, first, second, 'je-suis-rue-du-secret', '203.0.113.7'];
  for (const word of [...real, ...secret]) {
    expect(base.includes(word), `the database holds ${word}`).toBe(false);
    expect(log.includes(word), `a log holds ${word}`).toBe(false);
  }
  // Where he is in the game is saved, but no log says it.
  for (const n of [born.x, born.y, c.pos.x, c.pos.y, chosen.x, chosen.y]) expect(log.includes(String(Math.floor(n))), 'a log holds a position').toBe(false);
});

test('a place of birth is a cell: the point a client sends is drawn again', async () => {
  const cell = zoneOrigin(zoneIdAt(lonLatToTile(HOME).x, lonLatToTile(HOME).y));
  const births: string[] = [];
  for (let i = 0; i < 3; i++) {
    const c = await visitor(`198.51.100.${i}`);
    c.send('session.guest', {});
    await c.next('session.ok');
    c.send('spawn.choose', { pos: { x: cell.x + 5, y: cell.y + 5 } });
    await c.ready();
    births.push(`${Math.round(c.pos.x)},${Math.round(c.pos.y)}`);
    expect(Math.abs(c.pos.x - cell.x - ZONE_TILES / 2)).toBeLessThan(ZONE_TILES);
  }
  expect(new Set(births).size).toBe(3);
});

test('limits stop a machine: passwords of one account, guests of one address, a flood of words', async () => {
  // A thousand addresses, one name.
  const answers: string[] = [];
  for (let i = 0; i < 18; i++) {
    const v = await visitor(`192.0.2.${i}`);
    v.send('session.login', { name: 'Ismael', password: `essai numero ${i}` });
    answers.push(await refusal(v));
    v.ws.terminate();
  }
  expect(answers[0]).toBe('error.badLogin');
  expect(answers.at(-1)).toBe('error.slowDown');

  const c = await visitor('198.51.100.200');
  const made: string[] = [];
  for (let i = 0; i < 42; i++) {
    const g = await visitor('198.51.100.201');
    g.send('session.guest', {});
    const m = await g.until('an answer', () => g.log.find((x) => x.name === 'session.ok' || x.name === 'error'));
    made.push(m.name);
    g.ws.terminate();
  }
  expect(made.filter((n) => n === 'session.ok').length).toBeGreaterThanOrEqual(40);
  expect(made.at(-1)).toBe('error');
  // His neighbour is not concerned.
  c.send('session.guest', {});
  await c.next('session.ok');
  c.send('spawn.choose', { pos: lonLatToTile(HOME) });
  await c.ready();
  for (let i = 0; i < 9; i++) c.send('talk', { text: `mot ${i}` });
  await c.next('toast', (t) => t.text.key === 'error.tooFast');
});
