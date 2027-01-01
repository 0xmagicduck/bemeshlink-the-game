import { lonLatToTile, zoneIdAt } from '@bml/shared';
import { siteAt } from '@bml/shared/rules/d-radio/site';
import { expect, test } from 'vitest';
import { planSite } from './site.ts';

test('the plan of a repeater favours a crest, and says why a known one is out of reach', () => {
  const at = lonLatToTile({ lon: 5.6, lat: 50.2 });
  const places = Array.from({ length: 400 }, (_, i) => ({ x: at.x + i * 11, y: at.y, level: 0 }));
  const on = (site: string) => places.find((p) => siteAt(p.x, p.y) === site)!;
  const known = [{ id: 1, cell: zoneIdAt(at.x + 1024, at.y) }, { id: 2, cell: zoneIdAt(at.x + 400_000, at.y) }];
  const [crest, hollow] = ['crest', 'hollow'].map((s) => planSite('repeater', on(s), 0, undefined, known, 25, 0)) as [ReturnType<typeof planSite>, ReturnType<typeof planSite>];
  const reach = (p: typeof crest): number => p.cells.reduce((n, c) => n + Math.min(c, 1), 0);
  expect(crest.site).toBe('crest');
  expect(reach(crest)).toBeGreaterThan(reach(hollow));
  expect(crest.repeaters[0]).toHaveProperty('snr');
  expect(crest.repeaters[1]!.why).toMatch(/relief|distance/);
});
