import { type Browser, expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import type { Vec } from '../../packages/shared/src/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
type Seen = { id: number; kind: string; def: number; comps: { hp?: { now: number; max: number }; mood?: string; held?: number }; shown: Vec };
declare const bml: {
  world: { me: { value?: { id: number } }; entities: Map<number, Seen>; containers: { value: Map<number, { id: number; kind: string; entity?: number; slots: ({ item: number; qty: number } | undefined)[] }> } };
  scene: { layer(z: number): { children: unknown[] } };
  send(name: string, data: unknown): void;
};
const item = (key: string): number => content.items.need(key).id;
/** Away from the counters of the city, and each test from the bodies of the others. */
const place = (n: number): Promise<Vec> => openNear({ x: BRUSSELS.x - 150, y: BRUSSELS.y + 60 * n });

async function phone(browser: Browser, at: Vec): Promise<Player> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'fr-BE' });
  const p = new Player(await context.newPage());
  await p.enter();
  await p.teleport(at);
  return p;
}
const count = (p: Player, key: string): Promise<number> => p.page.evaluate((id) => [...bml.world.containers.value.values()].filter((c) => c.entity === undefined).reduce((n, c) => n + c.slots.reduce((m, s) => m + (s?.item === id ? s.qty : 0), 0), 0), item(key));
const give = async (p: Player, key: string, qty: number): Promise<void> => {
  const had = await count(p, key);
  await p.command('give', item(key), qty);
  await expect.poll(() => count(p, key)).toBe(had + qty);
};
/** From the bag to the hand. */
async function wield(p: Player, key: string): Promise<void> {
  await give(p, key, 1);
  await p.page.evaluate((id) => {
    const all = [...bml.world.containers.value.values()];
    const [bar, bag] = ['hotbar', 'bag'].map((k) => all.find((c) => c.kind === k)!) as [(typeof all)[0], (typeof all)[0]];
    let slot = bar.slots.findIndex((s) => s?.item === id);
    if (slot < 0) {
      slot = bar.slots.findIndex((s) => !s);
      bml.send('inv.move', { from: { container: bag.id, slot: bag.slots.findIndex((s) => s?.item === id) }, to: { container: bar.id, slot }, qty: 1 });
    }
    bml.send('hold', { slot });
  }, item(key));
  await expect.poll(() => p.page.evaluate(() => bml.world.entities.get(bml.world.me.value!.id)?.comps.held)).toBe(item(key));
}
const mob = (p: Player, key: string): Promise<Seen | undefined> => p.page.evaluate((def) => {
  const e = [...bml.world.entities.values()].find((x) => x.kind === 'mob' && x.def === def);
  return e && { id: e.id, kind: e.kind, def: e.def, comps: { ...e.comps }, shown: { ...e.shown } };
}, (content.mobs.get(key) ?? content.bosses.need(key)).id);

