import { type Browser, type BrowserContextOptions, type TestInfo, expect, test } from '@playwright/test';
import { chain } from '../../apps/server/src/modules/d-radio/air.fixture.ts';
import { content } from '../../packages/content/src/index.ts';
import { nearestTown } from '../../packages/shared/src/rules/n-economy/places.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(240_000);
test.use({ actionTimeout: 20_000 });

const item = (key: string): number => content.items.need(key).id;
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const computer: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const shots = process.env.BML_SHOTS;
const problems: string[] = [];

async function person(browser: Browser, size: BrowserContextOptions): Promise<Player> {
  const p = new Player(await (await browser.newContext({ ...size, locale: 'fr-BE' })).newPage());
  p.page.on('pageerror', (e) => problems.push(e.message));
  await p.enter();
  return p;
}
const give = async (p: Player, goods: Record<string, number>): Promise<void> => {
  for (const [key, n] of Object.entries(goods)) await p.command('give', item(key), n);
};
const shot = async (p: Player, info: TestInfo, name: string): Promise<void> => {
  await p.page.waitForTimeout(350);
  // Nothing may be wider than the page.
  expect(await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const size = p.page.viewportSize()!.width;
  await p.page.screenshot({ path: shots ? `${shots}/${size}-${name}.png` : info.outputPath(`${size}-${name}.png`) });
};
const button = (p: Player, name: string | RegExp) => p.page.getByRole('button', { name });
const tab = (p: Player, name: string): Promise<void> => p.page.getByRole('tab', { name }).click();
/** What the menu of the nearest thing offers, wherever the one it belongs to comes in the list. */
async function act(p: Player, name: string): Promise<void> {
  const [main, more, entry] = [p.page.locator('.main-action').filter({ hasText: name }), p.page.locator('.more'), p.page.getByRole('menuitem', { name })];
  // Something else may be nearer: one turns round.
  for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
    await main.or(more).first().waitFor({ timeout: 1500 }).catch(() => undefined);
    if (await main.isVisible()) return main.click();
    if (await more.isVisible()) {
      await more.click();
      if (await entry.isVisible()) return entry.click();
      await p.page.keyboard.press('Escape');
    }
    await p.page.keyboard.press(key, { delay: 80 });
  }
  await expect(main).toBeVisible();
}
const count = (p: Player, key: string): Promise<number> =>
  p.page.evaluate((id) => {
    const { bml } = globalThis as unknown as { bml: { world: { containers: { value: Map<number, { kind: string; slots: ({ item: number; qty: number } | undefined)[] }> } } } };
    return [...bml.world.containers.value.values()].filter((c) => c.kind === 'bag' || c.kind === 'hotbar').flatMap((c) => c.slots).reduce((n, s) => n + (s?.item === id ? s.qty : 0), 0);
  }, item(key));
/** A line of goods in a form: how many, of what. */
async function line(p: Player, group: string, qty: number, key: string, n = 0): Promise<void> {
  const box = p.page.getByRole('group', { name: group });
  await box.getByLabel('Objet').nth(n).selectOption({ label: content.items.need(key).name.fr });
  await box.getByLabel('Nombre').nth(n).fill(String(qty));
}
test.beforeEach(() => void (problems.length = 0));
test.afterEach(() => expect(problems).toEqual([]));

