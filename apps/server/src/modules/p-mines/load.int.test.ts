import { content } from '@bml/content';
import { zoneIdAt, zoneOrigin } from '@bml/shared';
import { expect, test } from 'vitest';
import { TestClient, startGame } from '../../core/testing.ts';

const DIGGERS = 20;
const item = (key: string): number => content.items.need(key).id;
const at = (list: readonly number[], share: number): number => list.toSorted((a, b) => a - b)[Math.min(Math.floor(list.length * share), list.length - 1)]!;

test('ten thousand tiles dug in one zone, twenty people digging more, springs and gas: the tick keeps its budget', async () => {
  const game = await startGame('mines_load', 1);
  const [core] = game.cores as [(typeof game.cores)[0]];
  const o = zoneOrigin(zoneIdAt(4_200_000, 2_800_000) & ~1);
  const first = { x: o.x + 40, y: o.y + 40 };
  const crew = await Promise.all(Array.from({ length: DIGGERS }, (_, n) => TestClient.guest(game.ports[0]!, { x: first.x + n * 8, y: first.y })));
  try {
    // Ten galleries of 333 by 3, joined at both ends, through the sandstone of the third level.
    const floor = content.grounds.need('sandstone-floor').id;
    let dug = 0;
    const open = (x: number, y: number, object = 0): void => void (core.world.setTile({ x: first.x + x, y: first.y + y, level: -3, ground: floor, object }) && dug++);
    for (let row = 0; row < 10; row++) for (let y = 0; y < 3; y++) for (let x = 0; x < 333; x++) open(x, row * 12 + y, y === 0 && x % 60 === 0 ? content.objects.need('footholds').id : 0);
    for (let y = 3; y < 108; y++) if (y % 12 > 2) for (const x of [0, 332]) open(x, y);
    expect(dug).toBeGreaterThanOrEqual(10_000);
    for (const [n, c] of crew.entries()) {
      await c.command('tp', first.x + 10 + (n % 2) * 160 + n + 0.5, first.y + (n % 10) * 12 + 2.5, -3);
      await c.command('give', item('titanium-pickaxe'), 1);
      if (n < 10) await c.command('mine.test', 'spring', '', 3, -1);
      if (n < 6) await c.command('mine.test', 'gas', '', 30, -1);
    }
    let finished = 0;
    const turn = crew.map((c, n) => {
      let side = 0;
      const next = (): void => c.send('dig.start', { x: first.x + 10 + (n % 2) * 160 + n + [0, 1, -1, 2, -2][side++ % 5]!, y: first.y + (n % 10) * 12 + 3, way: 'side' });
      next();
      return setInterval(() => {
        const ended = c.log.filter((m) => m.name === 'gather.state' && !(m.data as { active: boolean }).active).length;
        finished += ended;
        c.log.length = 0;
        if (ended || side % 7 === 0) next();
      }, 300);
    });
    await new Promise((r) => setTimeout(r, 3000));
    core.ticks.ms.length = 0;
    await new Promise((r) => setTimeout(r, 25_000));
    for (const t of turn) clearInterval(t);
    const ms = [...core.ticks.ms];
    process.stdout.write(`\nmines: ${dug} tiles dug, ${DIGGERS} people, ${finished} more tiles; tick p50 ${at(ms, 0.5).toFixed(1)} ms, p95 ${at(ms, 0.95).toFixed(1)} ms, p99 ${at(ms, 0.99).toFixed(1)} ms, max ${Math.max(...ms).toFixed(1)} ms over ${ms.length} ticks\n`);
    expect(finished).toBeGreaterThan(20);
    // A tick has 100 ms. Typical ones must leave nearly all of it, and the machine that tests does something else at the same time.
    expect(at(ms, 0.5)).toBeLessThan(15);
    expect(at(ms, 0.95)).toBeLessThan(100);
  } finally {
    await Promise.all(crew.map((c) => c.close()));
    await game.stop();
  }
}, 120_000);
