import { BEGINNER_MS } from '@bml/shared';
import { DAY_REAL_MS, GIFT_LIMIT, lopsided } from '@bml/shared/rules/n-economy/index';
import type { Player, ServerContext } from '../../core/api.ts';

/** `since`: his first day in the world; `given`: value given away for nothing, as it was `at`. */
export type Given = { since: number; given: number; at: number };
/**
 * Who has just arrived gives away little: it protects him from a fine talker, and makes it useless to open ten accounts that feed
 * an eleventh. It fades in a day, and ends with the protection of beginners. What he leaves at a stall for a contract counts as
 * given at once, and comes back with the hours like the rest: the simple side of caution.
 */
export function beginners(ctx: ServerContext) {
  const now = (): number => ctx.clock.now();
  const of = (p: Player): Given => ctx.data<Given>(p, () => ({ since: 0, given: 0, at: now() }));
  ctx.events.on('player.entered', ({ player, firstTime }) => {
    const p = ctx.players.get(player);
    if (!p || !firstTime) return;
    of(p).since = now();
    ctx.touch(p);
  });
  const young = (g: Given): boolean => now() - g.since < BEGINNER_MS;
  const given = (g: Given): number => Math.max(g.given - (GIFT_LIMIT * (now() - g.at)) / DAY_REAL_MS, 0);
  const may = (g: Given, loss: number): boolean => loss <= 0 || !young(g) || given(g) + loss <= GIFT_LIMIT;
  const count = (g: Given, loss: number): boolean => loss > 0 && young(g) && !!Object.assign(g, { given: given(g) + loss, at: now() });
  /** The last bargain each was warned about. */
  const warned = new Map<number, string>();
  ctx.events.on('player.left', ({ player }) => void warned.delete(player));
  ctx.onReset(() => warned.clear());
  return {
    /** For a stall, which sells while its owner is away: a copy it keeps, as long as he is new. */
    copy: (p: Player): Given | undefined => (young(of(p)) ? { ...of(p) } : undefined),
    may,
    count,
    mayLose: (p: Player, loss: number): boolean => may(of(p), loss),
    lost: (p: Player, loss: number): void => void (count(of(p), loss) && ctx.touch(p)),
    /** True the first time a newcomer asks for this fool's bargain: he is told, by the caller when `say` is false, and may ask again. */
    warns(p: Player, what: string, gives: number, gets: number, say = true): boolean {
      if (!young(of(p)) || !lopsided(gives, gets) || warned.get(p.id) === what) return false;
      warned.set(p.id, what);
      if (say) ctx.toast(p.id, 'warning', 'trade.lopsided');
      return true;
    },
  };
}
