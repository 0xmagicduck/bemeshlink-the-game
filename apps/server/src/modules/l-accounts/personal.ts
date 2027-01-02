import type { ServiceName } from '@bml/shared';
import type { Pool, PoolClient } from 'pg';
import type { ServerContext } from '../../core/api.ts';
import { transaction } from '../../core/db.ts';

/**
 * Every column that names a player or an account: what he is given when he asks for his data, and what becomes of it when he leaves.
 * A table of another lot with a `player_id` or an `account_id` is found by itself, exported and erased. Any other column that may
 * name somebody has to be written here, or in `NOBODY`: a test reads the schema and refuses what it does not know.
 */
type Personal = {
  table: string;
  column: string;
  of?: 'account';
  /** The column is a text. */
  text?: true;
  and?: string;
  /** Columns given back. Without it, they are not: they would tell about somebody else. */
  take?: string;
  /** Rows given back, when he has not learned of all of them in the game. The erasure takes them all. */
  known?: string;
  /** `delete` the row, run `set`, or keep it: an id that leads to nobody any more is no personal data. */
  gone: 'delete' | { set: string } | 'keep';
};
export const PERSONAL: readonly Personal[] = [
  { table: 'sessions', column: 'account_id', of: 'account', take: 'created_at, expires_at', gone: 'delete' },
  { table: 'blocks', column: 'player_id', take: 'name, callsign, created_at', gone: 'delete' },
  { table: 'blocks', column: 'blocked_id', gone: 'delete' },
  { table: 'reports', column: 'reporter_id', take: 'reason, body, created_at, outcome', gone: { set: 'reporter_id = NULL' } },
  { table: 'reports', column: 'target_id', gone: 'delete' },
  { table: 'audit_log', column: 'target_id', of: 'account', take: 'at, action, detail', gone: { set: "detail = '{}'" } },
  { table: 'audit_log', column: 'actor_id', of: 'account', gone: 'keep' },
  { table: 'containers', column: 'owner_id', text: true, and: "owner_kind = 'player'", take: 'kind, slots', gone: 'delete' },
  // The ground and what stands on it belong to lot G, which hears `player.deleted`.
  { table: 'claims', column: 'owner_id', take: 'label, x, y, radius, upkeep_until', gone: 'keep' },
  { table: 'claims', column: 'shared_with', gone: { set: 'shared_with = array_remove(shared_with, $1)' } },
  { table: 'clan_territories', column: 'owner_id', gone: 'keep' },
  { table: 'radio_nodes', column: 'owner_id', take: 'callsign, spec', gone: 'keep' },
  { table: 'radio_callsigns', column: 'player_id', take: 'callsign', gone: 'delete' },
  { table: 'radio_channel_members', column: 'player_id', take: '(SELECT name FROM radio_channels c WHERE c.id = channel_id) AS channel', gone: 'delete' },
  { table: 'radio_messages', column: 'from_player', take: 'sent_at, from_callsign, body', gone: 'delete' },
  { table: 'radio_contacts', column: 'player_id', take: 'callsign, role, band, last_heard_at', gone: 'delete' },
  { table: 'radio_contacts', column: 'who', gone: 'delete' },
  { table: 'contact_cards', column: 'player_id', take: 'callsign, at, distance, band', gone: 'delete' },
  { table: 'contact_cards', column: 'other_id', gone: 'delete' },
  { table: 'clans', column: 'leader_id', take: 'name, tag', gone: 'keep' },
  { table: 'clan_members', column: 'player_id', take: 'joined_at, share, (SELECT name FROM clans c WHERE c.id = clan_id) AS clan', gone: 'delete' },
  { table: 'clan_invites', column: 'player_id', take: 'expires_at, (SELECT name FROM clans c WHERE c.id = clan_id) AS clan', gone: 'delete' },
  { table: 'clan_invites', column: 'invited_by', gone: 'delete' },
  { table: 'war_participants', column: 'player_id', take: 'war_id', gone: 'delete' },
  { table: 'stall_sales', column: 'owner_id', take: 'at, give, price', gone: { set: 'owner_id = 0' } },
  { table: 'stall_sales', column: 'buyer_id', take: 'at, give, price', gone: { set: "buyer = ''" } },
  { table: 'notices', column: 'author_id', take: 'kind, goods, price, place, published_at, expires_at', gone: 'delete' },
  { table: 'notice_receptions', column: 'player_id', take: 'heard_at', gone: 'delete' },
  { table: 'contracts', column: 'author_id', take: 'terms, pay, deposit, state, created_at, expires_at', gone: 'keep' },
  { table: 'contracts', column: 'signer_id', take: 'terms, pay, deposit, state, created_at, expires_at', gone: 'keep' },
  { table: 'contracts', column: 'offered_to', gone: { set: 'offered_to = NULL' } },
  // The journal of goods holds ids only, and has to add up.
  { table: 'transfers', column: 'from_id', and: "from_kind = 'player'", take: 'at, how, stacks', gone: 'keep' },
  { table: 'transfers', column: 'to_id', and: "to_kind = 'player'", take: 'at, how, stacks', gone: 'keep' },
  { table: 'home_rights', column: 'who_id', and: "who_kind = 'player'", take: 'rights', gone: 'delete' },
  { table: 'home_plans', column: 'player_id', take: 'name, plan', gone: 'delete' },
  { table: 'home_notes', column: 'author_id', take: 'at, text', gone: 'delete' },
  { table: 'story_notes', column: 'player_id', take: 'at, story, text', gone: 'delete' },
  { table: 'story_fragments', column: 'player_id', take: 'fragment, readable, found_at', gone: 'delete' },
  // A voice belongs to its station: what was decided together stays decided.
  { table: 'story_votes', column: 'player_id', take: 'chapter, option, at', gone: 'keep' },
  { table: 'animals', column: 'keeper_id', take: 'name, born_at, traits', gone: 'keep' },
  { table: 'loft_visits', column: 'player_id', take: 'visited_at', gone: 'delete' },
  // A pigeon takes its time, and may be lost: nobody reads here what has not come, nor learns what became of his own.
  { table: 'letters', column: 'from_player', take: 'loft_name, body, sent_at', gone: 'delete' },
  { table: 'letters', column: 'to_player', known: "outcome = 'arrived'", take: 'from_name, loft_name, body, sent_at', gone: 'delete' },
  // Last: everything above is found by its id.
  { table: 'players', column: 'account_id', of: 'account', take: 'name, x, y, level, comps, data, updated_at', gone: 'delete' },
  { table: 'accounts', column: 'id', of: 'account', take: 'name, role, created_at, last_seen_at, banned_until, muted_until', gone: 'delete' },
];
/** Columns of ids that are never somebody. */
export const NOBODY = new Set([
  'zone_id', 'entity_id', 'container_id', 'channel_id', 'clan_id', 'role_id', 'war_id', 'claim_id', 'notice_id', 'stall_id', 'ref_id', 'node_id', 'loft_id', 'mother_id', 'father_id',
  'radio_messages.target_id', 'notices.target_id', 'radio_messages.from_node', 'radio_messages.seq', 'radio_contacts.cell', 'radio_contacts.route', 'radio_cables.a', 'radio_cables.b', 'radio_state.salt',
  'clan_relations.a', 'clan_relations.b', 'clan_relations.since', 'clan_relations.until', 'clan_proposals.from_clan', 'clan_proposals.to_clan', 'clan_roles.permissions', 'clans.color', 'wars.attacker', 'wars.defender',
  'diplomatic_log.a', 'diplomatic_log.b', 'tile_changes.tile', 'mine_tiles.tile', 'mine_tiles.at', 'handled_by', 'cities.voice_id', 'story_chapters.held_since', 'story_relays.vhf_node', 'story_relays.crystal_node', 'story_relays.lora_node',
]);

