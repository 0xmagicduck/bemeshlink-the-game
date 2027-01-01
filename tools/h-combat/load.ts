import { content } from '@bml/content';
import { type Vec, ZONE_TILES, distance, lonLatToTile, rng, zoneIdAt, zoneOf } from '@bml/shared';
import { dirOf } from '@bml/shared/rules/h-combat/index';
import { spawn } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { TestClient } from '../../apps/server/src/core/testing.ts';
import { freshDatabase, valkeyUrl } from '../ports.ts';

/**
 * A hundred players and three hundred creatures in one zone, all awake, all at each other's throats, on a real server
 * process and an empty database. Needs `npm run infra:up`.
 *
 *   node --env-file-if-exists=.env tools/h-combat/load.ts [--players 100] [--mobs 300] [--radius 60] [--seconds 60] [--profile]
 *
 * Every player walks, strikes the nearest creature once a second, and one in five has a bow. The dead (on both sides)
 * are replaced every three seconds. On a busy machine read the processor time per tick and the load: ticks also wait for
 * a free core. Exits with 1 when the tick p95 is not under 50 ms.
 */
const { values } = parseArgs({
  options: { players: { type: 'string', default: '100' }, mobs: { type: 'string', default: '300' }, radius: { type: 'string', default: '60' }, seconds: { type: 'string', default: '60' }, profile: { type: 'boolean', default: false } },
});
const [PLAYERS, MOBS, RADIUS, SECONDS] = [values.players, values.mobs, values.radius, values.seconds].map(Number) as [number, number, number, number];
const OBJECTIVE_MS = 50;
const r = rng(11);
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const child = spawn(process.execPath, [...(values.profile ? ['--cpu-prof', '--cpu-prof-name=combat.cpuprofile'] : []), join(import.meta.dirname, '../../apps/server/src/main.ts')], {
  env: { ...process.env, DATABASE_URL: await freshDatabase('combatload'), VALKEY_URL: valkeyUrl, BML_PREFIX: `combat:${crypto.randomUUID().slice(0, 8)}`, BML_TEST_MODE: '1', BML_ZONE_ASSIGNMENT: '', BML_PROCESS_INDEX: '0', BML_PORT: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
process.on('exit', () => child.kill('SIGKILL'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(1));
const complaints = new Map<string, number>();
createInterface({ input: child.stderr }).on('line', (line) => {
  const what = line.replace(/\d+/g, '#').slice(0, 220);
  complaints.set(what, (complaints.get(what) ?? 0) + 1);
});
const port = await new Promise<number>((resolve, reject) => {
  child.once('exit', () => reject(new Error('the server stopped')));
  createInterface({ input: child.stdout }).on('line', (line) => {
    const entry = JSON.parse(line) as { port?: number };
    if (entry.port) resolve(entry.port);
  });
});
async function metrics(ticks: number): Promise<Record<string, number>> {
  const text = await (await fetch(`http://127.0.0.1:${port}/metrics?ticks=${ticks}`)).text();
  return Object.fromEntries(text.trim().split('\n').map((line) => [line.slice(4, line.indexOf(' ')), Number(line.slice(line.indexOf(' ')))]));
}

const brussels = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
const zone = zoneOf(zoneIdAt(brussels.x, brussels.y));
const centre: Vec = { x: (zone.x + 0.5) * ZONE_TILES, y: (zone.y + 0.5) * ZONE_TILES };
const [bow, arrow] = ['hunting-bow', 'flint-arrow'].map((k) => content.items.need(k).id) as [number, number];

type Bot = TestClient & { heading: [number, number]; archer: boolean };
const bots: Bot[] = [];
const queue = Array.from({ length: PLAYERS }, (_, i) => i).values();
await Promise.all(Array.from({ length: 10 }, async () => {
  for (const i of queue) {
    const angle = r.next() * 2 * Math.PI;
    const d = Math.sqrt(r.next()) * RADIUS;
    const c = Object.assign(await TestClient.guest(port, { x: centre.x + Math.cos(angle) * d, y: centre.y + Math.sin(angle) * d }), { heading: [0, 0] as [number, number], archer: i % 5 === 0 });
    if (c.archer) {
      await c.command('give', arrow, 200);
      await c.command('give', bow, 1);
      const find = (kind: string) => [...c.containers].find(([, b]) => b.kind === kind)!;
      const from = await c.until('bow', () => [...c.containers].flatMap(([container, b]) => b.slots.flatMap((s, slot) => (s?.item === bow ? [{ container, slot }] : [])))[0]);
      const [container, bar] = find('hotbar');
      const slot = from.container === container ? from.slot : bar.slots.findIndex((s) => !s);
      if (from.container !== container) c.send('inv.move', { from, to: { container, slot }, qty: 1 });
      c.send('hold', { slot });
    }
    await c.command('combat.test', 'free');
    bots.push(c);
  }
}));
console.log(`${bots.length} players within ${RADIUS} tiles`);

const refill = async (): Promise<void> => {
  for (const b of bots) for (const what of ['revive', 'free']) b.send('admin.command', { name: 'combat.test', args: [what] });
  const missing = MOBS - (await metrics(10)).mobs!;
  // By handfuls, each around somebody else.
  for (let left = missing; left > 0; left -= 10) bots[r.int(0, bots.length - 1)]!.send('admin.command', { name: 'combat.test', args: ['crowd', String(Math.min(left, 10)), '15'] });
};
let blows = 0;
let seen = 0;
const beat = (slice: number): void => {
  for (let i = slice; i < bots.length; i += 10) {
    const b = bots[i]!;
    if (r.chance(0.05)) {
      const back = distance(b.pos, centre) > RADIUS;
      const a = back ? Math.atan2(centre.y - b.pos.y, centre.x - b.pos.x) : r.next() * 2 * Math.PI;
      b.heading = [Math.round(Math.cos(a) * 127), Math.round(Math.sin(a) * 127)];
    }
    b.step(...b.heading);
    for (const m of b.log) if (m.name === 'effect') seen++;
    b.log.length = 0;
    if (!r.chance(0.05)) continue;
    const near = [...b.entities.values()].filter((e) => e.kind === 'mob' && e.comps.pos).toSorted((x, y) => distance(x.comps.pos!, b.pos) - distance(y.comps.pos!, b.pos))[0];
    if (!near) continue;
    b.send(b.archer ? 'attack.ranged' : 'attack.melee', { dir: dirOf(b.pos, near.comps.pos!) });
    blows++;
  }
};
let slice = 0;
setInterval(() => beat(slice++ % 10), 5);
await refill();
setInterval(() => void refill(), 3000);
await pause(10_000);

const before = await metrics(10);
const counts: number[] = [];
blows = seen = 0;
for (let s = 0; s < SECONDS; s += 5) {
  await pause(5000);
  counts.push((await metrics(10)).mobs!);
}
const ticks = (await metrics(10)).ticks_total! - before.ticks_total!;
const m = await metrics(ticks);
const ms = (v: number | undefined): string => (v ?? NaN).toFixed(1);
console.table({
  players: m.players, 'creatures (mean)': Math.round(counts.reduce((a, b) => a + b, 0) / counts.length), 'creatures (least)': Math.min(...counts), entities: m.entities,
  'tick p50 (ms)': ms(m.tick_ms_p50), 'tick p95 (ms)': ms(m.tick_ms_p95), 'tick p99 (ms)': ms(m.tick_ms_p99), 'tick max (ms)': ms(m.tick_ms_max),
  'processor per tick, all included (ms)': ms(((m.cpu_seconds_total! - before.cpu_seconds_total!) * 1000) / ticks), 'load of the machine': ms(loadavg()[0]), 'ticks per second': ms(ticks / SECONDS), 'cpu (%)': Math.round(((m.cpu_seconds_total! - before.cpu_seconds_total!) / SECONDS) * 100), 'blows sent per second': ms(blows / SECONDS), 'effects told per second': ms(seen / SECONDS), 'sockets lost': bots.filter((b) => b.closed).length,
});
for (const [line, n] of complaints) console.log(`[server, ${n} times] ${line}`);
const ok = m.tick_ms_p95! < OBJECTIVE_MS && bots.every((b) => !b.closed);
console.log(ok ? `objective met: tick p95 under ${OBJECTIVE_MS} ms` : `OBJECTIVE MISSED: tick p95 under ${OBJECTIVE_MS} ms`);
child.removeAllListeners('exit');
child.kill('SIGTERM');
await Promise.race([new Promise((done) => child.once('exit', done)), pause(15_000)]);
process.exit(ok ? 0 : 1);
