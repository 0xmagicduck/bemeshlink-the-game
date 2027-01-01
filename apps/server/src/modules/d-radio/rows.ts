import type { PoolClient } from 'pg';
import type { Persist } from '../../core/api.ts';

/** Primary key of each table of the service, parents first. */
const KEYS = {
  radio_nodes: ['id'],
  radio_cables: ['id'],
  radio_channels: ['id'],
  radio_channel_members: ['channel_id', 'player_id'],
  radio_contacts: ['player_id', 'node_id'],
  radio_messages: ['id'],
  radio_flights: ['id'],
  radio_callsigns: ['key'],
  contact_cards: ['id'],
} as const;
export type Table = keyof typeof KEYS;
type Row = Record<string, unknown>;
type Change = { key: Row; row?: Row };

/** Rows changed since the last save, whatever their table. The caller gives the whole row, or nothing to erase it. */
export class Rows {
  #dirty = new Map<Table, Map<string, Change>>();
  /** Rows made at the last moment, for what changes all the time. */
  #late = new Map<Table, Map<number, () => Row | undefined>>();

  set(table: Table, key: Row, row?: Row): void {
    if (!this.#dirty.has(table)) this.#dirty.set(table, new Map());
    this.#dirty.get(table)!.set(JSON.stringify(key), { key, ...(row && { row: { ...key, ...row } }) });
  }
  later(table: Table, id: number, make: () => Row | undefined): void {
    if (!this.#late.has(table)) this.#late.set(table, new Map());
    this.#late.get(table)!.set(id, make);
  }
  clear(): void {
    this.#dirty.clear();
    this.#late.clear();
  }
  copy(): [Table, Change[]][] | undefined {
    for (const [table, list] of this.#late) for (const [id, make] of list) this.set(table, { id }, make());
    this.#late.clear();
    if (!this.#dirty.size) return undefined;
    const out = (Object.keys(KEYS) as Table[]).flatMap((t): [Table, Change[]][] => (this.#dirty.has(t) ? [[t, [...this.#dirty.get(t)!.values()]]] : []));
    this.#dirty.clear();
    return structuredClone(out);
  }
}

/** One statement for each table and kind of change: table and column names come from this code, values are parameters. */
async function write(tx: PoolClient, changes: [Table, Change[]][]): Promise<void> {
  for (const [table, list] of changes.toReversed()) {
    const gone = list.filter((c) => !c.row).map((c) => c.key);
    if (gone.length) await tx.query(`DELETE FROM ${table} t USING jsonb_populate_recordset(null::${table}, $1) d WHERE ${KEYS[table].map((k) => `t.${k} = d.${k}`).join(' AND ')}`, [JSON.stringify(gone)]);
  }
  for (const [table, list] of changes) {
    const rows = list.flatMap((c) => c.row ?? []);
    if (!rows.length) continue;
    const columns = Object.keys(rows[0]!);
    const others = columns.filter((c) => !(KEYS[table] as readonly string[]).includes(c));
    // A card is given once, and never rewritten.
    const conflict = table === 'contact_cards' || !others.length ? 'DO NOTHING' : `(${KEYS[table].join(', ')}) DO UPDATE SET ${others.map((c) => `${c} = excluded.${c}`).join(', ')}`;
    await tx.query(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.join(', ')} FROM jsonb_populate_recordset(null::${table}, $1) ON CONFLICT ${conflict}`, [JSON.stringify(rows)]);
  }
}
export const persistRows = (rows: Rows): Persist<[Table, Change[]][]> => ({ copy: () => rows.copy(), write });
