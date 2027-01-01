import { expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { type Vec, ZONE_TILES, lonLatToTile, zoneIdAt, zoneOf } from '../../packages/shared/src/index.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
declare const bml: { world: { tile(x: number, y: number): { object: number } | undefined } };

test('a door opens on a house, and a ramp leads under the ground', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = new Player(await context.newPage());
  const shot = (what: string): Promise<Buffer> => p.page.screenshot({ path: info.outputPath(`${what}.png`) });
  await p.enter();
  const at = lonLatToTile({ lon: 4.3517, lat: 50.8466 });
  const cell = zoneOf(zoneIdAt(at.x, at.y));
  // Where the provisional generator puts its house and its ramp.
  const middle = { x: (cell.x + 0.5) * ZONE_TILES, y: (cell.y + 0.5) * ZONE_TILES };
  await p.teleport({ x: middle.x + 6, y: middle.y + 1 });
  const door = await p.page.evaluate(({ m, id }): Vec | undefined => {
    for (let y = -6; y < 6; y++) for (let x = -6; x < 6; x++) if (bml.world.tile(m.x + x, m.y + y)?.object === id) return { x: m.x + x, y: m.y + y };
    return undefined;
  }, { m: middle, id: content.objects.need('door-closed').id });
  await p.teleport({ x: door!.x + 0.5, y: door!.y + 0.5 + (door!.y > middle.y ? 1.5 : -1.5) });
  const main = (name: string) => p.page.getByRole('button', { name, exact: true });
  await expect(main('Ouvrir')).toBeVisible();
  await shot('house-closed');
  await main('Ouvrir').tap();
  await expect(main('Fermer')).toBeVisible();
  const inwards = door!.y > middle.y ? 'ArrowUp' : 'ArrowDown';
  await p.page.keyboard.down(inwards);
  await p.page.waitForTimeout(700);
  await p.page.keyboard.up(inwards);
  await expect.poll(async () => Math.abs((await p.position()).y - middle.y)).toBeLessThan(2);
  await shot('house-inside');

  await p.teleport({ x: middle.x + 8.5, y: middle.y + 1.5 });
  await main('Descendre').tap();
  await expect.poll(async () => (await p.position()).level).toBe(-1);
  await p.page.waitForTimeout(1500);
  await shot('gallery');
  await main('Monter').tap();
  await expect.poll(async () => (await p.position()).level).toBe(0);
  // Still on the air otherwise: the next spec would be heard by this player.
  await context.close();
});
