import { type PowerState, type RadioBand, type RadioNodeSpec, type Rng, type Weather, type HopFailure, advancePower, deltaX, zoneIdAt } from '@bml/shared';
import type { Access } from '@bml/shared/rules/permissions';
import { type Antenna, type LinkInput, type Path, gameLink, pathLoss, shownSignal, weatherLoss } from '@bml/shared/rules/d-radio/index';
import { ACK_BYTES, type Duty, TRIES, airtime, dutyNow, speakingTime } from '@bml/shared/rules/d-radio/lora';
import { siteAt } from '@bml/shared/rules/d-radio/site';
import { noiseFloor } from '@bml/shared/rules/d-radio/sky';

/** What lot D adds to the nodes it declares itself. The other lots give a plain `RadioNodeSpec`. */
export type Station = RadioNodeSpec & {
  /** Item or structure, for the card of whoever hears it. */
  equipment?: number;
  /** Receives what is said on its frequency. */
  listening?: boolean;
  jamming?: boolean;
  /** dB taken off jamming by a filter. */
  rejects?: number;
  /** dB of a preamplifier, lost under jamming. */
  preamp?: number;
  /** Mean of `BiomeDef.radioLoss` around: the service reads it. */
  clutter?: number;
  /** The battery is not followed by anybody else: the service keeps the charge it knows. */
  ownPower?: boolean;
  /** Who may operate it, besides its owner. */
  access?: Access;
  /** Lightning goes to the ground by another way. */
  arrester?: boolean;
};
export type Signal = { snr: number; rssi: number };
export type Node = Station & { duty: Duty; /** Losses towards the others of its band, as far as it may be heard */ paths?: Map<number, Path>; cables: Set<number>; spentWh: number; /** Where it is, as radio knows it */ place: string };

/** What travels. `to`: a channel for who has its key, a node, or everybody within reach of the repeaters. */
export type Packet = {
  id: number;
  kind: 'text' | 'advert' | 'ack' | 'login' | 'history' | 'posts' | 'payload' | 'notice' | 'line';
  origin: number;
  from: string;
  player?: number;
  to: { channel: number } | { node: number } | 'all';
  /** All included: what the air carries. */
  bytes: number;
  body: unknown;
  /** Number given by the client that waits for news. */
  ref?: number;
  /** For those within direct reach only: no repeater passes it on, but each may answer. */
  local?: boolean;
};
/** One set about to speak: `path` lists the repeaters before it. */
type Step = { node: number; at: number; path: number[]; waits?: number };
type Flight = {
  p: Packet;
  /** Learned way, repeaters in order. Absent: flooded. */
  route?: number[];
  attempt: number;
  /** Attempts left by the present way. */
  left: number;
  /** When the sender stops waiting for the acknowledgement. */
  deadline?: number;
  steps: Step[];
  /** Who has had it during this attempt, and who it was for and got it. */
  seen: Set<number>;
  got: Set<number>;
  relays: number;
  far: number;
  /** What stopped this attempt: told with the next one, or at the end. */
  trouble?: Trouble;
  /** It arrived, and whoever it was for does not want it. */
  refused?: boolean;
};
export type Saved = Omit<Flight, 'seen' | 'got'> & { seen: number[]; got: number[] };
type OnAir = { node: number; freq: number; band: RadioBand; from: number; until: number };
type Event = { at: number; id: number; what: 'speak' | 'land' | 'deadline'; step?: Step; attempt: number };

