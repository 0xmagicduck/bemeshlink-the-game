import { expect, test } from '@playwright/test';
import { clearRow } from '../../apps/server/src/core/testing.ts';
import { content, tileSolid } from '../../packages/content/src/index.ts';
import { type Vec, WORLD_TILES, ZONE_TILES, indexInZone, zoneIdAt, zoneOf } from '../../packages/shared/src/index.ts';
import { BRUSSELS, groundAt } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

/** A clear row across the border between process 0 (even column) and process 1. */
async function findBorder(): Promise<Vec> {
  const cell = zoneOf(zoneIdAt(BRUSSELS.x, BRUSSELS.y));
  const x = (cell.x - (cell.x % 2) + 1) * ZONE_TILES;
  const y = (cell.y + 0.5) * ZONE_TILES;
  const [west, east] = [await groundAt(x - 1, y), await groundAt(x, y)];
  const row = clearRow((tx, ty) => {
    const t = tx < x ? west : east;
    return tileSolid(t.ground[indexInZone(tx, ty)]!, t.objects[indexInZone(tx, ty)]!);
  }, x, y, 10);
  return { x, y: row + 0.5 };
}

test('two browsers meet, cross the border between two processes, talk, use the radio and come back', async ({ browser }) => {
  const border = await findBorder();
  const [a, b] = await Promise.all(
    [0, 1].map(async () => {
      // Two worlds drawn by the processor: small ones, or a CI runner does nothing else.
      const context = await browser.newContext({ viewport: { width: 480, height: 480 } });
      return new Player(await context.newPage());
    }),
  ) as [Player, Player];
  let sockets = 0;
  a.page.on('websocket', () => sockets++);
  const problems: string[] = [];
  for (const p of [a, b]) p.page.on('pageerror', (e) => problems.push(e.message));
  await Promise.all([a.enter(), b.enter()]);

  await Promise.all([a.teleport({ x: border.x - 7.5, y: border.y }), b.teleport({ x: border.x + 6.5, y: border.y + 1 })]);
  const [idA, idB] = [await a.id(), await b.id()];
  await expect.poll(() => a.sees(idB)).toBe(true);
  await expect.poll(() => b.sees(idA)).toBe(true);

  // Both ways, on foot, on the same socket, always in sight of the other.
  const before = await a.inventory();
  expect(before).toContain(String(content.items.need('wood').id));
  await b.page.evaluate((id) => {
    const w = globalThis as unknown as { bml: { world: { entities: Map<number, unknown> } }; lost: number };
    w.lost = 0;
    setInterval(() => (w.lost += w.bml.world.entities.has(id) ? 0 : 1), 20);
  }, idA);
  for (const x of [border.x + 4, border.x - 4]) {
    await a.walkTo(x);
    await expect.poll(async () => Math.abs((await b.where(idA))!.x - (await a.position()).x), { timeout: 5000 }).toBeLessThan(0.3);
  }
  expect(await b.page.evaluate(() => (globalThis as unknown as { lost: number }).lost)).toBe(0);
  expect(sockets).toBe(1);
  expect(await a.inventory()).toBe(before);

  // Voice reaches whoever is near.
  await a.page.getByRole('button', { name: 'Parler' }).click();
  await a.page.getByLabel('À portée de voix').fill('Salut, tu me vois ?');
  await a.page.getByRole('button', { name: 'Dire' }).click();
  await b.page.getByRole('button', { name: 'Parler' }).click();
  await expect(b.page.getByText('Salut, tu me vois ?')).toBeVisible();

  // Radio reaches someone far away, and nobody beyond.
  await a.command('give', content.items.need('vhf-handheld').id, 1);
  await b.command('give', content.items.need('vhf-receiver').id, 1);
  await b.teleport({ x: border.x + 3 * ZONE_TILES, y: border.y });
  await expect.poll(() => a.sees(idB)).toBe(false);
  await a.page.getByRole('button', { name: /^Radio/ }).click();
  await a.page.waitForTimeout(2500);
  await a.page.getByLabel(/^Message/).fill('Ici la station, à vous');
  await a.page.getByRole('button', { name: 'Émettre' }).click();
  // A voice from over four kilometres, in a town, may lose a word: he lands on a slope or in a hollow, and that is 6 dB.
  await expect(b.page.getByRole('button', { name: /Ici|vous/ })).toBeVisible();
  await expect(a.page.getByText('Entendu par quelqu’un')).toBeVisible();
  await b.teleport({ x: (border.x + WORLD_TILES / 4) % WORLD_TILES, y: border.y });
  await b.page.waitForTimeout(2500);
  await a.page.getByLabel(/^Message/).fill('Encore quelqu’un ?');
  await a.page.getByRole('button', { name: 'Émettre' }).click();
  await expect(a.page.getByText('Personne ne l’a entendu')).toBeVisible();
  await b.page.getByRole('button', { name: /^Radio/ }).click();
  await expect(b.page.getByText('Encore quelqu’un ?')).toHaveCount(0);

  // The line drops, then the page is closed and opened again: same avatar, same bag.
  const bag = await a.inventory();
  await a.cut();
  await expect.poll(() => sockets).toBe(2);
  await a.ready();
  expect(await a.id()).toBe(idA);
  await a.page.reload();
  await a.ready();
  expect(await a.id()).toBe(idA);
  expect(await a.inventory()).toBe(bag);
  expect(problems).toEqual([]);
  await Promise.all([a, b].map((p) => p.page.context().close()));
});
