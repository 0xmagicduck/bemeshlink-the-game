import { WALK_SPEED, type ServerMessages, chunkIdAt } from '@bml/shared';
import { signal } from '@preact/signals';
import { expect, test, vi } from 'vitest';
import type { Net } from './net.ts';
import { ClientWorld } from './world.ts';

const setUp = () => {
  const on = new Map<string, (data: never) => void>();
  const world = new ClientWorld({ on: (name: string, run: (data: never) => void) => void on.set(name, run), session: signal(undefined), send: () => undefined } as unknown as Net);
  return { world, tell: <K extends keyof ServerMessages>(name: K, data: unknown): void => on.get(name)!(data as never) };
};

/** Steps of somebody who walks at 0.04 tiles each 10 ms, when the snapshot of a tick arrives `late` ms after its time. */
const walkSeen = (late: (tick: number) => number, until: number): { at: number; step: number }[] => {
  let now = 1000;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { world, tell } = setUp();
  tell('welcome', { player: 1, pos: { x: 0, y: 0, level: 0 }, now: 0, scale: 1 });
  const snapshot = (tick: number) => ({ tick, reset: false, enter: tick ? [] : [{ id: 2, kind: 'player', def: 0, comps: { pos: { x: 100, y: 100, level: 0 } } }], change: tick ? [{ id: 2, comps: { pos: { x: 100 + tick * 0.4, y: 100, level: 0 } } }] : [], leave: [] });
  let tick = 0;
  let before = 100;
  const steps: { at: number; step: number }[] = [];
  for (; now < 1000 + until; now += 10) {
    while (1000 + tick * 100 + late(tick) <= now) tell('snapshot', snapshot(tick++));
    world.frame(10, { dx: 0, dy: 0, run: false });
    const { x } = world.entities.get(2)!.shown;
    steps.push({ at: now - 1000, step: x - before });
    before = x;
  }
  clock.mockRestore();
  return steps;
};
const steady = (steps: { step: number }[]): void => {
  // Without a stop or a jump.
  expect(Math.min(...steps.map((s) => s.step))).toBeGreaterThan(0.03);
  expect(Math.max(...steps.map((s) => s.step))).toBeLessThan(0.05);
};

test('somebody who walks at a steady pace is shown so, whatever the delays of the network', () => {
  // Each snapshot is late by 0 to 45 ms, never the same.
  steady(walkSeen((tick) => [0, 45, 10, 38, 5][tick % 5]!, 3800).filter((s) => s.at > 500));
});

test.each([100, 200, 300, 390])('a line that becomes %i ms slower stops the others once, and a quicker one never', (ms) => {
  // Slower from the third second to the tenth. A server that stalls and drops its ticks looks the same.
  const steps = walkSeen((tick) => (tick >= 30 && tick < 100 ? ms : 0), 24_000);
  steady(steps.filter((s) => (s.at > 500 && s.at < 3000) || (s.at > 3000 + ms && s.at < 10_000) || s.at > 10_000 + ms));
  // Never backwards, nor a leap.
  expect(Math.min(...steps.map((s) => s.step))).toBeGreaterThan(-1e-6);
  expect(Math.max(...steps.map((s) => s.step))).toBeLessThan(0.1);
});

test('without a line, the avatar walks as far as it may, then stands still', () => {
  const { world, tell } = setUp();
  tell('welcome', { player: 1, pos: { x: 40, y: 40, level: 0 }, now: 0, scale: 1 });
  tell('chunk', { chunk: chunkIdAt(40, 40, 0), biome: 1, ground: new Uint8Array(1024).fill(1), objects: new Uint16Array(1024) });
  const seen: number[] = [];
  for (let ms = 0; ms < 3000; ms += 16) {
    world.frame(16, { dx: 127, dy: 0, run: false });
    seen.push(world.centre.x);
  }
  expect(seen).toEqual(seen.toSorted((a, b) => a - b));
  expect(seen.at(-1)).toBeGreaterThan(42);
  expect(new Set(seen.slice(-40)).size).toBe(1);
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

test('the mount stays under its rider, and the cart is pulled behind', () => {
  const { world, tell } = setUp();
  const at = { x: 40, y: 40, level: 0 };
  tell('welcome', { player: 1, pos: at, now: 0, scale: 1 });
  tell('chunk', { chunk: chunkIdAt(40, 40, 0), biome: 1, ground: new Uint8Array(1024).fill(1), objects: new Uint16Array(1024) });
  const enter = [
    { id: 1, kind: 'player', def: 0, comps: { pos: at, ride: { carrier: 2, seat: 0 } } },
    { id: 2, kind: 'animal', def: 0, comps: { pos: at, carrier: { riders: [1], energy: 100, tows: 3 } } },
    { id: 3, kind: 'vehicle', def: 0, comps: { pos: at, carrier: { riders: [], energy: 0, towedBy: 2 } } },
  ];
  tell('snapshot', { tick: 1, reset: false, enter, change: [], leave: [], self: { seq: 0, pos: at, speed: 11 } });
  for (let ms = 0; ms < 1000; ms += 16) {
    world.frame(16, { dx: 127, dy: 0, run: false });
    expect(world.entities.get(2)!.shown).toEqual(world.centre);
  }
  expect(world.centre.x).toBeGreaterThan(45);
  expect(world.centre.x - world.entities.get(3)!.shown.x).toBeCloseTo(1.3, 2);
});

test('a passenger and the map glide with the mount', () => {
  let now = 1000;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { world, tell } = setUp();
  const at = (tick: number) => ({ x: 40 + tick * 1.1, y: 40, level: 0 });
  tell('welcome', { player: 1, pos: at(0), now: 0, scale: 1 });
  const enter = [
    { id: 1, kind: 'player', def: 0, comps: { pos: at(0), ride: { carrier: 2, seat: 1 } } },
    { id: 2, kind: 'animal', def: 0, comps: { pos: at(0), carrier: { riders: [3, 1], energy: 100 } } },
  ];
  const steps: number[] = [];
  for (let tick = 0, x = at(0).x; now < 3000; now += 10) {
    if (now >= 1000 + tick * 100) {
      const moved = tick ? [1, 2].map((id) => ({ id, comps: { pos: at(tick) } })) : [];
      tell('snapshot', { tick, reset: false, enter: tick ? [] : enter, change: moved, leave: [], self: { seq: 0, pos: at(tick), speed: 11 } });
      tick++;
    }
    world.frame(10, { dx: 127, dy: 0, run: false });
    expect(world.entities.get(2)!.shown).toEqual(world.centre);
    steps.push(world.centre.x - x);
    x = world.centre.x;
  }
  clock.mockRestore();
  const settled = steps.slice(50);
  expect(Math.min(...settled)).toBeGreaterThan(0.1);
  expect(Math.max(...settled)).toBeLessThan(0.12);
});
