import { expect, test } from '@playwright/test';
import { BRUSSELS, doorNear, find } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

test('a door opens on a house, and a ramp leads under the ground', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = new Player(await context.newPage());
  const shot = (what: string): Promise<Buffer> => p.page.screenshot({ path: info.outputPath(`${what}.png`) });
  await p.enter();
  const door = await doorNear(BRUSSELS);
  await p.teleport({ x: door.x + 0.5, y: door.y + 2 });
  const main = (name: string) => p.page.getByRole('button', { name, exact: true });
  await expect(main('Ouvrir')).toBeVisible();
  await shot('house-closed');
  await main('Ouvrir').tap();
  await expect(main('Fermer')).toBeVisible();
  await p.page.keyboard.down('ArrowUp');
  await expect.poll(async () => (await p.position()).y).toBeLessThan(door.y);
  await p.page.keyboard.up('ArrowUp');
  await shot('house-inside');

  const mouth = await find(p, 'cave', -1, BRUSSELS);
  await p.teleport({ x: mouth.x + 1.5, y: mouth.y + 0.5 });
  await main('Descendre').tap();
  await expect.poll(async () => (await p.position()).level).toBe(-1);
  await p.page.waitForTimeout(1500);
  await shot('gallery');
  await main('Monter').tap();
  await expect.poll(async () => (await p.position()).level).toBe(0);
  // Still on the air otherwise: the next spec would be heard by this player.
  await context.close();
});