test('an offer crosses a valley by radio; who hears it travels, and buys at the stall while its owner is away', async ({ browser }, info) => {
  const [west, ridge, east] = chain(1) as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  const [ada, bob] = [await person(browser, phone), await person(browser, computer)];
  await ada.command('weather', 'clear', 0);
  await ada.teleport(ridge);
  await ada.command('radio.test', 'place', 'repeater', 2, -1);
  await give(ada, { 'mesh-companion': 1, 'iron-ingot': 24, 'crystal-receiver': 2 });
  await give(bob, { 'mesh-companion': 1, 'charged-cell': 60 });
  await ada.teleport(west);
  await bob.teleport(east);
  await ada.command('radio.test', 'place', 'market-stall', 1, 1);

  // She fills it by hand, and writes her price.
  await act(ada, 'Voir l’étal');
  await expect(ada.page.getByText('L’ardoise est vide')).toBeVisible();
  await shot(ada, info, 'stall-blank');
  await tab(ada, 'Stock');
  const stock = ada.page.getByRole('group', { name: 'À vendre' });
  for (const [key, n, slot] of [['iron-ingot', 24, 1], ['crystal-receiver', 1, 2]] as const) {
    await ada.page.getByRole('dialog').getByRole('button', { name: `${content.items.need(key).name.fr}, ${n}`, exact: false }).last().click();
    await stock.getByRole('button').nth(slot - 1).click();
  }
  await expect(stock.getByRole('button', { name: /24/ })).toBeVisible();
  await shot(ada, info, 'stall-stock');
  await tab(ada, 'Prix');
  await button(ada, 'Écrire un prix').click();
  await line(ada, 'Je donne', 4, 'iron-ingot');
  await line(ada, 'Contre', 9, 'charged-cell');
  await shot(ada, info, 'stall-write');
  await button(ada, 'Afficher ce prix').click();
  await button(ada, 'Écrire un prix').click();
  await line(ada, 'Je donne', 1, 'crystal-receiver');
  await line(ada, 'Contre', 12, 'charged-cell');
  await ada.page.getByRole('group', { name: 'Contre' }).getByRole('button', { name: 'Ajouter un objet' }).click();
  await line(ada, 'Contre', 2, 'copper-wire', 1);
  await button(ada, 'Afficher ce prix').click();
  await expect(ada.page.locator('.slate-row')).toHaveCount(2);
  await shot(ada, info, 'stall-prices');
  await button(ada, 'Fermer').click();

  // The news goes by the mesh, at the price of some air.
  await button(ada, /^Registre/).click();
  await tab(ada, 'Émettre');
  await line(ada, 'Objet', 4, 'iron-ingot');
  await line(ada, 'Contre', 9, 'charged-cell');
  const town = nearestTown(west).name;
  await expect(ada.page.getByLabel('Où me trouver').locator('option:checked')).toHaveText(town);
  await shot(ada, info, 'ledger-transmit');
  await button(ada, 'Émettre').click();
  await expect(ada.page.getByText(/^Annonce émise/)).toBeVisible();
  // Her own strip needs no name: she knows who she is.
  await expect(ada.page.locator('.slip')).toContainText('4 × Lingot de fer');
  await expect(ada.page.locator('.slip')).not.toContainText('—');
  await ada.page.locator('.slip').scrollIntoViewIfNeeded();
  await shot(ada, info, 'ledger-running');

  await expect(bob.page.getByText(/^Annonce de .*, au registre/)).toBeVisible({ timeout: 30_000 });
  await button(bob, /^Registre/).click();
  const slip = bob.page.locator('.slip');
  await expect(slip).toHaveCount(1);
  await expect(slip).toContainText('4 × Lingot de fer');
  await expect(slip).toContainText(`À ${town}`);
  await shot(bob, info, 'ledger-heard');
  await tab(bob, 'Contrats');
  await shot(bob, info, 'ledger-no-contract');
  await button(bob, 'Fermer').click();

  // She closes the game. The stall stays.
  await ada.page.close();
  // Nearer to the stall than she is: her character still sleeps beside it for a moment.
  await bob.teleport({ x: west.x + 2, y: west.y });
  await act(bob, 'Voir l’étal');
  await button(bob, /Lingot de fer/).click();
  await button(bob, 'Un de plus').click();
  await shot(bob, info, 'stall-buy');
  await button(bob, 'Payer 18 piles').click();
  await expect.poll(() => count(bob, 'iron-ingot')).toBe(8);
  expect(await count(bob, 'charged-cell')).toBe(42);
  await button(bob, /Poste à galène/).click();
  await expect(button(bob, /^Il manque 2 × /)).toBeDisabled();
  await shot(bob, info, 'stall-short');

  // Back another day, she reads who came.
  const again = new Player(await ada.page.context().newPage());
  await again.page.goto('/');
  await again.ready();
  await act(again, 'Voir l’étal');
  await tab(again, 'Ventes');
  await expect(again.page.getByRole('listitem').filter({ hasText: '8 × Lingot de fer' })).toBeVisible();
  await shot(again, info, 'stall-sales');
  await Promise.all([again, bob].map((p) => p.page.context().close()));
});

