import { expect, test } from '@playwright/test';
import { LOOKS, RAMPS } from '../../packages/shared/src/rules/f-art/index.ts';
import { BRUSSELS, openNear } from '../a-world/ground.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
declare const bml: { world: { entities: Map<number, { comps: { look?: unknown } }> } };
const PALETTE = new Set<number>(Object.values(RAMPS).flat());

test('the atlas is loaded once, the bag shows it, and a neighbour sees the look one chooses', async ({ browser }) => {
  const contexts = await Promise.all([0, 1].map(() => browser.newContext({ viewport: { width: 480, height: 480 }, serviceWorkers: 'block' })));
  const [a, b] = (await Promise.all(contexts.map(async (c) => new Player(await c.newPage())))) as [Player, Player];
  const asked: string[] = [];
  a.page.on('response', (r) => void (/atlas.*\.(png|json)$/.test(r.url()) && asked.push(`${r.status()} ${r.url().split('.').at(-1)}`)));
  await Promise.all([a.enter(), b.enter()]);
  expect(asked.toSorted()).toEqual(['200 json', '200 png']);

  // An icon of the bar is made of the palette, and of nothing else.
  const icon = a.page.locator('canvas[data-sprite^="items."]').first();
  await expect(icon).toBeVisible();
  const colors = await icon.evaluate((c: HTMLCanvasElement) => {
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    return [...new Set(Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4 + 3] === 255 ? (data[i * 4]! << 16) | (data[i * 4 + 1]! << 8) | data[i * 4 + 2]! : -1)))].filter((v) => v >= 0);
  });
  expect(colors.length).toBeGreaterThan(5);
  expect(colors.filter((c) => !PALETTE.has(c))).toEqual([]);

  const at = await openNear(BRUSSELS);
  await a.teleport(at);
  await b.teleport({ x: at.x + 1, y: at.y });
  const id = await a.id();
  await expect.poll(() => b.sees(id)).toBe(true);
  const look = { body: 1, skin: 4, hair: 3, hairTint: 5, top: 5, bottom: LOOKS.bottom.length - 1 };
  await a.send('look.set', { look });
  await expect.poll(() => b.page.evaluate((i) => bml.world.entities.get(i)?.comps.look, id)).toEqual(look);

  // The same with the screen: a choice, and the other one sees it.
  await a.page.keyboard.press('KeyP');
  const panel = a.page.getByRole('dialog', { name: 'Allure' });
  await expect(panel.getByRole('button', { name: 'Chignon' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Tresse' }).click();
  await expect(panel.getByRole('button', { name: 'Tresse' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => b.page.evaluate((i) => bml.world.entities.get(i)?.comps.look, id)).toEqual({ ...look, hair: LOOKS.hair.findIndex((h) => h.key === 'braid') });
  await Promise.all(contexts.map((c) => c.close()));
});
