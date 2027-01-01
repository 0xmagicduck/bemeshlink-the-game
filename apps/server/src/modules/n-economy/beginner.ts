import { BEGINNER_MS } from '@bml/shared';
import { DAY_REAL_MS, GIFT_LIMIT } from '@bml/shared/rules/n-economy/index';
import type { Player, ServerContext } from '../../core/api.ts';

type Given = { since: number; given: number; at: number };
/**
 * Who has just arrived gives away little: it protects him from a fine talker, and makes it useless to open ten accounts that feed
 * an eleventh. It fades in a day, and ends with the protection of beginners.
 */
export function beginners(ctx: ServerContext): { is(p: Player): boolean; mayLose(p: Player, loss: number): boolean; lost(p: Player, loss: number): void } {
  const now = (): number => ctx.clock.now();
  const of = (p: Player): Given => ctx.data<Given>(p, () => ({ since: 0, given: 0, at: now() }));
  ctx.events.on('player.entered', ({ player, firstTime }) => {
    const p = ctx.players.get(player);
    if (!p || !firstTime) return;
    of(p).since = now();
    ctx.touch(p);
  });
  const is = (p: Player): boolean => now() - of(p).since < BEGINNER_MS;
  const given = (p: Player): number => Math.max(of(p).given - (GIFT_LIMIT * (now() - of(p).at)) / DAY_REAL_MS, 0);
  return {
    is,
    mayLose: (p, loss) => loss <= 0 || !is(p) || given(p) + loss <= GIFT_LIMIT,
    lost(p, loss) {
      if (loss <= 0 || !is(p)) return;
      Object.assign(of(p), { given: given(p) + loss, at: now() });
      ctx.touch(p);
    },
  };
}
