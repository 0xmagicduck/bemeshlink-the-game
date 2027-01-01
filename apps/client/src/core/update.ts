import { type ReadonlySignal } from '@preact/signals';

const RELOADED = 'bml.reloaded';
/** Twice in less time, a reload does not help: the screen of the lot L says so. */
const AGAIN_MS = 60_000;
/** The server restarts, the line comes back, the new version arrives: for the player, one and the same interruption. */
const JUST_BACK_MS = 15_000;

/** Nothing kept by the browser may hold a player on an old version: start again from the network. */
async function forgetShell(): Promise<void> {
  for (const key of await caches.keys()) await caches.delete(key);
  for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
}

/** The service worker keeps the shell for when there is no network. See `sw.js` for its rules. */
export function keepShell(connection: ReadonlySignal<string>, /** A sheet is open, or something is being written */ busy: () => boolean): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  // `none`: the script itself never comes from the HTTP cache.
  const registered = navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  const look = (): void => void registered.then((r) => r?.update().catch(() => undefined));
  /** A new version has taken over from the one this page was opened with. */
  let old = false;
  let back = 0;
  const renew = (): void => {
    if (old && !busy() && (document.visibilityState === 'hidden' || performance.now() - back < JUST_BACK_MS)) location.reload();
  };
  // Each worker keeps one version: if it is that of the page, the page came from the network and is already the new one.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The former copy may still be there at this moment: the last one made is that of the worker that took over.
    void caches.keys().then((versions) => {
      old = versions.at(-1) !== document.querySelector<HTMLMetaElement>('meta[name=version]')!.content;
      renew();
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    look();
    renew();
  });
  connection.subscribe((state) => {
    // The server comes back: perhaps with a new version.
    if (state === 'online') {
      back = performance.now();
      look();
      renew();
    }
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
