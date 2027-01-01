import { type Vec, ZONE_TILES, rng } from '@bml/shared';
import { HERE, Sky, companion, repeater } from '../../apps/server/src/modules/d-radio/air.fixture.ts';

/**
 * What the propagation engine costs, without the service around it (contacts, database, frames to the clients): `node tools/d-radio/bench.ts [nodes] [repeaters]`. Everybody lives in one country of 300 km, which is
 * the worst case: spread over the world, far fewer hear each other.
 */
const nodes = Number(process.argv[2] ?? 2000);
const repeaters = Number(process.argv[3] ?? 400);
const draw = rng(3);
const ms = (v: number): string => `${v.toFixed(1)} ms`;
const sky = new Sky();
const place = (): Vec => ({ x: HERE.x + Math.floor((draw.next() - 0.5) * 190 * ZONE_TILES), y: HERE.y + Math.floor((draw.next() - 0.5) * 190 * ZONE_TILES) });

let began = performance.now();
for (let i = 1; i <= nodes; i++) sky.node(i, place(), i <= repeaters ? repeater : companion);
console.log(`${nodes} nodes declared, ${repeaters} of them repeaters: ${ms(performance.now() - began)}`);

// Each discovers its neighbours once, then again only when it changes cell.
began = performance.now();
let links = 0;
let worst = 0;
for (const n of sky.air.nodes.values()) {
  const at = performance.now();
  sky.air.warm(n);
  links += n.paths!.size;
  worst = Math.max(worst, performance.now() - at);
}
console.log(`losses between neighbours, kept for good: ${ms(performance.now() - began)} in all, ${ms(worst)} at most for one node, ${Math.round(links / nodes)} neighbours each, ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`);

const burst = (what: string, count: number, flooded: boolean, seconds: number): void => {
  const sent = sky.air.sent;
  const [cpu, ticks]: [number, number[]] = [performance.now(), []];
  const first = 10_000_000 + sky.now * 1000;
  for (let i = 0; i < count; i++) {
    const to = draw.int(repeaters + 1, nodes);
    sky.air.send(sky.text(first + i, draw.int(repeaters + 1, nodes), flooded ? { channel: 1 } : { node: to }));
  }
  for (let t = 0; t < seconds * 10; t++) {
    const at = performance.now();
    sky.run(100);
    ticks.push(performance.now() - at);
  }
  ticks.sort((a, b) => a - b);
  const total = performance.now() - cpu;
  const at = (q: number): string => ms(ticks[Math.floor(q * (ticks.length - 1))]!);
  console.log(`${what}: ${sky.air.sent - sent} transmissions, ${ms(total)} of CPU over ${seconds} s (${((total / seconds) / 10).toFixed(1)}% of a core), tick p50 ${at(0.5)}, p95 ${at(0.95)}, max ${at(1)}, ${sky.air.flights.size} packets left`);
};
if (process.argv[4] !== 'room') {
burst('1 channel message', 1, true, 30);
burst('20 channel messages at once', 20, true, 120);
burst('100 channel messages at once', 100, true, 300);
burst('100 direct messages at once, way unknown', 100, false, 300);
}

/** One message posted in a room of 30 members, all of them within reach of the repeaters. `atOnce` and the learned way: what the service does. */
function room(what: string, atOnce: number): void {
  const [server, ...members] = reached;
  const routes = new Map<number, number[]>();
  for (const round of ['ways unknown', 'ways known']) {
    // Everybody has his airtime back.
    sky.run(3_600_000);
    const waiting = round === 'ways known' ? members.filter((m) => routes.has(m)) : [...members];
    const [sent, start, count, id] = [sky.air.sent, sky.now, waiting.length, 20_000_000 + sky.now * 1000];
    const under = new Map<number, number>();
    let [got, last] = [0, sky.now];
    sky.ended.length = sky.arrived.length = 0;
    while ((waiting.length || under.size) && sky.now - start < 900_000) {
      while (waiting.length && under.size < atOnce) {
        const to = waiting.shift()!;
        under.set(id + to, to);
        sky.air.send(sky.text(id + to, server!, { node: to }), routes.get(to));
      }
      sky.run(100);
      for (const e of sky.ended.splice(0)) {
        const to = under.get(e.id);
        if (to === undefined || !under.delete(e.id) || !e.done) continue;
        routes.set(to, e.path);
        got++;
        last = sky.now;
      }
    }
    console.log(`room, ${count} members, ${what}, ${round}: ${sky.air.sent - sent} transmissions, ${new Set(sky.arrived.map((a) => a.node)).size} got it, ${got} acknowledged, the last after ${Math.round((last - start) / 1000)} s`);
    if (atOnce === Infinity) return;
  }
}
// Somebody who reaches the mesh, and thirty others his message reaches.
sky.run(3_600_000);
const reached: number[] = [];
for (let n = repeaters + 1; n <= nodes && reached.length < 31; n++) {
  reached.length = 0;
  for (let i = repeaters + 1; i <= nodes; i++) sky.attended.add(i);
  sky.arrived.length = 0;
  sky.air.send(sky.text(30_000_000 + n, n, { channel: 1 }));
  sky.run(30_000);
  reached.push(n, ...new Set(sky.arrived.map((a) => a.node)));
  sky.attended.clear();
}
reached.length = Math.min(reached.length, 31);
room('all at once', Infinity);
room('3 at a time', 3);
