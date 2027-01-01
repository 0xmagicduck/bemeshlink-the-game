import { type Browser, type BrowserContextOptions, type TestInfo, expect, test } from '@playwright/test';
import { Redis } from 'ioredis';
import { chain } from '../../apps/server/src/modules/d-radio/air.fixture.ts';
import { content } from '../../packages/content/src/index.ts';
import { ZONE_TILES, zoneIdAt } from '../../packages/shared/src/index.ts';
import { valkeyUrl } from '../../tools/ports.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(240_000);
// A wrong name fails at once, not with the whole test.
test.use({ actionTimeout: 20_000 });

const item = (key: string): number => content.items.need(key).id;
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const computer: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
/** Where to keep the pictures: with the results, unless somebody wants to look at them. */
const shots = process.env.BML_SHOTS;

type Size = BrowserContextOptions;
async function people(browser: Browser, ...sizes: Size[]): Promise<Player[]> {
  return Promise.all(sizes.map(async (o) => {
    const p = new Player(await (await browser.newContext({ ...o, locale: 'fr-BE' })).newPage());
    await p.enter();
    await p.command('give', item('vhf-receiver'), 1);
    return p;
  }));
}
/** Rain takes some dB off: here the distance and the relief alone decide. */
const dry = (p: Player): Promise<void> => p.command('weather', 'clear', 0);
const picture = async (p: Player, info: TestInfo, name: string): Promise<void> => {
  await p.page.waitForTimeout(350);
  await p.page.screenshot({ path: shots ? `${shots}/${name}.png` : info.outputPath(`${name}.png`) });
};
const open = (p: Player): Promise<void> => p.page.getByRole('button', { name: /^Radio/ }).click();
const pick = async (p: Player, label: string): Promise<void> => void (await p.page.getByLabel('Poste en main').selectOption({ label }));
const show = (p: Player, name: string): Promise<void> => p.page.getByRole('tab', { name }).click();
const overlap = (p: Player, a: string, b: string): Promise<boolean> =>
  p.page.evaluate(([x, y]) => {
    const [q, r] = [document.querySelector(x!)?.getBoundingClientRect(), document.querySelector(y!)?.getBoundingClientRect()];
    return !!q && !!r && q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom;
  }, [a, b]);

