import { type Page, expect, test } from '@playwright/test';
import { NEEDS } from '../../packages/content/src/j-director/cities.ts';
import { content } from '../../packages/content/src/index.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode');

const SHOTS = process.env.BML_SHOTS;
const shot = async (page: Page, name: string): Promise<void> => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize()!.width}.png` })));
async function beside(page: Page, city: string): Promise<Player> {
  const p = new Player(page);
  await p.enter(city);
  await p.command('weather', 'clear', 60);
  await p.command('director', 'station');
  await expect(page.getByRole('button', { name: 'Lire la station' })).toBeVisible({ timeout: 20_000 });
  return p;
}

test('a silent station is read, fed from the bag, and speaks', async ({ page }) => {
  const p = await beside(page, 'Namur');
  await shot(page, 'silent-world');
  await page.getByRole('button', { name: 'Lire la station' }).click();
  const sheet = page.getByRole('dialog', { name: 'Station' });
  await expect(sheet.getByText('La station se tait.')).toBeVisible();
  await expect(sheet.getByText('Rien encore sur ce tableau').or(sheet.getByRole('heading', { level: 3 }).first())).toBeVisible();
  // Nothing to give: no button that would refuse.
  await expect(sheet.getByRole('button', { name: 'Donner' })).toHaveCount(0);
  await shot(page, 'silent');
  for (const [key, total] of NEEDS) for (let n = total; n > 0; n -= 20) await p.command('give', content.items.need(key).id, Math.min(n, 20));
  for (const [key, total] of NEEDS) {
    const name = content.items.need(key).name.fr;
    const row = sheet.getByRole('listitem').filter({ hasText: name });
    const give = sheet.getByRole('button', { name: `Donner : ${name}` });
    await expect(row).toContainText(`vous en portez ${total}`);
    if (key === 'plank') {
      // Counted before the station has answered, and the keyboard is not lost: the next thing to give is under it.
      const shown = await give.evaluate(async (button: HTMLButtonElement) => {
        const li = button.closest('li')!;
        button.focus();
        button.click();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return [li.textContent, li.className, document.activeElement?.getAttribute('aria-label')?.replace('\u00a0', ' ')];
      });
      expect(shown).toEqual([expect.stringContaining('30 sur 30'), expect.stringContaining('station-given'), 'Donner : Clous']);
    } else await give.click();
    if (key === 'glass') await shot(page, 'giving');
    if (key !== NEEDS.at(-1)![0]) await expect(row.getByRole('button')).toHaveCount(0);
  }
  await expect(sheet.getByText('La station parle, et personne ne répond.')).toBeFocused();
  await expect(sheet.getByRole('listitem')).toHaveCount(0);
  // The last sheet is pinned by itself.
  await expect(sheet.getByText('Namur', { exact: false }).last()).toBeVisible({ timeout: 10_000 });
  await shot(page, 'speaks');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await shot(page, 'speaks-world');
});
test('an event is felt where it falls, in words', async ({ page }) => {
  const p = await beside(page, 'Liège');
  await p.command('director', 'event', 'blackout');
  await expect(page.getByText('Une brume sèche cache le soleil.', { exact: false })).toBeVisible({ timeout: 15_000 });
  await shot(page, 'veil');
  await p.command('director', 'end', 'blackout');
  await expect(page.getByText('Le Voile : c’est passé.')).toBeVisible({ timeout: 15_000 });
});
