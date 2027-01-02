import { expect, test } from '@playwright/test';
import { BRUSSELS } from '../a-world/ground.ts';
import { Player } from '../game.ts';
import { Builder, give, lawnNear } from './house.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
declare const bml: { world: { predicted: { level: number }; entities: Map<number, { comps: { name?: string; open?: boolean; paint?: { tint: number } }; shown: { x: number; y: number } }> } };

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } as const;

test('a house of two floors, furnished with the thumb; a friend gets a key and leaves a note, a stranger stays out', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const [host, friend, stranger] = await Promise.all([PHONE, { viewport: { width: 800, height: 600 } }, { viewport: { width: 800, height: 600 } }].map(async (options) => new Player(await (await browser.newContext(options)).newPage())));
  for (const p of [host, friend, stranger]) p!.page.setDefaultTimeout(20_000);
  await host!.enter();
  const { page } = host!;
  const shot = (what: string): Promise<Buffer> => page.screenshot({ path: info.outputPath(`home-${what}.png`) });
  const at = await lawnNear(BRUSSELS, 6);
  await host!.teleport(at);
  const hands = new Builder(host!);
  const [x, y] = [Math.floor(at.x) - 3, Math.floor(at.y) - 3];
  await hands.stand(x + 3, y + 8);
  await host!.send('claim.acknowledge', {});
  const post = await hands.put('claim-post', x + 3, y + 7);
  await hands.house(x, y, 7, 6, { door: 1, windows: [3, 5] });
  await hands.stand(x + 3, y + 3);

  // Downstairs, with the crate.
  await give(host!, 'farm-settle');
  await give(host!, 'parquet', 20);
  await give(host!, 'madder-dye', 2);
  await page.getByRole('button', { name: 'Maison' }).click();
  await expect(page.getByText('Ce qui manque')).toBeVisible();
  await expect(page.getByText('Un lit. C’est ce qui compte le plus.')).toBeVisible();
  await page.getByRole('button', { name: 'Aménager' }).click();
  const crate = page.getByRole('region', { name: 'Aménager' });
  await crate.getByRole('button', { name: 'Banc-coffre' }).or(crate.locator('.crate-pick').first()).first().click();
  await page.waitForTimeout(400);
  // Refused with a reason where one looks, and nothing is sent.
  await hands.touch(x + 3, y);
  await expect(crate.getByRole('status')).toContainText('La place est prise.');
  await hands.touch(x + 4, y + 2);
  await expect(crate.getByRole('status')).toContainText('C’est le dernier.');
  await shot('crate');
  await crate.getByRole('button', { name: 'Poser', exact: true }).click();
  await expect.poll(() => hands.there('farm-settle', x + 4, y + 2)).toBeTruthy();
  await page.waitForTimeout(300);
  // Moved, turned back by undo: it never left the room.
  await hands.touch(x + 4, y + 2);
  await hands.touch(x + 4, y + 3);
  await crate.getByRole('button', { name: 'Poser', exact: true }).click();
  await expect.poll(() => hands.there('farm-settle', x + 4, y + 3)).toBeTruthy();
  await crate.getByRole('button', { name: /^Défaire/ }).click();
  await expect.poll(() => hands.there('farm-settle', x + 4, y + 2)).toBeTruthy();
  await crate.getByRole('tab', { name: 'Sols' }).click();
  await crate.locator('.crate-pick').first().click();
  await hands.touch(x + 1, y + 1);
  await expect(crate.getByRole('status')).toContainText('coin opposé');
  await hands.touch(x + 5, y + 4);
  await expect(crate.locator('.crate-pick')).toHaveCount(0);
  await crate.getByRole('tab', { name: 'Couleurs' }).click();
  await crate.getByRole('button', { name: 'Garance' }).click();
  await hands.touch(x + 2, y);
  await expect.poll(() => page.evaluate(() => [...bml.world.entities.values()].filter((e) => e.comps.paint?.tint === 1).length)).toBe(1);
  await crate.getByRole('button', { name: 'Terminer' }).click();
  await expect(crate).toHaveCount(0);
  // Back where the keyboard was before the sheet and the crate.
  await expect(page.getByRole('button', { name: 'Maison' })).toBeFocused();

  // The stair opens the floor above, where one builds too.
  await hands.put('plank-stair', x + 5, y + 1);
  await page.waitForTimeout(400);
  await hands.stand(x + 4, y + 1);
  await host!.send('climb', { x: x + 5, y: y + 1 });
  await page.waitForFunction(() => bml.world.predicted.level === 1);
  await hands.house(x, y, 7, 6, { door: 3, roof: 'thatch-roof' });
  await hands.put('box-bed', x + 1, y + 1);
  await hands.put('paraffin-lamp', x + 3, y + 1);
  await hands.put('longcase-clock', x + 4, y + 3);
  await page.waitForTimeout(600);
  await shot('upstairs');
  await page.getByRole('button', { name: 'Maison' }).click();
  await expect(page.getByText(/^\d+ sur 100$/)).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await hands.stand(x + 3, y + 3);

  // Somebody knocks.
  const door = (await hands.there('plank-door', x + 1, y + 5))!;
  await hands.stand(x + 1, y + 7);
  await friend!.enter();
  await new Builder(friend!).stand(x, y + 7);
  await stranger!.enter();
  await new Builder(stranger!).stand(x + 5, y + 7);
  await page.waitForTimeout(700);
  await shot('outside');
  const names = await Promise.all([friend!, stranger!].map(async (p) => p.page.evaluate((id) => bml.world.entities.get(id)!.comps.name!, await p.id())));
  await page.getByRole('button', { name: 'Maison' }).click();
  await page.getByRole('tab', { name: 'Les invités' }).click();
  await page.getByRole('button', { name: `Donner une clé à ${names[0]}` }).click();
  await expect(page.getByRole('group', { name: names[0]! }).getByRole('button', { name: 'Entrer' })).toHaveAttribute('aria-pressed', 'true');
  await shot('guests');
  await page.keyboard.press('Escape');

  const other = new Builder(stranger!);
  await other.stand(x + 2, y + 6);
  await stranger!.send('build.toggle', { entity: door, on: true });
  await expect(stranger!.page.getByText('Cet endroit est à quelqu’un d’autre.')).toBeVisible();
  expect(await page.evaluate((id) => bml.world.entities.get(id)?.comps.open, door)).toBe(false);
  await new Builder(friend!).stand(x + 1, y + 6);
  await friend!.send('build.toggle', { entity: door, on: true });
  await expect.poll(() => page.evaluate((id) => bml.world.entities.get(id)?.comps.open, door)).toBe(true);

  // A board by the door, and two words left on it.
  await hands.stand(x + 3, y + 3);
  await hands.put('contact-board', x + 3, y);
  await new Builder(friend!).stand(x + 3, y + 1);
  // Facing it: what one looks at comes first at the button.
  await friend!.page.keyboard.press('KeyW', { delay: 300 });
  await friend!.page.screenshot({ path: info.outputPath('home-board.png') });
  await friend!.page.getByRole('button', { name: 'Regarder' }).click();
  await friend!.page.getByLabel('Votre mot').fill('La soupe était bonne.');
  await friend!.page.getByRole('button', { name: 'Laisser le mot' }).click();
  await expect(friend!.page.getByText('La soupe était bonne.')).toBeVisible();
  await friend!.page.screenshot({ path: info.outputPath('home-note.png') });
  // With the right to arrange, he hangs something too: the sheet offers it at once.
  const hang = friend!.page.getByRole('button', { name: 'Accrocher' });
  await expect(hang).toHaveCount(0);
  await host!.send('home.rights', { claim: post, who: { t: 'player', id: await friend!.id() }, rights: 15 });
  await friend!.page.getByLabel('Une phrase').fill('Ici on répond toujours.');
  await hang.click();
  await expect(friend!.page.locator('.hung-words')).toHaveText('Ici on répond toujours.');
});
