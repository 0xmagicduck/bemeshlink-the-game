import { expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { type Vec, lonLatToTile } from '../../packages/shared/src/index.ts';
import { Player } from '../game.ts';
import { find } from './ground.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
/** Places of the map, and one it says nothing about. In tiles: Brussels, Cobru and its wood, Ostend, Zermatt, Kansas. */
const PLACES: [name: string, Vec][] = [
  ['dense-city', { x: 4295725, y: 2813984 }],
  ['village', { x: 4328320, y: 2842722 }],
  ['forest', { x: 4328406, y: 2842776 }],
  ['coast', { x: 4262150, y: 2799640 }],
  ['mountain', { x: 4372620, y: 2984990 }],
  ['no-data', { x: 1910985, y: 3205880 }],
];

for (const [name, options] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ['computer', { viewport: { width: 1440, height: 900 } }],
] as const) {
  test(`the real world is drawn, and the atlas shows it to whoever owns one (${name})`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const context = await browser.newContext(options);
    const p = new Player(await context.newPage());
    const problems: string[] = [];
    p.page.on('pageerror', (e) => problems.push(e.message));
    const shot = (what: string): Promise<Buffer> => p.page.screenshot({ path: info.outputPath(`${name}-${what}.png`) });
    await p.enter();
    const credit = p.page.getByRole('link', { name: '© OpenStreetMap contributors' });
    await expect(credit).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    for (const [what, place] of PLACES) {
      await p.teleport(place);
      // Noon there: a night hides what there is to judge.
      await p.page.waitForTimeout(1200);
      const hour = Number(/^(\d+) h/.exec(await p.page.getByText(/^\d+ h \d\d$/).innerText())![1]);
      await p.command('clock', 1, ((36 - hour) % 24) * 5);
      await p.command('weather', 'clear', 0);
      await p.page.waitForTimeout(2000);
      await shot(what);
    }
    const mouth = await find(p, 'cave', -1, PLACES[1]![1]);
    await p.teleport({ x: mouth.x + 1.5, y: mouth.y + 0.5 });
    await p.page.waitForTimeout(1500);
    await shot('cave-mouth');

    await p.teleport(PLACES[0]![1]);
    const open = p.page.getByRole('button', { name: 'Atlas' });
    await expect(open).toHaveCount(0);
    await p.command('give', content.items.need('printed-atlas').id, 1);
    await open.click();
    const sheet = p.page.getByRole('application', { name: /^Carte du pays/ });
    const loaded = (): Promise<boolean> => sheet.locator('img').evaluateAll((all) => all.length > 0 && (all as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth > 0));
    await expect.poll(loaded, { timeout: 30_000 }).toBe(true);
    await expect(sheet.getByText('Bruxelles', { exact: true })).toBeVisible();
    await shot('atlas');
    const first = await sheet.locator('img').first().getAttribute('src');
    const before = await p.position();
    await sheet.focus();
    for (let i = 0; i < 4; i++) await p.page.keyboard.press('ArrowRight');
    await p.page.getByRole('button', { name: 'Plus près' }).click();
    await expect.poll(loaded, { timeout: 30_000 }).toBe(true);
    expect(await sheet.locator('img').first().getAttribute('src')).not.toBe(first);
    await p.page.getByRole('button', { name: 'Revenir ici' }).click();
    // Turning the pages does not make one walk.
    expect(await p.position()).toEqual(before);
    await expect(credit.last()).toBeVisible();
    // Another city of the list, at the scales where the versioned map has the least ground.
    await p.teleport(lonLatToTile({ lon: 5.5797, lat: 50.6326 }));
    await p.page.waitForTimeout(1000);
    await p.page.getByRole('button', { name: 'Revenir ici' }).click();
    for (const scale of [11, 10, 9, 8]) {
      await p.page.getByRole('button', { name: 'Plus loin' }).click();
      await expect(sheet.locator(`img[src^="/api/a-world/map/${scale}/"]`).first()).toBeAttached();
      await expect.poll(loaded, { timeout: 30_000 }).toBe(true);
      await expect(sheet.getByText('Liège', { exact: true })).toBeVisible();
      await shot(`atlas-liege-${scale}`);
    }
    expect(await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
    await context.close();
  });
}
