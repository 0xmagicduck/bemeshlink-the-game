import { type Browser, type BrowserContextOptions, type TestInfo, expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(420_000);
// A wrong name fails at once, not with the whole test.
test.use({ actionTimeout: 15_000 });

const item = (key: string): number => content.items.need(key).id;
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const computer: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
/** Where to keep the pictures: with the results, unless somebody wants to look at them. */
const shots = process.env.BML_SHOTS;
declare const bml: { world: { entities: Map<number, { kind: string; def: number; comps: { name?: string; clan?: { tag: string } } }> } };

async function person(browser: Browser, size: BrowserContextOptions, problems: string[]): Promise<Player> {
  const p = new Player(await (await browser.newContext({ ...size, locale: 'fr-BE', timezoneId: 'Europe/Brussels' })).newPage());
  p.page.on('pageerror', (e) => problems.push(e.message));
  await p.enter();
  return p;
}
const button = (p: Player, name: string | RegExp) => p.page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (p: Player, name: string): Promise<void> => p.page.getByRole('tab', { name }).click();
const sheet = (p: Player) => p.page.getByRole('dialog', { name: 'Clan' });
const open = async (p: Player): Promise<void> => void ((await sheet(p).count()) || (await button(p, /^Clan/).click()));
const structure = (p: Player, key: string): Promise<number> =>
  p.page.waitForFunction((def) => [...bml.world.entities].find(([, e]) => e.kind === 'structure' && e.def === def)?.[0], content.structures.need(key).id).then((h) => h.jsonValue() as Promise<number>);
async function picture(p: Player, info: TestInfo, name: string): Promise<void> {
  await p.page.waitForTimeout(350);
  await p.page.screenshot({ path: shots ? `${shots}/${p.page.viewportSize()!.width}-${name}.png` : info.outputPath(`${p.page.viewportSize()!.width}-${name}.png`) });
}

test('a clan, an alliance, a war, a raid, and somebody shown the door', async ({ browser }, info) => {
  const problems: string[] = [];
  const [ada, bob, cara] = (await Promise.all([phone, computer, computer].map((s) => person(browser, s, problems)))) as [Player, Player, Player];
  const [adaName, bobName, caraName] = (await Promise.all([ada, bob, cara].map(async (p) => p.page.evaluate((id) => bml.world.entities.get(id)?.comps.name, await p.id())))) as [string, string, string];
  const at = await openNear(BRUSSELS, 6);
  await ada.command('weather', 'clear', 0);
  await ada.teleport(at);
  await bob.teleport({ x: at.x + 2, y: at.y });
  await cara.teleport({ x: at.x + 1, y: at.y + 4 });
  for (const [key, qty] of [['plank', 40], ['bread', 12], ['mesh-companion', 1]] as const) await ada.command('give', item(key), qty);
  await bob.command('give', item('mesh-companion'), 1);
  await cara.command('give', item('candle'), 30);

  // ---- A clan
  await open(ada);
  await picture(ada, info, '01-sans-clan');
  await button(ada, 'Fonder un clan').click();
  await ada.page.getByLabel('Nom').fill('Veilleurs du Ru');
  await ada.page.getByLabel('Sigle').fill('vdr');
  await ada.page.getByRole('radio', { name: 'Mousse' }).check();
  await picture(ada, info, '02-fonder');
  await button(ada, 'Hisser le drapeau').click();
  await expect(sheet(ada).getByRole('heading', { name: 'Veilleurs du Ru' })).toBeVisible();

  await button(ada, 'Inviter').click();
  await picture(ada, info, '03-inviter');
  await sheet(ada).getByRole('button', { name: new RegExp(bobName) }).click();
  await open(bob);
  await expect(sheet(bob).getByText(`${adaName} vous invite`)).toBeVisible();
  await picture(bob, info, '04-invitation');
  await button(bob, 'Rejoindre').click();
  await expect(sheet(bob).getByText('2 sur 64')).toBeVisible();
  await button(ada, 'Retour').click();
  await picture(ada, info, '05-gens');
  await sheet(ada).getByRole('button', { name: new RegExp(bobName) }).click();
  await ada.page.getByLabel('Rôle').selectOption({ label: 'Officier' });
  // Going through the list is not deciding.
  await expect(button(ada, 'Donner ce rôle')).toBeEnabled();
  await button(ada, 'Donner ce rôle').click();
  await expect(button(ada, 'Donner ce rôle')).toBeDisabled();
  await picture(ada, info, '06-membre');
  await button(ada, 'Retour').click();
  await button(ada, 'Rôles').click();
  await sheet(ada).getByRole('button', { name: /Officier/ }).click();
  await picture(ada, info, '07-role');
  await button(ada, 'Retour').click();
  await button(ada, 'Retour').click();

  // ---- What is put together is somewhere
  await tab(ada, 'Trésor');
  await expect(sheet(ada).getByText('Le trésor est là où est le coffre')).toBeVisible();
  await picture(ada, info, '08-tresor-absent');
  await ada.command('radio.test', 'place', 'clan-treasury', 1, -1);
  await expect(sheet(ada).getByText('Le coffre est vide.')).toBeVisible();
  const store = async (name: RegExp): Promise<void> => {
    await sheet(ada).getByRole('group', { name: 'Dans votre sac' }).getByRole('button', { name }).first().click();
    // It lasts as long as the save, which may be short: watched, not polled.
    const told = ada.page.evaluate(() => new Promise<void>((resolve) => {
      const watch = new MutationObserver(() => document.body.textContent?.includes('On range :') && (watch.disconnect(), resolve()));
      watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    }));
    await button(ada, 'Déposer').click();
    await told;
  };
  await store(/^Planche/);
  await expect(sheet(ada).getByRole('group', { name: 'Dans la trésorerie' }).getByRole('button', { name: 'Planche, 40' })).toBeVisible();
  await store(/^Pain/);
  await sheet(ada).getByRole('group', { name: 'Dans la trésorerie' }).getByRole('button', { name: /^Planche/ }).click();
  await picture(ada, info, '09-tresor');
  await button(ada, 'Partager').click();
  await expect(sheet(ada).getByText('Votre part vous attend')).toBeVisible();
  await button(ada, 'Prendre ma part').click();
  await expect(sheet(ada).getByText('Votre part vous attend')).toBeHidden();

  // With the keyboard, each step of the tax is a thought; only the button writes it down.
  await ada.page.getByLabel(/^Taxe sur nos terres/).focus();
  for (let i = 0; i < 6; i++) await ada.page.keyboard.press('ArrowRight');
  await expect(sheet(ada).getByText('Taxe sur nos terres, 6 %')).toBeVisible();
  await ada.page.keyboard.press('Tab');
  await ada.page.keyboard.press('Enter');
  await expect(button(ada, 'Fixer la taxe')).toBeDisabled();
  await tab(ada, 'Registre');
  await sheet(ada).getByRole('button', { name: 'Du clan' }).click();
  await expect(sheet(ada).getByText(/a fixé la taxe/)).toHaveCount(1);
  await expect(sheet(ada).getByText(/a donné un nouveau rôle/)).toHaveCount(1);

  // ---- Land
  await ada.command('radio.test', 'place', 'claim-post', -1, 1);
  const claim = await structure(ada, 'claim-post');
  await ada.send('clan.territory', { claim, on: true });
  await tab(ada, 'Voisins');
  await expect(sheet(ada).getByText('1 sur 4')).toBeVisible();
  await picture(ada, info, '10-voisins');

  // ---- An alliance, by voice
  await open(cara);
  await button(cara, 'Fonder un clan').click();
  await cara.page.getByLabel('Nom').fill('La Compagnie');
  await cara.page.getByLabel('Sigle').fill('CIE');
  await cara.page.getByRole('radio', { name: 'Rouille' }).check();
  await picture(cara, info, '02-fonder');
  await button(cara, 'Hisser le drapeau').click();
  await sheet(ada).getByRole('button', { name: 'CIE' }).click();
  await picture(ada, info, '11-parler');
  await button(ada, 'Proposer un pacte').click();
  await tab(cara, 'Voisins');
  await expect(sheet(cara).getByText('propose un pacte de 14 jours')).toBeVisible();
  await button(cara, 'Refuser').click();
  await expect(sheet(ada).getByText('Ils ont dit non au pacte de 14 jours')).toBeVisible();
  await picture(ada, info, '25-refus');
  await button(ada, 'Ranger').click();
  await expect(sheet(ada).getByText('Ils ont dit non au pacte de 14 jours')).toBeHidden();
  await sheet(ada).getByRole('button', { name: /CIE|La Compagnie/ }).click();
  await button(ada, 'Proposer une alliance').click();
  await expect(sheet(cara).getByText('propose une alliance')).toBeVisible();
  await picture(cara, info, '12-proposition');
  await button(cara, 'Accepter').click();
  await expect(sheet(ada).getByText('Alliance, un canal commun')).toBeVisible();
  await expect(sheet(cara).getByText('Alliance, un canal commun')).toBeVisible();
  await sheet(ada).getByRole('button', { name: /La Compagnie/ }).click();
  await button(ada, 'Reprendre sa parole').click();
  await picture(ada, info, '13-rompre');
  await ada.page.getByRole('dialog', { name: /Reprendre la parole/ }).getByRole('button', { name: 'Reprendre sa parole' }).click();
  await expect(sheet(cara).getByText(/^Pacte jusqu’au/)).toBeVisible();
  await ada.command('clock', 1, 1445);
  await expect(sheet(cara).getByText(/^Pacte jusqu’au/)).toBeHidden();

  for (const [name, file] of [['Trésor', '21-tresor'], ['Registre', '22-registre'], ['Voisins', '23-voisins']] as const) {
    await tab(bob, name);
    await picture(bob, info, file);
  }
  await tab(ada, 'Gens');
  await button(ada, 'Drapeau et départ').click();
  await picture(ada, info, '24-drapeau');
  await button(ada, 'Retour').click();
  await tab(ada, 'Voisins');

  // ---- A war, with its notice and its hours
  await sheet(ada).getByRole('button', { name: /CIE|La Compagnie/ }).click();
  await button(ada, 'Préparer une guerre').click();
  await ada.page.getByRole('radio', { name: 'Un tribut' }).check();
  await ada.page.getByLabel('Ce que vous réclamez').selectOption({ label: 'Bougie' });
  await button(ada, 'Ajouter').click();
  await ada.page.getByRole('radio', { name: 'Un tribut' }).scrollIntoViewIfNeeded();
  await picture(ada, info, '14-preparer');
  // They walk away: what was being written stays, and says why it cannot be sent.
  await cara.teleport({ x: at.x + 60, y: at.y });
  await expect(sheet(ada).getByText(/^Vous les avez perdus de vue/)).toBeVisible();
  await expect(sheet(ada).getByRole('heading', { name: 'Guerre contre La Compagnie' })).toBeVisible();
  await expect(sheet(ada).getByText(/^10\s×\sBougie$/)).toBeVisible();
  await cara.teleport({ x: at.x + 1, y: at.y + 4 });
  await expect(sheet(ada).getByText(/^Vous les avez perdus de vue/)).toBeHidden();
  // The window has to be open when the test comes back to it, whatever the hour it runs at.
  const now = await ada.page.evaluate(() => new Date((globalThis as unknown as { bml: { world: { now(): number } } }).bml.world.now()).getHours());
  const set = (label: RegExp, value: number): Promise<void> => ada.page.getByLabel(label).fill(String(value));
  await set(/^Les raids ouvrent/, ((now + 23) % 24) * 60);
  await set(/^Ils durent/, 240);
  await button(ada, 'Déclarer la guerre').click();
  await ada.page.getByRole('dialog', { name: /Déclarer la guerre à/ }).getByRole('button', { name: 'Déclarer la guerre' }).click();
  await expect(sheet(cara).getByText(/^Les raids commencent/)).toBeVisible();
  await picture(cara, info, '15-guerre-preavis');
  // Until the first day, the one who declared it may still call it off; the other one can only give in.
  await expect(button(ada, 'Retirer la déclaration')).toBeVisible();
  await expect(button(cara, 'Se rendre')).toBeVisible();
  // Out of the land of Ada, where she could take it down without a war.
  await cara.command('radio.test', 'place', 'plank-chest', 12 + 3, 0);
  const chest = await structure(ada, 'plank-chest');
  await ada.command('clan.raid', chest);
  await expect(ada.page.getByText('Votre clan n’est pas en guerre avec celui-ci. Ce mur ne cède pas.')).toBeVisible();
  expect(await ada.sees(chest)).toBe(true);
  await ada.command('clock', 1, 1445);
  await expect(sheet(ada).getByText(/^Raids ouverts encore .* jusqu’à .* chez vous/)).toBeVisible();
  await expect(cara.page.getByText(/^Raids ouverts contre Veilleurs du Ru, encore \d h \d\d$/)).toBeVisible();
  await ada.command('clan.raid', chest);
  await expect.poll(() => ada.sees(chest)).toBe(false);
  await expect(sheet(ada).getByText('3 à 0, le premier à 30 gagne')).toBeVisible();
  await expect(sheet(cara).getByText('0 à 3, le premier à 30 gagne')).toBeVisible();
  await sheet(ada).getByText('Guerre contre').scrollIntoViewIfNeeded();
  await picture(ada, info, '16-guerre');
  await picture(cara, info, '16-guerre');

  // ---- Shown the door: the channel goes with its key, and the war stays
  await open(bob);
  await button(bob, 'Fermer').click();
  const channel = bob.page.getByRole('button', { name: /^Veilleurs du Ru/ });
  await button(bob, /^Radio|MHz/).first().click();
  await expect(channel).toBeVisible();
  await tab(ada, 'Gens');
  await sheet(ada).getByRole('button', { name: new RegExp(bobName) }).click();
  await button(ada, 'Exclure').click();
  await ada.page.getByRole('dialog', { name: new RegExp(`Exclure ${bobName}`) }).getByRole('button', { name: 'Exclure' }).click();
  await expect(bob.page.getByText('Le clan Veilleurs du Ru vous a mis à la porte. Son canal a changé de clé.')).toBeVisible();
  await expect(channel).toBeHidden();
  await bob.page.keyboard.press('Escape');
  await open(bob);
  await expect(sheet(bob).getByText('Guerre contre La Compagnie')).toBeVisible();
  await expect(sheet(bob).getByText('Vous marchez sans drapeau')).toBeVisible();
  // It follows him, and it is no longer his to end.
  await expect(sheet(bob).getByText(/^Vous la finissez pour Veilleurs du Ru/)).toBeVisible();
  await expect(button(bob, 'Se rendre')).toHaveCount(0);
  await picture(bob, info, '17-dehors');

  // ---- And all of it is written down, while the page is open
  await tab(ada, 'Registre');
  await sheet(ada).getByRole('button', { name: 'Entre clans' }).click();
  await expect(sheet(ada).getByRole('listitem').filter({ hasText: 'La Compagnie' }).first()).toBeVisible();
  await button(cara, 'Se rendre').click();
  await cara.page.getByRole('dialog', { name: /^Se rendre/ }).getByRole('button', { name: 'Se rendre' }).click();
  await expect(sheet(cara).getByText('Guerre contre')).toBeHidden();
  await expect(sheet(ada).getByText(/a accroché un drap|se rend\. Quelqu’un/)).toBeVisible();
  await picture(ada, info, '18-registre');
  await sheet(ada).getByRole('button', { name: 'Du clan' }).click();
  await expect(sheet(ada).getByText(`${adaName} a planté un drapeau et lui a donné un nom : Veilleurs du Ru.`)).toBeVisible();
  await picture(ada, info, '19-registre-clan');
  await tab(cara, 'Registre');
  await expect(sheet(cara).getByText('Le registre est resté au coffre')).toBeVisible();
  await picture(cara, info, '20-registre-absent');

  // ---- What the war costs: told to both, and seen where it waits
  await tab(ada, 'Voisins');
  await expect(sheet(ada).getByText(/^Ils vous doivent 10\s×\sBougie/)).toBeVisible();
  await picture(ada, info, '26-tribut-gagne');
  await tab(cara, 'Voisins');
  await expect(sheet(cara).getByText(/^Vous leur devez 10\s×\sBougie/)).toBeVisible();
  await cara.command('radio.test', 'place', 'clan-treasury', 1, 1);
  await tab(cara, 'Trésor');
  await sheet(cara).getByRole('group', { name: 'Dans votre sac' }).getByRole('button', { name: /^Bougie/ }).click();
  await button(cara, 'Déposer').click();
  await expect(sheet(cara).getByText('Mis de côté pour Veilleurs du Ru')).toBeVisible();
  await expect(sheet(cara).getByRole('group', { name: 'Dans la trésorerie' }).getByRole('button', { name: 'Bougie, 20' })).toBeVisible();
  await picture(cara, info, '27-mis-de-cote');
  expect(caraName).toBeTruthy();
  expect(problems).toEqual([]);
  await Promise.all(browser.contexts().map((c) => c.close()));
});

test('an invitation travels by radio, and is answered with the keyboard alone', async ({ browser }, info) => {
  const problems: string[] = [];
  const [ada, bob] = (await Promise.all([phone, computer].map((s) => person(browser, s, problems)))) as [Player, Player];
  // Away from the first two clans, in the same world.
  const at = await openNear({ x: BRUSSELS.x + 300, y: BRUSSELS.y }, 6);
  const bobName = await bob.page.evaluate((id) => bml.world.entities.get(id)?.comps.name ?? '', await bob.id());
  await ada.command('weather', 'clear', 0);
  for (const p of [ada, bob]) await p.command('give', item('mesh-companion'), 1);
  await ada.teleport(at);
  // Beyond voice, within the reach of a small set.
  await bob.teleport(await openNear({ x: at.x + 60, y: at.y }, 2));
  await ada.send('clan.create', { name: 'Ceux du Pont', tag: 'PONT', color: 0x86a656 });
  await open(ada);
  await button(ada, 'Inviter').click();
  await expect(sheet(ada).getByRole('button', { name: new RegExp(bobName) })).toHaveCount(0);
  await expect(sheet(ada).getByText('Aucun contact sur le mesh. Entendez d’abord quelqu’un.')).toBeVisible();

  // His voice first: one invites somebody, not a name.
  await button(bob, /^Radio/).click();
  await bob.page.getByRole('button', { name: /^Public/ }).click();
  await bob.page.getByRole('textbox', { name: /^Message/ }).fill('ici Bob, il y a du pain');
  await button(bob, 'Émettre').click();
  await expect(ada.page.getByLabel('Contact')).toBeVisible({ timeout: 30_000 });
  await picture(ada, info, '30-inviter-radio');
  await button(ada, 'Émettre l’invitation').click();
  await expect(ada.page.getByText(/^L’invitation est partie vers/)).toBeVisible();
  await bob.page.keyboard.press('Escape');
  await expect(bob.page.getByText(/vous invite : Ceux du Pont/)).toBeVisible({ timeout: 60_000 });
  await bob.page.keyboard.press('KeyK');
  await expect(sheet(bob)).toBeVisible();
  const join = button(bob, 'Rejoindre');
  for (let i = 0; i < 4 && !(await join.evaluate((e) => e === document.activeElement)); i++) await bob.page.keyboard.press('Tab');
  await bob.page.keyboard.press('Enter');
  await expect(sheet(bob).getByText('2 sur 64')).toBeVisible();

  // A page over another keeps the focus in the sheet: close, back.
  await button(bob, 'Rôles').focus();
  for (const key of ['Enter', 'Tab', 'Tab', 'Enter']) await bob.page.keyboard.press(key);
  await expect(sheet(bob).getByText('2 sur 64')).toBeVisible();
  await expect(sheet(bob)).toBeFocused();

  // The same in English, after a reload: everything is told again.
  await bob.page.evaluate(() => localStorage.setItem('bml.lang', 'en'));
  await bob.page.reload();
  await bob.ready();
  await bob.page.keyboard.press('KeyK');
  await expect(sheet(bob).getByText('2 of 64')).toBeVisible();
  await bob.page.getByRole('tab', { name: 'Ledger' }).click();
  await expect(sheet(bob).getByText('The ledger stayed at the chest')).toBeVisible();
  await picture(bob, info, '31-english');
  expect(problems).toEqual([]);
  await Promise.all(browser.contexts().map((c) => c.close()));
});
