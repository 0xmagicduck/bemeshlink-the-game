import type { Goods, ItemStack, Party } from '@bml/shared';
import { lopsided } from '@bml/shared/rules/n-economy/index';
import type { ServerContext } from '../../core/api.ts';
import { keyOf, worth } from './goods.ts';

type Transfer = { id: number; at: number; how: string; from_kind: string; from_id: number; to_kind: string; to_id: number; stacks: ItemStack[]; ref_id: number | null };
export type Sale = { id: number; stall_id: number; at: number; buyer_id: number; buyer: string; give: Goods; price: Goods[]; tax: Goods[] };
const WEEK = 7 * 24 * 3_600_000;
const party = (p: Party): [string, number] => Object.entries(p)[0] as [string, number];

/** Everything that changes hands, written in the transaction that moves it. The moderators read it, the players do not. */
export function journal(ctx: ServerContext): { sale(row: Sale): void } {
  let [transfers, sales]: [Transfer[], Sale[]] = [[], []];
  ctx.events.on('goods.moved', ({ how, from, to, stacks, ref }) => {
    const [[from_kind, from_id], [to_kind, to_id]] = [party(from), party(to)];
    if (stacks.length) transfers.push({ id: ctx.newId(), at: ctx.clock.now(), how, from_kind, from_id, to_kind, to_id, stacks: structuredClone(stacks), ref_id: ref ?? null });
  });
  ctx.persist<[Transfer[], Sale[]]>({
    copy() {
      const copy: [Transfer[], Sale[]] = [transfers, sales];
      if (!transfers.length && !sales.length) return undefined;
      [transfers, sales] = [[], []];
      return copy;
    },
    async write(tx, [moved, sold]) {
      if (moved.length) await tx.query('INSERT INTO transfers SELECT * FROM jsonb_populate_recordset(null::transfers, $1) ON CONFLICT DO NOTHING', [JSON.stringify(moved)]);
      if (sold.length) await tx.query('INSERT INTO stall_sales SELECT * FROM jsonb_populate_recordset(null::stall_sales, $1) ON CONFLICT DO NOTHING', [JSON.stringify(sold)]);
    },
  });
  ctx.onReset(() => void ([transfers, sales] = [[], []]));

  const list = (stacks: ItemStack[]): string => stacks.map((s) => `${s.qty} ${keyOf(s.item)}`).join(', ');
  ctx.command('transfers', { test: false, role: 'moderator' }, async (_session, [player = '', most = '30']) => {
    const { rows } = await ctx.db.query<Transfer>("SELECT * FROM transfers WHERE (from_kind = 'player' AND from_id = $1) OR (to_kind = 'player' AND to_id = $1) ORDER BY id DESC LIMIT $2", [Number(player) || 0, Math.min(Number(most) || 30, 200)]);
    return rows.map((t) => `${new Date(t.at).toISOString()} ${t.how}: ${t.from_kind} ${t.from_id} > ${t.to_kind} ${t.to_id}: ${list(t.stacks)}`);
  });
  /** Accounts that feed another one: what went one way between two people in a week, and what came back. */
  ctx.command('transfers.odd', { test: false, role: 'moderator' }, async () => {
    // shortcut: reads a week of trades; a table of pairs kept up to date beyond a hundred thousand of them.
    const { rows } = await ctx.db.query<Transfer>("SELECT * FROM transfers WHERE how = 'trade' AND at > $1 ORDER BY id DESC LIMIT 100000", [ctx.clock.now() - WEEK]);
    const pairs = new Map<string, number>();
    for (const t of rows) pairs.set(`${t.from_id} > ${t.to_id}`, (pairs.get(`${t.from_id} > ${t.to_id}`) ?? 0) + worth(t.stacks));
    return [...pairs].map(([pair, gave]) => ({ pair, gave, back: pairs.get(pair.split(' > ').toReversed().join(' > ')) ?? 0 })).filter((p) => lopsided(p.gave, p.back)).toSorted((a, b) => b.gave - b.back - (a.gave - a.back)).slice(0, 30).map((p) => `${p.pair}: ${Math.round(p.gave)} cells of goods, ${Math.round(p.back)} back`);
  });
  return { sale: (row) => void sales.push(row) };
}
