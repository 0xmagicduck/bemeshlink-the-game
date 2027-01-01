import { type Page, expect, test } from '@playwright/test';
import { ports } from '../../tools/ports.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
type Box = { x: number; y: number; width: number; height: number };
declare const bml: { scene: { layer(z: number): { children: { visible: boolean; text?: string; getBounds(): Box }[] } }; net: { drop(): void } };

const names = (page: Page): Promise<Box[]> =>
  page.evaluate(() => bml.scene.layer(400).children.filter((c) => c.visible && c.text).map((c) => (({ x, y, width, height }) => ({ x, y, width, height }))(c.getBounds())));

test('the names of players who stand together do not overlap', async ({ browser }) => {
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 480, height: 480 } })));
  const players = await Promise.all(contexts.map(async (c) => new Player(await c.newPage())));
  await Promise.all(players.map((p) => p.enter('Namur')));
  const at = await players[0]!.position();
  await Promise.all(players.map((p, i) => p.teleport({ x: at.x + i * 0.6, y: at.y })));
  await expect.poll(async () => (await names(players[0]!.page)).length).toBe(2);
  const [a, b] = (await names(players[0]!.page)) as [Box, Box];
  expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height - 4 && b.y < a.y + a.height - 4).toBe(false);
  await Promise.all(contexts.map((c) => c.close()));
});

test('a phone walks with one thumb and acts with the other; the line drops and comes back', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = new Player(await context.newPage());
  await p.enter();
  await p.page.getByRole('button', { name: 'Sac' }).tap();
  await p.page.getByRole('button', { name: 'Bois, 5' }).tap();
  await p.page.getByRole('button', { name: 'Jeter' }).tap();
  await p.page.getByRole('button', { name: 'Fermer' }).tap();
  const act = p.page.getByRole('button', { name: 'Ramasser' });
  await expect(act).toBeVisible();
  // The button comes down to the thumb once the sheet has folded.
  await expect(p.page.locator('.sheet')).toHaveCount(0);
  const box = (await act.boundingBox())!;
  const touch = await context.newCDPSession(p.page);
  const thumb = { x: 120, y: 420, id: 1 };
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...thumb, x: 140 }] });
  const other = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 2 };
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...thumb, x: 140 }, other] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...thumb, x: 140 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(act).toHaveCount(0);

  const id = await p.id();
  await context.setOffline(true);
  await p.page.evaluate(() => bml.net.drop());
  await expect(p.page.getByText('Votre appareil n’a plus de réseau.')).toBeVisible();
  // The map and the controls stay there.
  await expect(p.page.getByRole('button', { name: 'Sac' })).toBeVisible();
  await context.setOffline(false);
  await expect(p.page.getByText('Votre appareil n’a plus de réseau.')).toHaveCount(0);
  await p.ready();
  expect(await p.id()).toBe(id);
  await context.close();
});

test('installable, kept for when there is no network, and never an old version when there is one', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json() as Promise<{ icons: { src: string; purpose?: string }[]; start_url: string; display: string }>);
  expect(manifest).toMatchObject({ start_url: '/', display: 'standalone' });
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const { src } of manifest.icons) expect((await page.request.get(src)).headers()['content-type']).toMatch(/^image\//);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Personne au bout du fil' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Jouer' })).toBeEnabled({ timeout: 20_000 });

  // A new version is published: the next page is the new one, although the worker holds the former.
  await context.route('/', async (route) => route.fulfill({ contentType: 'text/html', body: '<title>Version suivante</title>' }));
  await page.goto('/');
  await expect(page).toHaveTitle('Version suivante');
  await context.close();
});

test('the kit is used with the keyboard alone, and with the mouse', async ({ page }) => {
  // The page of the kit exists in development only.
  const { createServer } = await import('vite');
  process.env.BML_CLIENT_PORT = String(ports.client + 1);
  const vite = await createServer({ configFile: 'apps/client/vite.config.ts', logLevel: 'error' });
  await vite.listen();
  try {
    await page.goto(`http://127.0.0.1:${ports.client + 1}/kit`);
    const key = (k: string): Promise<void> => page.keyboard.press(k);
    const cell = (group: string, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true });
    await cell('Rangement', 'Bois, 24').focus();
    await key('Enter');
    await expect(cell('Rangement', 'Bois, 24')).toHaveAttribute('aria-pressed', 'true');
    await key('ArrowDown');
    await key('ArrowRight');
    await key('Enter');
    await expect(cell('Rangement', 'Case vide 1')).toBeVisible();
    await expect(cell('Rangement', 'Bois, 24')).toBeFocused();
    // One stop of the Tab key per grid, then a change of mind.
    await key('Tab');
    await expect(cell('À portée de main', 'Gourde, 1')).toBeFocused();
    await key('Enter');
    await key('Escape');
    await expect(cell('À portée de main', 'Gourde, 1')).toHaveAttribute('aria-pressed', 'false');
    // From one grid to the other.
    await cell('Rangement', 'Biscuit, 3').dragTo(cell('À portée de main', 'Case vide 4'));
    await expect(cell('À portée de main', 'Biscuit, 3')).toBeVisible();

    await page.getByRole('tab', { name: 'Rangement' }).focus();
    await key('ArrowRight');
    await expect(page.getByRole('tabpanel')).toContainText('encore 40 s');
    await expect(page.getByLabel('Indicatif')).toHaveAccessibleDescription('Quelqu’un porte déjà cet indicatif. Choisissez-en un autre.');

    await page.getByRole('button', { name: 'Démonter le relais' }).focus();
    await key('Enter');
    await expect(page.getByRole('dialog', { name: 'Démonter le relais ?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Annuler' }).last()).toBeFocused();
    await key('Escape');
    await expect(page.getByText('Le relais reste en place.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Démonter le relais' })).toBeFocused();
  } finally {
    await vite.close();
  }
});
