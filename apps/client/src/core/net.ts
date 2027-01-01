import { type ClientMessageName, type ClientMessages, PROTOCOL_VERSION, type ServerMessageName, type ServerMessages, clientProtocol, serverProtocol } from '@bml/shared';
import { signal } from '@preact/signals';
import { lang } from './i18n.ts';

const TOKEN = 'bml.token';
type Handler = (data: never) => void;

/** The socket: opens, resumes the session by itself, and hands each message to those who asked for it. */
export class Net {
  readonly connection = signal<'connecting' | 'online' | 'offline' | 'outdated' | 'ended'>('connecting');
  readonly session = signal<ServerMessages['session.ok'] | undefined>(undefined);
  readonly test = signal(false);
  #ws: WebSocket | undefined;
  #handlers = new Map<string, Handler[]>();
  #retry = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.on('hello', ({ test }) => {
      this.test.value = test;
      this.#retry = 0;
      this.connection.value = 'online';
      const token = localStorage.getItem(TOKEN);
      if (token) this.send('session.resume', { token });
    });
    this.on('session.ok', (session) => {
      if (session.token) localStorage.setItem(TOKEN, session.token);
      this.session.value = session;
    });
    this.on('error', ({ code, reload }) => {
      if (reload) this.connection.value = 'outdated';
      if (code === 'error.sessionExpired') this.forget();
    });
    this.on('session.ended', ({ reason }) => {
      // A restart is not an end: we come back by ourselves.
      if (reason === 'shutdown') return;
      if (reason === 'logout' || reason === 'deleted') this.forget();
      this.connection.value = 'ended';
    });
    // A phone that wakes up should not wait for the next attempt.
    addEventListener('online', () => this.#now());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.#now());
  }
  #now(): void {
    if (this.connection.peek() === 'offline') this.connect();
  }

  get hasToken(): boolean {
    return localStorage.getItem(TOKEN) !== null;
  }
  forget(): void {
    localStorage.removeItem(TOKEN);
    this.session.value = undefined;
  }

  connect(): void {
    clearTimeout(this.#timer);
    this.#ws?.close();
    this.connection.value = 'connecting';
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.binaryType = 'arraybuffer';
    this.#ws = ws;
    ws.addEventListener('open', () => this.send('hello', { version: PROTOCOL_VERSION, lang: lang.peek() }));
    ws.addEventListener('message', (e: MessageEvent<ArrayBuffer>) => {
      if (ws !== this.#ws) return;
      for (const m of serverProtocol.decodeAll(new Uint8Array(e.data))) for (const h of this.#handlers.get(m.name) ?? []) h(m.data as never);
    });
    ws.addEventListener('close', () => {
      if (ws !== this.#ws) return;
      const state = this.connection.peek();
      if (state === 'outdated' || state === 'ended') return;
      this.connection.value = 'offline';
      // 0.5 s, 1, 2, 4, 8, with some noise so that everyone does not come back at once after a restart.
      const delay = Math.min(500 * 2 ** this.#retry++, 8000) * (0.7 + Math.random() * 0.6);
      this.#timer = setTimeout(() => this.connect(), delay);
    });
  }

  on<K extends ServerMessageName>(name: K, handler: (data: ServerMessages[K]) => void): void {
    const list = this.#handlers.get(name);
    if (list) list.push(handler as Handler);
    else this.#handlers.set(name, [handler as Handler]);
  }
  /** Dropped when the socket is not open: an intent has no meaning later. */
  send<K extends ClientMessageName>(name: K, data: ClientMessages[K]): void {
    // The stored token is the only key of a guest (suspended, or the server failed): a new one would erase it.
    const token = name === 'session.guest' && localStorage.getItem(TOKEN);
    if (token) return this.send('session.resume', { token });
    if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(clientProtocol.encode(name, data));
  }
  /** Tests: cut the line without saying goodbye. */
  drop(): void {
    this.#ws?.close();
  }
}
