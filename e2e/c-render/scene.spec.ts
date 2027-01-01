import { expect, test } from '@playwright/test';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
type Entity = { id: number };
type Layer = { constructor: new () => Layer };
declare const bml: {
  world: { me: { value: Entity }; centre: { x: number; y: number } };
  scene: { draw(kind: string, renderer: object, when?: (e: Entity) => boolean): void; layer(z: number): Layer; pointer?: { x: number; y: number }; view: { scale: number } };
};

test('several lots draw the same kind, each its own entities; the pointer tells a place', async ({ page }) => {
  const p = new Player(page);
  await p.enter();
  const drawn = await page.evaluate(async () => {
    const { constructor: Container } = bml.scene.layer(0);
    const by = new Set<string>();
    const me = bml.world.me.value.id;
    const lot = (name: string): object => ({ create: () => new Container(), update: (_view: object, e: Entity) => void by.add(`${name}: ${e.id === me ? 'me' : 'another'}`) });
    bml.scene.draw('player', lot('mine'), (e) => e.id === me);
    bml.scene.draw('player', lot('others'), (e) => e.id !== me);
    await new Promise((r) => setTimeout(r, 500));
    return [...by];
  });
  // Anybody may stand nearby: he was born here, or has just left.
  expect(drawn).toContain('mine: me');
  expect(drawn).not.toContain('mine: another');
  expect(drawn).not.toContain('others: me');

  await page.mouse.move(300, 300);
  const from = await page.evaluate(() => ({ ...bml.scene.pointer!, scale: bml.scene.view.scale }));
  await page.mouse.move(300 + 2 * from.scale, 300);
  await expect.poll(async () => (await page.evaluate(() => bml.scene.pointer!)).x - from.x).toBeCloseTo(2, 1);
});
