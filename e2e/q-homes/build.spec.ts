import { expect, test } from '@playwright/test';
import { BRUSSELS } from '../a-world/ground.ts';
import { Player } from '../game.ts';
import { Builder, costOf, give, lawnNear, structure } from './house.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
type Seen = { def: number; shown: { x: number; y: number }; comps: { power?: { on: boolean }; name?: string } };
declare const bml: { world: { entities: Map<number, Seen> }; scene: { under(at: { x: number; y: number; level: number }): Seen | undefined } };

/** Each in its own field: the server is the same, and houses stay. */
for (const [name, field, options] of [
  ['phone', 100, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ['computer', -150, { viewport: { width: 1440, height: 900 } }],
] as const) {
  test(`walls between two corners, a roof over them, a lamp under it, and the same house again from a plan (${name})`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const context = await browser.newContext(options);
    const p = new Player(await context.newPage());
    const { page } = p;
    page.setDefaultTimeout(20_000);
    await p.enter();
    const shot = (what: string): Promise<Buffer> => page.screenshot({ path: info.outputPath(`build-${name}-${what}.png`) });
    const hands = new Builder(p);
    const tap = async (x: number, y: number): Promise<void> => {
      if (name === 'phone') return hands.touch(x, y);
      const at = await hands.page({ x: x + 0.5, y: y + 0.5 });
      await page.mouse.move(at.x, at.y);
      await page.mouse.click(at.x, at.y);
    };
    const at = await lawnNear({ x: BRUSSELS.x + field, y: BRUSSELS.y }, 6, 3);
    const [x, y] = [Math.floor(at.x) - 6, Math.floor(at.y) - 2];
    await hands.stand(x + 2, y + 2);
    const pay = async (key: string, n: number): Promise<void> => {
      for (const { item, qty } of costOf(key)) await give(p, item, qty * n);
    };
    await pay('plank-wall', 15);
    await pay('thatch-roof', 25);
    await pay('plank-door', 1);
    await give(p, 'paraffin-lamp');
    const crate = page.getByRole('region', { name: 'Aménager' });
    const say = crate.getByRole('status');
    const count = (key: string): Promise<number> => page.evaluate((def) => [...bml.world.entities.values()].filter((e) => e.def === def).length, structure(key));
    await page.keyboard.press('KeyJ');
    await expect(crate).toBeFocused();
    await crate.getByRole('tab', { name: 'Murs' }).click();
    await page.waitForTimeout(700);
    await crate.getByRole('button', { name: 'Mur de planches' }).click();
    if (name === 'computer') {
      // With a wheel alone, one reaches the end of the crate.
      await crate.locator('.crate-pick').first().hover();
      await page.mouse.wheel(0, 600);
      await expect(crate.locator('.crate-pick').last()).toBeInViewport({ ratio: 0.9 });
    }
    await tap(x, y);
    await expect(say).toContainText('coin opposé');
    // A wall has one face: nothing to turn.
    await expect(crate.getByRole('button', { name: /^Tourner/ })).toHaveCount(0);
    if (name === 'computer') {
      const far = await hands.page({ x: x + 4.5, y: y + 4.5 });
      await page.mouse.move(far.x, far.y);
      await expect(say).toContainText('5 × 5 cases, 15 à bâtir. La place d’une porte est gardée au sud.');
      await shot('walls');
    }
    await tap(x + 4, y + 4);
    await expect.poll(() => count('plank-wall')).toBe(15);
    await crate.getByRole('button', { name: 'Porte de planches' }).click();
    await tap(x + 2, y + 4);
    if (name === 'phone') await crate.getByRole('button', { name: 'Poser', exact: true }).click();
    await expect.poll(() => hands.there('plank-door', x + 2, y + 4)).toBeTruthy();
    await crate.getByRole('button', { name: 'Toit de chaume' }).click();
    await tap(x, y);
    await tap(x + 4, y + 4);
    await expect.poll(() => count('thatch-roof')).toBe(25);
    await crate.getByRole('tab', { name: 'Meubles' }).click();
    await crate.getByRole('button', { name: 'Lampe à pétrole' }).click();
    await tap(x + 3, y + 1);
    const put = crate.getByRole('button', { name: 'Poser', exact: true });
    if (name === 'phone') {
      await put.click();
      // Hit twice, it does not come back into the hand.
      await expect(put).toHaveCount(0);
      await expect(crate.getByRole('button', { name: /^Prendre/ })).toHaveCount(0);
    }
    await expect.poll(() => hands.there('paraffin-lamp', x + 3, y + 1)).toBeTruthy();
    const lamp = (await hands.there('paraffin-lamp', x + 3, y + 1))!;
    const lit = (): Promise<boolean | undefined> => page.evaluate((id) => bml.world.entities.get(id)!.comps.power?.on, lamp);
    expect(await lit()).toBe(true);
    await shot('inside');

    // Under its roof, the lamp is what one touches, and so is the door.
    await crate.getByRole('button', { name: 'Terminer' }).click();
    await expect(crate).toHaveCount(0);
    await page.waitForTimeout(300);
    await tap(x + 3, y + 1);
    await page.locator('.menu').getByText('Souffler').click();
    await expect.poll(lit).toBe(false);
    expect(await page.evaluate((to) => bml.scene.under(to)?.def, { x: x + 2.5, y: y + 4.2, level: 0 })).toBe(structure('plank-door'));

    // On paper, then beside: what has no place is crossed out before anything is spent.
    await page.keyboard.press('KeyJ');
    await crate.getByRole('tab', { name: 'Plans' }).click();
    // The world slides up to make room for the crate.
    await page.waitForTimeout(700);
    await crate.getByRole('button', { name: 'Copier une maison' }).click();
    await tap(x, y);
    await tap(x + 4, y + 4);
    await crate.getByLabel('Nom du plan').fill('Cabane');
    await crate.getByRole('button', { name: 'Garder ce plan' }).click();
    await hands.stand(x + 8, y + 2);
    const chest = await hands.put('plank-chest', x + 7, y + 3);
    await crate.getByRole('button', { name: /^Cabane/ }).click();
    const middle = async (dx: number): Promise<void> => {
      if (name === 'phone') return tap(x + dx, y + 2);
      const to = await hands.page({ x: x + dx + 0.5, y: y + 2.5 });
      await page.mouse.move(to.x, to.y);
    };
    await middle(9);
    await expect(say).toContainText('La place est prise.');
    await shot('plan-refused');
    await p.send('build.remove', { entity: chest });
    await expect(say).toContainText('5 × 5 cases. Il manque');
    await shot('plan');
    if (name === 'phone') {
      // The fullest hand there is, on the narrowest phone as well: every button whole.
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        for (const button of await crate.locator('.crate-head button, .crate-hand button').all()) await expect(button).toBeInViewport({ ratio: 1 });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(700);
    }
    // Two tiles away from the house it was copied from, it falls on it: nothing is missing but the lamp, which nobody sees from outside.
    await middle(3);
    await expect(say).toContainText('Il manque 1 × Lampe à pétrole.');
    await pay('plank-wall', 15);
    await pay('thatch-roof', 25);
    await middle(9);
    await expect(say).toContainText('Il manque');
    if (name === 'phone') await put.click();
    else await tap(x + 9, y + 2);
    await expect.poll(() => count('plank-wall')).toBe(30);
    await expect(page.getByText(/4[01] pièces posées, \d en attente\. Il manque 1 × /)).toBeVisible();
    await shot('two-houses');
    await context.close();
  });
}

