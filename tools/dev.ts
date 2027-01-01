import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { databaseUrl, freshDatabase, ports, valkeyUrl } from './ports.ts';

/**
 * `npm run dev`: two server processes that restart on change, and Vite.
 * With `--test`: an empty database, test mode, and the built client. Playwright starts this by itself.
 */
const test = process.argv.includes('--test');
const root = join(import.meta.dirname, '..');
const children: ChildProcess[] = [];
let stopping = false;
const stop = (code: number): void => {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill('SIGTERM');
  setTimeout(() => process.exit(code), test ? 1000 : 3000).unref();
  void Promise.all(children.map((c) => new Promise((r) => (c.exitCode !== null ? r(0) : c.once('exit', r))))).then(() => process.exit(code));
};
const run = (args: string[], env: Record<string, string>): void => {
  const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
  child.once('exit', (code) => stop(code ?? 1));
  children.push(child);
};
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const database = test ? await freshDatabase('e2e') : databaseUrl();
const prefix = test ? `e2e-${process.pid}` : 'bml';
for (const index of [0, 1]) {
  run([...(test ? [] : ['--watch-path=apps/server/src', '--watch-path=packages']), 'apps/server/src/main.ts'], {
    DATABASE_URL: database,
    VALKEY_URL: valkeyUrl,
    BML_PREFIX: prefix,
    BML_PROCESS_INDEX: String(index),
    BML_PORT: String(ports.server(index)),
    ...(test && { BML_TEST_MODE: '1', BML_ZONE_ASSIGNMENT: 'parity' }),
  });
}
run(['node_modules/vite/bin/vite.js', ...(test ? ['preview'] : []), 'apps/client'], { BML_SERVERS: `http://127.0.0.1:${ports.server(0)}`, BML_CLIENT_PORT: String(ports.client) });
