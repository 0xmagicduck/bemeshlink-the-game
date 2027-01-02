import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { DAY_MS, type Vec, ZONE_TILES, dayFraction, zoneIdAt, zoneOf } from '../../packages/shared/src/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

type Beast = { id: number; keeper?: number; led?: number; age: string; gear: string[] };
type World = { bml: { world: { me: { value: { id: number; comps: { ride?: { carrier: number } } } }; predicted: Vec; entities: Map<number, { id: number; kind: string; def: number; comps: { animal?: Omit<Beast, 'id'> } }> } } };
const beasts = (p: Player, key: string): Promise<Beast[]> => p.page.evaluate((def) => [...(globalThis as unknown as World).bml.world.entities.values()].filter((e) => e.kind === 'animal' && e.def === def).map((e) => ({ id: e.id, ...e.comps.animal! })), content.animals.need(key).id);
const give = (p: Player, key: string, qty: number): Promise<void> => p.command('give', content.items.need(key).id, qty);
const menu = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
/** Stands beside it: it may have taken a few steps meanwhile. Then its menu, whatever else is around. */
async function act(p: Player, id: number, action: string | undefined, done?: () => Promise<boolean>): Promise<void> {
  await expect(async () => {
    // A slow page may have taken the click it gave no answer for.
    if (await done?.()) return;
    const at = (await p.where(id))!;
    if (Math.hypot((await p.position()).x - at.x, (await p.position()).y - at.y) > 1.5) await p.teleport({ x: at.x + 0.8, y: at.y });
    const point = await p.page.evaluate((i) => {
      const { world, scene } = (globalThis as unknown as { bml: { world: { entities: Map<number, { shown: Vec }> }; scene: { toPage(at: Vec): Vec } } }).bml;
      const { x, y } = world.entities.get(i)!.shown;
      return scene.toPage({ x, y: y - 0.3 });
    }, id);
    await p.page.mouse.click(point.x, point.y);
    // Nobody's: there is one thing to do, and the tap does it.
    if (action) await menu(p.page, action).click({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
}
const meal = async (p: Player, id: number, says: RegExp): Promise<void> => {
  await act(p, id, undefined);
  await expect(p.page.locator('.toast').filter({ hasText: says }).first()).toBeVisible();
};

/**
 * A clear row, `reach` tiles on both sides of a column (or of one up to `aside` further), with `band` more above and below for what
 * strays from it. Asked from the game itself: what was hidden or has grown there is drawn by chance.
 */
async function rowAt(p: Player, x: number, y: number, reach: number, band: number, aside = 0): Promise<Vec> {
  for (let from = y; from < y + 240; from += 24) {
    await p.teleport({ x, y: from });
    await p.page.waitForTimeout(1000);
    const found = await p.page.evaluate(([x, from, reach, band, aside]) => {
      const { world } = (globalThis as unknown as { bml: { world: { blocked(x: number, y: number): boolean; tile(x: number, y: number): unknown } } }).bml;
      const clear = (x: number, row: number): boolean => {
        for (let dy = -band; dy <= band; dy++) for (let dx = -reach; dx <= reach; dx++) if (!world.tile(x + dx, row + dy) || world.blocked(x + dx, row + dy)) return false;
        return true;
      };
      for (let row = from - 12; row < from + 12; row++) for (let dx = 0; dx <= aside; dx++) for (const at of [x + dx, x - dx]) if (clear(at, row)) return { x: at, y: row + 0.5 };
      return undefined;
    }, [Math.floor(x), Math.floor(from), reach, band, aside] as const);
    if (found) return found;
  }
  throw new Error('no clear row');
}
/** Each test has its own meadow: what another left there would be under the same tap. */
const yard = (n: number, { repeatEachIndex }: TestInfo): Promise<Vec> => openNear({ x: BRUSSELS.x - 100 * (n + 2 * repeatEachIndex), y: BRUSSELS.y }, 6);
const { x: column, y: line } = zoneOf(zoneIdAt(BRUSSELS.x, BRUSSELS.y));

test('tame a hen by hand, pair it, see a chick born, then ride a horse across the border between two processes', async ({ page }, info) => {
  test.slow();
  const p = new Player(page);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await p.enter();
  await p.teleport(await yard(0, info));
  const mine = await p.id();
  await give(p, 'hay', 30);

  // Nobody's: it takes several meals, with time in between.
  await p.command('animal', 'hen', 1, 'wild');
  let hen: Beast | undefined;
  await expect.poll(async () => (hen = (await beasts(p, 'hen')).find((h) => h.keeper === undefined))).toBeDefined();
  await meal(p, hen!.id, /un peu moins de distance/);
  expect((await beasts(p, 'hen')).find((h) => h.id === hen!.id)?.keeper).toBeUndefined();
  await p.command('clock', 1, 16);
  await meal(p, hen!.id, /vous suit désormais/);
  await expect.poll(async () => (await beasts(p, 'hen')).find((h) => h.id === hen!.id)?.keeper).toBe(mine);
  await p.command('clock', 1, 16);
  await act(p, hen!.id, 'Nourrir');

  // Two of them, and a little patience.
  await p.teleport((await p.where(hen!.id))!);
  const before = (await beasts(p, 'hen')).map((h) => h.id);
  await p.command('animal', 'hen', 1, 'tame');
  await act(p, hen!.id, 'Examiner');
  const sheet = page.getByRole('dialog', { name: 'Carnet d’élevage' });
  // The two may stand on one another: the tap opens one or the other, and both will do.
  await expect(sheet.getByText(/vous suit|dort en paix/)).toBeVisible();
  await sheet.getByRole('button', { name: /Accoupler/ }).first().click();
  await expect(sheet.getByText(/Naissance dans/)).toBeVisible();
  await page.keyboard.press('Escape');
  await p.command('clock', 1, 361);
  await expect.poll(async () => (await beasts(p, 'hen')).filter((h) => !before.includes(h.id) && h.age === 'young' && h.keeper === mine).length, { timeout: 30_000 }).toBeGreaterThan(0);

  // In the saddle, at full speed, from one process to the other and back.
  // Between process 0 (even column) and process 1.
  const border = await rowAt(p, (column - (column % 2) + 1) * ZONE_TILES, (line + 1.5) * ZONE_TILES, 10, 2);
  await p.teleport({ x: border.x - 7.5, y: border.y });
  await give(p, 'saddle', 1);
  await p.command('animal', 'horse', 1, 'tame');
  await expect.poll(async () => (await beasts(p, 'horse')).some((h) => h.keeper === mine)).toBe(true);
  const horse = (await beasts(p, 'horse')).find((h) => h.keeper === mine)!;
  await act(p, horse.id, 'Examiner');
  await sheet.getByRole('button', { name: /Selle/ }).click();
  await expect(sheet.getByRole('button', { name: /Selle/, pressed: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await act(p, horse.id, 'Monter dessus');
  const riding = (): Promise<number | undefined> => page.evaluate(() => (globalThis as unknown as World).bml.world.me.value.comps.ride?.carrier);
  await expect.poll(riding).toBe(horse.id);
  for (const x of [border.x + 5, border.x - 5]) {
    await p.walkTo(x);
    expect(await riding()).toBe(horse.id);
    await expect.poll(async () => Math.abs((await p.where(horse.id))!.x - (await p.position()).x), { timeout: 5000 }).toBeLessThan(0.5);
  }
  const after = (await beasts(p, 'horse')).filter((h) => h.keeper === mine);
  expect(after).toHaveLength(1);
  expect(after[0]!.gear).toEqual(['saddle']);
  await page.getByRole('button', { name: 'Descendre' }).click();
  await expect.poll(riding).toBeUndefined();
  expect(problems).toEqual([]);
});

test('a pigeon carries a letter to the loft where it was raised', async ({ page }) => {
  test.slow();
  const p = new Player(page);
  await p.enter();
  const road = await rowAt(p, (column + 0.5) * ZONE_TILES, (line + 0.5) * ZONE_TILES, 16, 2, 24);
  const home = { x: road.x - 11, y: road.y };
  await p.teleport(home);
  await give(p, 'hay', 10);
  await give(p, 'paper', 2);
  await p.command('animal', 'pigeon-loft', -4, 0);
  await p.command('animal', 'pigeon', 1, 'tame');
  const mine = await p.id();
  const own = async (): Promise<Beast | undefined> => (await beasts(p, 'pigeon')).find((b) => b.keeper === mine);
  await expect.poll(async () => !!(await own())).toBe(true);
  const bird = (await own())!.id;
  // A day beside a loft makes it its own. Two looks: the first one starts the day.
  await page.waitForTimeout(2500);
  await p.command('clock', 1, 121);
  await expect(page.locator('.toast').filter({ hasText: /a choisi son pigeonnier/ })).toBeVisible({ timeout: 20_000 });
  await act(p, bird, 'Nourrir');

  // A quiet noon: nothing stops a bird.
  await p.command('weather', 'clear', 0);
  const [hour, x] = await page.evaluate(() => {
    const { world } = (globalThis as unknown as { bml: { world: { now(): number; predicted: Vec } } }).bml;
    return [world.now(), world.predicted.x] as const;
  });
  await p.command('clock', 1, Math.round((((1.45 - dayFraction(hour, x)) % 1) * DAY_MS) / 60_000));

  // By the rope, as far as a voice does not carry.
  await act(p, bird, 'Mettre la corde');
  // It had strayed from the clear row, and he with it.
  await p.teleport(home);
  for (const x of [road.x - 5, road.x + 5, road.x + 14]) await p.walkTo(x);
  await expect.poll(async () => Math.abs((await p.where(bird))!.x - (road.x + 14)), { timeout: 20_000 }).toBeLessThan(4);

  await act(p, bird, 'Examiner');
  await page.getByRole('button', { name: 'Lettre à faire voler' }).click();
  await page.getByLabel('Votre lettre').fill('Le pont tient encore. Venez avant la crue.');
  await page.getByRole('button', { name: 'Lâcher le pigeon' }).click();
  await expect(page.locator('.toast').filter({ hasText: /tout droit vers/ })).toBeVisible();
  await expect.poll(() => p.sees(bird)).toBe(false);
  // Whoever wrote it learns nothing more.
  await expect(page.getByText('Rien ne dira si la lettre est arrivée')).toBeVisible();

  // Nobody reads it from afar: it waits in the loft.
  await p.command('clock', 1, 10);
  await p.teleport(home);
  await expect(page.locator('.toast').filter({ hasText: 'Une lettre dans le casier' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await beasts(p, 'pigeon')).filter((b) => b.keeper === mine).length).toBe(1);
  await page.keyboard.press('Escape');
  const loft = await page.evaluate((def) => [...(globalThis as unknown as World).bml.world.entities.values()].find((e) => e.kind === 'structure' && e.def === def)!.id, content.structures.need('pigeon-loft').id);
  await expect(async () => {
    await page.keyboard.press('Escape');
    await act(p, loft, undefined);
    await expect(page.getByRole('dialog', { name: 'Courrier du pigeonnier' }).getByText('Le pont tient encore. Venez avant la crue.').first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  // Written to oneself, it has arrived like another.
  await expect(page.getByText(/^De /)).toBeVisible();
  await p.command('weather');
});

test('an animal is asked for or stolen, never one for the other; given, it is given once', async ({ page, browser }, info) => {
  test.slow();
  const keeper = new Player(page);
  await keeper.enter();
  const at = await yard(1, info);
  await keeper.teleport(at);
  await keeper.command('animal', 'donkey', 1, 'tame');
  const mine = await keeper.id();
  const donkey = async (p: Player): Promise<Beast | undefined> => (await beasts(p, 'donkey')).find((b) => (id ? b.id === id : b.keeper === mine));
  let id = 0;
  await expect.poll(async () => (id = (await donkey(keeper))?.id ?? 0)).toBeGreaterThan(0);

  const other = await browser.newPage();
  const friend = new Player(other);
  await friend.enter();
  await friend.teleport({ x: at.x + 1.5, y: at.y });
  await expect.poll(() => friend.sees(id)).toBe(true);
  // Nothing to do there but look: no saddle for him, and no theft behind a polite word.
  const sheet = other.getByRole('dialog', { name: 'Carnet d’élevage' });
  // Its keeper may stand in front of it.
  await expect(async () => {
    await act(friend, id, undefined);
    await expect(sheet.getByText('Une bête qui suit déjà quelqu’un.')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(sheet.getByRole('button', { name: 'Nourrir' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Voler cette bête' }).click();
  await other.getByRole('dialog', { name: 'Voler cette bête ?' }).getByRole('button', { name: 'Annuler' }).click();
  await sheet.getByRole('button', { name: 'Demander la corde' }).click();
  await expect(page.locator('.toast').filter({ hasText: /demande la corde/ })).toBeVisible();
  expect((await donkey(friend))?.keeper).toBe(mine);

  const held = async (): Promise<boolean> => (await donkey(keeper))?.led === mine;
  await act(keeper, id, 'Mettre la corde', held);
  await expect.poll(held).toBe(true);
  await act(keeper, id, 'Lâcher la corde', async () => !(await held()));
  const his = await friend.id();
  await expect.poll(async () => (await donkey(friend))?.keeper).toBe(his);
  await expect(sheet.getByText('vous suit')).toBeVisible();
  await sheet.getByRole('button', { name: 'Lâcher la corde' }).click();
  await expect.poll(async () => (await donkey(friend))?.led).toBeUndefined();
  await expect(sheet.getByText('vous suit')).toBeVisible();
  await other.close();
});
