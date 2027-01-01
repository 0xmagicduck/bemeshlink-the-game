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
    const shot = async (what: string): Promise<Buffer> => {
      // Let a sheet unfold.
      await page.waitForTimeout(300);
      return page.screenshot({ path: info.outputPath(`${name}-${what}.png`) });
    };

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
      // The stick appears under the thumb, anywhere on the map.
      const touch = await context.newCDPSession(page);
      const at = (x: number, y: number) => ({ touchPoints: [{ x, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(150, 500) });
      for (const [dx, dy] of [[60, 0], [0, 60], [-60, 0]] as const) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(150 + dx, 500 + dy) });
        await page.waitForTimeout(700);
      }
      await shot('thumb');
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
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
    // The action key takes the nearest thing ahead: next to a door, one turns round to what lies on the ground.
    const pick = page.getByRole('button', { name: 'Ramasser' });
    for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
      if (await pick.waitFor({ timeout: 1000 }).then(() => true, () => false)) break;
      await page.keyboard.press(key, { delay: 80 });
    }
    await expect(pick).toBeVisible();
    await page.keyboard.press('e');
    // The dial is there because the character owns a receiver: tuned from the keyboard, opened by its reading.
    const dial = page.getByRole('slider', { name: 'Fréquence' });
    await dial.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(dial).toHaveAttribute('aria-valuetext', '145,03 MHz');
    await page.getByRole('button', { name: 'Radio 145,03' }).click();
    await expect(page.getByText('Ce récepteur écoute seulement')).toBeVisible();
    await shot('radio');
    await page.reload();
    await bar.waitFor();
    await bar.getByRole('button', { name: 'Sac' }).click();
    await expect(page.getByRole('button', { name: 'Bois, 5' })).toBeVisible();
    // Nothing overflows sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
    await context.close();
  });
}