test('a stair is built by hand too: it says that it needs a roof, and goes up under one', async ({ page }, info) => {
  const p = new Player(page);
  await p.enter();
  const hands = new Builder(p);
  const at = await lawnNear({ x: BRUSSELS.x, y: BRUSSELS.y + 120 }, 4);
  const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
  await hands.stand(x, y);
  for (const { item, qty } of costOf('plank-stair')) await give(p, item, qty);
  await page.getByRole('navigation', { name: 'Panneaux' }).getByRole('button', { name: 'Sac' }).click();
  await page.getByRole('tab', { name: 'Bâtir' }).click();
  await page.getByRole('button', { name: /^Escalier de bois/ }).click();
  await page.getByRole('button', { name: 'Choisir l’endroit' }).click();
  const there = async (): Promise<void> => {
    const to = await hands.page({ x: x + 1.5, y: y + 0.5 });
    await page.mouse.move(to.x, to.y);
  };
  await there();
  await expect(page.getByText(/Il faut un toit au-dessus/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('stair-refused.png') });
  await hands.put('plank-wall', x + 2, y);
  await hands.put('thatch-roof', x + 1, y);
  await there();
  await expect(page.getByText(/Il faut un toit au-dessus/)).toHaveCount(0);
  await page.getByRole('button', { name: /^Poser/ }).click();
  await expect.poll(() => hands.there('plank-stair', x + 1, y)).toBeTruthy();
});
