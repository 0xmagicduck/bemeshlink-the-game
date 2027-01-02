import { expect, test } from '@playwright/test';
import { LOT_CONTENT, content } from '../../packages/content/src/index.ts';
import type { Vec } from '../../packages/shared/src/index.ts';
import { Player } from '../game.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');

/** The same handle as in `game.ts`, of which only the tiles matter here. */
declare const bml: { world: { tile(x: number, y: number): { object: number } | undefined; blocked(x: number, y: number): boolean } };

test('there is something of this lot to gather within sight of where one wakes up', async ({ browser }, info) => {
  for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['computer', { width: 1440, height: 900 }]] as const) {
    const context = await browser.newContext({ viewport });
    const player = new Player(await context.newPage());
    await player.enter();
    const from = await player.position();
    const found = await player.page.evaluate(([at, ids]) => {
      const out: (Vec & { object: number; room: boolean })[] = [];
      for (let dy = -40; dy <= 40; dy++) for (let dx = -40; dx <= 40; dx++) {
        const [x, y] = [Math.floor(at.x) + dx, Math.floor(at.y) + dy];
        const object = bml.world.tile(x, y)?.object ?? 0;
        if (ids.includes(object)) out.push({ x, y, object, room: !bml.world.blocked(x, y + 2) });
      }
      return out.toSorted((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
    }, [from, LOT_CONTENT['e-content'].objects!.map((o) => o.id)] as const);
    expect(found.length).toBeGreaterThan(3);
    // With room to stand below it: sent into a wall, one is put back where one was, and the test would wait for ever.
    const nearest = found.find((f) => f.room && !content.objects.byId(f.object)!.solid)!;
    await player.teleport({ x: nearest.x + 0.5, y: nearest.y + 2.5 });
    await player.page.screenshot({ path: info.outputPath(`ground-${name}-${content.objects.byId(nearest.object)!.key}.png`) });
    await context.close();
  }
});
