import { content } from '@bml/content';
import { type HopFailure, type RadioDef, type Vec, ZONE_TILES, lonLatToTile, rng } from '@bml/shared';
import { LORA_KHZ } from '@bml/shared/rules/d-radio/lora';
import { Air, type Hop, type Node, type Packet, type Signal, type Station, type World } from './air.ts';

export const NO_LOAD = { drawW: 0, supplyW: 0, solarW: 0, windW: 0 };
export const companion = content.items.need('mesh-companion').radio!;
export const repeater = content.structures.need('repeater').radio!;
/** Ardennes, where relief matters. */
export const HERE = lonLatToTile({ lon: 5.6, lat: 50.2 });

/** The air alone, with a clock turned by hand and everything it says kept. */
export class Sky {
  now = 1000;
  attended = new Set<number>();
  hops: (Hop & { id: number })[] = [];
  arrived: { p: Packet; node: number; path: number[]; signal: Signal }[] = [];
  ended: { id: number; done: boolean; path: number[] }[] = [];
  overheard: { node: number; by: number }[] = [];
  #ids = 1_000_000;
  readonly rng = rng(7);
  readonly world: World = {
    now: () => this.now,
    rng: this.rng,
    newId: () => ++this.#ids,
    weather: () => ({ kind: 'clear', intensity: 0, wind: 0, windDir: 0, celsius: 10 }),
    storm: () => 0,
    unrest: () => 0,
    attended: (id) => this.attended.has(id),
    progress: (p, hop) => p.kind !== 'ack' && void this.hops.push({ ...hop, id: p.id }),
    arrived: (p, node, signal, path) => void this.arrived.push({ p, node: node.id, path, signal }),
    ended: (p, done, path) => void this.ended.push({ id: p.id, done, path }),
    overheard: (node, by) => void this.overheard.push({ node: node.id, by: by.id }),
    edge: () => undefined,
    dirty: () => undefined,
  };
  air = new Air(this.world);
  node(id: number, at: Vec, radio: RadioDef, more: Partial<Station> = {}): Node {
    return this.air.set({ id, pos: { ...at, level: 0 }, height: radio.role === 'repeater' ? 8 : 1.5, gain: radio.gain, radio, callsign: `N ${id}`, freq: radio.band === 'lora' ? LORA_KHZ : radio.freq[0], on: true, relay: radio.role === 'repeater', power: { installation: id, chargeWh: 100, capacityWh: 100, load: NO_LOAD, at: this.now }, ...more });
  }
  text(id: number, origin: number, to: Packet['to'], body = 'x'): Packet {
    return { id, kind: 'text', origin, from: `N ${origin}`, to, bytes: 40, body };
  }
  run(ms: number): void {
    for (const end = this.now + ms; this.now < end; ) this.air.tick((this.now += 100));
  }
  last = (id: number): (Hop & { id: number }) | undefined => this.hops.findLast((h) => h.id === id);
  why = (id: number): HopFailure | undefined => this.last(id)?.why;
}

/** Two companions that do not hear each other, and the places between them where repeaters make the link, `hops` in a row. */
export function chain(hops = 1): Vec[] {
  const sky = new Sky();
  const hears = (a: number, b: number): number => {
    const got = sky.air.hears(sky.air.nodes.get(a)!, sky.air.nodes.get(b)!);
    return 'signal' in got ? got.signal.snr : -Infinity;
  };
  for (let row = 0; row < 40; row++) {
    for (let step = 6; step < 26; step += 2) {
      const at = Array.from({ length: hops + 2 }, (_, i) => ({ x: HERE.x + i * step * ZONE_TILES + 100, y: HERE.y + row * ZONE_TILES + 100 }));
      for (const [i, place] of at.entries()) sky.node(i + 1, place, i === 0 || i === hops + 1 ? companion : repeater, { gain: 3 });
      const good = at.every((_, a) => at.every((__, b) => a === b || (Math.abs(a - b) === 1 ? hears(a + 1, b + 1) >= 0 : hears(a + 1, b + 1) === -Infinity)));
      if (good) return at;
    }
  }
  throw new Error('no such relief');
}
