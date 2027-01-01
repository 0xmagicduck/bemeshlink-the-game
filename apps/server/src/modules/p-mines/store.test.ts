import { content } from '@bml/content';
import { type Vec, rng, zoneIdAt, zoneOrigin } from '@bml/shared';
import { veinTiles } from '@bml/shared/rules/p-mines/index';
import { expect, test } from 'vitest';
import type { ServerContext, Zone } from '../../core/api.ts';
import { Store } from './store.ts';

test('a new vein opens in full rock, neither in a cave nor in a gallery', () => {
  const zone = { id: zoneIdAt(4_200_000, 2_800_000), pois: [] } satisfies Zone;
  const origin = zoneOrigin(zone.id);
  const [rock, floor] = ['shale', 'shale-floor'].map((k) => content.grounds.need(k).id) as [number, number];
  // Two thirds of the level are dug.
  const dug = ({ y }: Vec): boolean => y - origin.y > 170;
  const none = (): void => undefined;
  let id = 1;
  const ctx = {
    zones: { preload: none, onUnload: none, list: () => [zone], data: () => ({ levels: [-2] }) },
    tiles: { get: (x: number, y: number) => ({ ground: dug({ x, y }) ? floor : rock, object: 0 }) },
    onReset: none, persist: none, ask: none, touch: none, newId: () => id++, rng: rng(7),
  } as unknown as ServerContext;
  const store = new Store(ctx);
  const veins = Array.from({ length: 60 }, () => store.open(zone, -2)!);
  expect(veins.filter((v) => veinTiles(v).some(dug)).length).toBeLessThan(6);
});
