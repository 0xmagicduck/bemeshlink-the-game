import { content, tileSolid } from '@bml/content';
import { stratumAt } from '@bml/content/p-mines/rocks';
import { ZONE_TILES, type ZoneTerrain, emptyTerrain, indexInZone, zoneIdAt, zoneOrigin } from '@bml/shared';
import { roofStrain, spans } from '@bml/shared/rules/p-mines/index';
import { expect, test } from 'vitest';
import { OLD_LEVELS, oldMine, shape } from './old.ts';

const SEED = 1;
const [meadow, bedrock, prop] = [content.grounds.need('meadow').id, content.grounds.need('bedrock').id, content.objects.need('rotten-prop').id];
const filled = (ground: number): ZoneTerrain => ({ ...emptyTerrain(), ground: new Uint8Array(ZONE_TILES * ZONE_TILES).fill(ground) });
const levels = async (zone: number): Promise<ZoneTerrain[]> => {
  const surface = filled(meadow);
  await shape(zone, 0, surface, SEED, async () => surface);
  return [surface, ...(await Promise.all([-1, -2, -3, -4].map(async (level) => { const t = filled(bedrock); await shape(zone, level, t, SEED, async () => surface); return t; })))];
};
const first = zoneIdAt(4_000_000, 2_700_000);
const zones = Array.from({ length: 60 }, (_, i) => first + i);
const mined = zones.filter((z) => oldMine(z, SEED, filled(meadow)));

test('old mines are rare, the same everywhere, and each depth has its rock', async () => {
  expect(mined.length).toBeGreaterThan(2);
  expect(mined.length).toBeLessThan(20);
  const [a, b] = [await levels(mined[0]!), await levels(mined[0]!)];
  expect(a).toEqual(b);
  for (const n of [1, 2, 3, 4]) expect(a[n]!.ground.includes(bedrock)).toBe(false);
  expect(content.grounds.byId(a[4]!.ground[0]!)?.key).toBe(stratumAt(-4).rock);
});

test('one walks from the mouth of an old mine to the lair of the Shearer', async () => {
  for (const zone of mined) {
    const all = await levels(zone);
    const o = zoneOrigin(zone);
    let at = oldMine(zone, SEED, all[0]!)!;
    for (let n = 1; n <= OLD_LEVELS; n++) {
      const t = all[n]!;
      // An incline lands on the same tile, one level down.
      const seen = new Set([indexInZone(at.x, at.y)]);
      const queue = [at];
      let down: typeof at | undefined;
      for (const p of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const q = { x: p.x + dx, y: p.y + dy };
        const i = indexInZone(q.x, q.y);
        if (seen.has(i) || tileSolid(t.ground[i]!, t.objects[i]!)) continue;
        seen.add(i);
        queue.push(q);
        if (content.objects.byId(t.objects[i]!)?.key === 'mine-mouth') down = q;
      }
      expect(content.objects.byId(t.objects[indexInZone(at.x, at.y)]!)?.key).toBe('mine-exit');
      if (n < OLD_LEVELS) at = down!;
      else {
        const boss = t.pois.find((p) => p.kind === 'boss')!;
        expect(boss.name).toBe('the-hewer');
        expect(seen.has(indexInZone(Math.floor(boss.x) - o.x, Math.floor(boss.y) - o.y))).toBe(true);
      }
    }
  }
});

test('the workings that were left standing would stand by the rule of the roof', async () => {
  const all = await levels(mined[0]!);
  for (let n = 1; n <= OLD_LEVELS; n++) {
    const t = all[n]!;
    const open = (x: number, y: number): boolean => !tileSolid(t.ground[indexInZone(x, y)]!, t.objects[indexInZone(x, y)]!) && t.objects[indexInZone(x, y)] !== prop;
    const { span } = content.grounds.need(stratumAt(-n).rock).rock!;
    let worst = 0;
    for (let cy = 16; cy < ZONE_TILES - 16; cy += 16) for (let cx = 16; cx < ZONE_TILES - 16; cx += 16) {
      const width = spans(open, cx, cy, 8);
      for (let y = cy - 8; y < cy + 8; y++) for (let x = cx - 8; x < cx + 8; x++) worst = Math.max(worst, roofStrain(width(x, y), span));
    }
    expect(worst, `level ${-n}`).toBeLessThanOrEqual(100);
  }
});
