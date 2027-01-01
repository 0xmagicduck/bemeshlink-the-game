import { WALK_SPEED, type ServerMessages } from '@bml/shared';
import { signal } from '@preact/signals';
import { expect, test, vi } from 'vitest';
import type { Net } from './net.ts';
import { ClientWorld } from './world.ts';

const setUp = () => {
  const on = new Map<string, (data: never) => void>();
  const world = new ClientWorld({ on: (name: string, run: (data: never) => void) => void on.set(name, run), session: signal(undefined), send: () => undefined } as unknown as Net);
  return { world, tell: <K extends keyof ServerMessages>(name: K, data: unknown): void => on.get(name)!(data as never) };
};

test('somebody who walks at a steady pace is shown so, whatever the delays of the network', () => {
  let now = 1000;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { world, tell } = setUp();
  tell('welcome', { player: 1, pos: { x: 0, y: 0, level: 0 }, now: 0, scale: 1 });
  const snapshot = (tick: number) => ({ tick, reset: false, enter: tick ? [] : [{ id: 2, kind: 'player', def: 0, comps: { pos: { x: 100, y: 100, level: 0 } } }], change: tick ? [{ id: 2, comps: { pos: { x: 100 + tick * 0.4, y: 100, level: 0 } } }] : [], leave: [] });
  // Each snapshot is late by 0 to 45 ms, never the same.
  const arrivals = Array.from({ length: 40 }, (_, tick) => ({ tick, at: 1000 + tick * 100 + [0, 45, 10, 38, 5][tick % 5]! }));
  const steps: number[] = [];
  let before = 0;
  for (; now < 4800; now += 10) {
    while (arrivals[0] && arrivals[0].at <= now) tell('snapshot', snapshot(arrivals.shift()!.tick));
    world.frame(10, { dx: 0, dy: 0, run: false });
    const { x } = world.entities.get(2)!.shown;
    if (now > 1500) steps.push(x - before);
    before = x;
  }
  clock.mockRestore();
  // 0.04 tiles each 10 ms, without a stop or a jump.
  expect(Math.min(...steps)).toBeGreaterThan(0.03);
  expect(Math.max(...steps)).toBeLessThan(0.05);
});

test('a player pushed while he stands still glides to his new place, never backwards', () => {
  const { world, tell } = setUp();
  const [from, to] = [{ x: 100, y: 100, level: 0 }, { x: 102, y: 100, level: 0 }];
  tell('welcome', { player: 1, pos: from, now: 0, scale: 1 });
  tell('snapshot', { tick: 1, reset: false, enter: [{ id: 1, kind: 'player', def: 0, comps: { pos: from } }], change: [], leave: [] });
  const still = { dx: 0, dy: 0, run: false };
  world.frame(60, still);
  tell('snapshot', { tick: 2, reset: false, enter: [], change: [], leave: [], self: { seq: 0, pos: to, speed: WALK_SPEED } });
  const seen: number[] = [from.x];
  for (let ms = 0; ms < 1000; ms += 16) {
    world.frame(16, still);
    seen.push(world.centre.x);
  }
  expect(seen).toEqual(seen.toSorted((a, b) => a - b));
  expect(seen.at(-1)).toBeCloseTo(to.x, 2);
});