test('with one thumb: a beast falls, and its body is searched', async ({ browser }) => {
  const p = await phone(browser, await place(0));
  const { page } = p;
  const strike = page.getByRole('button', { name: 'Frapper' });
  await expect(strike).toBeVisible();
  const box = (await strike.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);

  await wield(p, 'sabre');
  await p.command('combat.test', 'spawn', 'rat', 1, 1, 0);
  await expect.poll(() => mob(p, 'rat')).toBeTruthy();
  // Held down, the hand goes on by itself.
  const thumb = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const finger = await page.context().newCDPSession(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
  await expect.poll(() => mob(p, 'rat'), { timeout: 20_000 }).toBeUndefined();
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByText(/^En combat/)).toBeVisible();
  // The button is where it was, whatever came above it.
  const body = page.getByRole('button', { name: 'Fouiller' });
  await expect(body).toBeVisible();
  expect(await strike.boundingBox()).toEqual(box);
  await body.click();
  await expect(page.getByRole('dialog', { name: 'Sac' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => [...bml.world.containers.value.values()].some((c) => c.kind === 'corpse'))).toBe(true);
  await page.context().close();
});

test('a refusal is read next to the thumb; an arrow leaves with a tap on the creature', async ({ browser }) => {
  const p = await phone(browser, await place(1));
  const { page } = p;
  await wield(p, 'hunting-bow');
  const shoot = page.getByRole('button', { name: 'Tirer' });
  await shoot.tap();
  const word = page.getByText('Plus de munitions pour cette arme.');
  await expect(word).toBeVisible();
  const [a, b] = [(await word.boundingBox())!, (await shoot.boundingBox())!];
  expect(b.x - (a.x + a.width)).toBeLessThan(48);
  expect(Math.abs(a.y + a.height - b.y - b.height)).toBeLessThan(48);
  await expect(word).toBeHidden();

  await give(p, 'flint-arrow', 3);
  await shoot.tap();
  await expect(page.getByText('1/2')).toBeVisible({ timeout: 10_000 });
  // A mower goes about its work: it does not run away.
  await p.command('combat.test', 'spawn', 'lawn-robot', 1, 2, 1);
  await expect.poll(() => mob(p, 'lawn-robot')).toBeTruthy();
  const at = await page.evaluate(({ id }) => {
    const { scene, world } = bml as unknown as { scene: { toPage(at: Vec): Vec }; world: typeof bml.world };
    const { x, y } = world.entities.get(id)!.shown;
    return scene.toPage({ x, y: y - 0.4 });
  }, (await mob(p, 'lawn-robot'))!);
  await page.touchscreen.tap(at.x, at.y);
  await expect(page.getByText('0/2').or(page.getByText('1/1'))).toBeVisible();
  await page.context().close();
});

test('a counter: one button, the right price, and the purse that follows', async ({ browser }) => {
  const p = await phone(browser, await place(2));
  const { page } = p;
  await give(p, 'charged-cell', 20);
  await give(p, 'honey', 6);
  await p.command('combat.test', 'merchant', 'baker', 1, 0);
  await page.getByRole('button', { name: 'Commercer' }).tap();
  const counter = page.getByRole('dialog', { name: 'Comptoir' });
  await expect(counter.getByRole('heading', { name: 'Boulangère' })).toBeVisible();
  await counter.getByRole('button', { name: /^Pain/ }).tap();
  await counter.getByRole('button', { name: 'Un lot de plus' }).tap();
  const price = content.merchants.need('baker').offers[0]!.price.qty;
  await counter.getByRole('button', { name: `Acheter pour ${2 * price}` }).tap();
  await expect.poll(() => count(p, 'bread')).toBe(4);
  expect(await count(p, 'charged-cell')).toBe(20 - 2 * price);
  // Not enough left for one more: the button says by how much.
  await expect(counter.getByRole('button', { name: /^Il vous manque/ })).toBeDisabled();

  await counter.getByRole('tab', { name: 'Reprise' }).tap();
  await counter.getByRole('button', { name: /^Miel/ }).tap();
  await counter.getByRole('button', { name: /^Vendre pour/ }).tap();
  await expect.poll(() => count(p, 'honey')).toBe(0);
  expect(await count(p, 'charged-cell')).toBeGreaterThan(20 - 2 * price);
  // Walking away closes it.
  const here = await p.position();
  await p.command('tp', here.x + 9, here.y);
  await expect(counter).toBeHidden();
  await page.context().close();
});

test('a boss has its name on the map and draws where it will strike; a beginner is not hurt by a player', async ({ browser }) => {
  const at = await place(3);
  const [a, b] = await Promise.all([phone(browser, at), phone(browser, { x: at.x + 1, y: at.y })]);
  const seen = await b.id();
  await expect.poll(() => a.sees(seen)).toBe(true);
  await wield(a, 'club');
  // Towards the other: nobody is struck by mistake.
  await a.page.keyboard.press('KeyD');
  await a.send('attack.melee', { dir: 0 });
  await expect(a.page.getByText('Cette personne débute. Personne ne peut la blesser.')).toBeVisible();
  await expect(b.page.getByText(/^Les autres joueurs ne peuvent pas vous blesser/)).toBeVisible();

  await b.page.context().close();
  await a.command('combat.test', 'hp', 100);
  await a.command('combat.test', 'spawn', 'old-tusker', 1, 5, 0);
  const health = a.page.getByRole('meter', { name: /Le Vieux Solitaire/ });
  await expect(health).toHaveAttribute('aria-valuenow', '100');
  await expect.poll(() => a.page.evaluate(() => bml.scene.layer(60).children.length), { intervals: [50] }).toBeGreaterThan(0);
  await a.page.context().close();
});
