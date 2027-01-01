import { type Browser, type Page, expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { databaseUrl } from '../../tools/ports.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const DESK = { viewport: { width: 1440, height: 900 } };
const GOOD = 'une lampe au grenier';
/** `BML_CAPTURES=<folder>` keeps what each screen looks like. */
const shot = async (page: Page, name: string): Promise<void> => {
  const folder = process.env.BML_CAPTURES;
  if (!folder) return;
  // A sheet takes 180 ms to open.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${folder}/${name}-${page.viewportSize()!.width}.png` });
};
const open = async (browser: Browser, options: Parameters<Browser['newContext']>[0] = DESK): Promise<Player> => new Player(await (await browser.newContext(options)).newPage());
const sheet = (p: Player) => p.page.getByRole('dialog', { name: 'Compte' });
async function account(p: Player, tab?: string): Promise<void> {
  if (!(await sheet(p).isVisible())) await p.page.getByRole('button', { name: 'Compte' }).click();
  if (tab) await sheet(p).getByRole('tab', { name: tab }).click();
}
async function keep(p: Player, name: string): Promise<string> {
  await account(p);
  await sheet(p).getByLabel('Nom').fill(name);
  await sheet(p).getByLabel('Mot de passe').fill(GOOD);
  await sheet(p).getByRole('button', { name: 'Garder ce personnage' }).click();
  await expect(p.page.getByRole('heading', { name: 'Notez ce code sur un papier' })).toBeVisible();
  const code = (await p.page.getByRole('list').first().getAttribute('aria-label'))!;
  expect(code).toMatch(/^(?:[0-9A-Z]{4} ?){6}$/);
  return code;
}

for (const [size, options] of [['phone', PHONE], ['desk', DESK]] as const) {
  test(`a guest keeps his character, leaves, and comes back: with his password, then with his code (${size})`, async ({ browser }) => {
    const p = await open(browser, options);
    const { page } = p;
    const name = `Léonie ${size}`;
    await p.enter();
    const id = await p.id();
    await account(p);
    await shot(page, 'account-guest');
    // What is wrong is said under the field, before anything is sent.
    await sheet(p).getByLabel('Nom').fill('x!');
    await sheet(p).getByLabel('Mot de passe').fill('court');
    await sheet(p).getByRole('button', { name: 'Garder ce personnage' }).click();
    await expect(sheet(p).getByRole('alert')).toHaveCount(2);
    await shot(page, 'account-errors');
    const code = await keep(p, name);
    await shot(page, 'recovery-code');
    await page.getByRole('button', { name: 'Je l’ai noté' }).click();
    await expect(page.getByText(code)).toHaveCount(0);
    await expect(sheet(p).getByRole('heading', { name })).toBeVisible();
    await shot(page, 'account-kept');
    await sheet(p).getByRole('button', { name: 'Se déconnecter', exact: true }).click();
    await page.getByRole('button', { name: 'J’ai déjà un compte' }).click();
    await page.getByLabel('Nom').fill(name.toLowerCase());
    await page.getByLabel('Mot de passe').fill('pas le bon du tout');
    await page.getByRole('button', { name: 'Reprendre' }).click();
    await expect(page.getByText('ne vont pas ensemble')).toBeVisible();
    await shot(page, 'login');
    await page.getByRole('button', { name: 'Afficher' }).click();
    await page.getByLabel('Mot de passe').fill(GOOD);
    await page.keyboard.press('Enter');
    await p.ready();
    expect(await p.id()).toBe(id);

    await account(p);
    await sheet(p).getByRole('button', { name: 'Changer le mot de passe' }).click();
    await sheet(p).getByLabel('Mot de passe actuel').fill('pas le bon du tout');
    await sheet(p).getByLabel('Nouveau mot de passe').fill('la cave du voisin');
    await sheet(p).getByRole('button', { name: 'Changer', exact: true }).click();
    await expect(sheet(p).getByRole('alert')).toContainText('Ce n’est pas votre mot de passe actuel');
    await shot(page, 'password');
    await sheet(p).getByLabel('Mot de passe actuel').fill(GOOD);
    await sheet(p).getByRole('button', { name: 'Changer', exact: true }).click();
    const fresh = (await page.getByRole('list').first().getAttribute('aria-label'))!;
    expect(fresh).not.toBe(code);
    await page.getByRole('button', { name: 'Je l’ai noté' }).click();
    await sheet(p).getByRole('button', { name: 'Se déconnecter partout' }).click();
    await page.getByRole('button', { name: 'J’ai déjà un compte' }).click();
    await page.getByRole('button', { name: 'Mot de passe perdu' }).click();
    await page.getByLabel('Nom').fill(name);
    await page.getByLabel('Code de secours').fill(fresh.toLowerCase());
    await page.getByLabel('Nouveau mot de passe').fill('une autre lampe');
    await shot(page, 'recover');
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await page.getByRole('button', { name: 'Je l’ai noté' }).click();
    await p.ready();
    expect(await p.id()).toBe(id);
  });
}

test('he takes his data with him, then deletes his account', async ({ browser }) => {
  const p = await open(browser, PHONE);
  await p.enter('Liège');
  await keep(p, 'Maurice');
  await p.page.getByRole('button', { name: 'Je l’ai noté' }).click();
  const download = p.page.waitForEvent('download');
  await sheet(p).getByRole('button', { name: 'Télécharger le fichier' }).click();
  const file = JSON.parse(await readFile((await (await download).path())!, 'utf8')) as { players: { name: string }[] };
  expect(file.players[0]!.name).toBe('Maurice');
  await sheet(p).getByRole('button', { name: 'Supprimer mon compte' }).click();
  const erase = sheet(p).getByRole('button', { name: 'Supprimer pour toujours' });
  await expect(erase).toBeDisabled();
  await sheet(p).getByLabel('Écrivez').fill('maurice');
  await sheet(p).getByLabel('Mot de passe').fill(GOOD);
  await shot(p.page, 'erase');
  await erase.click();
  await expect(p.page.getByRole('heading', { name: 'Compte supprimé' })).toBeVisible();
  await shot(p.page, 'deleted');
  await p.page.getByRole('button', { name: 'Recharger' }).click();
  await expect(p.page.getByRole('button', { name: 'Jouer' })).toBeEnabled();
});

test('somebody unpleasant is silenced and reported from his menu, then judged by a moderator', async ({ browser }) => {
  // Three browsers draw the game with the processor.
  test.setTimeout(240_000);
  const at = await openNear(BRUSSELS);
  const [ada, rude, boss] = [await open(browser, PHONE), await open(browser, { viewport: { width: 480, height: 480 } }), await open(browser)];
  for (const [i, p] of [ada, rude, boss].entries()) {
    await p.enter();
    await p.teleport({ x: at.x + i * 2, y: at.y });
  }
  const id = await rude.id();
  await ada.page.waitForFunction((i) => (globalThis as unknown as { bml: { world: { entities: Map<number, unknown> } } }).bml.world.entities.has(i), id);
  await rude.send('talk', { text: 'Va-t’en, sale tricheuse !' });
  const hears = (p: Player, text: string) => p.page.getByRole('dialog', { name: 'Parler' }).getByText(text).first();
  await ada.page.getByRole('button', { name: 'Parler' }).click();
  await expect(hears(ada, 'sale tricheuse')).toBeVisible();
  await ada.page.keyboard.press('Escape');

  await account(ada, 'Les autres');
  await shot(ada.page, 'people');
  const name = await rude.page.evaluate((i) => (globalThis as unknown as { bml: { world: { entities: Map<number, { comps: { name: string } }> } } }).bml.world.entities.get(i)!.comps.name, id);
  await sheet(ada).getByRole('button', { name }).click();
  await shot(ada.page, 'person');
  await sheet(ada).getByRole('button', { name: 'Ne plus entendre' }).click();
  await expect(sheet(ada).getByText('Vous n’entendez plus cette personne.')).toBeVisible();
  await sheet(ada).getByLabel('Motif').selectOption('harassment');
  await sheet(ada).getByLabel('Ce qui s’est passé').fill('Il me suit depuis la gare et recommence à chaque fois que je parle à quelqu’un.');
  await sheet(ada).getByRole('button', { name: 'Envoyer le signalement' }).click();
  await expect(ada.page.getByText('Signalement envoyé.')).toBeVisible();
  await expect(sheet(ada).getByRole('button', { name: `Réentendre : ${name}` })).toBeVisible();
  await shot(ada.page, 'blocked');
  await rude.send('talk', { text: 'tu m’entends encore ?' });
  await boss.page.getByRole('button', { name: 'Parler' }).click();
  await expect(hears(boss, 'tu m’entends encore')).toBeVisible();
  await boss.page.keyboard.press('Escape');
  await ada.page.keyboard.press('Escape');
  await ada.page.getByRole('button', { name: 'Parler' }).click();
  await expect(hears(ada, 'sale tricheuse')).toBeVisible();
  await expect(ada.page.getByText('tu m’entends encore')).toHaveCount(0);

  await keep(boss, 'Hortense');
  await boss.page.getByRole('button', { name: 'Je l’ai noté' }).click();
  await promisify(execFile)(process.execPath, ['apps/server/src/modules/l-accounts/role.ts', 'Hortense', 'admin'], { env: { ...process.env, DATABASE_URL: databaseUrl('e2e') } });
  await boss.page.reload();
  await boss.ready();
  await account(boss, 'Modération');
  await sheet(boss).getByRole('button', { name }).waitFor();
  await shot(boss.page, 'moderation');
  await sheet(boss).getByRole('button', { name }).click();
  await expect(sheet(boss).getByText('sale tricheuse')).toBeVisible();
  await shot(boss.page, 'report');
  await boss.page.setViewportSize(PHONE.viewport);
  await shot(boss.page, 'report');
  await boss.page.setViewportSize(DESK.viewport);
  await sheet(boss).getByLabel('Sanction').selectOption('Suspendu 7 j');
  await sheet(boss).getByLabel('Raison').fill('Harcèlement répété');
  await sheet(boss).getByRole('button', { name: 'Appliquer' }).click();
  await expect(rude.page.getByText('Ce compte est suspendu')).toBeVisible();
  await shot(rude.page, 'suspended');
  await expect(sheet(boss).getByText('Suspendu 7 j : Harcèlement répété')).toBeVisible();
  await sheet(boss).getByRole('button', { name: 'Traité' }).click();
  await expect(sheet(boss).getByText('Aucun signalement')).toBeVisible();
  await sheet(boss).getByRole('button', { name: 'Journal des commandes' }).click();
  await shot(boss.page, 'journal');
});
