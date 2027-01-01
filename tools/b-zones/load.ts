import { content } from '@bml/content';
import { CHUNK_TILES, type Pos, type Vec, ZONE_TILES, chunkOrigin, distance, lonLatToTile, rng, zoneIdAt, zoneOf } from '@bml/shared';
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { TestClient } from '../../apps/server/src/core/testing.ts';
import { freshDatabase, valkeyUrl } from '../ports.ts';

/**
 * Load bots, over the real protocol, against real server processes on an empty database. Needs `npm run infra:up`.
 *
 *   node --env-file-if-exists=.env tools/b-zones/load.ts [--bots 500] [--crowd 100] [--seconds 60] [--processes 2] [--profile]
 *
 * The crowd runs around the house in the middle of one zone, everyone in sight of everyone: the worst case. The others
 * run in groups of ten over the zones around, one group in four across a process border. All talk, drop, pick up and
 * open doors. Everything printed is measured after the last bot has settled. Exits with 1 when the objective is missed.
 * `--profile` leaves a .cpuprofile of each server in the current directory.
 */
const { values: options } = parseArgs({
  options: { bots: { type: 'string', default: '500' }, crowd: { type: 'string', default: '100' }, seconds: { type: 'string', default: '60' }, processes: { type: 'string', default: '2' }, profile: { type: 'boolean', default: false } },
});
const [BOTS, CROWD, SECONDS, PROCESSES] = [options.bots, options.crowd, options.seconds, options.processes].map(Number) as [number, number, number, number];
const OBJECTIVE_MS = 50;
const GROUP = 10;
const STEP_MS = 50;
/** The bots of one slice move together, and the slices one after the other: nobody presses a key at the same instant as everyone. */
const SLICES = 5;
const r = rng(7);
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const pick = <T>(list: readonly T[]): T => list[Math.floor(r.next() * list.length)]!;
const doors = new Set(content.objects.list.filter((o) => o.toggles).map((o) => o.id));

class Bot extends TestClient {
  home: Vec = { x: 0, y: 0 };
  roam = 0;
  bytes = 0;
  /** When each movement left, until it is acknowledged. */
  sentAt = new Map<number, number>();
  #heading = { dx: 0, dy: 0, steps: 0 };
  #doors = new Map<string, Vec>();

  watch(): void {
    this.ws.on('message', (data: Buffer) => {
      this.bytes += data.length;
      const at = this.sentAt.get(this.acked);
      if (at !== undefined) answers.push(performance.now() - at);
      for (const seq of this.sentAt.keys()) if (seq <= this.acked) this.sentAt.delete(seq);
      for (const m of this.log) if (m.name === 'chunk') this.#learn(m.data);
      this.log.length = 0;
    });
  }
  #learn({ chunk, objects }: { chunk: number; objects: Uint16Array }): void {
    const o = chunkOrigin(chunk);
    objects.forEach((id, i) => {
      const at = { x: o.x + (i % CHUNK_TILES), y: o.y + Math.floor(i / CHUNK_TILES) };
      if (doors.has(id)) this.#doors.set(`${at.x},${at.y}`, at);
    });
  }
  act(): void {
    if (this.closed) return;
    const h = this.#heading;
    if (--h.steps < 0) {
      h.steps = 10 + Math.floor(r.next() * 50);
      const away = distance(this.pos, this.home) > this.roam;
      const angle = away ? Math.atan2(this.home.y - this.pos.y, this.home.x - this.pos.x) : r.next() * 2 * Math.PI;
      // One in ten catches his breath.
      const pace = r.next() < 0.1 ? 0 : 127;
      [h.dx, h.dy] = [Math.round(Math.cos(angle) * pace), Math.round(Math.sin(angle) * pace)];
    }
    this.step(h.dx, h.dy);
    this.sentAt.set(this.seq, performance.now());
    // One gesture every three seconds.
    if (r.next() < STEP_MS / 3000) this.#gesture();
  }
  #gesture(): void {
    const near = [...this.#doors.values()].find((d) => distance(this.pos, d) < 2.5);
    if (near) return this.send('door.toggle', near);
    const item = [...this.entities].find(([, e]) => e.kind === 'item' && e.comps.pos && distance(e.comps.pos, this.pos) < 2.5);
    if (item) return this.send('inv.pickup', { entity: item[0] });
    const full = [...this.containers].flatMap(([container, b]) => (b.kind === 'bag' ? b.slots.flatMap((s, slot) => (s ? [{ container, slot, qty: 1 }] : [])) : []));
    if (full.length && r.next() < 0.7) this.send('inv.drop', pick(full));
    else this.send('talk', { text: 'quelqu’un sur la fréquence ?' });
  }
}