test('two people out of reach, a repeater between them: a message crosses an empty zone, hop by hop', async ({ browser }, info) => {
  const [west, ridge, east] = chain(1) as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  const [ada, bob] = (await Promise.all([phone, computer].map(async (o) => new Player(await (await browser.newContext({ ...o, locale: 'fr-BE' })).newPage())))) as [Player, Player];
  const problems: string[] = [];
  for (const p of [ada, bob]) p.page.on('pageerror', (e) => problems.push(e.message));
  const shot = async (p: Player, name: string): Promise<void> => {
    await p.page.waitForTimeout(350);
    await p.page.screenshot({ path: shots ? `${shots}/${p === ada ? '390' : '1440'}-${name}.png` : info.outputPath(`${name}.png`) });
  };
  const radio = async (p: Player): Promise<void> => p.page.getByRole('button', { name: /^Radio/ }).click();
  const tab = async (p: Player, name: string): Promise<void> => p.page.getByRole('tab', { name }).click();
  const say = async (p: Player, text: string): Promise<void> => {
    await p.page.getByRole('textbox', { name: /^Message/ }).fill(text);
    await p.page.getByRole('button', { name: 'Émettre' }).click();
  };
  await Promise.all([ada.enter(), bob.enter()]);
  await dry(ada);

  // The first voices: a receiver, a dial, a station of the game.
  for (const p of [ada, bob]) await p.command('give', item('vhf-receiver'), 1);
  await ada.teleport(west);
  await radio(ada);
  await expect(ada.page.getByText('Ce récepteur écoute seulement')).toBeVisible();
  await shot(ada, '1-silence');
  await radio(ada);

  // She builds on the ridge, then goes home. Nobody is left there.
  await ada.teleport(ridge);
  await ada.command('radio.test', 'place', 'repeater', 2, -1);
  await ada.page.waitForTimeout(2500);
  // Too late for its first announcement: she will only know it by asking, with the list already before her eyes.
  await ada.command('give', item('mesh-companion'), 1);
  await shot(ada, '2-repeater');
  await ada.teleport(west);
  await bob.command('give', item('mesh-companion'), 1);
  await bob.teleport(east);
  await bob.page.waitForTimeout(1500);
  // The cell of the repeater sleeps: no process holds it any more.
  const valkey = new Redis(valkeyUrl);
  await expect.poll(async () => (await valkey.keys(`*zone:${zoneIdAt(ridge.x, ridge.y)}`)).length, { timeout: 90_000 }).toBe(0);

  await radio(ada);
  await ada.page.getByLabel('Poste en main').selectOption({ label: 'Compagnon de maillage' });
  await expect(ada.page.getByText('Personne dans le répertoire')).toBeVisible();
  await shot(ada, '3-alone');
  await ada.page.getByRole('button', { name: 'Qui m’entend ?' }).click();
  await tab(ada, 'Réseau');
  await expect(ada.page.getByRole('list', { name: 'Répéteurs connus' }).getByRole('listitem').first()).toBeVisible({ timeout: 20_000 });
  await ada.page.getByRole('button', { name: 'Essayer ce site' }).click();
  await expect(ada.page.getByText(/Un répéteur y serait entendu/)).toBeVisible();
  await shot(ada, '4-network-plan');

  await tab(ada, 'Messages');
  await ada.page.getByRole('button', { name: /^Public/ }).click();
  await say(ada, 'Le pont tient encore. Je laisse du cuivre au pied du mât.');
  await expect(ada.page.getByText(/Repris par|Entendu par quelqu’un/)).toBeVisible();
  await shot(ada, '5-under-way');
  await expect(ada.page.getByText('Entendu par quelqu’un')).toBeVisible();
  await expect(bob.page.locator('.radio-heard').getByText('Le pont tient encore. Je laisse du cuivre au pied du mât.')).toBeVisible();
  expect((await valkey.keys(`*zone:${zoneIdAt(ridge.x, ridge.y)}`)).length).toBe(0);
  valkey.disconnect();
  // The same way on the map, and in words: who passed it on, when, and how well that relay heard.
  await expect(ada.page.getByRole('img', { name: /^Carte du chemin/ })).toBeVisible();
  await expect(ada.page.locator('.way-hops li')).toHaveText(/signal (bon|correct|faible), en [\d,]+ s/);
  await shot(ada, '5-way');
  // He has not walked yet: his first message covers neither the hint nor the credits. And it is announced.
  await expect(bob.page.locator('.radio-glance > [aria-live]').last()).toContainText(/Le pont tient encore/);
  await shot(bob, '5-received');

  // He answers her alone, by the way the message came.
  await radio(bob);
  await bob.page.getByLabel('Poste en main').selectOption({ label: 'Compagnon de maillage' });
  const contact = bob.page.getByRole('button', { name: /Compagnon, chemin encore inconnu/ });
  await contact.click();
  await say(bob, 'Reçu. J’arrive par l’est avec deux batteries.');
  await expect(bob.page.getByText(/^Reçu, par un relais, en/)).toBeVisible({ timeout: 30_000 });
  await shot(bob, '6-acknowledged');
  await ada.page.getByRole('button', { name: 'Toutes les conversations' }).click();
  await shot(ada, '6-conversations');
  await tab(ada, 'Carnet');
  await expect(ada.page.getByRole('list', { name: 'Cartes de contact' }).getByRole('listitem')).toHaveCount(1);
  await shot(ada, '7-logbook');
  await tab(ada, 'Poste');
  await shot(ada, '8-set');
  await tab(bob, 'Réseau');
  await expect(bob.page.getByRole('list', { name: 'Répéteurs connus' }).getByRole('listitem').first()).toBeVisible();
  await shot(bob, '8-network');
  await tab(bob, 'Poste');
  await shot(bob, '9-set');

  // Out of reach, it fails, and says where and what to do. The name of the repeater is public, hers is not given.
  await tab(bob, 'Messages');
  await ada.teleport({ x: west.x - 60 * ZONE_TILES, y: west.y });
  await ada.page.waitForTimeout(2500);
  await tab(ada, 'Messages');
  await ada.page.getByRole('button', { name: /^Public/ }).click();
  await say(ada, 'Quelqu’un m’entend d’ici ?');
  await expect(ada.page.getByText(/^(Pas arrivé|Arrêté devant)/)).toBeVisible();
  await shot(ada, '9-out-of-reach');
  await expect(bob.page.getByText('Quelqu’un m’entend d’ici ?')).toHaveCount(0);
  // He writes to her by the way he knows, and nobody answers any more: he sees his set try again, not fail.
  await say(bob, 'Tu es toujours là ?');
  // Each attempt says so until a relay takes it up: a slow browser may miss one.
  await expect(bob.page.getByText(/^Nouvel essai, [2-5] sur 5/).last()).toBeVisible({ timeout: 45_000 });
  await shot(bob, '10-again');

  // Closed, opened again: what was said is still there.
  await ada.page.reload();
  await ada.ready();
  await radio(ada);
  await ada.page.getByLabel('Poste en main').selectOption({ label: 'Compagnon de maillage' });
  await expect(ada.page.getByText(/Quelqu’un m’entend d’ici/)).toBeVisible();
  // Nothing overflows sideways.
  for (const p of [ada, bob]) expect(await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(problems).toEqual([]);
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});

test('a voice loses words with distance, and the keyboard is enough', async ({ browser }, info) => {
  const [ada, bob] = (await Promise.all([computer, phone].map(async (o) => new Player(await (await browser.newContext({ ...o, locale: 'fr-BE' })).newPage())))) as [Player, Player];
  await Promise.all([ada.enter(), bob.enter()]);
  await dry(ada);
  const { x, y } = chain(1)[0]!;
  await ada.teleport({ x, y });
  await ada.command('give', item('vhf-handheld'), 1);
  await bob.command('give', item('vhf-receiver'), 1);
  await ada.page.waitForTimeout(1500);
  await ada.page.keyboard.press('r');
  const field = ada.page.getByLabel(/^Message en clair sur 145,00 MHz/);
  await expect(field).toBeVisible();
  const text = 'le relais de la crête tombe chaque nuit quand la pluie commence et personne ne sait pourquoi venez voir';
  // Far enough for some of it to be lost on the way, whatever the weather.
  for (const cells of [4, 6, 7, 8]) {
    await bob.teleport({ x: x - cells * ZONE_TILES, y });
    await bob.page.waitForTimeout(2000);
    await field.fill(text);
    await field.press('Enter');
    await ada.page.waitForTimeout(1600);
    if (await bob.page.locator('.radio-heard .lost').count()) break;
  }
  await expect(bob.page.locator('.radio-heard .lost').first()).toBeVisible();
  await bob.page.getByRole('button', { name: /^Radio/ }).click();
  await expect(bob.page.getByText(/signal faible/).first()).toBeVisible();
  await bob.page.waitForTimeout(350);
  // He adjusts his set while somebody calls: the tab counts it, a screen reader says it, and it is still there once the panel is closed.
  await bob.teleport({ x: x - ZONE_TILES, y });
  await bob.page.waitForTimeout(2000);
  await show(bob, 'Poste');
  await field.fill('Au secours, le pont est coupé.');
  await field.press('Enter');
  await expect(bob.page.getByRole('tab', { name: 'Écoute (1)' })).toBeVisible();
  await expect(bob.page.locator('.radio-glance > [aria-live]').last()).toContainText('Au secours');
  await picture(bob, info, '390-unread');
  await open(bob);
  await expect(bob.page.locator('.radio-heard').getByText('Au secours')).toBeVisible();
  await bob.page.locator('.radio-heard').click();
  await expect(bob.page.getByRole('tab', { name: 'Écoute', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(bob.page.locator('.radio-log').getByText('Au secours')).toBeVisible();
  await bob.page.screenshot({ path: shots ? `${shots}/390-voice-lost.png` : info.outputPath('voice.png') });
  await ada.page.screenshot({ path: shots ? `${shots}/1440-voice.png` : info.outputPath('voice-sent.png') });
  // He listens to voices while somebody writes on the mesh: the choice of the set says where it waits.
  for (const p of [ada, bob]) await p.command('give', item('mesh-companion'), 1);
  await ada.page.waitForTimeout(3000);
  await pick(ada, 'Compagnon de maillage');
  await pick(bob, 'Récepteur VHF');
  await ada.page.getByRole('button', { name: /^Public/ }).click();
  await ada.page.getByRole('textbox', { name: /^Message/ }).fill('Au secours sur le maillage');
  await ada.page.getByRole('button', { name: 'Émettre' }).click();
  await expect(bob.page.locator('.radio-sets .radio-unread')).toHaveText('1', { timeout: 30_000 });
  // However far down the conversation is read.
  await expect(bob.page.locator('.radio-sets .radio-unread')).toBeInViewport({ ratio: 1 });
  await picture(bob, info, '390-unread-other-set');
  await pick(bob, 'Compagnon de maillage (1)');
  await expect(bob.page.locator('.radio-sets .radio-unread')).toHaveCount(0);
  await expect(bob.page.getByRole('tab', { name: 'Messages (1)' })).toBeVisible();
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});

test('the first voice of a walker pushes nothing, and a jammer is found by its noise', async ({ browser }, info) => {
  const [cat, dan] = (await people(browser, phone, computer)) as [Player, Player];
  await dry(cat);
  const { x, y } = chain(1)[0]!;
  await cat.teleport({ x, y });
  await dan.teleport({ x: x - 2 * ZONE_TILES, y: y + 120 });
  for (const key of ['vhf-handheld', 'vhf-jammer', 'hf-suitcase']) await dan.command('give', item(key), 1);
  await cat.command('give', item('direction-loop'), 1);
  await dan.page.waitForTimeout(3000);
  await open(dan);
  await pick(dan, 'Portatif VHF');
  const field = dan.page.getByRole('textbox', { name: /^Message/ });
  await field.fill('Ici le pont. Quelqu’un m’entend ?');
  await field.press('Enter');
  await expect(dan.page.getByText('Entendu par quelqu’un')).toBeVisible();
  await expect(cat.page.locator('.radio-heard')).toBeVisible();
  await expect(cat.page.locator('.hint')).toBeVisible();
  for (const b of ['.hint', '.hud-topLeft > :last-child']) expect(await overlap(cat, '.radio-heard', b), b).toBe(false);
  expect(await overlap(cat, '.hint', '.hud-topLeft > :last-child')).toBe(false);
  await picture(cat, info, '390-first-voice');

  await pick(dan, 'Brouilleur VHF');
  await show(dan, 'Poste');
  await dan.page.getByRole('button', { name: 'Brouiller' }).click();
  await picture(dan, info, '1440-jamming');
  await open(cat);
  await expect(cat.page.getByText(/^Dernier signal : un brouillage sur/)).toBeVisible({ timeout: 30_000 });
  await cat.page.getByRole('button', { name: 'Relever la direction' }).first().click();
  await expect(cat.page.getByText(/^Le signal vient (du|de l’)/)).toBeVisible();
  await picture(cat, info, '390-bearing');
  await show(cat, 'Réseau');
  await cat.page.getByRole('button', { name: 'Rapprocher' }).click();
  await picture(cat, info, '390-bearing-map');
  await dan.page.getByRole('button', { name: 'Cesser de brouiller' }).click();

  // Short waves: nobody there, and the advice speaks of the hour, not of relays.
  await pick(dan, 'Valise à ondes courtes');
  await expect(dan.page.getByText('Soleil')).toBeVisible({ timeout: 20_000 });
  await picture(dan, info, '1440-hf-set');
  await show(dan, 'Écoute');
  await field.fill('Ici les Ardennes, qui reçoit ?');
  await field.press('Enter');
  await expect(dan.page.getByText(/Personne ne l’a entendu\. (Les ondes courtes|Le soleil)/)).toBeVisible();
  await picture(dan, info, '1440-hf');
  await Promise.all([cat, dan].map((p) => p.page.context().close()));
});

test('a room opens with its password, says so when it is empty, and a cable shows on the map', async ({ browser }, info) => {
  const [ada, bob] = (await people(browser, phone, computer)) as [Player, Player];
  await dry(ada);
  const { x, y } = chain(1)[1]!;
  for (const p of [ada, bob]) {
    await p.teleport({ x, y });
    await p.command('give', item('mesh-companion'), 1);
  }
  await ada.page.waitForTimeout(2000);
  for (const [key, dx, dy] of [['room-server', 1, -1], ['repeater', -1, -1], ['repeater', -1, 1]] as const) await ada.command('radio.test', 'place', key, dx, dy);
  await ada.command('give', item('field-cable'), 1);
  await ada.page.waitForTimeout(3000);
  await open(ada);
  await pick(ada, 'Salle des messages');
  await show(ada, 'Poste');
  await ada.page.getByLabel('Nouveau mot de passe').fill('mousse');
  await ada.page.getByRole('button', { name: 'Changer l’accès' }).click();
  await expect(ada.page.getByText('La salle a un nouvel accès.')).toBeVisible();
  await show(ada, 'Messages');
  await expect(ada.page.getByRole('button', { name: 'M’annoncer au loin' })).toBeVisible();
  // On a phone the sheet takes nearly all the height: what is announced must not cover its controls.
  // In one go: a toast lasts five seconds, less than three clicks and a picture on a slow machine.
  const toasts = await ada.page.evaluate(async () => {
    for (const name of ['Qui m’entend ?', 'M’annoncer au loin', 'Poste']) [...document.querySelectorAll('button')].find((b) => b.textContent === name)!.click();
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return { many: document.querySelectorAll('.toast').length > 1, bottom: document.querySelector('.toasts')!.getBoundingClientRect().bottom, sheet: document.querySelector('.sheet')!.getBoundingClientRect().top };
  });
  await picture(ada, info, '390-toasts');
  expect(toasts.many).toBe(true);
  expect(toasts.bottom).toBeLessThanOrEqual(toasts.sheet);

  await open(bob);
  await pick(bob, 'Compagnon de maillage');
  await bob.page.getByRole('button', { name: /Salle des messages,/ }).click();
  const enter = async (password: string): Promise<void> => {
    await bob.page.getByLabel('Mot de passe de la salle').fill(password);
    await bob.page.getByRole('button', { name: 'Entrer', exact: true }).click();
  };
  const field = bob.page.getByRole('textbox', { name: /^Message/ });
  // Without the password, the room receives and refuses: nothing says it was delivered.
  await field.fill('Ouvrez-moi.');
  await field.press('Enter');
  await expect(bob.page.getByText(/l’a reçu sans le garder/)).toBeVisible({ timeout: 30_000 });
  await picture(bob, info, '1440-room-refused');
  await enter('fougère');
  await expect(bob.page.getByText(/refuse ce mot de passe/)).toBeVisible({ timeout: 30_000 });
  await bob.page.waitForTimeout(1500);
  await enter('mousse');
  await expect(bob.page.getByText(/vous ouvre : rien de nouveau/)).toBeVisible({ timeout: 30_000 });
  // The form that held the focus is gone: what replaces it takes it.
  const again = bob.page.getByRole('button', { name: 'Donner un autre mot de passe' });
  await expect(again).toBeFocused();
  await field.fill('Rendez-vous à l’aube, au gué.');
  await field.press('Enter');
  await expect(bob.page.getByText(/^Reçu, en direct, en/)).toBeVisible({ timeout: 30_000 });
  // Inside, the form is gone. It stays within reach: the owner may change the password.
  await expect(bob.page.getByLabel('Mot de passe de la salle')).toHaveCount(0);
  await picture(bob, info, '1440-room');
  await again.click();
  await expect(bob.page.getByLabel('Mot de passe de la salle')).toBeFocused();
  await expect(bob.page.getByText('Donner un autre mot de passe')).toHaveCount(0);
  await picture(bob, info, '1440-room-password');
  await bob.page.keyboard.type('mousse');
  await bob.page.keyboard.press('Enter');
  await expect(again).toBeFocused();
  // Refused: the form comes back where he was.
  await bob.page.waitForTimeout(1500);
  await bob.page.keyboard.press('Enter');
  await bob.page.keyboard.type('fougère');
  await bob.page.keyboard.press('Enter');
  await expect(again).toBeFocused();
  await expect(bob.page.getByLabel('Mot de passe de la salle')).toBeFocused({ timeout: 30_000 });

  // Two stations joined: the cable is not drawn like a link of the air.
  await open(ada);
  const ends = await ada.page.evaluate((def) => {
    const all = (globalThis as unknown as { bml: { world: { entities: Map<number, { kind: string; def?: number }>; containers: { value: Map<number, { slots: ({ item: number } | undefined)[] }> } } } }).bml.world;
    return [...all.entities].filter(([, e]) => e.kind === 'structure' && e.def === def).map(([id]) => id).slice(-2);
  }, content.structures.need('repeater').id);
  expect(ends).toHaveLength(2);
  for (const entity of ends) {
    const slot = await ada.page.evaluate((cable) => {
      const all = (globalThis as unknown as { bml: { world: { containers: { value: Map<number, { slots: ({ item: number } | undefined)[] }> } } } }).bml.world;
      return [...all.containers.value].flatMap(([container, c]) => c.slots.flatMap((s, i) => (s?.item === cable ? [{ container, slot: i }] : [])))[0]!;
    }, item('field-cable'));
    await ada.send('inv.useOn', { ...slot, entity });
    await ada.page.waitForTimeout(400);
  }
  // It is laid with the next save.
  await expect(ada.page.getByText(/^Câble tiré/)).toBeVisible({ timeout: 20_000 });
  // A key is shown by groups of four, and given back as it is shown.
  await open(ada);
  await pick(ada, 'Compagnon de maillage');
  await show(ada, 'Messages');
  await ada.page.getByRole('button', { name: 'Ajouter un canal' }).click();
  await ada.page.getByLabel('Nom du canal').fill('Crête');
  await ada.page.getByLabel('Clé reçue').fill('0123 4567');
  await ada.page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ada.page.getByRole('alert').filter({ hasText: 'Cette clé n’est pas complète' })).toBeVisible();
  await picture(ada, info, '390-key');
  await ada.page.getByLabel('Clé reçue').fill('0123 4567 89ab cdef 0123 4567 89AB CDEF');
  await ada.page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ada.page.getByRole('button', { name: /^Crête/ })).toBeVisible();
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});
