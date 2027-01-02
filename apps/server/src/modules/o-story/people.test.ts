import { content } from '@bml/content';
import { type Pos, type Vec, ZONE_TILES, zoneIdAt } from '@bml/shared';
import { expect, test } from 'vitest';
import type { Entity, ServerContext } from '../../core/api.ts';
import type { Engine } from './engine.ts';
import { people } from './people.ts';

test('a walk never leaves the zone of the home: on the other side, nobody would know who is walking', () => {
  // His home is in a corner of the zone: most of his walks would like to cross a border.
  const home: Pos = { x: 8000 * ZONE_TILES + 2.5, y: 5000 * ZONE_TILES + 2.5, level: 0 };
  let now = 0;
  let tick: (now: number, dt: number) => void = () => undefined;
  const e = { id: 1, pos: home, comps: {}, ghost: false } as unknown as { pos: Pos };
  const visited: Pos[] = [];
  const nothing = (): void => undefined;
  const ctx = {
    clock: { now: () => now }, tiles: { blocked: () => false }, onReset: nothing, guard: nothing, intent: nothing, onEffect: nothing, events: { on: nothing }, zones: { onLoad: nothing, list: () => [] },
    replica: () => ({ values: () => [], onChange: nothing }),
    system: (_ms: number, run: typeof tick) => void (tick = run),
    entities: {
      spawn: () => e, get: () => e, near: () => [], set: nothing,
      move: (_e: Entity, to: Vec) => {
        e.pos = { ...to, level: 0 };
        visited.push(e.pos);
        return true;
      },
    },
  } as unknown as ServerContext;
  const { spawn } = people(ctx, {} as Engine);
  spawn(content.characters.need('marthe'), home);
  for (; now < 2 * 120 * 60_000; now += 500) tick(now, 500);
  expect(Math.max(...visited.map((p) => p.x - home.x))).toBeGreaterThan(5);
  expect(new Set(visited.map((p) => zoneIdAt(p.x, p.y)))).toEqual(new Set([zoneIdAt(home.x, home.y)]));
});
