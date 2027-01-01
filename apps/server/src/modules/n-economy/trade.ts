import type { ClientMessages, ItemStack } from '@bml/shared';
import { reaches } from '@bml/shared';
import { TRADE_REACH } from '@bml/shared/rules/n-economy/index';
import type { Container, Player, ServerContext } from '../../core/api.ts';
import type { beginners } from './beginner.ts';
import { dead, hands, keyOf, sees, swap, worth } from './goods.ts';

type Item = { box: Container; slot: number; qty: number; /** The stack as it was shown: the inventory never changes one in place */ stack: ItemStack };
type Side = { player: number; items: Item[]; lock: boolean; /** When a bad bargain was held back: he is told, unless he insists at once, having read it on his screen */ held?: number };
type Trade = { sides: [Side, Side]; revision: number };
const ASK_MS = 30_000;
const INSIST_MS = 300;

/**
 * Two people, hand to hand. Nothing leaves a bag before both have accepted the same revision: an offer is a pointer to slots, and
 * the slightest change of either takes both agreements back.
 */
export function trades(ctx: ServerContext, fresh: ReturnType<typeof beginners>): void {
  const asked = new Map<string, number>();
  const open = new Map<number, Trade>();
  const now = (): number => ctx.clock.now();
  const warn = (p: number, key: string): void => ctx.toast(p, 'warning', key);
  const shown = (s: Side): ItemStack[] => s.items.map((i) => ({ ...i.stack, qty: i.qty }));
  const close = (a: Player, b: Player): boolean => a.online && b.online && !a.frozen && !b.frozen && !dead(a) && !dead(b) && reaches(a.pos, b.pos, TRADE_REACH) && ctx.canPerceive(a, b);

  function tell(t: Trade): void {
    for (const [me, other] of [t.sides, t.sides.toReversed()] as [Side, Side][]) {
      ctx.send(me.player, 'trade.state', { player: other.player, name: ctx.players.get(other.player)?.name ?? '', revision: t.revision, mine: shown(me), theirs: shown(other), myLock: me.lock, theirLock: other.lock });
    }
  }
  function changed(t: Trade): void {
    t.revision = (t.revision + 1) % 65_536;
    for (const s of t.sides) {
      s.lock = false;
      delete s.held;
    }
    tell(t);
  }
  function end(t: Trade, done: boolean, key?: string): void {
    for (const s of t.sides) {
      open.delete(s.player);
      ctx.send(s.player, 'trade.end', { done, ...(key && { text: { key, params: [] } }) });
    }
  }
  const quit = ({ player }: { player: number }): void => {
    const t = open.get(player);
    if (t) end(t, false, 'trade.left');
  };
  for (const why of ['player.left', 'player.departed', 'player.died', 'player.connected'] as const) ctx.events.on(why, quit);
  ctx.onReset(() => {
    asked.clear();
    open.clear();
  });

  function begin(a: Player, b: Player): void {
    asked.delete(`${a.id}:${b.id}`);
    asked.delete(`${b.id}:${a.id}`);
    const t: Trade = { sides: [a, b].map((p): Side => ({ player: p.id, items: [], lock: false })) as [Side, Side], revision: 0 };
    for (const s of t.sides) open.set(s.player, t);
    tell(t);
  }
  ctx.intent('trade.ask', (p, { player }) => {
    const seen = ctx.entities.get(player);
    if (!sees(ctx, p, seen) || seen.kind !== 'player' || player === p.id) return warn(p.id, 'error.gone');
    const other = ctx.players.get(player);
    if (!other) return warn(p.id, 'error.acrossBorder');
    if (!close(p, other)) return warn(p.id, 'error.tooFar');
    if (open.has(p.id) || open.has(other.id)) return warn(p.id, 'trade.busy');
    // Somebody he has blocked never knows.
    if (ctx.allowed('hear', other.id, p.id)) return;
    if ((asked.get(`${other.id}:${p.id}`) ?? 0) > now()) return begin(other, p);
    if ((asked.get(`${p.id}:${other.id}`) ?? 0) > now()) return;
    asked.set(`${p.id}:${other.id}`, now() + ASK_MS);
    ctx.send(other.id, 'trade.asked', { player: p.id, name: p.name });
    ctx.toast(p.id, 'info', 'trade.waiting', { name: other.name });
  });
  ctx.intent('trade.answer', (p, { player, accept }) => {
    const key = `${player}:${p.id}`;
    if ((asked.get(key) ?? 0) <= now()) return;
    asked.delete(key);
    const other = ctx.players.get(player);
    if (!other) return;
    if (!accept) return ctx.toast(other.id, 'info', 'trade.declined', { name: p.name });
    if (open.has(p.id) || open.has(other.id)) return warn(p.id, 'trade.busy');
    if (!close(p, other)) return warn(p.id, 'error.tooFar');
    begin(other, p);
  });
  const mine = (p: Player): [Trade, Side, Side] | undefined => {
    const t = open.get(p.id);
    return t && (t.sides[0].player === p.id ? [t, t.sides[0], t.sides[1]] : [t, t.sides[1], t.sides[0]]);
  };
  /** From his own bag or belt, each slot once, and no more than it holds. */
  function laid(p: Player, items: ClientMessages['trade.offer']['items']): Item[] | undefined {
    const out = items.map(({ container, slot, qty }) => {
      const box = hands(p).find((c) => c.id === container);
      const stack = box?.slots[slot];
      return box && stack && qty > 0 && qty <= stack.qty ? { box, slot, qty, stack } : undefined;
    });
    const places = new Set(items.map((i) => `${i.container}:${i.slot}`));
    return places.size === items.length && out.every((i) => i !== undefined) ? out : undefined;
  }
  ctx.intent('trade.offer', (p, { items }) => {
    const [t, me] = mine(p) ?? [];
    if (!t || !me) return;
    const laidOut = laid(p, items);
    if (!laidOut) return warn(p.id, 'error.cannotMove');
    me.items = laidOut;
    changed(t);
  });
  ctx.intent('trade.cancel', (p) => {
    const t = open.get(p.id);
    if (t) end(t, false, 'trade.cancelled');
  });
  ctx.intent('trade.lock', (p, { revision }) => {
    const [t, me, other] = mine(p) ?? [];
    if (!t || !me || !other) return;
    if (revision !== t.revision || stale(t)) return warn(p.id, 'trade.changed');
    const [gives, gets] = [worth(shown(me)), worth(shown(other))];
    if (!gives && !gets && !me.items.length && !other.items.length) return;
    if (!fresh.mayLose(p, gives - gets)) return warn(p.id, 'trade.giftLimit');
    if (fresh.warns(p, `trade:${other.player}:${revision}`, gives, gets, false)) return void (me.held = now());
    delete me.held;
    me.lock = true;
    if (!other.lock) return tell(t);
    conclude(t);
  });
  function conclude(t: Trade): void {
    const [a, b] = t.sides.map((s) => ctx.players.get(s.player)) as [Player | undefined, Player | undefined];
    if (!a || !b || !close(a, b)) return end(t, false, 'trade.left');
    const [x, y] = t.sides;
    const given = swap(ctx, [{ picks: x.items, to: hands(b) }, { picks: y.items, to: hands(a) }]);
    if (!given) {
      for (const s of t.sides) warn(s.player, 'trade.noRoom');
      return changed(t);
    }
    const ref = ctx.newId();
    for (const [i, [from, to]] of ([[a, b], [b, a]] as const).entries()) {
      const stacks = given[i]!;
      fresh.lost(from, worth(stacks) - worth(given[1 - i]!));
      if (stacks.length) ctx.events.emit('goods.moved', { how: 'trade', from: { player: from.id }, to: { player: to.id }, stacks, ref });
      for (const s of stacks) ctx.events.emit('item.gained', { player: to.id, item: keyOf(s.item), qty: s.qty, how: 'trade' });
    }
    ctx.events.emit('trade.done', { a: a.id, b: b.id });
    end(t, true);
  }
  /** What was shown has moved in a bag since: it leaves the table, or shows what it has become. */
  function stale(t: Trade): boolean {
    let moved = false;
    for (const s of t.sides) {
      const items = s.items.flatMap((i) => {
        const stack = i.box.slots[i.slot];
        if (stack === i.stack) return [i];
        moved = true;
        return stack && stack.item === i.stack.item ? [{ ...i, stack, qty: Math.min(i.qty, stack.qty) }] : [];
      });
      s.items = items;
    }
    if (moved) changed(t);
    return moved;
  }
  ctx.system(900, () => {
    for (const t of new Set(open.values())) {
      const [a, b] = t.sides.map((s) => ctx.players.get(s.player));
      if (!a || !b || !close(a, b)) end(t, false, 'trade.left');
      else if (!stale(t)) for (const s of t.sides) if (s.held !== undefined && now() - s.held > INSIST_MS) {
        delete s.held;
        warn(s.player, 'trade.lopsided');
      }
    }
    for (const [key, until] of asked) if (until <= now()) asked.delete(key);
  });
}
