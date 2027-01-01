import { type ClientMessage, MAX_CLIENT_FRAME, PROTOCOL_VERSION, ProtocolError, type ServerMessageName, type ServerMessages, clientProtocol, serverProtocol, zoneIdAt } from '@bml/shared';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { type WebSocket, WebSocketServer } from 'ws';
import type { Session } from './api.ts';
import type { Core } from './core.ts';

const MAX_BACKLOG_BYTES = 2_000_000;
/** Messages per second over a while, and at once. Movement alone takes 20. */
const RATE = 60;
const BURST = 180;
const MAX_WAITING = 50;
const HEARTBEAT_MS = 15_000;
const ENTER_TIMEOUT_MS = 20_000;

/** A socket. It stays in this process whatever the zone of the player. */
class Sock implements Session {
  #core: Core;
  #ws: WebSocket;
  readonly id: number;
  readonly ip: string;
  account: number | undefined;
  admin = false;
  player: number | undefined;
  /** Process that simulates the player; undefined while he is entering. */
  host: string | undefined;
  hello = false;
  alive = true;
  waiting: ClientMessage[] = [];
  tokens = BURST;
  refilled = performance.now();
  /** Messages of a session are handled one after the other: login before enter. */
  queue: Promise<void> = Promise.resolve();
  entering = false;
  /** Asked to enter again before the end. */
  again = false;
  /** Checks in a row that found his avatar nowhere. */
  strays = 0;

  constructor(core: Core, ws: WebSocket, ip: string) {
    this.#core = core;
    this.#ws = ws;
    this.ip = ip;
    this.id = core.ids.next();
  }
  get open(): boolean {
    return this.#ws.readyState === this.#ws.OPEN;
  }
  write(bytes: Uint8Array): void {
    if (!this.open) return;
    if (this.#ws.bufferedAmount > MAX_BACKLOG_BYTES) return this.#ws.terminate();
    this.#ws.send(bytes);
  }
  send<K extends ServerMessageName>(name: K, data: ServerMessages[K]): void {
    this.write(serverProtocol.encode(name, data));
  }
  login({ account, admin }: { account: number; admin: boolean }): void {
    this.account = account;
    this.admin = admin;
    this.#core.bus.broadcast('session.replace', { account, by: this.id });
  }
  enter(player: number): Promise<void> {
    return this.#core.gateway.enter(this, player);
  }
  refuse(code: string): void {
    this.send('error', { code, reload: false });
  }
  end(reason: ServerMessages['session.ended']['reason']): void {
    this.send('session.ended', { reason });
    this.#ws.close(1000);
  }
  /** False when it is time to hang up. */
  pulse(): void {
    if (!this.alive) return this.#ws.terminate();
    this.alive = false;
    this.#ws.ping();
  }
}

export class Gateway {
  #core: Core;
  #wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CLIENT_FRAME });
  sessions = new Map<number, Sock>();
  #byPlayer = new Map<number, Sock>();
  #timer: NodeJS.Timeout | undefined;

  constructor(core: Core) {
    this.#core = core;
    const { bus } = core;
    bus.on<[player: number, bytes: Uint8Array, snapshot: boolean][]>('gate.frames', (frames, from) => {
      const perSocket = new Map<Sock, Uint8Array[]>();
      for (const [player, bytes, snapshot] of frames) {
        const s = this.#byPlayer.get(player);
        // After a change of process, the former host may still have a snapshot on its way.
        if (!s || (snapshot && s.host !== from)) continue;
        const list = perSocket.get(s);
        if (list) list.push(bytes);
        else perSocket.set(s, [bytes]);
      }
      for (const [s, list] of perSocket) s.write(list.length === 1 ? list[0]! : Buffer.concat(list));
    });
    // The sender simulates this player from now on.
    bus.on<number>('gate.route', (player, host) => {
      const s = this.#byPlayer.get(player);
      if (!s) return bus.send(host, 'player.detach', player);
      s.host = host;
      for (const m of s.waiting.splice(0)) bus.send(host, 'player.intent', [player, m, 0]);
    });
    bus.on<Uint8Array>('gate.all', (bytes) => {
      for (const s of this.sessions.values()) if (s.player !== undefined) s.write(bytes);
    });
    bus.on<number>('session.replaced', (player) => {
      const s = this.#byPlayer.get(player);
      // While entering, this is about a former socket: he is the one who replaces.
      if (s && !s.entering) s.end('replaced');
    });
    bus.on<number>('session.reenter', (player) => {
      const s = this.#byPlayer.get(player);
      if (s?.entering) s.again = true;
      else if (s) this.#core.detached('enter again', this.enter(s, player));
    });
    bus.on<{ account: number; by: number }>('session.replace', ({ account, by }) => {
      for (const s of this.sessions.values()) if (s.account === account && s.id !== by) s.end('replaced');
    });
    bus.on<{ account: number; reason: ServerMessages['session.ended']['reason'] }>('session.kick', ({ account, reason }) => {
      for (const s of this.sessions.values()) if (s.account === account) s.end(reason);
    });
  }

