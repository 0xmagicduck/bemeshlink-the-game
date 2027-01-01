import { content } from '@bml/content';
import { type HopFailure, type RadioDef, type Vec, type Weather, ZONE_TILES, lonLatToTile, rng, zoneIdAt, zoneOf } from '@bml/shared';
import { LORA_KHZ } from '@bml/shared/rules/d-radio/lora';
import { Air, type Hop, type Node, type Packet, type Saved, type Signal, type Station, type World } from './air.ts';

export const NO_LOAD = { drawW: 0, supplyW: 0, solarW: 0, windW: 0 };
export const companion = content.items.need('mesh-companion').radio!;
export const repeater = content.structures.need('repeater').radio!;
/** Ardennes, where relief matters. */
export const HERE = lonLatToTile({ lon: 5.6, lat: 50.2 });

/** The air alone, with a clock turned by hand and everything it says kept. */
export class Sky {
  now = 1000;
  kind: Weather['kind'] = 'clear';
  attended = new Set<number>();
  /** Sets that have not the key of what they hear. */
  strangers = new Set<number>();
  /** What is to be written, as the service would keep it. */
  stored = new Map<number, Saved>();
  #dirty = new Set<number>();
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
    weather: () => ({ kind: this.kind, intensity: 0, wind: 0, windDir: 0, celsius: 10 }),
    storm: () => 0,
    extra: () => 0,
    attended: (id) => this.attended.has(id),
    progress: (p, hop) => p.kind !== 'ack' && void this.hops.push({ ...hop, id: p.id }),
    arrived: (p, node, signal, path) => {
      if (this.strangers.has(node.id)) return 'deaf';
      this.arrived.push({ p, node: node.id, path, signal });
      return 'got';
    },
    ended: (p, done, path) => void this.ended.push({ id: p.id, done, path }),
    overheard: (node, by) => void this.overheard.push({ node: node.id, by: by.id }),
    edge: () => undefined,
    dirty: (id) => void (this.air.nodes.has(id) || this.#dirty.add(id)),
  };
  flush(): void {
    for (const id of this.#dirty) {
      const saved = this.air.save(id);
      if (saved) this.stored.set(id, saved);
      else this.stored.delete(id);
    }
    this.#dirty.clear();
  }
  air = new Air(this.world);
  node(id: number, at: Vec, radio: RadioDef, more: Partial<Station> = {}): Node {
    return this.air.set({ id, pos: { ...at, level: 0 }, height: radio.role === 'repeater' ? 3 : 1.5, gain: radio.gain, radio, callsign: `N ${id}`, freq: radio.band === 'lora' ? LORA_KHZ : radio.freq[0], on: true, relay: radio.role === 'repeater', power: { installation: id, chargeWh: 100, capacityWh: 100, load: NO_LOAD, at: this.now }, ...more });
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

/**
 * Two companions that do not hear each other, and the places between them where repeaters make the link, `hops` in a row. It holds
 * whatever grows around. All in zone columns of the same parity, which integration tests give to one process.
 */
export function chain(hops = 1, parity?: 0 | 1): Vec[] {
  for (let row = 0; row < 60; row++) {
    for (let step = 6; step < 26; step += 2) {
      const shift = parity === undefined || zoneOf(zoneIdAt(HERE.x, HERE.y)).x % 2 === parity ? 0 : 1;
      const at = Array.from({ length: hops + 2 }, (_, i) => ({ x: Math.floor(HERE.x + (i * step + shift) * ZONE_TILES) + 100.5, y: Math.floor(HERE.y + row * ZONE_TILES) + 100.5 }));
      // Trees drink some of it: close ones must hear through them, far ones must be deaf without them.
      const [open, woods] = [0, hops > 1 ? 2 : 6].map((clutter) => {
        const sky = new Sky();
        for (const [i, place] of at.entries()) sky.node(i + 1, place, i === 0 || i === hops + 1 ? companion : repeater, { height: i === 0 || i === hops + 1 ? 1.5 : 3, clutter });
        return (a: number, b: number): number => {
          const got = sky.air.hears(sky.air.nodes.get(a + 1)!, sky.air.nodes.get(b + 1)!);
          return 'signal' in got ? got.signal.snr : -Infinity;
        };
      }) as [(a: number, b: number) => number, (a: number, b: number) => number];
      if (at.every((_, a) => at.every((__, b) => a === b || (Math.abs(a - b) === 1 ? woods(a, b) >= 0 : open(a, b) === -Infinity)))) return at;
    }
  }
  throw new Error('no such relief');
}
