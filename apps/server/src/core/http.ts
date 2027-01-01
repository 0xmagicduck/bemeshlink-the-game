import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Core } from './core.ts';

type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => void | Promise<void>;

/** `/ws`, `/healthz`, `/metrics` and the endpoints of the modules under `/api/<lot>/`. The client files are served by Vite or Caddy. */
export class Http {
  #core: Core;
  #server: Server;
  routes = new Map<string, Handler>();

  constructor(core: Core) {
    this.#core = core;
    this.#server = createServer((req, res) => void this.#handle(req, res));
    this.#server.on('upgrade', (req, socket, head) => {
      if (new URL(req.url ?? '/', 'http://x').pathname === '/ws' && !core.stopping) core.gateway.upgrade(req, socket, head);
      else socket.destroy();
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
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/healthz') return await this.#health(res);
      if (url.pathname === '/metrics') return this.#metrics(req, res);
      const handler = this.routes.get(`${req.method === 'HEAD' ? 'GET' : req.method} ${url.pathname}`) ?? this.#prefix(req.method ?? '', url.pathname);
      if (!handler) return void res.writeHead(404).end();
      await handler(req, res, url);
    } catch (e) {
      this.#core.log('error', 'http handler failed', { path: req.url?.split('?')[0], error: String((e as Error).stack) });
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
    const ok = await Promise.all([this.#core.db.query('SELECT 1'), this.#core.bus.valkey.ping()]).then(() => !this.#core.stopping, () => false);
    res.writeHead(ok ? 200 : 503, { 'content-type': 'text/plain' }).end(ok ? 'ok' : 'unavailable');
  }
  /** Never public: from the machine itself, or with the token. */
  #metrics(req: IncomingMessage, res: ServerResponse): void {
    const { config, tickTimes, world, gateway, hooks, persistence } = this.#core;
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') && !req.headers['x-forwarded-for'];
    if (config.metricsToken ? req.headers.authorization !== `Bearer ${config.metricsToken}` : !local) return void res.writeHead(403).end();
    const sorted = tickTimes.toSorted((a, b) => a - b);
    const at = (q: number): number => sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
    const values: Record<string, number> = {
      tick_ms_p50: at(0.5), tick_ms_p95: at(0.95), players: world.players.size, sessions: gateway.sessions.size, zones: world.zones.size, entities: world.entities.size, flush_ms: persistence.lastMs, rss_bytes: process.memoryUsage.rss(),
    };
    for (const [name, read] of hooks.gauges) values[name] = read();
    res.writeHead(200, { 'content-type': 'text/plain' }).end(Object.entries(values).map(([k, v]) => `bml_${k} ${v}\n`).join(''));
  }
}
