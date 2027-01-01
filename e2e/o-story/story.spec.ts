import { type Browser, type Page, expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { TEXTS } from '../../packages/content/src/o-story/index.ts';
import type { Vec } from '../../packages/shared/src/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(300_000);
test.use({ actionTimeout: 20_000 });
const shots = process.env.BML_SHOTS;
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };
const item = (key: string): number => content.items.need(key).id;

async function someone(browser: Browser, viewport = PHONE): Promise<Player> {
  const p = new Player(await (await browser.newContext({ viewport, locale: 'fr-BE', ...(viewport === PHONE && { hasTouch: true, isMobile: true }) })).newPage());
  await p.enter();
  return p;
}
/** The sheet takes its time to open: a capture of the middle of it shows nothing. */
async function shot(p: Player, name: string): Promise<void> {
  if (!shots) return;
  await p.page.waitForTimeout(500);
  await p.page.screenshot({ path: `${shots}/${name}.png` });
}
/** What he carries, as the server told it. */
const slotOf = (p: Player, id: number): Promise<{ container: number; slot: number } | undefined> =>
  p.page.evaluate((id) => {
    const { world } = (globalThis as unknown as { bml: { world: { containers: { value: Map<number, { slots: ({ item: number } | undefined)[] }> } } } }).bml;
    for (const [container, c] of world.containers.value) {
      const slot = c.slots.findIndex((s) => s?.item === id);
      if (slot >= 0) return { container, slot };
    }
    return undefined;
  }, id);
const words = (key: string): string => TEXTS.fr[key]!;
/** The beginning of a sentence, before its first parameter. */
const start = (key: string): string => words(key).split('{')[0]!.slice(0, 60).trim();
const notebook = async (page: Page): Promise<void> => {
  if (!(await page.getByRole('tablist', { name: 'Carnet' }).isVisible())) await page.getByRole('button', { name: /^Carnet/ }).click();
};
const tune = async (p: Player, freq: number): Promise<void> => {
  const dial = p.page.getByRole('slider', { name: 'Fréquence' });
  await dial.focus();
  for (let i = 0; i < 800 && Number(await dial.getAttribute('aria-valuenow')) !== freq; i++) await dial.press(Number(await dial.getAttribute('aria-valuenow')) < freq ? 'ArrowRight' : 'ArrowLeft');
  await expect(dial).toHaveAttribute('aria-valuenow', String(freq));
};

/** Right in front of it, so that it is what the hand finds first. */
async function goBeside(p: Player, structure: string): Promise<void> {
  const seen = await p.page.waitForFunction((d) => {
    const { world } = (globalThis as unknown as { bml: { world: { entities: Map<number, { kind: string; def: number; shown: { x: number; y: number } }> } } }).bml;
    return [...world.entities.values()].find((e) => e.kind === 'structure' && e.def === d)?.shown;
  }, content.structures.need(structure).id, { timeout: 60_000 });
  const { x, y } = (await seen.jsonValue())!;
  await p.teleport({ x: x + 0.5, y: y + 1.5 });
}

