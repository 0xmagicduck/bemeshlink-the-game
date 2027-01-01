import { expect, test } from '@playwright/test';
import { content } from '../../packages/content/src/index.ts';
import { type Vec, ZONE_TILES, indexInZone, zoneIdAt, zoneOrigin } from '../../packages/shared/src/index.ts';
import { BRUSSELS, groundAt } from '../a-world/ground.ts';
import { Player } from '../game.ts';
import { Builder } from './house.ts';

test.skip(!!process.env.BML_E2E_URL, 'needs the test mode of the server');
declare const bml: { world: { predicted: { level: number } } };

/** One of the nearest houses, each test its own, with a door on the street, a stair one can walk to, and upstairs something that holds things near the landing. */
async function houseNear(at: Vec, nth: number): Promise<{ door: Vec; stair: Vec; chest: Vec; beside: Vec }> {
  const s = await groundAt(at.x, at.y);
  const origin = zoneOrigin(zoneIdAt(at.x, at.y));
  const up = content.objects.need('steps-up').id;
  const shut = content.objects.need('door-closed').id;
  const taken = new Set(s.furniture.map((f) => `${f.x},${f.y},${f.level}`));
  const inside = (x: number, y: number): boolean => x > 0 && y > 0 && x < ZONE_TILES - 1 && y < ZONE_TILES - 1 && content.grounds.byId(s.ground[indexInZone(x, y)]!)?.cover === true;
  const free = (x: number, y: number): boolean => inside(x, y) && !content.objects.byId(s.objects[indexInZone(x, y)]!)?.solid && !taken.has(`${x},${y},0`);
  const upstairs = new Map(s.floors.filter((p) => p.level === 1).map((p) => [p.at, p.object]));
  const out: { door: Vec; stair: Vec; chest: Vec; beside: Vec; far: number }[] = [];
  for (let y = 8; y < ZONE_TILES - 8; y++) for (let x = 8; x < ZONE_TILES - 8; x++) {
    if (s.objects[indexInZone(x, y)] !== up) continue;
    const seen = new Set([`${x},${y}`]);
    const todo = [{ x, y }];
    let door: Vec | undefined;
    for (const t of todo) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const n = { x: t.x + dx, y: t.y + dy };
      // A door on the south, with the street before it.
      if (dy === 1 && s.objects[indexInZone(n.x, n.y)] === shut && [1, 2, 3].every((d) => !inside(n.x, n.y + d) && !s.objects[indexInZone(n.x, n.y + d)] && !content.grounds.byId(s.ground[indexInZone(n.x, n.y + d)]!)?.solid)) door ??= n;
      if (seen.has(`${n.x},${n.y}`) || !free(n.x, n.y)) continue;
      seen.add(`${n.x},${n.y}`);
      todo.push(n);
    }
    const open = (cx: number, cy: number): boolean => upstairs.has(indexInZone(cx, cy)) && !content.objects.byId(upstairs.get(indexInZone(cx, cy))!)?.solid && !taken.has(`${cx},${cy},1`);
    const chest = s.furniture.find((f) => f.level === 1 && f.loot && content.structures.get(f.key)?.slots && Math.hypot(f.x - x, f.y - y) < 9 && open(f.x, f.y + 1));
    if (door && chest) out.push({ door, stair: { x, y }, chest, beside: { x: chest.x, y: chest.y + 1 }, far: Math.hypot(x + origin.x - at.x, y + origin.y - at.y) });
  }
  const best = out.toSorted((a, b) => a.far - b.far).filter((h, i, all) => all.findIndex((o) => o.door.x === h.door.x && o.door.y === h.door.y) === i)[nth];
  if (!best) throw new Error('no house with a floor');
  const place = (v: Vec): Vec => ({ x: v.x + origin.x, y: v.y + origin.y });
  return { door: place(best.door), stair: place(best.stair), chest: place(best.chest), beside: place(best.beside) };
}

for (const [nth, name, options] of [
  [0, 'phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  [1, 'computer', { viewport: { width: 1440, height: 900 } }],
] as const) {
  test(`a ruin: push the door, climb the stair, search what was left (${name})`, async ({ browser }, info) => {
    const context = await browser.newContext(options);
    const p = new Player(await context.newPage());
    await p.enter();
    const { door, stair, beside } = await houseNear(BRUSSELS, nth);
    const hands = new Builder(p);
    const shot = (what: string): Promise<Buffer> => p.page.screenshot({ path: info.outputPath(`ruin-${name}-${what}.png`) });
    await hands.stand(door.x, door.y + 1);
    await p.page.waitForTimeout(500);
    await shot('street');
    // Towards the door: there may be others around.
    await p.page.keyboard.press('KeyW', { delay: 300 });
    await p.page.getByRole('button', { name: 'Ouvrir', exact: true }).click();
    await expect(p.page.getByRole('button', { name: 'Fermer', exact: true })).toBeVisible();
    await p.page.keyboard.down('KeyW');
    await expect.poll(async () => (await p.position()).y).toBeLessThan(door.y - 0.2);
    await p.page.keyboard.up('KeyW');
    await p.page.waitForTimeout(400);
    await shot('room');

    await hands.stand(stair.x, stair.y);
    await p.page.getByRole('button', { name: 'Monter', exact: true }).click();
    await p.page.waitForFunction(() => bml.world.predicted.level === 1);
    await hands.stand(beside.x, beside.y, 1);
    await p.page.waitForTimeout(600);
    await shot('upstairs');
    await p.page.keyboard.down('KeyW');
    await p.page.waitForTimeout(150);
    await p.page.keyboard.up('KeyW');
    await p.page.getByRole('button', { name: 'Ouvrir', exact: true }).click();
    await expect(p.page.getByRole('heading', { name: 'Contenu' })).toBeVisible();
    await shot('search');
    const found = p.page.locator('section', { has: p.page.getByRole('heading', { name: 'Contenu' }) }).locator('button:not([aria-label="Case vide"])');
    expect(await found.count()).toBeGreaterThan(0);
    await context.close();
  });
}
