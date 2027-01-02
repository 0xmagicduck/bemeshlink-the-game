import { chromium } from '@playwright/test';
import type { ClientWorld } from '../../apps/client/src/core/world.ts';
import { Player } from '../../e2e/game.ts';
import { content } from '../../packages/content/src/index.ts';
import { dayFraction } from '../../packages/shared/src/index.ts';
import { ports } from '../ports.ts';

/**
 * Frame time at night, in the rain: nothing, a house of 500 pieces one stands in, a street of twenty houses.
 * `node --env-file=.env tools/dev.ts --test`, then `node --env-file=.env tools/q-homes/bench.ts [browser]`. Measured as in
 * `tools/c-render/bench.ts`: the interval between two frames is what one costs, processor and graphics card together.
 */
declare const bml: { world: ClientWorld; scene: { app: { renderer: { gl: WebGL2RenderingContext } } } };
type Piece = { def: number; x: number; y: number; on: boolean };
const need = (key: string): number => content.structures.need(key).id;
const furniture = content.structures.list.filter((s) => s.furniture && s.size.w === 1 && s.solid);
/** The houses of `homes.bench.ts`: walls, a roof, a piece on every other tile until there are `n`. */
function house(x: number, y: number, w: number, h: number, n: number): Piece[] {
  const out: Piece[] = [];
  const put = (def: number, dx: number, dy: number): void => void out.push({ def, x: x + dx, y: y + dy, on: !!content.structures.byId(def)!.light });
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
    put(need('thatch-roof'), dx, dy);
    if (!dx || !dy || dx === w - 1 || dy === h - 1) put(need(dy === h - 1 && dx === 2 ? 'plank-door' : (dx + dy) % 4 ? 'plank-wall' : 'shutter-window'), dx, dy);
  }
  for (let dy = 1; dy < h - 1; dy++) for (let dx = 1; dx < w - 1; dx++) if (out.length < n && (dx + dy) % 2) put(furniture[(dx * 7 + dy) % furniture.length]!.id, dx, dy);
  return out;
}
const scenes: Record<string, Piece[]> = {
  'nothing built': [],
  'one house, from inside': house(-10, -8, 20, 16, 500),
  'street of twenty': Array.from({ length: 20 }, (_, i) => house(-60 + (i % 10) * 12, -10 + Math.floor(i / 10) * 12, 9, 7, 107)).flat(),
};
const browser = await chromium.launch({ ...(process.argv[2] && { executablePath: process.argv[2] }), args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
for (const [name, options] of Object.entries({
  'phone 390x844 @2': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  'computer 1440x900': { viewport: { width: 1440, height: 900 } },
})) {
  const context = await browser.newContext({ ...options, locale: 'fr-BE', baseURL: `http://127.0.0.1:${ports.client}` });
  const p = new Player(await context.newPage());
  await p.enter();
  const now = await p.page.evaluate(() => bml.world.now());
  await p.command('clock', 1, Math.round((1 - dayFraction(now, (await p.position()).x)) * 120));
  await p.command('weather', 'rain', 200);
  await p.page.waitForTimeout(3000);
  for (const [what, pieces] of Object.entries(scenes)) {
    const r = await p.page.evaluate(async (list) => {
      const { world, scene } = bml;
      const me = { x: Math.floor(world.centre.x), y: Math.floor(world.centre.y) };
      list.forEach(({ def, x, y, on }, i) => {
        const at = { x: me.x + x + 0.5, y: me.y + y + 0.5, level: 0 };
        world.entities.set(-1 - i, { id: -1 - i, kind: 'structure', def, comps: { pos: at, hp: { now: 1, max: 1 }, build: { rot: 0, tier: 1, decay: 0, owner: 1, access: 'owner' }, ...(on && { power: { on, supplied: true } }) }, shown: at, trail: [] });
      });
      world.revision.value++;
      const { gl } = scene.app.renderer;
      const info = gl.getExtension('WEBGL_debug_renderer_info')!;
      const pixel = new Uint8Array(4);
      const times: number[] = [];
      let last = performance.now();
      const end = last + 5000;
      await new Promise<void>((done) => {
        const frame = (): void => {
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          const real = performance.now();
          times.push(real - last);
          last = real;
          if (real < end) requestAnimationFrame(frame);
          else done();
        };
        requestAnimationFrame(frame);
      });
      list.forEach((_, i) => void world.entities.delete(-1 - i));
      world.revision.value++;
      const kept = times.slice(Math.floor(times.length / 6)).toSorted((a, b) => a - b);
      const at = (q: number): number => Math.round(kept[Math.min(Math.floor(kept.length * q), kept.length - 1)]! * 10) / 10;
      return { gpu: gl.getParameter(info.UNMASKED_RENDERER_WEBGL) as string, frames: kept.length, median: at(0.5), p95: at(0.95), worst: at(1) };
    }, pieces);
    console.log(`${name}, ${what}, ${pieces.length} pieces`, JSON.stringify(r));
  }
  await context.close();
}
await browser.close();
