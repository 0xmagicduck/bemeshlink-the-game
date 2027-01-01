import { type ReadonlySignal } from '@preact/signals';

const RELOADED = 'bml.reloaded';
/** Twice in less time, a reload does not help: the screen of the lot L says so. */
const AGAIN_MS = 60_000;

/** Nothing kept by the browser may hold a player on an old version: start again from the network. */
async function forgetShell(): Promise<void> {
  for (const key of await caches.keys()) await caches.delete(key);
  for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
}

/** The service worker keeps the shell for when there is no network. See `sw.js` for its rules. */
export function keepShell(connection: ReadonlySignal<string>): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  // `none`: the script itself never comes from the HTTP cache.
  const registered = navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  connection.subscribe((state) => {
    // The server comes back: perhaps with a new version, whose shell is worth keeping.
    if (state === 'online') void registered.then((r) => r?.update().catch(() => undefined));
    // The server speaks another protocol. Nothing can be lost: it holds the whole game.
    if (state !== 'outdated') return;
    const last = Number(sessionStorage.getItem(RELOADED) ?? 0);
    void forgetShell()
      .catch(() => undefined)
      .then(() => {
        if (Date.now() - last < AGAIN_MS) return;
        sessionStorage.setItem(RELOADED, String(Date.now()));
        location.reload();
      });
  });
}