/** Those written above, and the tables that came since with the two usual names. */
async function everything(db: Pool | PoolClient): Promise<readonly Personal[]> {
  const { rows } = await db.query<{ table: string; column: string; take: string | null }>(
    `SELECT c.table_name AS table, c.column_name AS column,
       (SELECT string_agg(quote_ident(o.column_name), ', ') FROM information_schema.columns o WHERE o.table_schema = 'public' AND o.table_name = c.table_name AND (o.data_type <> 'bigint' OR o.column_name ~ '(^|_)at$')) AS take
     FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
     WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.column_name IN ('player_id', 'account_id')`,
  );
  const fresh = rows.filter((r) => !PERSONAL.some((p) => p.table === r.table && p.column === r.column));
  return [...fresh.map((r): Personal => ({ table: r.table, column: r.column, ...(r.column === 'account_id' && { of: 'account' }), ...(r.take && { take: r.take }), gone: 'delete' })), ...PERSONAL];
}
const where = (p: Personal): string => `${p.column === 'shared_with' ? '$1 = ANY(shared_with)' : `"${p.column}" = $1${p.text ? '::text' : '::bigint'}`}${p.and ? ` AND ${p.and}` : ''}`;
const idOf = (p: Personal, account: number, player: number | undefined): number | string | undefined => (p.of ? account : p.text && player ? String(player) : player);

