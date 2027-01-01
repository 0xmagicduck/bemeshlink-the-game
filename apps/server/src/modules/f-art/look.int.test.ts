import { content } from '@bml/content';
import { lonLatToTile } from '@bml/shared';
import { LOOKS } from '@bml/shared/rules/f-art/index';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

let game: Game;
beforeAll(async () => void (game = await startGame('look')));
afterAll(() => game.stop());

test('a look is seen by whoever is near; an index out of the tables changes nothing', async () => {
  const at = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const [a, b] = [await TestClient.guest(game.ports[0]!, at), await TestClient.guest(game.ports[0]!, at)];
  const look = { body: 1, skin: 3, hair: 4, hairTint: 2, top: 5, bottom: 3 };
  a.send('look.set', { look });
  await b.until('the look', () => b.entities.get(a.id)?.comps.look?.hair === 4);
  expect(b.entities.get(a.id)!.comps.look).toEqual(look);
  a.send('look.set', { look: { ...look, hair: LOOKS.hair.length } });
  a.send('look.set', { look: { ...look, top: 0 } });
  await b.until('the next one', () => b.entities.get(a.id)?.comps.look?.top === 0);
  expect(b.entities.get(a.id)!.comps.look).toEqual({ ...look, top: 0 });
  await Promise.all([a.close(), b.close()]);
});

test('a dyed coat on the ground keeps its colour for whoever sees it, and when only a part is picked up', async () => {
  const at = lonLatToTile({ lon: 5.57, lat: 50.63 });
  const a = await TestClient.guest(game.ports[0]!, at);
  const { inventory, world } = game.cores.find((c) => c.world.players.has(a.id))!;
  const coat = content.items.need('wool-coat').id;
  inventory.drop(world.players.get(a.id)!.pos, [{ item: coat, qty: 30, tint: 3 }]);
  const seen = () => [...a.entities].find(([, e]) => e.comps.stack?.item === coat);
  await a.until('the coats', () => !!seen());
  expect(seen()![1].comps.stack).toEqual({ item: coat, qty: 30, tint: 3 });
  a.send('inv.pickup', { entity: seen()![0] });
  await a.until('fewer coats', () => seen()?.[1].comps.stack?.qty !== 30);
  expect(seen()![1].comps.stack).toMatchObject({ item: coat, tint: 3 });
  await a.close();
});
