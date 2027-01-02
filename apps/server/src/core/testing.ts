import { type ClientMessageName, type ClientMessages, MOVE_STEP_MS, PROTOCOL_VERSION, type PartialComponents, type Pos, type ServerMessageName, type ServerMessages, type Vec, clientProtocol, deltaX, serverProtocol, wrapX } from '@bml/shared';
import { WebSocket } from 'ws';
import { freshDatabase, valkeyUrl } from '../../../../tools/ports.ts';
import { readConfig } from './config.ts';
import { loadModules } from './context.ts';
import { Core } from './core.ts';
import { proceduralTerrain } from '../modules/a-world/procedural.ts';

/** Tools for integration tests and bots: several processes of the game inside one, and a client without a screen. */
export type Game = { cores: Core[]; ports: number[]; start(index: number): Promise<Core>; stop(): Promise<void> };

/** Every zone alike: a clearing with a house and a ramp in the middle, a gallery under it. Tests of the core do not depend on the map. */
export const plainWorld = async (core: Core): Promise<void> => {
  await loadModules(core);
  core.terrainSource = (zone, level) => proceduralTerrain(zone, core.config.seed, level);
};
/** A game on an empty database. Even zone columns belong to process 0, odd ones to process 1. `loadModules` as `setup` gives the real world. */
export async function startGame(name: string, processes = 2, env: Record<string, string> = {}, setup: (core: Core) => Promise<void> = plainWorld): Promise<Game> {
  const database = await freshDatabase(`test_${name}`);
  const prefix = `test:${name}:${crypto.randomUUID().slice(0, 8)}`;
  const game: Game = {
    cores: [],
    ports: [],
    async start(index) {
      const core = new Core(readConfig({ DATABASE_URL: database, VALKEY_URL: valkeyUrl, BML_PREFIX: prefix, BML_TEST_MODE: '1', BML_ZONE_ASSIGNMENT: 'parity', BML_PROCESS_INDEX: String(index), BML_FLUSH_MS: '500', BML_LEASE_MS: '3000', BML_LINGER_MS: '500', ...env }));
      game.ports[index] = await core.start(setup);
      game.cores[index] = core;
      return core;
    },
    async stop() {
      await Promise.all(game.cores.map((c) => c.stop()));
    },
  };
  for (let i = 0; i < processes; i++) await game.start(i);
  return game;
}

type Received = { name: ServerMessageName; data: never };

export class TestClient {
  ws: WebSocket;
  log: Received[] = [];
  entities = new Map<number, { kind: string; comps: PartialComponents }>();
  /** Ids that left the view, in order. */
  left: number[] = [];
  containers = new Map<number, { kind: string; slots: (ServerMessages['inv.container']['container']['slots'][number])[] }>();
  pos: Pos = { x: 0, y: 0, level: 0 };
  id = 0;
  token = '';
  seq = 0;
  /** Last movement the server has applied. */
  acked = 0;
  closed = false;
  #waiters = new Set<() => void>();

