import { expect, test } from '@playwright/test';
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { freshDatabase, ports, valkeyUrl } from '../../tools/ports.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'starts a game of its own');

const root = join(import.meta.dirname, '../..');
const children = new Set<ChildProcess>();
test.afterAll(() => children.forEach((c) => c.kill('SIGKILL')));
function run(args: string[], env: Record<string, string>): ChildProcess {
  const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...env } });
  children.add(child);
  return child;
}
const answers = (url: string): Promise<void> => expect.poll(() => fetch(url).then((r) => r.status, () => 0), { timeout: 20_000 }).toBe(200);

test('a rolling restart under two browsers: everyone plays on, with the same avatar and the same bag', async ({ browser }, info) => {
  const env = { DATABASE_URL: await freshDatabase('e2e_rolling'), VALKEY_URL: valkeyUrl, BML_PREFIX: `e2e-rolling-${process.pid}`, BML_TEST_MODE: '1', BML_ZONE_ASSIGNMENT: 'parity', BML_REBALANCE_MS: '1000' };
  // Beside the game that Playwright has started for the other specs. One browser on each process.
  const [server, client] = [(n: number): string => `http://127.0.0.1:${ports.server(2 + n)}`, (n: number): string => `http://127.0.0.1:${ports.client + 1 + n}`];
  const start = async (n: number): Promise<ChildProcess> => {
    const child = run(['apps/server/src/main.ts'], { ...env, BML_PROCESS_INDEX: String(n), BML_PORT: String(ports.server(2 + n)) });
    await answers(`${server(n)}/healthz`);
    return child;
  };
  const servers = [await start(0), await start(1)];
  for (const n of [0, 1]) {
    // On purpose beside the preview of the other specs: each only reads the built client.
    run(['node_modules/vite/bin/vite.js', 'preview', 'apps/client', '--bypass-lock'], { BML_SERVERS: server(n), BML_CLIENT_PORT: String(ports.client + 1 + n) });
    await answers(client(n));
  }
  const players = await Promise.all([0, 1].map(async (n) => {
    const context = await browser.newContext({ baseURL: client(n), viewport: { width: 480, height: 480 } });
    return new Player(await context.newPage());
  })) as [Player, Player];
  const sockets = [0, 0];
  players.forEach((p, n) => p.page.on('websocket', () => sockets[n]!++));
  await Promise.all(players.map((p) => p.enter()));
  const at = await openNear(BRUSSELS);
  await Promise.all(players.map((p, n) => p.teleport({ x: at.x + n * 2, y: at.y })));
  const ids = [await players[0].id(), await players[1].id()] as const;
  const bags = await Promise.all(players.map((p) => p.inventory()));
  let out = false;
  const together = async (): Promise<void> => {
    out = !out;
    for (const [n, p] of players.entries()) {
      await expect.poll(() => p.sees(ids[1 - n]!), { timeout: 20_000 }).toBe(true);
      // The server answers: a step is confirmed, not only predicted.
      // There and back: always further the same way, he leaves the open ground and stands against a tree.
      await p.walkTo(at.x + n * 2 + (out ? 1.5 : 0) * (n ? 1 : -1));
      await expect.poll(async () => Math.abs(((await players[1 - n]!.where(ids[n]!))?.x ?? Infinity) - (await p.position()).x), { timeout: 10_000 }).toBeLessThan(0.3);
    }
  };
  await together();
  // From here on. Drawing the world for the first time may hold a page for as long as its silence is allowed to last.
  const before = [...sockets];

  for (const n of [0, 1]) {
    const gone = new Promise((done) => servers[n]!.once('exit', done));
    servers[n]!.kill('SIGTERM');
    expect(await gone).toBe(0);
    await players[1 - n]!.page.screenshot({ path: info.outputPath(`process-${n}-away-other.png`) });
    await players[n]!.page.screenshot({ path: info.outputPath(`process-${n}-away.png`) });
    servers[n] = await start(n);
    await expect.poll(() => sockets[n], { timeout: 20_000 }).toBeGreaterThan(before[n]!);
    // Only those connected to the process that stops have to come back.
    if (n === 0) expect(sockets[1]).toBe(before[1]);
    await together();
  }
  await players[0].page.screenshot({ path: info.outputPath('after.png') });
  expect([await players[0].id(), await players[1].id()]).toEqual(ids);
  expect(await Promise.all(players.map((p) => p.inventory()))).toEqual(bags);
  await Promise.all(players.map((p) => p.page.context().close()));
});
