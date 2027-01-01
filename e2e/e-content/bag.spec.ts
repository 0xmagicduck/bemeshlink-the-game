import { expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

/** One of each family, and the longest names and lines there are. */
const longest = (of: (key: string) => number): string => content.items.list.map((i) => i.key).toSorted((a, b) => of(b) - of(a))[0]!;
const ITEMS = ['crystal-receiver', 'mesh-companion', 'iron-pickaxe', 'fries', 'polar-parka', 'plan-repeater', longest((k) => content.items.need(k).name.fr.length), longest((k) => content.items.need(k).desc!.fr.length)];

for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['computer', { width: 1440, height: 900 }]] as const) {
  test(`what one carries says its name and what it is, in both languages (${name})`, async ({ browser }, info) => {
    const context = await browser.newContext({ viewport });
    const player = new Player(await context.newPage());
    const { page } = player;
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await player.enter();
    for (const key of ITEMS) await player.command('give', content.items.need(key).id, 1);
    for (const lang of ['fr', 'en'] as const) {
      await page.evaluate((l) => localStorage.setItem('bml.lang', l), lang);
      await page.reload();
      await player.ready();
      await page.getByRole('button', { name: lang === 'fr' ? 'Sac' : 'Bag', exact: true }).click();
      for (const key of ITEMS) {
        const def = content.items.need(key);
        const slot = page.getByRole('button', { name: `${def.name[lang]}, 1`, exact: true });
        await slot.click();
        await expect(page.getByText(def.desc![lang])).toBeVisible();
        if (key === 'crystal-receiver' || key === ITEMS.at(-1)) await page.screenshot({ path: info.outputPath(`${name}-${lang}-${key}.png`) });
        await slot.click();
        // Tapping the same slot lets go of it.
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
    expect(problems).toEqual([]);
    await context.close();
  });
}
