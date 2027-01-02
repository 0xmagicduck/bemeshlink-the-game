import { expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { ZONE_TILES, indexInZone, zoneIdAt, zoneOrigin } from '../../packages/shared/src/index.ts';
import { BRUSSELS, groundAt } from '../a-world/ground.ts';
import { Player } from '../game.ts';
import { bag, begin, pointAt, raise, use } from './hand.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.use({ viewport: { width: 1000, height: 700 } });

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
});
test.afterEach(() => expect(problems).toEqual([]));

test('one fells a tree with an axe, and what it gives is in the bag', async ({ page }) => {
  const p = new Player(page);
  await p.enter();
  const felled = new Set(content.objects.list.filter((o) => o.gather?.tool === 'axe').map((o) => o.id));
  const { objects, ground } = await groundAt(BRUSSELS.x, BRUSSELS.y);
  const from = zoneOrigin(zoneIdAt(BRUSSELS.x, BRUSSELS.y));
  const open = (x: number, y: number): boolean => !objects[indexInZone(x, y)] && content.grounds.byId(ground[indexInZone(x, y)]!)?.solid !== true;
  const trees = Array.from(objects, (id, i) => ({ id, x: from.x + (i % ZONE_TILES), y: from.y + Math.floor(i / ZONE_TILES) })).filter((t) => felled.has(t.id) && t.y < from.y + ZONE_TILES - 4 && [1, 2].every((d) => [-1, 0, 1].every((dx) => open(t.x + dx, t.y + d))));
  const far = (t: { x: number; y: number }): number => Math.hypot(t.x - BRUSSELS.x, t.y - BRUSSELS.y);
  const fell = page.getByRole('button', { name: /^Abattre/ });
  // The server hides ore by chance, sometimes beside a tree, and the button names the nearest thing: then another tree.
  for (const tree of trees.toSorted((t, u) => far(t) - far(u)).slice(0, 5)) {
    await p.teleport({ x: tree.x + 0.5, y: tree.y + 1.5 });
    if (await fell.waitFor({ timeout: 5000 }).then(() => true, () => false)) break;
  }
  await fell.click();
  await expect(page.getByText(/^Il faut un outil : .*hache/i)).toBeVisible();
  await p.command('give', content.items.need('stone-axe').id, 1);
  await expect.poll(() => p.inventory()).toContain(`"item":${content.items.need('stone-axe').id}`);
  await fell.click();
  await expect(page.getByRole('button', { name: /^Arrêter/ })).toBeVisible();
  await bag(page, 'Sac');
  // Wood, or a stick, or resin: a blow gives one of them.
  const cell = (key: string) => page.getByRole('button', { name: new RegExp(`^${content.items.need(key).name.fr}, `) });
  await expect.poll(async () => (await page.getByRole('button', { name: 'Bois, 5' }).count()) === 0 || (await cell('stick').count()) + (await cell('resin').count()) > 0, { timeout: 20_000 }).toBe(true);
});

