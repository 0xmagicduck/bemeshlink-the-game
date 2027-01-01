import { type Vec, ZONE_TILES, deltaX, zoneOrigin } from '@bml/shared';
import { Graphics } from 'pixi.js';
import type { Radio } from './state.ts';
import { wayOf } from './threads.ts';

const RED = 0xe11d48;
/** Real time of one wave leaving the antenna. */
const WAVE_MS = 900;
const PIXEL = 3;

/** What he transmits, seen in the world: squares that leave the set, then a line towards the repeater that took it up. */
export function drawWaves({ ctx, followed, threads }: Radio): void {
  const g = new Graphics();
  ctx.scene.layer(350).addChild(g);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const dot = ({ x, y }: Vec): void => void g.rect(Math.round(x / PIXEL) * PIXEL, Math.round(y / PIXEL) * PIXEL, PIXEL, PIXEL);
  ctx.scene.onFrame((_ms, view) => {
    const f = followed.peek();
    const me = ctx.state.me.peek();
    g.visible = f !== undefined && me !== undefined && performance.now() < f.until;
    if (!g.visible) return;
    const line = threads.peek()[f!.thread]?.find((l) => l.ref === f!.ref);
    if (!line) return;
    g.clear();
    const way = wayOf(line.steps);
    const from = ctx.scene.toScreen({ x: me!.shown.x, y: me!.shown.y - 1 });
    const over = way.state === 'delivered' || way.state === 'failed';
    if (!over) {
      const t = calm.matches ? 0.6 : (performance.now() % WAVE_MS) / WAVE_MS;
      const size = Math.round((10 + t * 46) / PIXEL) * PIXEL;
      for (let i = -size; i <= size; i += PIXEL * 2) for (const [x, y] of [[i, -size], [i, size], [-size, i], [size, i]] as const) dot({ x: from.x + x, y: from.y + y });
    }
    const first = way.through[0] ?? (way.state === 'failed' ? way.last : undefined);
    if (first?.cell !== undefined) {
      // Too far for the screen: it goes that way, to the edge.
      const o = zoneOrigin(first.cell);
      const [dx, dy] = [deltaX(me!.shown.x, o.x + ZONE_TILES / 2), o.y + ZONE_TILES / 2 - me!.shown.y];
      const far = Math.hypot(dx, dy) || 1;
      const reach = Math.min(far * view.scale, Math.hypot(view.width, view.height));
      const gap = way.through.length ? PIXEL : PIXEL * 5;
      for (let d = 24; d < reach; d += gap) dot({ x: from.x + (dx / far) * d, y: from.y + (dy / far) * d - Math.sin((d / reach) * Math.PI) * Math.min(reach * 0.12, 60) });
    }
    g.fill(RED);
  });
}