test('a delivery is written at the stall, signed, brought and paid', async ({ browser }, info) => {
  const at = await openNear(BRUSSELS, 4);
  const [ada, bob] = [await person(browser, computer), await person(browser, phone)];
  await give(ada, { 'charged-cell': 40, 'iron-ingot': 3 });
  await give(bob, { 'charged-cell': 15, 'copper-wire': 30 });
  await ada.teleport(at);
  await ada.command('radio.test', 'place', 'market-stall', 1, -1);
  await bob.teleport({ x: at.x, y: at.y - 2 });

  await act(ada, 'Voir l’étal');
  await tab(ada, 'Contrats');
  await expect(ada.page.getByText('Aucun contrat')).toBeVisible();
  await button(ada, 'Proposer un contrat').click();
  // The form took the place of the button: the keyboard goes in with it.
  await expect(ada.page.getByRole('form', { name: 'Proposer un contrat' })).toBeFocused();
  for (const [kind, says] of [['Relais', 'Où il faut un relais'], ['Escorte', 'Départ'], ['Énergie', 'Énergie, en Wh'], ['Livraison', 'Arrivée']] as const) {
    await ada.page.getByLabel('Ce que je demande').selectOption({ label: kind });
    await expect(ada.page.getByLabel(says).first()).toBeVisible();
    // An escort that arrives where it leaves cannot be written, it does not start there.
    if (kind === 'Escorte') expect(await ada.page.getByLabel('Arrivée').inputValue()).not.toBe(await ada.page.getByLabel('Départ').inputValue());
    if (kind !== 'Livraison') await shot(ada, info, `contract-write-${kind}`);
  }
  // The town of the stall, whatever was looked at on the way.
  await expect(ada.page.getByLabel('Arrivée').locator('option:checked')).toHaveText(nearestTown(at).name);
  await line(ada, 'À livrer', 3, 'copper-wire');
  await line(ada, 'Je paie, dès maintenant', 40, 'charged-cell');
  await button(ada, 'Demander un gage').click();
  await line(ada, 'Gage demandé', 10, 'charged-cell');
  await shot(ada, info, 'contract-write');
  // All her cells for some wire: she has just arrived, and is told once. What she wrote is still there.
  await button(ada, 'Déposer la paie et afficher').click();
  await expect(ada.page.getByText('Vous donnez bien plus que vous ne recevez')).toBeVisible();
  await expect(ada.page.getByRole('group', { name: 'À livrer' }).getByLabel('Nombre')).toHaveValue('3');
  await shot(ada, info, 'contract-refused');
  await line(ada, 'À livrer', 30, 'copper-wire');
  await line(ada, 'Je paie, dès maintenant', 25, 'charged-cell');
  await expect(button(ada, 'Déposer la paie et afficher')).toBeEnabled();
  await button(ada, 'Déposer la paie et afficher').click();
  await expect(ada.page.locator('.paper')).toContainText('à prendre');
  expect(await count(ada, 'charged-cell')).toBe(15);
  await expect(button(ada, 'Proposer un contrat')).toBeFocused();

  await act(bob, 'Voir l’étal');
  await tab(bob, 'Contrats');
  await expect(bob.page.locator('.paper')).toContainText('30 × Fil de cuivre');
  await shot(bob, info, 'contract-read');
  await button(bob, 'Signer et laisser le gage').click();
  await shot(bob, info, 'contract-deposit');
  await button(bob, 'Signer').last().click();
  await expect(bob.page.locator('.paper')).toContainText('signé');
  await shot(bob, info, 'contract-signed');
  await expect.poll(() => count(bob, 'charged-cell')).toBe(5);
  // Out of sight of the stall and without a radio, his copy is still in his pocket, with what is left to bring.
  await button(bob, 'Fermer').click();
  await bob.teleport({ x: at.x + 60, y: at.y });
  await button(bob, /^Registre/).click();
  await expect(bob.page.locator('.paper')).toContainText('0 sur 30 × Fil de cuivre');
  await expect(bob.page.getByRole('tab', { name: 'Émettre' })).toHaveCount(0);
  await shot(bob, info, 'contract-pocket');
  await button(bob, 'Fermer').click();
  await bob.teleport({ x: at.x, y: at.y - 2 });
  await act(bob, 'Voir l’étal');
  await tab(bob, 'Contrats');
  // Written for the town of the stall, it is handed over there.
  await button(bob, 'Faire constater').click();
  await expect(bob.page.locator('.paper')).toContainText('tenu');
  await button(bob, 'Prendre ce qui vous revient').click();
  await expect.poll(() => count(bob, 'charged-cell')).toBe(40);
  expect(await count(bob, 'copper-wire')).toBe(0);
  await expect(ada.page.locator('.paper')).toContainText('tenu');
  await shot(ada, info, 'contract-kept');
  await button(ada, 'Prendre ce qui vous revient').click();
  await expect.poll(() => count(ada, 'copper-wire')).toBe(30);

  // Cells are goods like the others: they can be what one sells.
  await tab(ada, 'Prix');
  await button(ada, 'Écrire un prix').click();
  await line(ada, 'Je donne', 2, 'charged-cell');
  await expect(ada.page.getByRole('group', { name: 'Contre' }).getByLabel('Objet').locator('option:checked')).not.toHaveText('Pile chargée');
  await line(ada, 'Contre', 9, 'copper-wire');
  await button(ada, 'Afficher ce prix').click();
  await expect(ada.page.locator('.slate-row')).toContainText('Pile chargée');
  await expect(button(ada, 'Écrire un prix')).toBeFocused();
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});