test('there is no dial before the crystal receiver, built at a workbench', async ({ page }) => {
  const { p } = await begin(page, { wood: 10, stone: 10, plank: 10, cord: 10, 'crystal-detector': 1, 'tuning-coil': 1, 'long-wire-antenna': 1 }, 60);
  const dial = page.getByRole('slider', { name: 'Fréquence' });
  await expect(dial).toHaveCount(0);
  // With the keyboard alone: B for the legend, then one aims by standing, E puts down.
  await page.keyboard.press('b');
  await page.getByRole('button', { name: /^Établi,/ }).press('Enter');
  await page.getByRole('button', { name: 'Choisir l’endroit' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Poser' })).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('e');
  await use(page, 'Établi', 'Fabriquer');
  await page.getByRole('button', { name: /^Poste à galène/ }).click();
  // What is missing leads to the way of making it.
  await page.getByRole('button', { name: /^Écouteur ?À la main/ }).click();
  await expect(page.getByRole('heading', { name: 'Écouteur' })).toBeVisible();
  await page.keyboard.press('Escape');
  await p.command('give', content.items.need('earphone').id, 1);
  await use(page, 'Établi', 'Fabriquer');
  await page.getByRole('tabpanel').getByRole('button', { name: 'Fabriquer', exact: true }).click();
  await expect(page.getByText('En cours')).toBeVisible();
  await p.command('clock', 10);
  const take = page.getByRole('button', { name: 'Prendre ce qui est prêt' });
  await expect(take).toBeVisible({ timeout: 20_000 });
  await p.command('clock', 1);
  await take.click();
  await page.keyboard.press('Escape');
  await expect(dial).toBeVisible();
  expect(await p.inventory()).toContain(`"item":${content.items.need('crystal-receiver').id}`);
});

test('a shelter: walls, a door that shuts, a workshop inside, and a clear refusal', async ({ page }) => {
  const { p, x, y } = await begin(page, { wood: 40, stone: 20, plank: 120, cord: 20 }, 120);
  await raise(page, 'Établi', [{ x, y: y - 1 }]);
  const ring = [-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].filter((dy) => Math.max(Math.abs(dx), Math.abs(dy)) === 2).map((dy) => ({ x: x + dx, y: y + dy })));
  const door = { x, y: y + 2 };
  await raise(page, 'Porte de planches', [door]);
  await raise(page, 'Mur de planches', ring.filter((t) => t.x !== door.x || t.y !== door.y));
  // Where he stands, nothing is put down, and one is told.
  await bag(page, 'Bâtir');
  await page.getByRole('button', { name: /^Mur de planches/ }).click();
  await page.getByRole('button', { name: 'Choisir l’endroit' }).click();
  const own = await pointAt(page, { x, y });
  await page.mouse.move(own.x, own.y);
  await expect(page.getByText('Quelqu’un se tient là.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Poser' })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  // Shut in; then the door lets him out.
  const south = async (): Promise<number> => {
    await page.keyboard.press('ArrowDown', { delay: 900 });
    return (await p.position()).y;
  };
  expect(await south()).toBeLessThan(y + 2);
  await use(page, 'Porte de planches', 'Ouvrir');
  await expect(page.locator('.main-action[aria-label="Fermer"]')).toBeVisible();
  expect(await south()).toBeGreaterThan(y + 2);
});

test('a dynamo joined to a repeater feeds it', async ({ page }) => {
  const { x, y } = await begin(page, Object.fromEntries(['repeater', 'hand-dynamo'].flatMap((k) => content.structures.need(k).cost.map((c) => [c.item, c.qty]))), 180);
  await raise(page, 'Répéteur', [{ x: x + 1, y: y - 1 }]);
  await raise(page, 'Dynamo à manivelle', [{ x: x - 1, y: y }]);
  await use(page, 'Dynamo', 'Courant');
  const line = page.getByRole('button', { name: /^Répéteur/ }).last();
  // What one builds next to one's own is joined by itself.
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Tourner la manivelle' }).click();
  // With the sun on the panel of the repeater, there are decimals.
  await expect(page.locator('.current dd').first()).toContainText(/^[6-9]\d(,\d)? W/);
  await expect(page.getByText('Batteries')).toBeVisible();
});

test('one dies, gets up near by, and takes the bag back', async ({ page }) => {
  const { p } = await begin(page, { wood: 20 }, 240);
  await expect.poll(() => p.inventory()).toContain('"qty":25');
  const fell = await p.position();
  await p.command('survival.test', 'die', 'cold');
  await expect(page.getByText('Le froid vous a pris.')).toBeVisible();
  const up = page.getByRole('button', { name: 'Se relever près d’ici' });
  await expect(up).toBeEnabled({ timeout: 15_000 });
  await up.click();
  await expect(page.getByText(/^Votre sac : \d+ pas/)).toBeVisible();
  expect(await p.inventory()).not.toContain('"qty":25');
  await p.teleport({ x: fell.x, y: fell.y });
  // The map of before is still there for a moment, with its own action.
  await page.locator('.main-action[aria-label="Fouiller"]').click();
  await page.getByRole('button', { name: 'Tout prendre' }).click();
  await expect.poll(() => p.inventory()).toContain('"qty":25');
});
