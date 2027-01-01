import { expect, test } from '@playwright/test';

/** Uses nothing but the screen: it also runs against `docker compose up` (BML_E2E_URL=http://localhost:8080). */
for (const [name, options] of [
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ['computer', { viewport: { width: 1440, height: 900 } }],
] as const) {
  test(`a new player arrives, walks, looks in the bag and comes back (${name})`, async ({ browser }, info) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    const shot = async (what: string): Promise<Buffer> => page.screenshot({ path: info.outputPath(`${name}-${what}.png`) });

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Jouer' })).toBeEnabled();
    await shot('title');
    await page.getByRole('button', { name: 'Jouer' }).click();
    await shot('arrival');
    await page.getByRole('button', { name: 'Choisir une ville' }).click();
    await page.getByLabel('Ville').selectOption('Liège');
    await page.getByRole('button', { name: 'Apparaître ici' }).click();
    const bar = page.getByRole('navigation', { name: 'Panneaux' });
    await bar.waitFor();
    await page.waitForTimeout(2000);
    const before = await shot('world');

    if (name === 'phone') {
      const stick = (await page.locator('.stick').boundingBox())!;
      await page.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2);
      await page.mouse.down();
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0]] as const) {
        await page.mouse.move(stick.x + stick.width * (0.5 + dx * 0.45), stick.y + stick.height * (0.5 + dy * 0.45));
        await page.waitForTimeout(700);
      }
      await page.mouse.up();
    } else {
      for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft']) {
        await page.keyboard.down(key);
        await page.waitForTimeout(700);
        await page.keyboard.up(key);
      }
    }
    expect((await shot('walked')).equals(before)).toBe(false);

    await bar.getByRole('button', { name: 'Sac' }).click();
    await expect(page.getByRole('button', { name: 'Bois, 5' })).toBeVisible();
    await shot('bag');
    await page.getByRole('button', { name: 'Bois, 5' }).click();
    await page.getByRole('button', { name: 'Jeter' }).click();
    await expect(page.getByRole('button', { name: 'Bois, 5' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // The action key picks up the nearest thing.
    await page.keyboard.press('e');
    await bar.getByRole('button', { name: 'Radio' }).click();
    await expect(page.getByText('145,000 MHz')).toBeVisible();
    await shot('radio');
    await page.reload();
    await bar.waitFor();
    await bar.getByRole('button', { name: 'Sac' }).click();
    await expect(page.getByRole('button', { name: 'Bois, 5' })).toBeVisible();
    // Nothing overflows sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });
}
