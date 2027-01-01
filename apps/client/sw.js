/**
 * Keeps the shell of the game for when there is no network. The build replaces VERSION and FILES (`vite.config.ts`).
 *
 * Nobody stays on an old version: the page always comes from the network when there is one, and asks for files whose name
 * changes with their content. The copy serves only when the network does not answer. A new worker takes over at once and
 * erases the copies of the former one. The game itself (/ws, /api) never goes through here.
 */
const VERSION = '__VERSION__';
const FILES = /** @type {string[]} */ (['__FILES__']);
const SHELL = '/index.html';
const SLOW_MS = 4000;
/** A server may say `Vary: Origin`, and a module asks with an origin: it is the same file. */
const find = (request) => caches.match(request, { ignoreVary: true });

addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      // `reload`: not what the HTTP cache of the browser remembers.
      await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
      await skipWaiting();
    })(),
  );
});
addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
      await clients.claim();
    })(),
  );
});

/** The network first; the copy if it fails, or takes too long. */
async function fresh(request, copy) {
  const kept = find(copy);
  const network = fetch(request);
  // A server that is down answers 502 through its proxy: the copy is better.
  const good = network.then((answer) => (answer.status < 500 ? answer : Promise.reject(new Error(String(answer.status)))));
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(() => kept);
  try {
    return (await Promise.race([good, slow])) ?? (await network);
  } catch {
    return (await kept) ?? network;
  }
}

addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname === '/ws' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') return event.respondWith(fresh(request, SHELL));
  // Their name is their content: the copy is always right.
  if (url.pathname.startsWith('/assets/')) return event.respondWith(find(request).then((kept) => kept ?? fetch(request)));
  event.respondWith(fresh(request, request));
});
