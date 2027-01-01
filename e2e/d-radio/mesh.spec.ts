import { type BrowserContextOptions, expect, test } from '@playwright/test';
import { HERE, Sky, chain } from '../../apps/server/src/modules/d-radio/air.fixture.ts';
import { beaconSignal, beaconsAround } from '../../apps/server/src/modules/d-radio/beacons.ts';
import { content } from '../../packages/content/src/index.ts';
import { ZONE_TILES } from '../../packages/shared/src/index.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(240_000);

const item = (key: string): number => content.items.need(key).id;
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const computer: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
/** Where to keep the pictures: with the results, unless somebody wants to look at them. */
const shots = process.env.BML_SHOTS;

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

  // The first voices: a receiver, a dial, a station of the game.
  await ada.teleport(west);
  await radio(ada);
  await expect(ada.page.getByText('Ce récepteur écoute seulement')).toBeVisible();
  await shot(ada, '1-silence');
  await radio(ada);

  // She builds on the ridge, then goes home. Nobody is left there.
  await ada.teleport(ridge);
  await ada.command('give', item('mesh-companion'), 1);
  await ada.command('radio.test', 'place', 'repeater', 2, -1);
  await ada.page.waitForTimeout(1500);
  await shot(ada, '2-repeater');
  await ada.teleport(west);
  await bob.command('give', item('mesh-companion'), 1);
  await bob.teleport(east);
  await bob.page.waitForTimeout(1500);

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
  await expect(bob.page.getByText('Le pont tient encore. Je laisse du cuivre au pied du mât.')).toBeVisible();
  await shot(bob, '5-received');

  // He answers her alone, by the way the message came.
  await radio(bob);
  await bob.page.getByLabel('Poste en main').selectOption({ label: 'Compagnon de maillage' });
  const contact = bob.page.getByRole('button', { name: /Compagnon, par 1 relais|Compagnon, par un relais/ });
  await contact.click();
  await say(bob, 'Reçu. J’arrive par l’est avec deux batteries.');
  await expect(bob.page.getByText('Reçu, par un relais')).toBeVisible({ timeout: 30_000 });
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
  const { x, y } = chain(1)[0]!;
  await ada.teleport({ x, y });
  await ada.command('give', item('vhf-handheld'), 1);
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
  await bob.page.screenshot({ path: shots ? `${shots}/390-voice-lost.png` : info.outputPath('voice.png') });
  await ada.page.screenshot({ path: shots ? `${shots}/1440-voice.png` : info.outputPath('voice-sent.png') });
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});

test('with the receiver of the first day, a station of the game answers the dial', async ({ browser }, info) => {
  const ada = new Player(await (await browser.newContext({ ...phone, locale: 'en-GB' })).newPage());
  await ada.page.goto('/');
  await ada.page.getByRole('button', { name: 'Play' }).click();
  await ada.page.getByRole('button', { name: 'Pick a city' }).click();
  await ada.page.getByRole('button', { name: 'Appear here' }).click();
  await ada.ready();
  await ada.teleport(HERE);
  const sky = new Sky();
  const set = sky.node(1, HERE, content.items.need('vhf-receiver').radio!, { clutter: 4 });
  const best = beaconsAround('vhf', HERE).map((b) => ({ b, snr: beaconSignal(b, set, 0, 0, sky.air.noiseAt(set))?.snr ?? -99 })).toSorted((a, b) => b.snr - a.snr)[0]!.b;
  await ada.page.getByRole('button', { name: /^Radio/ }).click();
  const dial = ada.page.getByRole('slider', { name: 'Frequency' });
  await dial.focus();
  const now = Number(await dial.getAttribute('aria-valuenow'));
  for (let i = 0; i < Math.abs(best.freq - now) / 10; i++) await dial.press(best.freq > now ? 'ArrowRight' : 'ArrowLeft');
  await expect(dial).toHaveAttribute('aria-valuenow', String(best.freq));
  await expect(ada.page.getByText(/^Voice, .* signal/).first()).toBeVisible({ timeout: 90_000 });
  await ada.page.screenshot({ path: shots ? `${shots}/390-beacon-en.png` : info.outputPath('beacon.png') });
  await ada.page.context().close();
});