test('hand to hand: each lays down, the needle leans, both accept', async ({ browser }, info) => {
  // Away from those of the test before, who have not left the world yet.
  const at = await openNear({ x: BRUSSELS.x + 120, y: BRUSSELS.y }, 4);
  const [ada, bob] = [await person(browser, phone), await person(browser, computer)];
  await give(ada, { 'copper-wire': 12 });
  await give(bob, { 'charged-cell': 90, 'iron-ingot': 2 });
  await ada.teleport(at);
  await bob.teleport({ x: at.x + 1, y: at.y });
  await act(ada, 'Proposer un échange');
  await expect(bob.page.getByText(/veut échanger avec vous/)).toBeVisible();
  await shot(bob, info, 'barter-asked');
  await button(bob, 'Voir').click();
  for (const p of [ada, bob]) await expect(p.page.getByRole('dialog', { name: 'Troc' })).toBeVisible();
  await shot(ada, info, 'barter-empty');
  const bag = (p: Player, name: RegExp) => p.page.getByRole('dialog').getByRole('button', { name });
  await bag(ada, /^Fil de cuivre/).click();
  await bag(bob, /^Pile chargée/).click();
  await expect(ada.page.getByText('Vous recevez 90')).toBeVisible();
  await shot(ada, info, 'barter-leaning');
  // All his money for some wire: he is told what it is worth before.
  await button(bob, 'Accepter').click();
  await expect(bob.page.getByText('Vous donnez bien plus que vous ne recevez')).toBeVisible();
  await shot(bob, info, 'barter-unfair');
  await button(bob, 'Annuler').last().click();
  await bob.page.getByRole('slider', { name: /^Nombre/ }).fill('15');
  await expect(ada.page.getByText('Vous recevez 15')).toBeVisible();
  await button(ada, 'Accepter').click();
  await expect(bob.page.getByText(/a accepté/)).toBeVisible();
  await shot(bob, info, 'barter-accepted');
  await button(bob, 'Accepter').click();
  await expect(bob.page.getByText('Échange conclu.')).toBeVisible();
  await expect.poll(() => count(ada, 'charged-cell')).toBe(15);
  expect(await count(bob, 'copper-wire')).toBe(12);
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});

test('what is worn is said, drawn and weighed; the share of a clan has its own sheet', async ({ browser }, info) => {
  const at = await openNear({ x: BRUSSELS.x, y: BRUSSELS.y + 120 }, 4);
  const [ada, bob] = [await person(browser, phone), await person(browser, computer)];
  await give(ada, { 'iron-axe': 1 });
  await give(bob, { 'charged-cell': 60 });
  await ada.teleport(at);
  await bob.teleport({ x: at.x, y: at.y - 2 });
  type Boxes = Map<number, { id: number; entity: number; kind: string; slots: ({ item: number; qty: number; wear?: number } | undefined)[] }>;
  type Seen = { bml: { world: { containers: { value: Boxes }; entities: Map<number, { kind: string; def: number }> } } };
  // No command wears a thing out, and the clans are another lot: both are laid in what the client knows, and nowhere else.
  await act(ada, 'Proposer un échange');
  await button(bob, 'Voir').click();
  await expect(ada.page.getByRole('dialog', { name: 'Troc' })).toBeVisible();
  await ada.page.evaluate((axe) => {
    const { containers } = (globalThis as unknown as Seen).bml.world;
    containers.value = new Map([...containers.value].map(([k, c]) => [k, { ...c, slots: c.slots.map((s) => (s?.item === axe ? { ...s, wear: 40 } : s)) }]));
  }, item('iron-axe'));
  await expect(ada.page.getByRole('dialog').getByRole('button', { name: /^Hache de fer, usure \d+ %/ })).toBeVisible();
  await shot(ada, info, 'barter-worn');
  await button(ada, 'Fermer').click();

  await ada.command('radio.test', 'place', 'market-stall', 1, -1);
  await act(bob, 'Voir l’étal');
  await expect(bob.page.getByRole('tab', { name: 'Contrats' })).toBeVisible();
  await expect(bob.page.getByRole('tab', { name: 'Part du clan' })).toHaveCount(0);
  await bob.page.evaluate(([stall, cell]) => {
    const { containers, entities } = (globalThis as unknown as Seen).bml.world;
    const entity = [...entities].find(([, e]) => e.kind === 'structure' && e.def === stall)![0];
    containers.value = new Map(containers.value).set(-1, { id: -1, entity, kind: 'tax', slots: [{ item: cell!, qty: 7 }, undefined, undefined, undefined] });
  }, [content.structures.need('market-stall').id, item('charged-cell')]);
  await tab(bob, 'Part du clan');
  await expect(bob.page.getByRole('group', { name: 'Part du clan' })).toBeVisible();
  await shot(bob, info, 'stall-share');
  await Promise.all([ada, bob].map((p) => p.page.context().close()));
});
