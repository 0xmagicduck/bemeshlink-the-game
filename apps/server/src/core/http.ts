import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import type { Core } from './core.ts';

type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => void | Promise<void>;

/** PostgreSQL or Valkey that does not answer by then is as good as dead. */
const HEALTH_MS = 2000;

const pathOf = (req: IncomingMessage): string => req.url?.split('?')[0] ?? '';
/** A real answer: the proxy takes a silent cut for the death of this process. */
export const refuseUpgrade = (socket: Duplex, status: string): void => void socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

/** `/ws`, `/healthz`, `/metrics` and the endpoints of the modules under `/api/<lot>/`. The client files are served by Vite or Caddy. */
export class Http {
  #core: Core;
  #server: Server;
  routes = new Map<string, Handler>();

  constructor(core: Core) {
    this.#core = core;
    this.#server = createServer((req, res) => void this.#handle(req, res));
    this.#server.on('upgrade', (req, socket, head) => {
      // Node has just taken its own listeners off: without these two precautions, any failure here ends the process.
      socket.on('error', () => socket.destroy());
      try {
        // Cut without an answer, the proxy tries the other process.
        if (core.stopping) socket.destroy();
        else if (pathOf(req) !== '/ws') refuseUpgrade(socket, '404 Not Found');
        else core.gateway.upgrade(req, socket, head);
      } catch (e) {
        core.log('error', 'upgrade failed', { error: String((e as Error).stack) });
        socket.destroy();
      }
    });
  }
  listen(): Promise<number> {
    const { host, port } = this.#core.config;
    return new Promise((resolve, reject) => {
      this.#server.once('error', reject);
      this.#server.listen(port, host, () => resolve((this.#server.address() as AddressInfo).port));
    });
  }
  async close(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise((r) => this.#server.close(r));
  }

  async #handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const path = pathOf(req);
      const url = URL.parse(`http://x${req.url}`);
      // A path that needs cleaning (`/api/..\metrics`) is refused: the proxy may have read another one in it.
      if (url?.pathname !== path) return void res.writeHead(400).end();
      if (path === '/healthz') return await this.#health(res);
      if (path === '/metrics') return this.#metrics(req, res, url);
      const handler = this.routes.get(`${req.method === 'HEAD' ? 'GET' : req.method} ${path}`) ?? this.#prefix(req.method ?? '', path);
      if (!handler) return void res.writeHead(404).end();
      await handler(req, res, url);
    } catch (e) {
      this.#core.log('error', 'http handler failed', { path: pathOf(req), error: String((e as Error).stack) });
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  }
  /** A route ending with a slash answers for everything below. */
  #prefix(method: string, path: string): Handler | undefined {
    for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1)) {
      const handler = this.routes.get(`${method} ${path.slice(0, at + 1)}`);
      if (handler) return handler;
    }
    return undefined;
  }
  async #health(res: ServerResponse): Promise<void> {
    // At once when it stops, so that the proxy sends nobody here any more.
    const answers = this.#core.stopping ? Promise.resolve(false) : Promise.all([this.#core.db.query('SELECT 1'), this.#core.bus.valkey.ping()]).then(() => !this.#core.stopping, () => false);
    const ok = await Promise.race([answers, new Promise<boolean>((done) => setTimeout(done, HEALTH_MS, false).unref())]);
    res.writeHead(ok ? 200 : 503, { 'content-type': 'text/plain' }).end(ok ? 'ok' : 'unavailable');
  }
  /**
   * Never public: from the machine itself, or with the token. Totals only, never an id, a name or a place.
   * `?ticks=<n>` looks at the last n ticks instead of the last minute.
   */
  #metrics(req: IncomingMessage, res: ServerResponse, url: URL): void {
    const { config, tick, ticks, world, gateway, hooks, persistence, bus } = this.#core;
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') && !req.headers['x-forwarded-for'];
    if (config.metricsToken ? req.headers.authorization !== `Bearer ${config.metricsToken}` : !local) return void res.writeHead(403).end();
    const last = Math.max(Number(url.searchParams.get('ticks')) || 600, 1);
    const spread = (name: string, list: number[]): Record<string, number> => {
      const sorted = list.slice(-last).toSorted((a, b) => a - b);
      return Object.fromEntries(Object.entries({ p50: 0.5, p95: 0.95, p99: 0.99, max: 1 }).map(([q, at]) => [`${name}_${q}`, sorted[Math.floor((sorted.length - 1) * at)] ?? 0]));
    };
    const memory = process.memoryUsage();
    const cpu = process.cpuUsage();
    const values: Record<string, number> = {
      ...spread('tick_ms', ticks.ms), ...spread('loop_delay_ms', ticks.blocked), ticks_total: tick, cpu_seconds_total: (cpu.user + cpu.system) / 1e6, rss_bytes: memory.rss, heap_bytes: memory.heapUsed,
      players: world.players.size, sessions: gateway.sessions.size, zones: world.zones.size, entities: world.entities.size, processes: bus.peers.length, sent_bytes_total: gateway.sent, flush_ms: persistence.lastMs, flush_pending: persistence.pending,
    };
    for (const [name, read] of hooks.gauges) values[name] = read();
    res.writeHead(200, { 'content-type': 'text/plain' }).end(Object.entries(values).map(([k, v]) => `bml_${k} ${v}\n`).join(''));
  }
}
