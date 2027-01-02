import { type Page, expect } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import type { Vec } from '../../packages/shared/src/index.ts';
import { BRUSSELS } from '../a-world/ground.ts';
import { Player } from '../game.ts';
import { clearing } from './clearing.ts';

type Seen = { bml: { scene: { toPage(at: Vec): Vec } } };
export async function begin(page: Page, kit: Record<string, number>, far: number): Promise<{ p: Player; x: number; y: number }> {
  const p = new Player(page);
  await p.enter();
  const spot = await clearing(p, { x: BRUSSELS.x + far, y: BRUSSELS.y });
  for (const [key, n] of Object.entries(kit)) await p.command('give', content.items.need(key).id, n);
  return { p, x: Math.floor(spot.x), y: Math.floor(spot.y) };
}
export const bag = (page: Page, tab: string): Promise<void> => page.getByRole('navigation', { name: 'Panneaux' }).getByRole('button', { name: 'Sac' }).click().then(() => page.getByRole('tab', { name: tab }).click());
/** Chosen in the legend, then put down with the mouse, one click for each. */
export async function raise(page: Page, name: string, places: Vec[]): Promise<void> {
  await bag(page, 'Bâtir');
  await page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }).click();
  await page.getByRole('button', { name: 'Choisir l’endroit' }).click();
  for (const at of places) {
    const on = await pointAt(page, at);
    await page.mouse.move(on.x, on.y);
    await expect(page.getByRole('button', { name: 'Poser' })).toHaveAttribute('aria-disabled', 'false');
    const before = await built(page);
    await page.mouse.click(on.x, on.y);
    await expect.poll(() => built(page), name).toBeGreaterThan(before);
  }
  const done = page.getByRole('button', { name: 'Terminer' });
  if (await done.isVisible()) await done.click();
}
/** Where a tile is in the page, once the map has slid back from behind the sheet. */
export async function pointAt(page: Page, tile: Vec): Promise<Vec> {
  const look = (): Promise<Vec> => page.evaluate((v) => (globalThis as unknown as Seen).bml.scene.toPage(v), { x: tile.x + 0.5, y: tile.y + 0.5 });
  let on = await look();
  await expect.poll(async () => {
    const before = on;
    await page.waitForTimeout(150);
    on = await look();
    return Math.hypot(on.x - before.x, on.y - before.y);
  }).toBeLessThan(0.5);
  return on;
}
export const built = (page: Page): Promise<number> => page.evaluate(() => [...(globalThis as unknown as { bml: { world: { entities: Map<number, { kind: string }> } } }).bml.world.entities.values()].filter((e) => e.kind === 'structure' || e.kind === 'vehicle').length);
/** Something one stands next to: with the main button, or among the other actions. */
export async function use(page: Page, what: string, action: string): Promise<void> {
  const main = page.locator('.main-action').filter({ hasText: what });
  await expect(main).toBeVisible();
  if ((await main.getAttribute('aria-label')) === action) return main.click();
  await page.getByRole('button', { name: /^Autres actions/ }).click();
  await page.getByRole('menuitem', { name: action }).click();
}
