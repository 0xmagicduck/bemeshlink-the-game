import { expect, test } from '@playwright/test';
import { type ClientMessages, PROTOCOL_VERSION, ZONE_TILES, blurPosition, clientProtocol, lonLatToTile, serverProtocol, zoneIdAt } from '../../packages/shared/src/index.ts';

const HOME = { latitude: 50.846_712, longitude: 4.352_345 };

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

test('a shared location never leaves the browser: only a random point of its cell does', async ({ browser }) => {
  const context = await browser.newContext({ geolocation: HOME, permissions: ['geolocation'] });
  const page = await context.newPage();
  const sent: ClientMessages['spawn.choose'][] = [];
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url() + (r.postData() ?? '')));
  page.on('websocket', (ws) =>
    ws.on('framesent', ({ payload }) => {
      const m = clientProtocol.decode(payload as Buffer);
      if (m.name === 'spawn.choose') sent.push(m.data);
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Jouer' }).click();
  // The explanation comes first; the browser asks only after the button.
  await expect(page.getByText('reste sur cet appareil')).toBeVisible();
  expect(sent).toHaveLength(0);
  await page.getByRole('button', { name: 'Apparaître près de chez moi' }).click();
  await page.getByRole('navigation', { name: 'Panneaux' }).waitFor();
  const real = lonLatToTile({ lon: HOME.longitude, lat: HOME.latitude });
  expect(sent).toHaveLength(1);
  const { pos } = sent[0]!;
  expect(zoneIdAt(pos.x, pos.y)).toBe(zoneIdAt(real.x, real.y));
  // A whole tile drawn at random: the fraction of the real position is gone.
  expect([pos.x % 1, pos.y % 1]).toEqual([0, 0]);
  expect(blurPosition({ lon: HOME.longitude, lat: HOME.latitude }, () => 0)).not.toEqual(pos);
  expect(requests.filter((r) => /50[.,]8467|4[.,]3523/.test(r))).toEqual([]);
  await context.close();
});

test('a refusal leads to a manual choice', async ({ browser }) => {
  const context = await browser.newContext({ permissions: [], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Jouer' }).tap();
  await page.getByRole('button', { name: 'Apparaître près de chez moi' }).tap();
  await expect(page.getByRole('alert')).toContainText('Choisissez une ville');
  // The list names the place the map shows.
  await expect(page.getByLabel('Ville').locator('option:checked')).toHaveText('Bruxelles');
  await page.getByRole('button', { name: 'Apparaître ici' }).tap();
  await page.getByRole('navigation', { name: 'Panneaux' }).waitFor();
  await context.close();
});

test('the map chooses a cell, by finger or by key, and only a random point of it is sent', async ({ browser }) => {
  // The game is loaded twice, and its map pictures are drawn on demand by one thread of the server.
  test.setTimeout(240_000);
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    const page = await (await browser.newContext({ permissions: [], viewport: { width, height } })).newPage();
    const sent: ClientMessages['spawn.choose'][] = [];
    page.on('websocket', (ws) =>
      ws.on('framesent', ({ payload }) => {
        const m = clientProtocol.decode(payload as Buffer);
        if (m.name === 'spawn.choose') sent.push(m.data);
      }),
    );
    await page.goto('/');
    if (process.env.BML_CAPTURES) await page.screenshot({ path: `${process.env.BML_CAPTURES}/title-${width}.png` });
    await page.getByRole('button', { name: 'Jouer' }).click();
    await expect(page.getByText('reste sur cet appareil')).toBeVisible();
    if (process.env.BML_CAPTURES) await page.screenshot({ path: `${process.env.BML_CAPTURES}/arrival-${width}.png` });
    await page.getByRole('button', { name: 'Choisir une ville' }).click();
    await page.getByLabel('Ville').selectOption('Liège');
    const map = page.getByRole('application');
    // Two cells to the east at the closest scale: a cell is 128 pixels wide there, a step 64.
    await map.focus();
    for (const key of ['+', '+', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
    await expect.poll(() => map.locator('img').evaluateAll((all) => all.length > 3 && all.every((i) => (i as HTMLImageElement).naturalWidth > 0)), { timeout: 90_000 }).toBe(true);
    if (process.env.BML_CAPTURES) await page.screenshot({ path: `${process.env.BML_CAPTURES}/map-${width}.png` });
    await page.getByRole('button', { name: 'Apparaître ici' }).click();
    await page.getByRole('navigation', { name: 'Panneaux' }).waitFor();
    const city = lonLatToTile({ lon: 5.5797, lat: 50.6326 });
    expect(zoneIdAt(sent[0]!.pos.x, sent[0]!.pos.y)).toBe(zoneIdAt(city.x + 2 * ZONE_TILES, city.y));
    expect([sent[0]!.pos.x % 1, sent[0]!.pos.y % 1]).toEqual([0, 0]);
    await page.context().close();
  }
});

test('a suspended guest reads until when and why, and keeps the key of his character', async ({ page }) => {
  const asked: string[] = [];
  const UNTIL = Date.now() + 9 * 24 * 3_600_000;
  await page.addInitScript(() => localStorage.setItem('bml.token', 'the-only-key'));
  await page.routeWebSocket('**/ws', (ws) =>
    ws.onMessage((payload) => {
      const m = clientProtocol.decode(payload as Buffer);
      if (m.name !== 'ping') asked.push(m.name);
      if (m.name === 'hello') ws.send(Buffer.from(serverProtocol.encode('hello', { version: PROTOCOL_VERSION, test: false })));
      if (m.name !== 'session.resume') return;
      ws.send(Buffer.from(serverProtocol.encode('session.suspended', { name: 'Nomad-12345', guest: true, until: UNTIL, why: 'Insultes répétées' })));
      ws.send(Buffer.from(serverProtocol.encode('error', { code: 'error.banned', reload: false })));
    }),
  );
  await page.goto('/');
  await page.waitForTimeout(5000);
  // Still there once a toast would have gone.
  await expect(page.getByRole('alert')).toContainText(`Nomad-12345 est suspendu jusqu’au ${new Date(UNTIL).toLocaleDateString('fr', { dateStyle: 'long' })}`);
  await expect(page.getByRole('alert')).toContainText('Insultes répétées');
  if (process.env.BML_CAPTURES) for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${process.env.BML_CAPTURES}/suspended-${width}.png` });
  }
  // Nothing to press that would do nothing.
  await expect(page.getByRole('button', { name: 'Jouer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Prendre un autre compte' }).click();
  await page.getByRole('dialog', { name: 'Laisser ce personnage ?' }).getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('heading', { name: 'Reprendre votre partie' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await expect(page.getByRole('heading', { name: 'Supprimer ce compte' })).toBeFocused();
  expect(asked).toEqual(['hello', 'session.resume']);
  expect(await page.evaluate(() => localStorage.getItem('bml.token'))).toBe('the-only-key');
});
