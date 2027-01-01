import { chromium } from '@playwright/test';
import type { ClientWorld } from '../../apps/client/src/core/world.ts';
import { Player } from '../../e2e/game.ts';
import { dayFraction } from '../../packages/shared/src/index.ts';
import { ports } from '../ports.ts';

/**
 * Frame time of a busy night: 200 people who walk, each with a lamp, in the rain.
 * `node --env-file=.env tools/dev.ts --test`, then `node --env-file=.env tools/c-render/bench.ts [browser]`.
 * The screen does not hold the frames back, and each one waits for the graphics card (`readPixels`): the interval
 * between two is what one costs, processor and graphics card together.
 */
declare const bml: { world: ClientWorld; scene: { app: { renderer: { gl: WebGL2RenderingContext } } } };
const browser = await chromium.launch({
  ...(process.argv[2] && { executablePath: process.argv[2] }),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
for (const [name, options] of Object.entries({
  'phone 390x844 @2': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  'computer 1440x900': { viewport: { width: 1440, height: 900 } },
})) {
  const context = await browser.newContext({ ...options, locale: 'fr-BE', baseURL: `http://127.0.0.1:${ports.client}` });
  const p = new Player(await context.newPage());
  await p.enter();
  const { x } = await p.position();
  const now = await p.page.evaluate(() => bml.world.now());
  await p.command('clock', 1, Math.round((1 - dayFraction(now, x)) * 120));
  await p.command('weather', 'rain', 200);
  await p.page.waitForTimeout(4000);
  const measure = (count: number): Promise<{ gpu: string; frames: number; median: number; p95: number; p99: number; worst: number }> =>
    p.page.evaluate(
      async (n) => {
        const { world, scene } = bml;
        const me = world.centre;
        const crowd = Array.from({ length: n }, (_, i) => {
          const at = { x: me.x + ((i % 20) - 9.5) * 1.3, y: me.y + (Math.floor(i / 20) - 4.5) * 1.6, level: me.level };
          const e = { id: -1 - i, kind: 'player' as const, def: 0, comps: { pos: at, name: `Essai ${i}` }, shown: at, trail: [] };
          world.entities.set(e.id, e);
          return { e, at };
        });
        const gl = scene.app.renderer.gl;
        const info = gl.getExtension('WEBGL_debug_renderer_info')!;
        const pixel = new Uint8Array(4);
        const times: number[] = [];
        let last = performance.now();
        const end = last + 6000;
        await new Promise<void>((done) => {
          const frame = (t: number): void => {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            const real = performance.now();
            crowd.forEach(({ e, at }, i) => (e.shown = { ...at, x: at.x + Math.sin(t / 600 + i) }));
            times.push(real - last);
            last = real;
            if (real < end) requestAnimationFrame(frame);
            else done();
          };
          requestAnimationFrame(frame);
        });
        for (const { e } of crowd) world.entities.delete(e.id);
        // The first second compiles and uploads.
        const kept = times.slice(Math.floor(times.length / 6)).toSorted((a, b) => a - b);
        const at = (q: number): number => Math.round(kept[Math.min(Math.floor(kept.length * q), kept.length - 1)]! * 10) / 10;
        return { gpu: gl.getParameter(info.UNMASKED_RENDERER_WEBGL) as string, frames: kept.length, median: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1) };
      },
      count,
    );
  console.log(name, 'alone', JSON.stringify(await measure(0)));
  console.log(name, '200 people', JSON.stringify(await measure(200)));
  await context.close();
}
await browser.close();
