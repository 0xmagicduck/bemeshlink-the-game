import { WALK_SPEED, type ServerMessages } from '@bml/shared';
import { signal } from '@preact/signals';
import { expect, test } from 'vitest';
import type { Net } from './net.ts';
import { ClientWorld } from './world.ts';

test('a player pushed while he stands still glides to his new place, never backwards', () => {
  const on = new Map<string, (data: never) => void>();
  const world = new ClientWorld({ on: (name: string, run: (data: never) => void) => void on.set(name, run), session: signal(undefined), send: () => undefined } as unknown as Net);
  const tell = <K extends keyof ServerMessages>(name: K, data: ServerMessages[K]): void => on.get(name)!(data as never);
  const [from, to] = [{ x: 100, y: 100, level: 0 }, { x: 102, y: 100, level: 0 }];
  tell('welcome', { player: 1, pos: from, now: 0, scale: 1 } as never);
  tell('snapshot', { tick: 1, reset: false, enter: [{ id: 1, kind: 'player', def: 0, comps: { pos: from } }], change: [], leave: [] } as never);
  const still = { dx: 0, dy: 0, run: false };
  world.frame(60, still);
  tell('snapshot', { tick: 2, reset: false, enter: [], change: [], leave: [], self: { seq: 0, pos: to, speed: WALK_SPEED } } as never);
  const seen: number[] = [from.x];
  for (let ms = 0; ms < 1000; ms += 16) {
    world.frame(16, still);
    seen.push(world.centre.x);
  }
  expect(seen).toEqual(seen.toSorted((a, b) => a - b));
  expect(seen.at(-1)).toBeCloseTo(to.x, 2);
});
