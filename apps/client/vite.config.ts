import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Plugin, defineConfig } from 'vite';

const server = process.env.BML_SERVERS?.split(',')[0] ?? 'http://127.0.0.1:7410';
const proxy = { '/ws': { target: server, ws: true }, '/api': { target: server } };

const here = (file: string): string => readFileSync(join(import.meta.dirname, file), 'utf8');
/** From `assets/brand`: what an installed game shows before it has reached the network. */
const KEPT_IMAGES = ['/logo.svg', '/icon.svg', '/icon-192.png'];

/** What a browser looks for at the root under a fixed name: the manifest, the tab icon, and the service worker with the list of what it keeps. */
const rootFiles = (): Plugin => ({
  name: 'root-files',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const type = { '/manifest.webmanifest': 'application/manifest+json', '/favicon.svg': 'image/svg+xml' }[req.url ?? ''];
      if (!type) return next();
      res.setHeader('Content-Type', type);
      res.end(here(req.url!));
    });
  },
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const files = Object.entries(bundle).map(([name, file]) => [`/${name}`, file.type === 'chunk' ? file.code : file.source] as const);
      for (const name of ['manifest.webmanifest', 'favicon.svg']) this.emitFile({ type: 'asset', fileName: name, source: here(name) });
      const version = createHash('sha256');
      for (const [name, source] of files) version.update(name).update(source);
      const name = `bml-${version.digest('hex').slice(0, 16)}`;
      // The page knows which version it is, to see that a newer one has come (`update.ts`).
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('no index.html in the build');
      page.source = String(page.source).replace('__VERSION__', name);
      // `woff` is for browsers older than those the game runs on.
      const kept = [...files.map(([name]) => name).filter((name) => !name.endsWith('.woff')), '/manifest.webmanifest', '/favicon.svg', ...KEPT_IMAGES];
      const source = here('sw.js').replace('__VERSION__', name).replace("['__FILES__']", JSON.stringify(kept));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  },
});

const jsx = { runtime: 'automatic', importSource: 'preact' } as const;

/** In development the client talks to the first process; the second one is reached through the bus. */
export default defineConfig({
  root: import.meta.dirname,
  // Served at the root, unchanged: icons, logo, sharing image.
  publicDir: '../../assets/brand',
  plugins: [rootFiles()],
  oxc: { jsx },
  // The dependency scan does not read `oxc`: without this, it looks for React.
  optimizeDeps: { rolldownOptions: { transform: { jsx } } },
  server: { port: Number(process.env.BML_CLIENT_PORT ?? 7420), strictPort: true, host: '127.0.0.1', proxy },
  preview: { port: Number(process.env.BML_CLIENT_PORT ?? 7420), strictPort: true, host: '127.0.0.1', proxy },
  build: { target: 'es2023', chunkSizeWarningLimit: 1000, /* The content policy refuses data: URLs. */ assetsInlineLimit: 0 },
});
