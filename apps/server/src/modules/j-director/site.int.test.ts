import { content } from '@bml/content';
import { expect, test } from 'vitest';
import { openNear } from '../../../../../e2e/a-world/ground.ts';
import { loadModules } from '../../core/context.ts';
import { TestClient, startGame } from '../../core/testing.ts';
import { CITIES } from './service.ts';

/** On the real map: the nearest square is where people arrive and meet, and its station once stood across it. */
test('a station leaves the square to people', async () => {
  const game = await startGame('site', 1, {}, loadModules);
  try {
    const here = CITIES.find((c) => c.name === 'Bruxelles')!;
    const c = await TestClient.guest(game.ports[0]!, { x: here.pos.x + 0.5, y: here.pos.y + 0.5 });
    const station = await c.until('the station', () => [...game.cores[0]!.world.entities.values()].find((e) => e.def === content.structures.need('city-station').id && e.kind === 'structure'));
    const square = await openNear(here.pos);
    // Outside the whole square, which is eleven tiles wide.
    expect(Math.hypot(station.pos.x + 1 - square.x, station.pos.y - square.y)).toBeGreaterThan(7);
    await c.close();
  } finally {
    await game.stop();
  }
});
