import { type BrowserContextOptions, expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { ZONE_TILES } from '../../packages/shared/src/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(200_000);
test.use({ actionTimeout: 15_000 });

const item = (key: string): number => content.items.need(key).id;
const shots = process.env.BML_SHOTS;
type Bml = { world: { predicted: { level: number }; entities: Map<number, { kind: string; shown: { x: number; y: number } }> } };
const sizes: [string, BrowserContextOptions][] = [['1440', { viewport: { width: 1440, height: 900 } }], ['390', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]];

for (const [size, context] of sizes) test(`a cage, a track, a drill and a flooded gallery answer to the hand at ${size}`, async ({ browser }, info) => {
  const ada = new Player(await (await browser.newContext({ ...context, locale: 'fr-BE' })).newPage());
  const problems: string[] = [];
  ada.page.on('pageerror', (e) => problems.push(e.message));
  const picture = async (name: string): Promise<void> => {
    await ada.page.waitForTimeout(500);
    await ada.page.screenshot({ path: shots ? `${shots}/${size}-${name}.png` : info.outputPath(`${name}.png`) });
  };
  const act = async (label: string): Promise<void> => {
    const main = ada.page.locator('.main-action');
    await expect(main).toBeVisible();
    if ((await main.getAttribute('aria-label')) === label) return void (await main.click());
    await ada.page.locator('.more').click();
    await ada.page.locator('.menu').getByRole('menuitem', { name: label, exact: true }).click();
  };
  const level = (): Promise<number> => ada.page.evaluate(() => (globalThis as unknown as { bml: Bml }).bml.world.predicted.level);
  const at = async (x: number, y: number, z: number): Promise<void> => {
    await ada.command('tp', x, y, z);
    await expect.poll(level).toBe(z);
    await ada.page.waitForTimeout(400);
  };
  const cartX = (): Promise<number | undefined> => ada.page.evaluate(() => [...(globalThis as unknown as { bml: Bml }).bml.world.entities.values()].find((e) => e.kind === 'vehicle')?.shown.x);

  await ada.enter();
  // In a zone of its own: open ground is rare in town, two places asked side by side may be the same, and what one digs stays dug.
  const open = await openNear({ x: BRUSSELS.x, y: BRUSSELS.y + (size === '390' ? 1 : 2) * ZONE_TILES });
  const o = { x: Math.floor(open.x), y: Math.floor(open.y) };
  await ada.command('weather', 'clear', 0);
  await ada.command('give', item('headlamp'), 1);
  await ada.teleport(open);

  // The cage: hung in the meadow, it goes down where somebody has dug.
  await at(o.x + 0.5, o.y + 0.5, -2);
  await ada.command('mine.test', 'room', 'shale-floor', 9, 4);
  await at(o.x + 0.5, o.y + 0.5, -1);
  await ada.command('mine.test', 'room', 'weathered-floor', 2, 2);
  await at(o.x + 0.5, o.y + 1.5, 0);
  await ada.command('mine.test', 'place', 'mine-lift', 0, -1);
  const main = ada.page.locator('.main-action');
  const choices = async (): Promise<string[]> => {
    await ada.page.locator('.more').click();
    const all = await ada.page.locator('.menu').getByRole('menuitem').allTextContents();
    await ada.page.keyboard.press('Escape');
    // The last one closes the menu.
    return all.slice(0, -1);
  };
  await act('Jusqu’au fond');
  await expect.poll(level, { timeout: 20_000 }).toBe(-2);
  // Without a step aside, as one stands in a cage: first a way that exists, and none that does not.
  await expect(main).toHaveAttribute('aria-label', 'Monter d’un étage', { timeout: 5000 });
  expect(await choices()).toEqual(['Monter d’un étage', 'Jusqu’en haut', 'Entretenir']);
  await picture('15-cage-bottom');
  await act('Monter d’un étage');
  await expect.poll(level, { timeout: 20_000 }).toBe(-1);
  await expect(main).toHaveAttribute('aria-label', 'Descendre d’un étage', { timeout: 5000 });
  expect(await choices()).toEqual(['Descendre d’un étage', 'Monter d’un étage', 'Jusqu’au fond', 'Jusqu’en haut', 'Entretenir']);
  await act('Jusqu’en haut');
  await expect.poll(level, { timeout: 20_000 }).toBe(0);
  await expect(main).toHaveAttribute('aria-label', 'Descendre d’un étage', { timeout: 5000 });
  await act('Jusqu’au fond');
  await expect.poll(level, { timeout: 20_000 }).toBe(-2);
  await ada.page.keyboard.press('ArrowRight', { delay: 250 });

  // A track with a bend and a switch, a cart put together on it, and a shoulder behind it.
  await at(o.x + 2.5, o.y + 1.5, -2);
  for (const [key, dx, dy] of [['mine-rail', 0, 1], ['mine-rail', 1, 1], ['mine-rail', 2, 1], ['mine-rail', 3, 1], ['rail-switch', 4, 1], ['mine-rail', 5, 1], ['mine-rail', 6, 1], ['mine-rail', 4, 0], ['mine-rail', 4, -1], ['mine-rail', 5, -1]] as const) await ada.command('mine.test', 'place', key, dx, dy);
  await ada.command('mine.test', 'place', 'mine-fan', 2, -1);
  await ada.command('mine.test', 'place', 'wooden-prop', 6, 0);
  await ada.command('give', item('mine-cart-kit'), 1);
  await at(o.x + 1.6, o.y + 2.5, -2);
  await ada.page.keyboard.press('ArrowRight', { delay: 200 });
  await act('Monter le wagonnet');
  await expect.poll(cartX).toBeDefined();
  await picture('11-cart');
  const from = (await cartX())!;
  await act('Pousser');
  await expect.poll(async () => (await cartX())! - from, { timeout: 15_000 }).toBeGreaterThan(2);
  await picture('12-rolling');

  // A drill on a deep vein, water that comes in, and the pump.
  await at(o.x + 0.5, o.y + 0.5, -4);
  await ada.command('mine.test', 'room', 'limestone-floor', 8, 3);
  await ada.command('mine.test', 'vein', 'spodumene', 4, -1, 5);
  await ada.command('mine.test', 'place', 'mine-drill', 4, 0);
  await ada.command('mine.test', 'place', 'mine-pump', 1, 2);
  await ada.command('mine.test', 'spring', '', 6, 2, 60);
  await at(o.x + 3.5, o.y + 1.5, -4);
  await expect(ada.page.getByText('de l’eau aux genoux')).toBeVisible({ timeout: 15_000 });
  await ada.page.waitForTimeout(5500);
  await picture('13-drill');
  // What is painted beside it is also in the page, for whoever listens to it.
  await expect(ada.page.getByRole('status').filter({ hasText: 'Spodumène' })).toContainText(/fore|caisse pleine/);
  await ada.page.keyboard.press('ArrowRight', { delay: 120 });
  await act('Couper');
  // Its plate says so at once.
  await ada.page.waitForTimeout(800);
  await picture('14-stopped');
  // What it has dug is taken out of its bin, like from any chest.
  await act('Ouvrir');
  await expect(ada.page.getByRole('heading', { name: 'Foreuse' })).toBeVisible();
  await expect(ada.page.getByRole('tab', { name: 'Contenu' })).toHaveAttribute('aria-selected', 'true');
  await picture('17-bin');
  await ada.page.keyboard.press('Escape');

  // Shut in, with bare hands: the way out is on a button.
  // Not under the walls of a cellar, where the way up is refused.
  await at(o.x + 30.5, o.y + 8.5, -2);
  await ada.command('mine.test', 'room', 'shale-floor', 1, 1);
  await ada.page.keyboard.press('ArrowRight', { delay: 120 });
  await expect(main).toHaveAttribute('aria-label', 'Creuser');
  await picture('16-shut-in');
  await ada.command('clock', 8, 0);
  await act('Percer vers le haut');
  await expect(main).toHaveAttribute('aria-label', 'Monter', { timeout: 20_000 });
  await ada.command('clock', 1, 0);
  await act('Monter');
  await expect.poll(level).toBe(-1);
  expect(problems).toEqual([]);
});
