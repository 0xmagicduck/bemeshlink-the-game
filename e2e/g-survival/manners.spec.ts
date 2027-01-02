import { expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import type { Vec } from '../../packages/shared/src/index.ts';
import { Player } from '../game.ts';
import { bag, begin, pointAt, raise, use } from './hand.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.use({ viewport: { width: 390, height: 844 } });
const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
});
test.afterEach(() => expect(problems).toEqual([]));

const costs = (...keys: string[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const key of keys) for (const c of (content.structures.get(key) ?? content.vehicles.need(key)).cost) out[c.item] = (out[c.item] ?? 0) + c.qty;
  return out;
};

test('a hand cart is pulled along with what it holds', async ({ page }) => {
  const { p, x, y } = await begin(page, costs('handcart'), 300);
  await raise(page, 'Charrette', [{ x: x - 1, y }]);
  const cart = (): Promise<Vec> => page.evaluate(() => [...(globalThis as unknown as { bml: { world: { entities: Map<number, { kind: string; shown: Vec }> } } }).bml.world.entities.values()].find((e) => e.kind === 'vehicle')!.shown);
  const from = await cart();
  await use(page, 'Charrette', 'Tirer');
  const release = page.getByRole('button', { name: /^Lâcher/ });
  await expect(release).toBeVisible();
  await p.walkTo(x + 2.5);
  await expect.poll(async () => (await cart()).x).toBeGreaterThan(from.x + 2);
  await release.click();
  await expect(page.locator('.main-action').filter({ hasText: 'Charrette' })).toBeVisible();
});

test('a chest in the hand: one touch takes or stores, and the bag stays in view', async ({ page }) => {
  const { x, y } = await begin(page, { ...costs('plank-chest'), flint: 7 }, 360);
  await raise(page, 'Coffre de bois', [{ x, y: y - 1 }]);
  await use(page, 'Coffre', 'Ouvrir');
  await page.getByRole('button', { name: 'Silex, 7' }).click();
  const store = page.getByRole('button', { name: 'Ranger ici' });
  await expect(store).toBeInViewport();
  // The thing in hand does not hide where it comes from.
  await expect.poll(async () => {
    const [slot, detail] = [await page.getByRole('button', { name: 'Silex, 7' }).boundingBox(), await page.locator('.detail-held').boundingBox()];
    return slot!.y + slot!.height - detail!.y;
  }).toBeLessThanOrEqual(1);
  await store.click();
  const inside = page.getByRole('group', { name: 'Contenu' }).getByRole('button', { name: 'Silex, 7' });
  await inside.click();
  await page.getByRole('button', { name: 'Prendre', exact: true }).click();
  await expect(inside).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Silex, 7' })).toBeVisible();
});

test('one puts things down in a row without being scolded, and turns only what has a length', async ({ page }) => {
  const { x, y } = await begin(page, costs('plank-wall', 'plank-wall', 'plank-wall'), 420);
  await bag(page, 'Bâtir');
  await page.getByRole('button', { name: /^Mur de planches/ }).click();
  await page.getByRole('button', { name: 'Choisir l’endroit' }).click();
  await expect(page.getByRole('button', { name: /^Poser/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Tourner/ })).toHaveCount(0);
  const on = await pointAt(page, { x, y: y - 2 });
  await page.mouse.move(on.x, on.y);
  await expect(page.getByRole('button', { name: /^Poser/ })).toHaveAttribute('aria-disabled', 'false');
  await page.mouse.click(on.x, on.y);
  await expect(page.getByText('Posé. Visez l’endroit suivant')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByText('Posé. Visez l’endroit suivant')).toBeVisible();
  await expect(page.locator('.builder-put')).toHaveText(/Poser/);
  const next = await pointAt(page, { x: x + 1, y: y - 2 });
  await page.mouse.move(next.x, next.y);
  await expect(page.getByRole('button', { name: /^Poser/ })).toHaveAttribute('aria-disabled', 'false');
});

test('on the land of somebody else, one is told whose it is, and offered nothing that is refused', async ({ page, browser }) => {
  const { p, x, y } = await begin(page, costs('claim-post', 'plank-chest', 'plank-wall'), 480);
  await p.send('claim.acknowledge', {});
  await p.send('build.place', { structure: content.structures.need('claim-post').id, x: x + 1, y, rot: 0 });
  await expect(page.locator('.main-action').filter({ hasText: 'Borne' })).toBeVisible();
  await p.send('build.place', { structure: content.structures.need('plank-chest').id, x: x - 1, y, rot: 0 });
  await expect(page.locator('.main-action').filter({ hasText: /Borne|Coffre/ })).toBeVisible();
  const his = await browser.newContext({ locale: 'fr-BE', viewport: { width: 390, height: 844 } });
  const other = await his.newPage();
  const guest = new Player(other);
  await guest.enter();
  // The post is between them: he is nearer to it than to her, whom he could trade with.
  await guest.teleport({ x: x + 2.5, y: y + 0.5 });
  for (const [key, n] of Object.entries(costs('plank-wall'))) await guest.command('give', content.items.need(key).id, n);
  await use(other, 'Borne', 'Territoire');
  await expect(other.getByText(/^À : \S+/)).toBeVisible();
  await expect(other.getByText(/on ne bâtit que sur invitation/)).toBeVisible();
  for (const name of [/^Entretenir/, 'Démonter', /^Améliorer/, 'Nommer']) await expect(other.getByRole('button', { name })).toHaveCount(0);
  await other.keyboard.press('Escape');
  await guest.teleport({ x: x - 1.5, y: y + 0.5 });
  const chest = other.locator('.main-action').filter({ hasText: 'Coffre' });
  await expect(chest).toBeVisible();
  await chest.click();
  await expect(other.getByText('Cet endroit est à quelqu’un d’autre.')).toBeVisible();
  await expect(other.locator('.sheet')).toHaveCount(0);
  await bag(other, 'Bâtir');
  await other.getByRole('button', { name: /^Mur de planches/ }).click();
  await other.getByRole('button', { name: 'Choisir l’endroit' }).click();
  await expect(other.getByText(/^Mur de planches ?Territoire de /)).toBeVisible();
  await his.close();
});

test('a fall is read aloud, and a second one with empty hands does not lose the first bag', async ({ page }) => {
  const { p } = await begin(page, { wood: 20 }, 540);
  const up = page.getByRole('button', { name: 'Se relever près d’ici' });
  const fall = async (): Promise<void> => {
    await p.command('survival.test', 'die', 'cold');
    const said = page.getByRole('alertdialog', { name: 'Vous voilà à terre' });
    await expect(said).toBeVisible();
    await expect(said.getByRole('heading')).toBeFocused();
  };
  await fall();
  await expect(page.getByText(/^Votre sac est resté/)).toBeVisible();
  await expect(up).toBeEnabled({ timeout: 15_000 });
  await up.click();
  await expect(page.getByText(/^Votre sac : \d+ pas/)).toBeVisible();
  // What the body says is the name of the button, all of it.
  await expect(page.getByRole('button', { name: /^Votre corps, Santé \d+ %/ })).toBeVisible();
  await fall();
  await expect(page.getByText(/^Vous n’aviez rien sur vous/)).toBeVisible();
  await expect(up).toBeEnabled({ timeout: 15_000 });
  await up.click();
  await expect(page.getByText(/^Votre sac : \d+ pas/)).toBeVisible();
});
