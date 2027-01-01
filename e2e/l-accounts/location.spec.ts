import { expect, test } from '@playwright/test';
import { type ClientMessages, PROTOCOL_VERSION, blurPosition, clientProtocol, lonLatToTile, serverProtocol, zoneIdAt } from '../../packages/shared/src/index.ts';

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
  await page.getByRole('button', { name: 'Apparaître ici' }).tap();
  await page.getByRole('navigation', { name: 'Panneaux' }).waitFor();
  await context.close();
});

test('a suspended guest who presses Play keeps the key of his character', async ({ page }) => {
  const asked: string[] = [];
  await page.addInitScript(() => localStorage.setItem('bml.token', 'the-only-key'));
  await page.routeWebSocket('**/ws', (ws) =>
    ws.onMessage((payload) => {
      const m = clientProtocol.decode(payload as Buffer);
      if (m.name !== 'ping') asked.push(m.name);
      if (m.name === 'hello') ws.send(Buffer.from(serverProtocol.encode('hello', { version: PROTOCOL_VERSION, test: false })));
      if (m.name === 'session.resume') ws.send(Buffer.from(serverProtocol.encode('error', { code: 'error.banned', reload: false })));
      if (m.name === 'session.guest') ws.send(Buffer.from(serverProtocol.encode('session.ok', { account: 1, name: 'x', guest: true, role: 'player', spawned: false, token: 'another' })));
    }),
  );
  await page.goto('/');
  await page.waitForTimeout(5000);
  // Still there once a toast would have gone.
  await expect(page.getByRole('alert')).toContainText('Ce compte est suspendu');
  await page.getByRole('button', { name: 'Jouer' }).click();
  await expect.poll(() => asked.length).toBe(3);
  expect(asked).toEqual(['hello', 'session.resume', 'session.resume']);
  expect(await page.evaluate(() => localStorage.getItem('bml.token'))).toBe('the-only-key');
});