/** All that is kept about somebody, for himself. The names and the ids of the others stay out. */
export async function exportOf(db: Pool, account: number): Promise<Record<string, unknown>> {
  const { rows } = await db.query<{ id: number }>('SELECT id FROM players WHERE account_id = $1', [account]);
  const out: Record<string, unknown> = {};
  for (const p of await everything(db)) {
    const id = idOf(p, account, rows[0]?.id);
    if (!p.take || id === undefined) continue;
    const found = await db.query(`SELECT ${p.take} FROM "${p.table}" WHERE ${where(p)}${p.known ? ` AND ${p.known}` : ''}`, [id]);
    if (found.rows.length) out[p.table in out ? `${p.table}.${p.column}` : p.table] = found.rows;
  }
  return out;
}

const SERVICES: readonly ServiceName[] = ['radio', 'clans', 'director', 'economy', 'story'];
/** The avatar leaves in less than a second. Longer, the process that had it is dead, and its name stays in the row. */
const LEAVING = { tries: 20, ms: 500 };
const wait = (ms: number): Promise<void> => new Promise((r) => void setTimeout(r, ms).unref());

type Left = { id: number; epoch: number; owner: string | null };
/** `deleted_at` is written: nobody enters with this account any more. May run twice, and in two processes. */
export async function erase(ctx: ServerContext, account: number): Promise<void> {
  const putOut = async (): Promise<Left | undefined> => {
    for (let i = 0; ; i++) {
      ctx.players.kick(account, 'deleted');
      const { rows } = await ctx.db.query<Left>('SELECT id, epoch, owner FROM players WHERE account_id = $1', [account]);
      if (!rows[0]?.owner || i === LEAVING.tries) return rows[0];
      await ctx.players.evict(rows[0].id).catch(() => undefined);
      await wait(i ? LEAVING.ms : 0);
    }
  };
  let left = await putOut();
  const player = left?.id;
  if (player !== undefined) {
    ctx.bus.send('all', 'accounts.deleted', { player });
    // One whose lot is absent does not answer; one that starts later reads tables where he is no more.
    await Promise.allSettled(SERVICES.map((name) => ctx.service(name).call('forget', { player })));
  }
  // A socket that was on its way in when he was put out may have got there since. A row erased under an avatar would make its process
  // drop everything it holds, so the row is held, and it is written in it whether somebody has entered: his epoch grows each time.
  const gone = (): Promise<boolean> => transaction(ctx.db, async (tx) => {
    const { rows } = await tx.query<Left>('SELECT id, epoch, owner FROM players WHERE account_id = $1 FOR UPDATE', [account]);
    if (rows[0]?.epoch !== left?.epoch) return false;
    if (player !== undefined) await tx.query('DELETE FROM mail WHERE target = $1', [`player:${player}`]);
    for (const p of await everything(tx)) {
      const id = idOf(p, account, player);
      if (id === undefined || p.gone === 'keep') continue;
      await tx.query(p.gone === 'delete' ? `DELETE FROM "${p.table}" WHERE ${where(p)}` : `UPDATE "${p.table}" SET ${p.gone.set} WHERE ${where(p)}`, [id]);
    }
    return true;
  });
  while (!(await gone())) left = await putOut();
}
