import { defineConfig } from 'vite';

const server = process.env.BML_SERVERS?.split(',')[0] ?? 'http://127.0.0.1:7410';
const proxy = { '/ws': { target: server, ws: true }, '/api': { target: server } };

/** In development the client talks to the first process; the second one is reached through the bus. */
export default defineConfig({
  root: import.meta.dirname,
  // Served at the root, unchanged: icons, logo, sharing image.
  publicDir: '../../assets/brand',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  server: { port: Number(process.env.BML_CLIENT_PORT ?? 7420), strictPort: true, host: '127.0.0.1', proxy },
  preview: { port: Number(process.env.BML_CLIENT_PORT ?? 7420), strictPort: true, host: '127.0.0.1', proxy },
  build: { target: 'es2023', chunkSizeWarningLimit: 1000, /* The content policy refuses data: URLs. */ assetsInlineLimit: 0 },
});
