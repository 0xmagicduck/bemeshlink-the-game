import { content } from '@bml/content';
import { type ServerMessages, type Vec, zoneIdAt, zoneOrigin } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { type Game, TestClient, startGame } from '../../core/testing.ts';

/** The rule of lot D and the galleries of this one, together: silence under the rock, and the cable that breaks it. */
let game: Game;
const item = (key: string): number => content.items.need(key).id;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const nodes = (c: TestClient) => (c.log.findLast((m) => m.name === 'radio.nodes')?.data as ServerMessages['radio.nodes'] | undefined)?.nodes ?? [];
const heard = (c: TestClient, text: string): boolean => c.log.some((m) => m.name === 'radio.message' && (m.data as ServerMessages['radio.message']).text.some((p) => p.t === 'said' && p.v.includes(text)));
let ref = 0;
const say = async (c: TestClient, text: string): Promise<void> => {
  const node = await c.until('his set', () => nodes(c).find((n) => n.role === 'companion'));
  c.send('radio.send', { node: node.id, ref: ++ref, to: { t: 'channel', channel: 1 }, text });
};
async function useOn(c: TestClient, key: string, entity: number): Promise<void> {
  const [container, slot] = await c.until(key, () => [...c.containers].flatMap(([id, b]) => b.slots.flatMap((s, i) => (s?.item === item(key) ? [[id, i] as const] : [])))[0]);
  c.send('inv.useOn', { container, slot, entity });
}
const placed = async (c: TestClient, key: string): Promise<number> => {
  const before = new Set(c.entities.keys());
  await c.command('mine.test', 'place', key, 1, 0);
  return c.until(key, () => [...c.entities].find(([id, e]) => !before.has(id) && e.kind === 'structure')?.[0]);
};

beforeAll(async () => {
  game = await startGame('silence', 2);
}, 60_000);
afterAll(() => game?.stop());

test('four levels down nobody hears the surface; a cable along the shaft and a relay at each end bring the voice back', async () => {
  const o = zoneOrigin(zoneIdAt(4_200_000, 2_800_000) & ~1);
  const top: Vec = { x: o.x + 100.5, y: o.y + 60.5 };
  const [ada, bob] = (await Promise.all([top, top].map((at) => TestClient.guest(game.ports[0]!, at)))) as [TestClient, TestClient];
  await ada.command('weather', 'clear', 0);
  await ada.command('give', item('mesh-companion'), 1);
  await bob.command('give', item('mesh-companion'), 1);
  const core = game.cores.find((c) => c.world.zones.has(zoneIdAt(top.x, top.y)))!;
  for (let x = -1; x < 6; x++) core.world.setTile({ x: Math.floor(top.x) + x, y: Math.floor(top.y), level: -4, ground: content.grounds.need('limestone-floor').id, object: 0 });
  // One is upstairs, the other at the bottom of the same hole.
  await say(ada, 'bonjour en haut');
  await bob.until('side by side they hear each other', () => heard(bob, 'bonjour en haut'), 20_000);
  await bob.command('tp', top.x, top.y, -4);
  await bob.until('down', () => bob.pos.level === -4);
  await wait(6000);
  await say(ada, 'tu m’entends');
  await wait(8000);
  expect(heard(bob, 'tu m’entends')).toBe(false);

  const [above, below] = [await placed(ada, 'repeater'), await placed(bob, 'repeater')];
  await wait(3000);
  await say(ada, 'et maintenant');
  await wait(8000);
  // Two relays, and sixteen metres of rock between them: nothing.
  expect(heard(bob, 'et maintenant')).toBe(false);
  await ada.command('give', item('field-cable'), 1);
  await useOn(ada, 'field-cable', above);
  await wait(500);
  await ada.command('tp', top.x, top.y, -4);
  await ada.until('down', () => ada.pos.level === -4);
  await ada.until('the other end', () => ada.entities.has(below));
  await useOn(ada, 'field-cable', below);
  await ada.next('toast', (t) => t.text.key === 'radio.cable.laid');
  await ada.command('tp', top.x, top.y, 0);
  await ada.until('up', () => ada.pos.level === 0);
  await wait(6000);
  await say(ada, 'le câble est bon');
  await bob.until('the voice from above', () => heard(bob, 'le câble est bon'), 30_000);
  await Promise.all([ada.close(), bob.close()]);
}, 180_000);