test('the first hour: from nothing in the hands to the first answer', async ({ browser }) => {
  const ada = await someone(browser);
  const { page } = ada;
  await ada.command('weather', 'clear', 0);
  await expect.poll(() => slotOf(ada, item('vhf-receiver'))).toBeTruthy();
  await ada.send('inv.drop', { ...(await slotOf(ada, item('vhf-receiver')))!, qty: 1 });
  await expect.poll(() => slotOf(ada, item('vhf-receiver'))).toBeUndefined();
  // Morning, whatever the hour the world began.
  const hour = Number((await page.getByText(/^\d+ h \d\d$/).textContent())!.split(' ')[0]);
  await ada.command('clock', 1, ((33 - hour) % 24) * 5);
  await expect(page.getByText(/^(9|10) h \d\d$/)).toBeVisible();
  await page.waitForTimeout(1500);
  await ada.command('story', 'forget', 'first-night');
  await expect(page.getByText(start('story.first-night.dusk'))).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Fréquence' })).toHaveCount(0);
  await shot(ada, '390-1-nothing');
  await ada.command('clock', 60);
  await expect(page.getByText(start('story.first-night.night'))).toBeVisible({ timeout: 100_000 });
  await shot(ada, '390-2-night');
  await expect(page.getByText(start('story.first-night.wire'))).toBeVisible({ timeout: 100_000 });
  await ada.command('clock', 1);
  await ada.command('give', item('crystal-receiver'), 1);
  await expect(page.getByText(start('story.first-night.carrier'))).toBeVisible();
  await tune(ada, 150);
  await expect(page.getByText(start('story.first-night.voice'))).toBeVisible({ timeout: 60_000 });
  await tune(ada, 1010);
  await expect(page.getByText(start('story.first-night.relay'))).toBeVisible({ timeout: 90_000 });
  await shot(ada, '390-3-odile');
  await ada.command('story', 'go', 'first-night');
  await goBeside(ada, 'watch-relay');
  await expect(page.getByText(start('story.first-night.answer'))).toBeVisible();
  await page.getByRole('button', { name: 'Décrocher' }).click();
  await expect(page.getByRole('heading', { name: 'À moi de répondre' })).toBeVisible();
  await shot(ada, '390-4-handset');
  await page.getByRole('button', { name: words('story.first-night.knock.say') }).click();
  await expect(page.getByText(words('story.first-night.knock.end').slice(0, 50))).toBeVisible();
  await expect.poll(() => slotOf(ada, item('quartz-oscillator'))).toBeTruthy();
  await shot(ada, '390-5-notebook');
  await page.keyboard.press('Escape');
  await ada.command('give', item('vhf-handheld'), 1);
  await page.getByRole('button', { name: /^Radio/ }).click();
  await page.getByLabel('Poste').selectOption({ label: 'Portatif VHF' });
  await tune(ada, 145_220);
  // A set takes a moment to settle on a frequency.
  await page.waitForTimeout(2500);
  await page.getByLabel(/^Message/).fill('Petite Ourse, je vous reçois');
  await page.getByRole('button', { name: 'Émettre' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText(words('story.first-night.end').slice(0, 40))).toBeVisible({ timeout: 30_000 });
  await shot(ada, '390-6-answered');
  // The story of a night is kept: another visit finds it again, in the other language too.
  await page.reload();
  await ada.ready();
  await notebook(page);
  // Twice if the survival lot was slower to fill his bag than the story to begin.
  await expect(page.getByText(start('story.first-night.dusk')).last()).toBeVisible();
  await page.context().close();
});

const meet = async (players: Player[], at: Vec): Promise<void> => {
  for (const [i, p] of players.entries()) await p.teleport({ x: at.x + i * 1.5, y: at.y });
  await expect.poll(async () => players[0]!.sees(await players[1]!.id())).toBe(true);
};

test('two halves of a page, held by two people, make a page', async ({ browser }) => {
  const [bea, cyr] = [await someone(browser), await someone(browser, DESK)];
  await meet([bea, cyr], await openNear(BRUSSELS));
  await bea.command('story', 'fragment', 'the-fall-north');
  await cyr.command('story', 'fragment', 'the-fall-south');
  for (const p of [bea, cyr]) {
    await notebook(p.page);
    await p.page.getByRole('tab', { name: 'Registre' }).click();
    await p.page.getByText('Comment il est tombé').click();
    await expect(p.page.getByText('Chaque ligne s’arrête au milieu.')).toBeVisible();
  }
  await shot(bea, '390-half-page');
  await shot(cyr, '1440-half-page');
  await bea.page.getByRole('button', { name: /^Rapprocher avec/ }).click();
  await expect(cyr.page.getByText(/tient l’autre moitié/).last()).toBeVisible();
  await shot(cyr, '1440-asked');
  await cyr.page.getByRole('button', { name: 'Rapprocher les pages' }).click();
  for (const p of [bea, cyr]) {
    await expect(p.page.getByText('Chaque ligne s’arrête au milieu.')).toHaveCount(0);
    await expect(p.page.getByText('La page qui donnait l’ordre était en ligne.').first()).toBeVisible();
  }
  await shot(bea, '390-whole-page');
  for (const p of [bea, cyr]) await p.page.context().close();
});

test('what one decides, another finds on his way', async ({ browser }) => {
  const [dan, eve] = [await someone(browser, DESK), await someone(browser)];
  await dan.command('story', 'done', 'first-night', 'name');
  await dan.command('story', 'start', 'bus-stop');
  await dan.command('give', item('plank'), 3);
  await dan.command('give', item('nails'), 4);
  await expect(dan.page.getByText(start('story.bus-stop.s2'))).toBeVisible({ timeout: 60_000 });
  await dan.command('story', 'go', 'bus-stop');
  await notebook(dan.page);
  const bench = dan.page.getByRole('button', { name: words('story.bus-stop.bench.say') });
  await expect(bench).toBeVisible({ timeout: 60_000 });
  await shot(dan, '1440-choice');
  await bench.click();
  await expect(dan.page.getByText(words('story.bus-stop.bench.end'))).toBeVisible();
  const at = await dan.position();
  await eve.teleport({ x: at.x, y: at.y });
  await goBeside(eve, 'road-bench');
  await eve.page.getByRole('button', { name: 'Regarder' }).click();
  await expect(eve.page.getByText(content.structures.need('road-bench').desc!.fr)).toBeVisible();
  await shot(eve, '390-bench');
  for (const p of [dan, eve]) await p.page.context().close();
});

test('somebody in the flesh: his words, a question, a task', async ({ browser }) => {
  const flo = await someone(browser);
  await flo.teleport(await openNear(BRUSSELS));
  await flo.command('story', 'done', 'first-night', 'name');
  await flo.command('give', item('pencil'), 2);
  await flo.command('story', 'npc', 'odile');
  await flo.page.getByRole('button', { name: /Aborder/ }).click();
  const sheet = flo.page.getByRole('heading', { name: 'Odile' });
  await expect(sheet).toBeVisible();
  await expect(flo.page.getByText(words('who.odile.hello'))).toBeVisible();
  await shot(flo, '390-talk');
  await flo.page.getByRole('button', { name: words('who.odile.before.ask') }).click();
  await expect(flo.page.getByText(words('who.odile.before'), { exact: true })).toBeVisible();
  await flo.page.setViewportSize(DESK);
  await shot(flo, '1440-talk');
  await flo.page.getByRole('button', { name: /^Donner/ }).click();
  await expect(flo.page.getByText(words('who.odile.thanks'))).toBeVisible();
  await expect.poll(() => slotOf(flo, item('pencil'))).toBeUndefined();
  await flo.page.getByRole('button', { name: 'S’en aller' }).click();
  await expect(sheet).toHaveCount(0);
  await notebook(flo.page);
  await flo.page.getByRole('tab', { name: 'Les gens' }).click();
  await expect(flo.page.getByText('Les Veilleurs')).toBeVisible();
  await shot(flo, '1440-people');
  await flo.page.context().close();
});

// The last one: the world does not go back.
test('a chapter opens for everybody once cities are linked, and the last is a question put to the stations', async ({ browser }) => {
  const [gil, hana] = [await someone(browser), await someone(browser, DESK)];
  await notebook(gil.page);
  await gil.page.getByRole('tab', { name: 'Le monde' }).click();
  await expect(gil.page.getByText('Villes reliées')).toBeVisible();
  await expect(gil.page.getByRole('heading', { name: 'La Porteuse' })).toHaveCount(0);
  await shot(gil, '390-world-start');
  await gil.command('story', 'cities', 1);
  await expect(gil.page.getByRole('heading', { name: 'La Porteuse' })).toBeVisible();
  await expect(hana.page.getByText(/On en parle partout sur les ondes/)).toBeVisible();
  await gil.command('story', 'cities', 10);
  await expect(gil.page.getByRole('heading', { name: 'La réponse' })).toBeVisible({ timeout: 60_000 });
  await expect(gil.page.getByText('10 sur 10')).toBeVisible();
  await gil.page.waitForTimeout(2500);
  await gil.command('clock', 1, 24 * 60 + 5);
  await expect(gil.page.getByRole('heading', { name: 'Le choix' })).toBeVisible({ timeout: 60_000 });
  await expect(gil.page.getByText('C’est une station qui vote')).toBeVisible();
  await hana.teleport(await openNear(BRUSSELS));
  await hana.command('radio.test', 'place', 'repeater', 1, 0);
  await notebook(hana.page);
  await hana.page.getByRole('tab', { name: 'Le monde' }).click();
  await hana.page.getByRole('button', { name: 'Donner la voix de ma station' }).last().click();
  await hana.page.getByRole('dialog', { name: 'Donner la voix de cette station ?' }).getByRole('button', { name: 'Donner la voix de ma station' }).click();
  await expect(hana.page.getByText('Ce que votre station a dit')).toBeVisible();
  await shot(gil, '390-vote');
  await shot(hana, '1440-vote');
  for (const p of [gil, hana]) await p.page.context().close();
});