type Trouble = { hop: number; of?: number; why: HopFailure; node?: number };
/** `path`: repeaters it went through to get there, this one included. `sent` with a reason is a new attempt: why the last one failed. */
export type Hop = { hop: number; of?: number; result: 'sent' | 'relayed' | 'delivered' | 'failed'; why?: HopFailure; node?: number; signal?: Signal; path?: number[] };
/** `deaf`: nobody there has the key, or listens. */
export type Verdict = 'got' | 'refused' | 'deaf';
export type World = {
  now(): number;
  rng: Rng;
  newId(): number;
  weather(zone: number): Weather;
  /** 0 calm to 1. */
  storm(): number;
  /** Noise of the events of the world there, in dB. */
  extra(zone: number): number;
  /** Somebody, or a character, is at this set. */
  attended(node: number): boolean;
  progress(p: Packet, hop: Hop): void;
  /** For whom it was. `path`: repeaters it went through. */
  arrived(p: Packet, node: Node, signal: Signal, path: number[]): Verdict;
  /** Whether what was sent got an acknowledgement, at the end of its attempts. `silent`: it never left the antenna. */
  ended(p: Packet, done: boolean, path: number[], refused?: boolean, silent?: boolean): void;
  /** A set at which somebody listens heard something on its band. */
  overheard(node: Node, by: Node, kind: 'packet' | 'advert', freq: number, signal: Signal): void;
  /** Two repeaters heard each other. */
  edge(a: number, b: number, snr: number): void;
  /** To write in PostgreSQL. */
  dirty(id: number): void;
};

const MAX_HOPS = 32;
/** Times the length of a flooded packet, until it is far enough not to cover most of the answer. */
const QUIET = 4;
const KEPT_LOSS = 190;
/** Tiles. Beyond, the relief and the curve of the Earth have the last word. */
const FARTHEST: Record<RadioBand, number> = { lora: 60_000, vhf: 130_000, hf: Infinity, crystal: Infinity };
const WIDTH: Record<RadioBand, number> = { lora: 60, vhf: 6, hf: 25, crystal: 8 };
const JAM_WIDTH: Record<RadioBand, number> = { lora: 250, vhf: 50, hf: 50, crystal: 20 };
/** Two signals at once: the stronger one survives by this much. */
const CAPTURE_DB = 6;
const POWER_EVERY = 10_000;
/** Tiles: two people in one gallery hear each other whatever cells they are in, and are looked at again each time they have walked so far. */
const GALLERY = { reach: 128, step: 32 };
const CABLE: Signal = { snr: 30, rssi: -30 };
const acknowledges = (p: Packet): boolean => typeof p.to === 'object' && 'node' in p.to && p.kind !== 'ack';

/**
 * The waves between all the sets of the world: who hears whom, packets that travel, batteries that empty. It knows neither
 * players, nor PostgreSQL, nor zones, and runs the same when nobody is there.
 */
export class Air {
  nodes = new Map<number, Node>();
  flights = new Map<number, Flight>();
  banks = new Map<number, PowerState & { load: RadioNodeSpec['power']['load']; supplied: boolean; x: number; y: number }>();
  #world: World;
  /** Time of the event under way: ticks are far apart when test mode accelerates the clock. */
  #at: number | undefined;
  #events: Event[] = [];
  #onAir: OnAir[] = [];
  #jammers = new Set<number>();
  #bands = new Map<RadioBand, Set<number>>();
  #losses = new Map<string, Path>();
  #noise = new Map<string, { at: number; db: number }>();
  /** For the figures. */
  sent = 0;

  constructor(world: World) {
    this.#world = world;
  }
  #now = (): number => this.#at ?? this.#world.now();