type Server = { child: ChildProcess; port: number };
const children: ChildProcess[] = [];
process.on('exit', () => children.forEach((c) => c.kill('SIGKILL')));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(1));
let complaints = 0;

async function start(index: number, database: string, prefix: string): Promise<Server> {
  const child = spawn(process.execPath, [...(options.profile ? ['--cpu-prof', `--cpu-prof-name=load-${index}.cpuprofile`] : []), join(import.meta.dirname, '../../apps/server/src/main.ts')], {
    env: { ...process.env, DATABASE_URL: database, VALKEY_URL: valkeyUrl, BML_PREFIX: prefix, BML_TEST_MODE: '1', BML_ZONE_ASSIGNMENT: 'parity', BML_PROCESS_INDEX: String(index), BML_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  const port = new Promise<number>((resolve, reject) => {
    child.once('exit', () => reject(new Error(`server ${index} stopped`)));
    createInterface({ input: child.stdout! }).on('line', (line) => {
      const entry = JSON.parse(line) as { port?: number };
      if (entry.port) resolve(entry.port);
    });
    createInterface({ input: child.stderr! }).on('line', (line) => {
      if (complaints++ < 10) console.error(`[server ${index}] ${line}`);
    });
  });
  return { child, port: await port };
}
async function metrics({ port }: Server, ticks = 600): Promise<Record<string, number>> {
  const text = await (await fetch(`http://127.0.0.1:${port}/metrics?ticks=${ticks}`)).text();
  return Object.fromEntries(text.trim().split('\n').map((line) => [line.slice(4, line.indexOf(' ')), Number(line.slice(line.indexOf(' ')))]));
}
const quantile = (list: number[], q: number): number => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * q)] ?? 0;
/** Milliseconds from a movement to the snapshot that confirms it, for a sample of the bots. */
const answers: number[] = [];

const database = await freshDatabase('load');
const prefix = `load:${crypto.randomUUID().slice(0, 8)}`;
const servers = await Promise.all(Array.from({ length: PROCESSES }, (_, i) => start(i, database, prefix)));

const brussels = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
const centre = zoneOf(zoneIdAt(brussels.x, brussels.y));
const homes = Array.from({ length: BOTS }, (_, i): { at: Vec; roam: number } => {
  if (i < CROWD) return { at: { x: (centre.x + 0.5) * ZONE_TILES, y: (centre.y + 0.5) * ZONE_TILES }, roam: 24 };
  const group = Math.floor((i - CROWD) / GROUP);
  // Eight columns, on every row but that of the crowd.
  const row = Math.floor(group / 8);
  const zone = { x: centre.x - 4 + (group % 8), y: centre.y + (row % 2 ? -1 : 1) * (1 + Math.floor(row / 2)) };
  return { at: { x: (zone.x + (group % 4 ? 0.3 : 0)) * ZONE_TILES, y: (zone.y + 0.3) * ZONE_TILES }, roam: 16 };
});

const bots: Bot[] = [];
const began = performance.now();
const queue = homes.entries();
await Promise.all(Array.from({ length: 20 }, async () => {
  for (const [i, { at, roam }] of queue) {
    const angle = r.next() * 2 * Math.PI;
    const from: Pos = { x: at.x + Math.cos(angle) * roam * r.next(), y: at.y + Math.sin(angle) * roam * r.next(), level: 0 };
    const bot = await Bot.guest(servers[i % PROCESSES]!.port, from) as Bot;
    Object.assign(bot, { home: at, roam });
    bot.watch();
    bots.push(bot);
  }
}));
console.log(`${BOTS} bots in the game after ${((performance.now() - began) / 1000).toFixed(1)} s: ${CROWD} in one zone, the others by ${GROUP} in ${new Set(homes.map((h) => zoneIdAt(h.at.x, h.at.y))).size - 1} zones`);

let slice = 0;
const late: number[] = [];
let due = performance.now();
const beat = (): void => {
  late.push(Math.max(performance.now() - due, 0));
  for (let i = slice; i < bots.length; i += SLICES) bots[i]!.act();
  slice = (slice + 1) % SLICES;
  due += STEP_MS / SLICES;
  setTimeout(beat, Math.max(due - performance.now(), 0));
};
beat();
await pause(10_000);

const before = await Promise.all(servers.map((s) => metrics(s)));
const from = performance.now();
const cpu = process.cpuUsage();
for (const b of bots) b.bytes = 0;
answers.length = late.length = 0;
const crossed = new Map<Bot, number>();
let crossings = 0;
const counter = setInterval(() => {
  for (const b of bots) {
    const side = zoneOf(zoneIdAt(b.pos.x, b.pos.y)).x % 2;
    if (crossed.has(b) && crossed.get(b) !== side) crossings++;
    crossed.set(b, side);
  }
}, 250);
for (let left = SECONDS; left > 0; left -= 30) {
  await pause(Math.min(left, 30) * 1000);
  const now = await Promise.all(servers.map((s) => metrics(s, 300)));
  console.log(`${Math.round((performance.now() - from) / 1000)} s: tick p95 ${now.map((m) => m.tick_ms_p95!.toFixed(1)).join(' / ')} ms, ${now.map((m) => m.players).join(' + ')} players`);
}
clearInterval(counter);
const seconds = (performance.now() - from) / 1000;
const ms = (v: number): string => v.toFixed(1);
const after = await Promise.all(servers.map(async (s, i) => metrics(s, (await metrics(s)).ticks_total! - before[i]!.ticks_total!)));
const table = Object.fromEntries(after.map((m, i) => [`process ${i}`, {
  players: m.players, zones: m.zones, entities: m.entities, 'tick p50': ms(m.tick_ms_p50!), 'tick p95': ms(m.tick_ms_p95!), 'tick p99': ms(m.tick_ms_p99!), 'tick max': ms(m.tick_ms_max!),
  'blocked p50': ms(m.loop_delay_ms_p50!), 'blocked p95': ms(m.loop_delay_ms_p95!), 'blocked p99': ms(m.loop_delay_ms_p99!), 'blocked max': ms(m.loop_delay_ms_max!), 'cpu %': Math.round(((m.cpu_seconds_total! - before[i]!.cpu_seconds_total!) / seconds) * 100),
  'ticks/s': ms((m.ticks_total! - before[i]!.ticks_total!) / seconds), 'rss MB': Math.round(m.rss_bytes! / 1e6), 'heap MB': Math.round(m.heap_bytes! / 1e6), 'flush ms': ms(m.flush_ms!),
}]));
console.table(table);
const rate = (list: Bot[]): string => (list.length ? `${Math.round(list.reduce((n, b) => n + b.bytes, 0) / list.length / seconds)} B/s` : 'none');
const own = process.cpuUsage(cpu);
const inCrowd = new Set(homes.slice(0, CROWD).map((h) => h.at));
console.log(`received per client: ${rate(bots.filter((b) => inCrowd.has(b.home)))} in the crowd, ${rate(bots.filter((b) => !inCrowd.has(b.home)))} elsewhere`);
console.log(`movement confirmed after: p50 ${ms(quantile(answers, 0.5))} ms, p95 ${ms(quantile(answers, 0.95))} ms, p99 ${ms(quantile(answers, 0.99))} ms`);
console.log(`process borders crossed: ${crossings}; sockets lost: ${bots.filter((b) => b.closed).length}; server warnings: ${complaints}`);
console.log(`the bots themselves: ${Math.round(((own.user + own.system) / 1e6 / seconds) * 100)} % of a core, late by p95 ${ms(quantile(late, 0.95))} ms`);
const ok = after.every((m) => m.tick_ms_p95! < OBJECTIVE_MS) && bots.every((b) => !b.closed);
console.log(ok ? `objective met: tick p95 under ${OBJECTIVE_MS} ms` : `OBJECTIVE MISSED: tick p95 under ${OBJECTIVE_MS} ms, no socket lost`);

for (const s of servers) s.child.kill('SIGTERM');
await Promise.race([Promise.all(servers.map((s) => new Promise((done) => s.child.once('exit', done)))), pause(15_000)]);
process.exit(ok ? 0 : 1);
