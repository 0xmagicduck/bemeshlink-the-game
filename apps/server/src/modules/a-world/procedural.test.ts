import { lonLatToTile, zoneIdAt } from '@bml/shared';
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { proceduralTerrain } from './procedural.ts';

test('the same zone gives the same bytes, and two zones differ', async () => {
  const at = lonLatToTile({ lon: 4.35, lat: 50.85 });
  const zone = zoneIdAt(at.x, at.y);
  const digest = async (z: number): Promise<string> => {
    const t = await proceduralTerrain(z, 1, 0);
    return createHash('sha256').update(t.ground).update(new Uint8Array(t.objects.buffer)).update(t.biomes).digest('hex').slice(0, 16);
  };
  expect(await digest(zone)).toBe(await digest(zone));
  expect(await digest(zone)).not.toBe(await digest(zone + 1));
});
