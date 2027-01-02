import { type Pos, regionOf, zoneIdAt } from '@bml/shared';
import type { ServerContext } from '../../core/api.ts';

/** `relay`: the dry one that is asked about, or the one he was sent to. A request says what is true of the region, and stops when it is not true any more. */
export function stillTrue(ctx: ServerContext, story: string, pos: Pos, relay: { dry: boolean } | undefined): boolean {
  const zone = zoneIdAt(pos.x, pos.y);
  const region = ctx.replica('region').get(regionOf(zone));
  if (story === 'silent-relay') return relay?.dry === true;
  if (story === 'shortage') return (region?.resources ?? 1) < 0.8;
  return story === 'threatened' && (region?.danger ?? 1) > 1.25;
}