  start(): void {
    this.#timer = setInterval(() => {
      for (const s of this.sessions.values()) s.pulse();
    }, HEARTBEAT_MS);
  }
  stop(): void {
    clearInterval(this.#timer);
    for (const s of this.sessions.values()) s.end('shutdown');
    this.#wss.close();
  }

  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.#wss.handleUpgrade(req, socket, head, (ws) => {
      // The reverse proxy is the only one that can reach this port, so its header is the address.
      const forwarded = req.headers['x-forwarded-for'];
      const ip = (typeof forwarded === 'string' ? forwarded.split(',').at(-1)!.trim() : undefined) ?? req.socket.remoteAddress ?? '';
      const s = new Sock(this.#core, ws, ip);
      this.sessions.set(s.id, s);
      ws.on('message', (data: Buffer, binary: boolean) => this.#message(s, ws, data, binary));
      ws.on('pong', () => (s.alive = true));
      ws.on('error', () => ws.terminate());
      ws.on('close', () => this.#closed(s));
    });
  }

  #closed(s: Sock): void {
    this.sessions.delete(s.id);
    if (s.player === undefined || this.#byPlayer.get(s.player) !== s) return;
    this.#byPlayer.delete(s.player);
    const host = s.host ?? this.#core.players.directory.get(s.player)?.host;
    if (host) this.#core.bus.send(host, 'player.detach', s.player);
  }

  /** Every second: an open socket whose avatar is simulated nowhere, because its host died or its message was lost. */
  rescue(): void {
    for (const [player, s] of this.#byPlayer) {
      const host = this.#core.players.directory.get(player)?.host;
      if (!s.open || s.entering || (host && host === s.host)) s.strays = 0;
      // Twice: a route and a presence may be on their way.
      else if (++s.strays > 1) this.#core.detached('enter again', this.enter(s, player));
    }
  }

  #message(s: Sock, ws: WebSocket, data: Buffer, binary: boolean): void {
    const now = performance.now();
    s.tokens = Math.min(s.tokens + ((now - s.refilled) / 1000) * RATE, BURST);
    s.refilled = now;
    s.alive = true;
    let m: ClientMessage;
    try {
      if (!binary || s.tokens < 1) throw new ProtocolError(binary ? 'too many messages' : 'text frame');
      s.tokens--;
      m = clientProtocol.decode(data);
      if (!s.hello && m.name !== 'hello') throw new ProtocolError('hello expected');
    } catch {
      s.send('error', { code: 'error.protocol', reload: false });
      ws.close(1008);
      return;
    }
    if (m.name === 'hello') {
      if (m.data.version !== PROTOCOL_VERSION) {
        s.send('error', { code: 'error.version', reload: true });
        ws.close(1000);
        return;
      }
      s.hello = true;
      s.send('hello', { version: PROTOCOL_VERSION, test: this.#core.config.testMode });
      return;
    }
    if (m.name === 'ping') return s.send('pong', m.data);
    const handler = this.#core.hooks.sessions.get(m.name);
    if (handler) {
      s.queue = s.queue.then(async () => {
        try {
          if (s.open) await handler(s, m.data as never);
        } catch (e) {
          this.#core.log('error', 'session handler failed', { message: m.name, error: String((e as Error).stack) });
          s.refuse('error.internal');
        }
      });
      return;
    }
    if (s.player === undefined) return s.refuse('error.notInWorld');
    if (s.host) this.#core.bus.send(s.host, 'player.intent', [s.player, m, 0]);
    else if (s.waiting.length < MAX_WAITING && m.name !== 'move') s.waiting.push(m);
  }

  async enter(s: Sock, player: number): Promise<void> {
    if (s.entering) return;
    s.entering = true;
    s.again = false;
    const { db, bus, zones, players, log } = this.#core;
    const other = this.#byPlayer.get(player);
    if (other && other !== s) other.end('replaced');
    this.#byPlayer.set(player, s);
    s.player = player;
    s.host = undefined;
    const until = performance.now() + ENTER_TIMEOUT_MS;
    try {
      while (s.open && performance.now() < until) {
        try {
          const host = players.directory.get(player)?.host;
          if (host && bus.peers.includes(host) && (await bus.call(host, 'player.attach', { player, gateway: bus.id }))) return;
          const { rows } = await db.query<{ x: number; y: number }>('SELECT x, y FROM players WHERE id = $1', [player]);
          if (!rows[0]) {
            this.#byPlayer.delete(player);
            s.player = undefined;
            return s.refuse('error.noPlayer');
          }
          const target = await zones.locate(zoneIdAt(rows[0].x, rows[0].y));
          await bus.call(target, 'player.enter', { player, gateway: bus.id }, 10_000);
          return;
        } catch (e) {
          log('warn', 'enter failed, trying again', { error: (e as Error).message });
          await new Promise((r) => setTimeout(r, 300));
        }
      }
      s.refuse('error.unavailable');
    } finally {
      s.entering = false;
      // Gone while we were entering: the avatar must not believe it is connected.
      const host = players.directory.get(player)?.host;
      // Unless another socket has taken over, or the closing of this one is still to come: those do it themselves.
      if (!s.open && host && !this.#byPlayer.has(player)) bus.send(host, 'player.detach', player);
      if (s.again && s.open && s.player === player) this.#core.detached('enter again', this.enter(s, player));
    }
  }
}