  constructor(port: number, headers?: Record<string, string>) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
    this.ws.binaryType = 'nodebuffer';
    this.ws.on('message', (bytes: Buffer) => {
      for (const m of serverProtocol.decodeAll(bytes)) this.#receive(m as Received);
      for (const wake of this.#waiters) wake();
    });
    this.ws.on('close', () => (this.closed = true));
    this.ws.on('error', () => undefined);
  }
  #receive(m: Received): void {
    this.log.push(m);
    const as = <K extends ServerMessageName>(_name: K): ServerMessages[K] => m.data as ServerMessages[K];
    if (m.name === 'session.ok') this.token = as('session.ok').token ?? this.token;
    else if (m.name === 'welcome') ({ player: this.id, pos: this.pos } = as('welcome'));
    else if (m.name === 'inv.container') this.containers.set(as('inv.container').container.id, structuredClone(as('inv.container').container));
    else if (m.name === 'inv.slots') for (const s of as('inv.slots').slots) {
      // Like the real client: one that was open before a reconnection.
      const c = this.containers.get(as('inv.slots').container);
      if (c) c.slots[s.slot] = s.stack;
    }
    else if (m.name === 'snapshot') {
      const s = as('snapshot');
      if (s.reset) {
        const told = new Set(s.enter.map((e) => e.id));
        for (const id of this.entities.keys()) if (!told.has(id)) this.entities.delete(id);
      }
      if (s.self) ({ pos: this.pos, seq: this.acked } = s.self);
      for (const e of s.enter) this.entities.set(e.id, { kind: e.kind, comps: e.comps });
      for (const e of s.change) Object.assign(this.entities.get(e.id)!.comps, e.comps);
      for (const id of s.leave) {
        this.entities.delete(id);
        this.left.push(id);
      }
    }
  }
  send<K extends ClientMessageName>(name: K, data: ClientMessages[K]): void {
    this.ws.send(clientProtocol.encode(name, data));
  }
  /** Resolves when `test` is true, checked after every frame. */
  async until<T>(what: string, test: () => T | undefined | false, ms = 15_000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const value = test();
      if (value) return value;
      if (Date.now() > end) throw new Error(`timeout: ${what}`);
      await new Promise<void>((resolve) => {
        const wake = (): void => {
          this.#waiters.delete(wake);
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(wake, 200);
        this.#waiters.add(wake);
      });
    }
  }
  /** First message of this name not consumed yet. */
  async next<K extends ServerMessageName>(name: K, test: (data: ServerMessages[K]) => boolean = () => true): Promise<ServerMessages[K]> {
    const found = await this.until(name, () => this.log.find((m) => m.name === name && test(m.data as ServerMessages[K])));
    this.log.splice(this.log.indexOf(found), 1);
    return found.data as ServerMessages[K];
  }
  async hello(): Promise<void> {
    await new Promise((resolve, reject) => this.ws.once('open', resolve).once('error', reject));
    this.send('hello', { version: PROTOCOL_VERSION, lang: 'fr' });
    await this.next('hello');
  }
  static async guest(port: number, at: Vec, name?: string): Promise<TestClient> {
    const c = new this(port);
    await c.hello();
    c.send('session.guest', { ...(name && { name }) });
    await c.next('session.ok');
    c.send('spawn.choose', { pos: at });
    await c.ready();
    return c;
  }
  static async resume(port: number, token: string): Promise<TestClient> {
    const c = new this(port);
    await c.hello();
    c.token = token;
    c.send('session.resume', { token });
    await c.ready();
    return c;
  }
  async ready(): Promise<void> {
    await this.next('welcome');
    await this.until('own avatar', () => this.entities.has(this.id));
  }
  async command(name: string, ...args: (string | number)[]): Promise<string[]> {
    this.send('admin.command', { name, args: args.map(String) });
    const { ok, lines } = await this.next('admin.result');
    if (!ok) throw new Error(lines.join());
    return lines;
  }
  step(dx: number, dy: number, run = true): void {
    this.send('move', { seq: ++this.seq, dx, dy, run });
  }
  /** Walks straight to a point, at the pace of a real client. */
  async walk(to: Vec, ms = 20_000): Promise<void> {
    const end = Date.now() + ms;
    for (;;) {
      const [dx, dy] = [deltaX(this.pos.x, to.x), to.y - this.pos.y];
      const left = Math.hypot(dx, dy);
      if (left < 0.5) return this.step(0, 0);
      if (Date.now() > end) throw new Error(`stuck ${left.toFixed(1)} tiles away`);
      this.step(Math.round((dx / left) * 127), Math.round((dy / left) * 127));
      await new Promise((r) => setTimeout(r, MOVE_STEP_MS));
    }
  }
  /** Resolves when the server simulates this player: the socket alone proves nothing, the gateway answers it. */
  async alive(ms = 15_000): Promise<void> {
    const from = this.seq;
    const timer = setInterval(() => this.step(0, 0), 100);
    await this.until('movements applied', () => this.acked > from, ms).finally(() => clearInterval(timer));
  }
  count(item: number): number {
    let n = 0;
    for (const c of this.containers.values()) for (const s of c.slots) if (s?.item === item) n += s.qty;
    return n;
  }
  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.closed) return resolve();
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}

/** A row near `at` where one can walk `reach` tiles on each side of `x` without an obstacle. */
export function clearRow(blocked: (x: number, y: number) => boolean, x: number, y: number, reach: number): number {
  for (let dy = 0; dy < 200; dy++) {
    for (const row of [y + dy, y - dy]) {
      let free = true;
      for (let dx = -reach; free && dx <= reach; dx++) for (const side of [-1, 0, 1]) free &&= !blocked(wrapX(x + dx), row + side);
      if (free) return row;
    }
  }
  throw new Error('no clear row');
}