  // ---- Sets --------------------------------------------------------------------------------------------------------
  set(spec: Station, duty?: Duty): Node {
    const before = this.nodes.get(spec.id);
    const { band } = spec.radio;
    const { x, y, level } = spec.pos;
    const place = `${band}:${zoneIdAt(x, y)}:${siteAt(x, y)}:${level}:${Math.round(spec.height)}:${Math.round(spec.clutter ?? 0)}${level < 0 ? `:${Math.floor(x / GALLERY.step)}:${Math.floor(y / GALLERY.step)}` : ''}`;
    const node: Node = { ...spec, duty: before?.duty ?? duty ?? { usedMs: 0, at: 0 }, cables: before?.cables ?? new Set(), spentWh: before?.spentWh ?? 0, place, ...(before?.place === place && before.paths && { paths: before.paths }) };
    this.nodes.set(spec.id, node);
    if (spec.jamming) this.#jammers.add(spec.id);
    else this.#jammers.delete(spec.id);
    if (before?.place !== place) {
      if (before) this.#bands.get(before.radio.band)?.delete(spec.id);
      if (!this.#bands.has(band)) this.#bands.set(band, new Set());
      this.#bands.get(band)!.add(spec.id);
      // Those who already know their neighbours learn this one; the others will look around when they speak.
      for (const id of this.#bands.get(band)!) {
        const other = this.nodes.get(id)!;
        if (id === spec.id || !other.paths) continue;
        const path = this.#near(node, other);
        if (path) other.paths.set(spec.id, path);
        else other.paths.delete(spec.id);
      }
    }
    const { installation, chargeWh, capacityWh, load, at } = spec.power;
    const bank = this.banks.get(installation);
    if (!bank || !spec.ownPower) this.banks.set(installation, { chargeWh, capacityWh, at, load, supplied: true, x: spec.pos.x, y: spec.pos.y });
    else Object.assign(bank, { capacityWh, load });
    this.#advance(installation, true);
    return node;
  }
  remove(id: number): void {
    const node = this.nodes.get(id);
    if (!node) return;
    this.nodes.delete(id);
    this.#jammers.delete(id);
    this.#bands.get(node.radio.band)?.delete(id);
    for (const other of this.nodes.values()) {
      other.paths?.delete(id);
      other.cables.delete(id);
    }
    if (![...this.nodes.values()].some((n) => n.power.installation === node.power.installation)) this.banks.delete(node.power.installation);
  }
  cable(a: number, b: number, on: boolean): void {
    const [x, y] = [this.nodes.get(a), this.nodes.get(b)];
    if (!x || !y) return;
    for (const [n, other] of [[x, b], [y, a]] as const) {
      if (on) n.cables.add(other);
      else n.cables.delete(other);
    }
  }

  // ---- Energy and airtime --------------------------------------------------------------------------------------------
  #advance(installation: number, now = false): void {
    const bank = this.banks.get(installation)!;
    const t = this.#now();
    if (!now && t - bank.at < POWER_EVERY) return;
    const { chargeWh, at, supplied } = advancePower(bank, bank.load, t, bank.x, bank.y);
    Object.assign(bank, { chargeWh, at, supplied });
  }
  /** The zone gives the charge it knows, and learns what transmissions drew since. */
  power(given: RadioNodeSpec['power']): number {
    let spent = 0;
    for (const n of this.nodes.values()) if (n.power.installation === given.installation) [spent, n.spentWh] = [spent + n.spentWh, 0];
    const bank = this.banks.get(given.installation);
    if (!bank) return spent;
    Object.assign(bank, { ...given, chargeWh: Math.max(given.chargeWh - spent, 0) });
    this.#advance(given.installation, true);
    return spent;
  }
  works(node: Node): boolean {
    if (!node.on) return false;
    this.#advance(node.power.installation);
    return this.banks.get(node.power.installation)!.supplied;
  }
  charge(node: Node): number {
    const { chargeWh, capacityWh } = this.banks.get(node.power.installation)!;
    return capacityWh ? Math.round((chargeWh / capacityWh) * 100) : this.works(node) ? 100 : 0;
  }
  dutyOf = (node: Node): number => dutyNow(node.duty, this.#now(), node.radio.dutyCycle ?? 100);
  #speak(node: Node, ms: number): void {
    const now = this.#now();
    node.duty = { usedMs: this.dutyOf(node) + ms, at: now };
    const wh = (Math.max(node.radio.txW - node.radio.idleW, 0) * ms) / 3_600_000;
    const bank = this.banks.get(node.power.installation)!;
    bank.chargeWh = Math.max(bank.chargeWh - wh, 0);
    node.spentWh += wh;
    this.#onAir.push({ node: node.id, freq: node.freq, band: node.radio.band, from: now, until: now + ms });
    this.sent++;
    this.#world.dirty(node.id);
  }
  #mayNot(node: Node, ms: number): HopFailure | undefined {
    if (!this.works(node)) return 'power';
    const { dutyCycle } = node.radio;
    return dutyCycle !== undefined && this.dutyOf(node) + ms > dutyCycle * 36_000 ? 'airtime' : undefined;
  }

  // ---- Links -------------------------------------------------------------------------------------------------------
  #antenna = (n: Node): Antenna => ({ pos: n.pos, height: n.height, gain: n.gain, clutter: n.clutter ?? 0, ...(n.radio.beam && { beam: n.radio.beam, azimuth: n.azimuth ?? 0 }) });
  #weather = (n: Node): Weather => this.#world.weather(zoneIdAt(n.pos.x, n.pos.y));
  #near(a: Node, b: Node): Path | undefined {
    const [dx, dy] = [Math.abs(deltaX(a.pos.x, b.pos.x)), Math.abs(a.pos.y - b.pos.y)];
    if (dx > FARTHEST[a.radio.band] || dy > FARTHEST[a.radio.band]) return undefined;
    const key = a.place < b.place ? `${a.place}|${b.place}` : `${b.place}|${a.place}`;
    let path = this.#losses.get(key);
    if (!path) {
      path = pathLoss({ pos: a.pos, height: a.height, gain: 0, clutter: a.clutter ?? 0 }, { pos: b.pos, height: b.height, gain: 0, clutter: b.clutter ?? 0 }, a.freq, 0);
      if (this.#losses.size > 300_000) this.#losses.clear();
      this.#losses.set(key, path);
    }
    const gallery = a.pos.level < 0 && a.pos.level === b.pos.level && Math.max(dx, dy) < GALLERY.reach;
    return path.loss < KEPT_LOSS || gallery ? path : undefined;
  }
  /** Losses from a set to those who may hear it. On short waves the sky changes them all the time: nothing is kept. */
  #around(node: Node): Map<number, Path | undefined> {
    const band = this.#bands.get(node.radio.band)!;
    if (node.radio.band === 'hf' || node.radio.band === 'crystal') return new Map([...band].filter((id) => id !== node.id).map((id) => [id, undefined]));
    if (!node.paths) {
      node.paths = new Map();
      for (const id of band) {
        const path = id === node.id ? undefined : this.#near(node, this.nodes.get(id)!);
        if (path) node.paths.set(id, path);
      }
    }
    return node.paths;
  }
  /** Learns its neighbours now rather than when it speaks: it takes a few ms. */
  warm = (node: Node): unknown => this.#around(node);
  noiseAt(node: Node): number {
    const now = this.#now();
    const zone = zoneIdAt(node.pos.x, node.pos.y);
    const key = `${node.radio.band}:${zone}`;
    let known = this.#noise.get(key);
    if (!known || now - known.at > 60_000 || now < known.at) {
      if (this.#noise.size > 20_000) this.#noise.clear();
      this.#noise.set(key, (known = { at: now, db: noiseFloor(node.freq, { weather: this.#world.weather(zone), x: node.pos.x, now, extra: this.#world.extra(zone) }) }));
    }
    return known.db;
  }
  /** The loudest jammer on this frequency, and how loud, filters included. */
  jam(node: Node): { by: Node; db: number } | undefined {
    let worst: { by: Node; db: number } | undefined;
    for (const id of this.#jammers) {
      const by = this.nodes.get(id)!;
      if (id === node.id || by.radio.band !== node.radio.band || Math.abs(by.freq - node.freq) > JAM_WIDTH[by.radio.band] || !this.works(by)) continue;
      const db = gameLink(this.#link(by, node, this.noiseAt(node), this.#around(by).get(node.id))).rssi - (node.rejects ?? 0);
      if (db > this.noiseAt(node) && (!worst || db > worst.db)) worst = { by, db };
    }
    return worst;
  }
  #link = (a: Node, b: Node, noise: number, path: Path | undefined, preamp = 0): LinkInput => ({
    from: { ...this.#antenna(a), txPower: a.txPower ?? a.radio.txPower },
    to: { ...this.#antenna(b), sensitivity: b.radio.sensitivity - preamp },
    freq: a.freq,
    now: this.#now(),
    storm: this.#world.storm(),
    noise,
    loss: weatherLoss(a, b, [this.#weather(a).kind, this.#weather(b).kind], a.freq),
    ...(path && { path }),
  });
  tuned = (a: Pick<Node, 'freq' | 'radio'>, b: Node): boolean => a.radio.band === b.radio.band && Math.abs(a.freq - b.freq) <= WIDTH[a.radio.band];
  /** What `b` gets of `a`. `over`: others who speak at the same time there. */
  hears(a: Node, b: Node, over = -Infinity): { signal: Signal } | { why: HopFailure } {
    if (a.cables.has(b.id)) return { signal: CABLE };
    const around = this.#around(a);
    if (!around.has(b.id)) return { why: 'distance' };
    const jam = this.#jammers.size ? this.jam(b) : undefined;
    const input = this.#link(a, b, Math.max(this.noiseAt(b), jam?.db ?? -Infinity, over), around.get(b.id), jam ? 0 : b.preamp);
    const signal = shownSignal(input);
    if (signal) return { signal };
    const { why } = gameLink(input);
    return { why: why === 'noise' ? (jam ? 'jammed' : 'noise') : (why ?? 'distance') };
  }
  /** Is there a way from one of these to one of those? Only repeaters pass it on. */
  linked(from: readonly number[], to: readonly number[]): boolean {
    const goal = new Set(to);
    const seen = new Set(from);
    const queue = from.flatMap((id) => this.nodes.get(id) ?? []).filter((n) => this.works(n));
    for (const node of queue) {
      if (goal.has(node.id)) return true;
      for (const id of [...this.#around(node).keys(), ...node.cables]) {
        const other = this.nodes.get(id)!;
        if (seen.has(id) || (!goal.has(id) && !other.relay) || !(node.cables.has(id) || this.tuned(node, other)) || !this.works(other) || !('signal' in this.hears(node, other))) continue;
        if (goal.has(id)) return true;
        seen.add(id);
        queue.push(other);
      }
    }
    return false;
  }

  // ---- Voice -------------------------------------------------------------------------------------------------------
  /** One speaks, all those within reach hear at once. `heard`: on his frequency, or elsewhere on the band for who watches it. */
  voice(node: Node, words: number): { why: HopFailure } | { heard: { node: Node; signal: Signal; tuned: boolean }[] } {
    const ms = speakingTime(words);
    const why = this.#mayNot(node, ms);
    if (why) return { why };
    const now = this.#now();
    this.#sweep(now);
    const others = this.#onAir.filter((t) => t.until > now && t.node !== node.id && t.band === node.radio.band && Math.abs(t.freq - node.freq) <= WIDTH[t.band]).flatMap((t) => this.nodes.get(t.node) ?? []);
    const heard = [];
    for (const id of [...this.#around(node).keys(), ...node.cables]) {
      const other = this.nodes.get(id)!;
      if (!this.#world.attended(id) || !this.works(other)) continue;
      const tuned = this.tuned(node, other) || node.cables.has(id);
      const over = tuned ? Math.max(-Infinity, ...others.filter((o) => o.id !== id).map((o) => this.hears(o, other)).map((r) => ('signal' in r ? r.signal.rssi : -Infinity))) : -Infinity;
      const got = this.hears(node, other, over);
      if ('signal' in got) heard.push({ node: other, signal: got.signal, tuned });
    }
    this.#speak(node, ms);
    return { heard };
  }

  // ---- Packets -----------------------------------------------------------------------------------------------------
  #push(e: Event): void {
    let [low, high] = [0, this.#events.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.#events[middle]!.at <= e.at) low = middle + 1;
      else high = middle;
    }
    this.#events.splice(low, 0, e);
  }
  /** `route`: the way that worked last time. Without it, repeaters pass the packet to each other. `wait`: silence before, in ms. */
  send(p: Packet, route?: number[], wait = 0): void {
    const f: Flight = { p, ...(route && { route }), attempt: 0, left: route ? TRIES.direct : TRIES.flood, steps: [], seen: new Set(), got: new Set(), relays: 0, far: 0 };
    this.flights.set(p.id, f);
    this.#begin(f, wait);
  }
  #begin(f: Flight, wait = 0): void {
    const now = this.#now();
    const ms = airtime(f.p.bytes);
    Object.assign(f, { attempt: f.attempt + 1, steps: [], seen: new Set([f.p.origin]), relays: 0, far: 0 });
    if (acknowledges(f.p)) {
      f.deadline = now + (f.route ? 2 * ms * (f.route.length + 2) + 1500 : 24 * ms + 4000);
      this.#push({ at: f.deadline, id: f.p.id, what: 'deadline', attempt: f.attempt });
    }
    const { why, node } = f.trouble ?? {};
    delete f.trouble;
    this.#world.progress(f.p, { hop: 0, result: 'sent', ...(f.route && { of: f.route.length + 1 }), ...(why && { why }), ...(node !== undefined && { node }) });
    this.#step(f, { node: f.p.origin, at: now + wait, path: [] });
    this.#save(f);
  }
  /** Acknowledgements and adverts are too short-lived to be written. */
  #save({ p }: Flight): void {
    if (p.kind !== 'ack' && p.kind !== 'advert') this.#world.dirty(p.id);
  }
  #step(f: Flight, step: Step): void {
    f.steps.push(step);
    this.#push({ at: step.at, id: f.p.id, what: 'speak', step, attempt: f.attempt });
  }
  /** After a restart: whoever was about to speak speaks, and whoever was speaking starts again. */
  resume(saved: Saved): void {
    const f: Flight = { ...saved, seen: new Set(saved.seen), got: new Set(saved.got), steps: [] };
    this.flights.set(f.p.id, f);
    for (const step of saved.steps) this.#step(f, { ...step, at: Math.max(step.at, this.#now()) });
    if (f.deadline) this.#push({ at: Math.max(f.deadline, this.#now() + 5000), id: f.p.id, what: 'deadline', attempt: f.attempt });
    else if (!saved.steps.length) {
      this.flights.delete(f.p.id);
      this.#save(f);
    }
  }
  save = (id: number): Saved | undefined => {
    const f = this.flights.get(id);
    return f && f.p.kind !== 'ack' && f.p.kind !== 'advert' ? { ...f, seen: [...f.seen], got: [...f.got], steps: f.steps.map((s) => ({ ...s, path: [...s.path] })) } : undefined;
  };
  #sweep(now: number): void {
    if (this.#onAir.length && this.#onAir[0]!.until < now - 20_000) this.#onAir = this.#onAir.filter((t) => t.until >= now - 20_000);
  }
  tick(now: number): void {
    this.#sweep(now);
    while (this.#events.length && this.#events[0]!.at <= now) {
      const { at, id, what, step, attempt } = this.#events.shift()!;
      const f = this.flights.get(id);
      this.#at = at;
      if (!f || f.attempt !== attempt) continue;
      if (what === 'deadline') this.#late(f);
      else if (what === 'speak') this.#transmit(f, step!, at);
      else {
        f.steps = f.steps.filter((s) => s !== step);
        this.#land(f, step!);
      }
      if (this.flights.has(id) && !f.steps.length && !f.deadline) this.#end(f, f.got.size > 0, []);
      this.#save(f);
    }
    this.#at = undefined;
  }
  #end(f: Flight, done: boolean, path: number[], told = false): void {
    this.flights.delete(f.p.id);
    this.#save(f);
    if (acknowledges(f.p) || typeof f.p.to === 'string') {
      if (acknowledges(f.p)) this.#world.ended(f.p, done, path, f.refused, told && f.attempt === 1);
      return;
    }
    if ('node' in f.p.to) return;
    // A channel acknowledges nothing. All one knows is whether anybody took it up.
    if (done) this.#world.progress(f.p, { hop: f.far + 1, result: 'delivered' });
    else if (!f.relays && !told) this.#world.progress(f.p, { hop: 1, result: 'failed', why: 'nobody' });
    this.#world.ended(f.p, done || f.relays > 0, []);
  }
  #trouble(f: Flight, hop: number, why: HopFailure, node?: number): void {
    f.trouble = { hop, why, ...(f.route && { of: f.route.length + 1 }), ...(node !== undefined && { node }) };
  }
  /** For good: until then, the sender only learns that he tries again, and why. */
  #fail(f: Flight): void {
    if (f.p.kind !== 'ack' && f.p.kind !== 'advert') this.#world.progress(f.p, { result: 'failed', ...f.trouble! });
  }
  /** The sender waited long enough. The way he knew is tried twice, then forgotten, and the repeaters look for another one. */
  #late(f: Flight): void {
    if (!f.trouble) this.#trouble(f, f.far + 1, 'nobody');
    if (--f.left <= 0) {
      if (!f.route) {
        this.#fail(f);
        return this.#end(f, false, []);
      }
      delete f.route;
      f.left = TRIES.flood;
    }
    this.#begin(f);
  }
  #transmit(f: Flight, step: Step, now: number): void {
    const node = this.nodes.get(step.node);
    const ms = airtime(f.p.bytes);
    const why = node ? this.#mayNot(node, ms) : 'power';
    if (why) {
      f.steps = f.steps.filter((s) => s !== step);
      // In a flood, one repeater that stays silent changes nothing for the others.
      if (step.node === f.p.origin || f.route) this.#trouble(f, step.path.length, why, step.path.length ? step.node : undefined);
      // Nothing left the antenna: no use in waiting for an answer.
      if (step.node === f.p.origin) {
        this.#fail(f);
        this.#end(f, false, [], true);
      }
      return;
    }
    const busy = (step.waits ?? 0) < 8 ? this.#onAir.find((t) => t.until > now && t.node !== node!.id && t.band === node!.radio.band && Math.abs(t.freq - node!.freq) <= WIDTH[t.band] && this.nodes.has(t.node) && 'signal' in this.hears(this.nodes.get(t.node)!, node!)) : undefined;
    const own = this.#onAir.find((t) => t.until > now && t.node === node!.id);
    if (busy || own) {
      // Listen before you talk.
      Object.assign(step, { waits: (step.waits ?? 0) + 1, at: (own ?? busy)!.until + 20 + this.#world.rng.next() * ms * 2 });
      return this.#push({ at: step.at, id: f.p.id, what: 'speak', step, attempt: f.attempt });
    }
    this.#speak(node!, ms);
    this.#push({ at: now + ms, id: f.p.id, what: 'land', step, attempt: f.attempt });
  }
  #land(f: Flight, step: Step): void {
    const by = this.nodes.get(step.node);
    const { p, route } = f;
    const now = this.#now();
    if (!by) return f.route ? this.#trouble(f, step.path.length, 'noRoute') : undefined;
    const ms = airtime(p.bytes);
    const began = now - ms;
    const goal = typeof p.to === 'object' && 'node' in p.to ? p.to.node : undefined;
    const hop = step.path.length + 1;
    const next = route ? (route[step.path.length] ?? goal!) : undefined;
    // Whoever else spoke meanwhile.
    const others = this.#onAir.filter((t) => t.node !== by.id && t.band === by.radio.band && Math.abs(t.freq - by.freq) <= WIDTH[t.band] && t.from < now && t.until > began);
    let reached = false;
    let why: HopFailure = 'noRoute';
    for (const id of [...this.#around(by).keys(), ...by.cables]) {
      const other = this.nodes.get(id);
      if (!other) continue;
      const attended = this.#world.attended(id);
      const wanted = route ? id === next : id === goal || (other.relay && !f.seen.has(id));
      if (!wanted && !attended) continue;
      if (!by.cables.has(id) && !this.tuned(by, other)) continue;
      if (!this.works(other)) {
        if (id === next) why = 'power';
        continue;
      }
      // Somebody else holds it now, or it was told to keep quiet.
      if (route && id === next && id !== goal && !other.relay) continue;
      const got = this.hears(by, other);
      if ('why' in got) {
        if (id === next) why = got.why;
        continue;
      }
      const { signal } = got;
      const wired = by.cables.has(id);
      const covered = !wired && others.some((t) => t.node === id || (this.nodes.has(t.node) && this.#covers(this.nodes.get(t.node)!, other, signal)));
      // At the edge of what it can read, a set misses one packet in four.
      if (covered || (!wired && signal.snr <= -6 && this.#world.rng.chance(0.25))) {
        if (id === next) why = covered ? 'collision' : 'noise';
        continue;
      }
      if (attended) this.#world.overheard(other, by, p.kind === 'advert' ? 'advert' : 'packet', by.freq, signal);
      if (f.seen.has(id)) continue;
      const path = step.path;
      if (route ? id === next : other.relay && id !== goal && !p.local) {
        if (route && path.length === route.length) {
          f.seen.add(id);
          reached = true;
          this.#arrive(f, other, signal, path);
          continue;
        }
        if (path.length >= MAX_HOPS) continue;
        f.seen.add(id);
        reached = true;
        f.relays++;
        f.far = Math.max(f.far, hop);
        if (by.relay) this.#world.edge(by.id, id, signal.snr);
        // Whoever stands by a repeater reads over its shoulder.
        if (!route && attended && goal === undefined) this.#arrive(f, other, signal, path);
        const way = [...path, id];
        this.#world.progress(p, { hop, result: 'relayed', node: id, signal, path: way, ...(route && { of: route.length + 1 }) });
        // Whoever heard it badly speaks last: the way that is learned then goes through the good links.
        this.#step(f, { node: id, at: now + 20 + (this.#world.rng.next() * (route ? 0.3 : 2) + (!route && signal.snr < 0 ? 1 : 0)) * ms, path: way });
      } else if (!route && (id === goal || (goal === undefined && (attended || p.local)))) {
        f.seen.add(id);
        this.#arrive(f, other, signal, path);
      }
    }
    // At the last step, only the sender and a person are left: why she did not hear would tell where she is.
    if (route && !reached) this.#trouble(f, hop, next === goal ? 'nobody' : why, next === goal ? undefined : next);
  }
  #covers = (by: Node, at: Node, signal: Signal): boolean => {
    const other = this.hears(by, at);
    return 'signal' in other && other.signal.rssi > signal.rssi - CAPTURE_DB;
  };
  #arrive(f: Flight, node: Node, signal: Signal, path: number[]): void {
    const { p } = f;
    if (p.kind === 'ack') {
      const { of, refused, way } = p.body as { of: number; refused?: boolean; way: number[] };
      const first = this.flights.get(of);
      if (first?.deadline) {
        if (refused) first.refused = true;
        this.#world.progress(first.p, { hop: way.length + 1, of: way.length + 1, path: way, ...(refused ? { result: 'failed', why: 'refused', node: p.origin } : { result: 'delivered' }) });
        this.#end(first, true, way);
      }
      return;
    }
    if (!f.got.has(node.id)) {
      const verdict = this.#world.arrived(p, node, signal, path);
      if (verdict === 'refused') f.refused = true;
      // To a channel, only those it was for count: a stranger who hears without the key is none of the sender's business.
      if (acknowledges(p) || verdict === 'got') f.got.add(node.id);
    }
    // The sender learns the way with the acknowledgement. After a flood it is flooded too: by one way alone, the repeaters that still pass the message on would cover it nine times in ten.
    if (acknowledges(p)) this.send({ id: this.#world.newId(), kind: 'ack', origin: node.id, from: node.callsign, to: { node: p.origin }, bytes: ACK_BYTES, body: { of: p.id, way: path, ...(f.refused && { refused: true }) } }, f.route && path.toReversed(), f.route ? 0 : QUIET * airtime(p.bytes));
  }
}
