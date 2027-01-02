import { type BrowserContextOptions, expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
test.setTimeout(300_000);
test.use({ actionTimeout: 15_000 });

const item = (key: string): number => content.items.need(key).id;
const ground = (key: string): number => content.grounds.need(key).id;
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const computer: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const shots = process.env.BML_SHOTS;
type Bml = { world: { predicted: { x: number; y: number; level: number }; centre: { level: number }; tile(x: number, y: number): { ground: number; object: number } | undefined; containers: { value: Map<number, { kind: string; entity?: number; slots: ({ item: number } | undefined)[] }> } }; send(name: string, data: unknown): void };

test('two people sink a shaft, hold the roof with a prop, lose it, dig it out again, and bring up an ore of the deep', async ({ browser }, info) => {
  const [ada, bob] = (await Promise.all([computer, phone].map(async (o) => new Player(await (await browser.newContext({ ...o, locale: 'fr-BE' })).newPage())))) as [Player, Player];
  const problems: string[] = [];
  for (const p of [ada, bob]) p.page.on('pageerror', (e) => problems.push(e.message));
  const picture = async (p: Player, name: string): Promise<void> => {
    await p.page.waitForTimeout(400);
    const file = `${p === ada ? '1440' : '390'}-${name}.png`;
    await p.page.screenshot({ path: shots ? `${shots}/${file}` : info.outputPath(file) });
  };
  /** As a player does: the button under the thumb, or its menu. */
  const act = async (p: Player, label: string): Promise<void> => {
    const main = p.page.locator('.main-action');
    await expect(main).toBeVisible();
    if ((await main.getAttribute('aria-label')) === label) return void (await main.click());
    await p.page.locator('.more').click();
    await p.page.locator('.menu').getByRole('menuitem', { name: label, exact: true }).click();
  };
  const level = (p: Player): Promise<number> => p.page.evaluate(() => (globalThis as unknown as { bml: Bml }).bml.world.predicted.level);
  const tile = (p: Player, x: number, y: number): Promise<number | undefined> => p.page.evaluate(([x, y]) => (globalThis as unknown as { bml: Bml }).bml.world.tile(x!, y!)?.ground, [x, y]);
  const at = async (p: Player, x: number, y: number, z: number): Promise<void> => {
    await p.command('tp', x, y, z);
    // The order travels to the process that holds him: a dig sent behind it would be judged from where he was.
    await expect.poll(async () => { const pos = await p.position(); return pos.level === z && Math.hypot(pos.x - x, pos.y - y) < 0.1; }).toBe(true);
    await p.page.waitForTimeout(300);
  };
  const holds = (p: Player, key: string): Promise<number> => p.inventory().then((s) => (JSON.parse(s) as ({ item: number; qty: number } | null)[][]).flat().reduce((n, i) => n + (i?.item === item(key) ? i.qty : 0), 0));

  await Promise.all([ada.enter(), bob.enter()]);
  const open = await openNear(BRUSSELS);
  const o = { x: Math.floor(open.x), y: Math.floor(open.y) };
  await ada.command('weather', 'clear', 0);
  for (const p of [ada, bob]) {
    // Each at his own place: side by side, the button would offer to trade.
    await p.teleport(p === ada ? open : { x: open.x - 4, y: open.y });
    for (const key of ['steel-pickaxe', 'headlamp', 'safety-lamp']) await p.command('give', item(key), 1);
    await expect.poll(() => holds(p, 'safety-lamp')).toBe(1);
  }
  // In hand, as one does before digging, from any place of the belt.
  for (const p of [ada, bob]) {
    await p.page.evaluate((id) => {
      const { world, send } = (globalThis as unknown as { bml: Bml }).bml;
      const all = [...world.containers.value].filter(([, c]) => c.entity === undefined);
      const belt = all.find(([, c]) => c.kind === 'hotbar')!;
      const [from, c] = all.find(([, c]) => c.slots.some((i) => i?.item === id))!;
      const slot = c.slots.findIndex((i) => i?.item === id);
      if (from !== belt[0]) send('inv.move', { from: { container: from, slot }, to: { container: belt[0], slot: 4 }, qty: 1 });
    }, item('steel-pickaxe'));
    const pick = p.page.locator('.belt').getByRole('button', { name: content.items.need('steel-pickaxe').name.fr });
    await pick.click();
    await expect(pick).toHaveAttribute('aria-pressed', 'true');
  }

  // A shaft, from the meadow.
  await at(ada, open.x, open.y, 0);
  await act(ada, 'Creuser un puits');
  await picture(ada, '1-shaft');
  await expect(ada.page.locator('.main-action')).toHaveAttribute('aria-label', 'Descendre', { timeout: 20_000 });
  await picture(ada, '2-shaft-open');
  await act(ada, 'Descendre');
  await expect.poll(() => level(ada)).toBe(-1);
  // At the foot of it, one climbs.
  await expect(ada.page.locator('.main-action')).toHaveAttribute('aria-label', 'Monter');
  await bob.teleport(open);
  await expect(bob.page.locator('.main-action')).toHaveAttribute('aria-label', 'Descendre');
  await act(bob, 'Descendre');
  await expect.poll(() => level(bob)).toBe(-1);
  await expect.poll(async () => ada.sees(await bob.id())).toBe(true);
  await ada.page.waitForTimeout(1200);
  await picture(ada, '3-below');

  // A gallery to the east: one press, and the arm goes as far as it can.
  await ada.page.keyboard.press('ArrowRight', { delay: 500 });
  await act(ada, 'Creuser');
  await ada.page.waitForTimeout(1200);
  await picture(ada, '4-digging');
  await picture(bob, '4-digging');
  await expect.poll(() => tile(ada, o.x + 2, o.y), { timeout: 30_000 }).toBe(ground('weathered-floor'));

  // One level more, then a wide place in the shale with a prop in the middle of it, and one row too many.
  await at(ada, o.x + 1.5, open.y, -1);
  await ada.send('dig.start', { x: o.x + 1, y: o.y, way: 'down' });
  await expect(ada.page.locator('.main-action')).toHaveAttribute('aria-label', 'Descendre', { timeout: 20_000 });
  await act(ada, 'Descendre');
  await expect.poll(() => level(ada)).toBe(-2);
  const r = { x: o.x + 2, y: o.y - 2 };
  await at(ada, r.x + 0.5, r.y + 0.5, -2);
  await ada.command('mine.test', 'room', 'shale-floor', 5, 4);
  await ada.command('mine.test', 'place', 'wooden-prop', 2, 2);
  await at(bob, r.x + 1.5, r.y + 1.5, -2);
  for (const x of [0, 1, 2, 3, 4]) {
    await at(ada, r.x + x + 0.5, r.y + 3.5, -2);
    await ada.send('dig.start', { x: r.x + x, y: r.y + 4, way: 'side' });
    await expect.poll(() => tile(ada, r.x + x, r.y + 4), { timeout: 20_000 }).toBe(ground('shale-floor'));
  }
  await picture(ada, '5-prop');
  await picture(bob, '5-prop');
  await expect(ada.page.getByText('Le plafond est tombé.')).toHaveCount(0);
  // Somebody takes the prop away.
  await at(ada, r.x + 0.5, r.y + 0.5, -2);
  await ada.command('mine.test', 'remove', '', 2, 2);
  await expect(bob.page.getByText('Le plafond craque.')).toBeVisible({ timeout: 30_000 });
  await picture(bob, '6-creak');
  await expect(bob.page.getByText('Le plafond est tombé.')).toBeVisible({ timeout: 40_000 });
  await picture(bob, '7-collapse');
  await picture(ada, '7-collapse');
  // And out again, with the same pick.
  await ada.page.waitForTimeout(1500);
  await at(ada, r.x + 0.5, r.y + 2.5, -2);
  await ada.page.keyboard.press('ArrowRight', { delay: 300 });
  await picture(ada, '8-after');
  await act(ada, 'Déblayer');
  await expect(ada.page.locator('.main-action')).toHaveAttribute('aria-label', 'Arrêter');

  // Five levels down, an ore that only the deep has.
  await at(ada, open.x, open.y, -5);
  await ada.command('mine.test', 'room', 'granite-floor', 4, 1);
  await ada.command('mine.test', 'vein', 'ilmenite', 4, 0, 5);
  await at(ada, open.x + 2, open.y, -5);
  await ada.page.keyboard.press('ArrowRight', { delay: 500 });
  await ada.command('give', item('ore-detector'), 1);
  await expect.poll(() => holds(ada, 'ore-detector')).toBe(1);
  await ada.page.keyboard.press('KeyG');
  await expect(ada.page.getByText('Écho de la roche')).toBeVisible();
  await picture(ada, '9-echo');
  await act(ada, 'Creuser');
  await expect.poll(() => holds(ada, 'ilmenite'), { timeout: 40_000 }).toBeGreaterThan(0);
  await picture(ada, '10-ore');
  await at(ada, open.x, open.y, 0);
  expect(await holds(ada, 'ilmenite')).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});
