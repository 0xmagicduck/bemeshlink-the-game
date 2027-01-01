import type { PoolClient } from 'pg';
import type { Persist } from '../../core/api.ts';

/** Primary key of each table of the service, parents first. */
const KEYS = {
  clans: ['id'],
  clan_roles: ['id'],
  clan_members: ['player_id'],
  clan_invites: ['clan_id', 'player_id'],
  clan_territories: ['zone_id'],
  clan_relations: ['a', 'b'],
  clan_proposals: ['id'],
  wars: ['id'],
  war_participants: ['war_id', 'player_id'],
  clan_log: ['id'],
  diplomatic_log: ['id'],
} as const;
type Table = keyof typeof KEYS;
type Row = Record<string, unknown>;
type Copy = { table: Table; rows: Row[]; gone: Row[] }[];

/** What changed since the last save. The row is made when the copy is taken; without one, it is erased. */
export class Rows implements Persist<Copy> {
  #dirty = new Map<Table, Map<string, { key: Row; make: () => Row | undefined }>>();

  mark(table: Table, key: Row, make: () => Row | undefined = () => undefined): void {
    if (!this.#dirty.has(table)) this.#dirty.set(table, new Map());
    this.#dirty.get(table)!.set(JSON.stringify(key), { key, make });
  }
  clear(): void {
    this.#dirty.clear();
  }
  copy(): Copy | undefined {
    if (!this.#dirty.size) return undefined;
    const out: Copy = (Object.keys(KEYS) as Table[]).flatMap((table) => {
      const all = [...(this.#dirty.get(table)?.values() ?? [])].map(({ key, make }) => ({ key, row: make() }));
      return all.length ? [{ table, rows: all.flatMap(({ key, row }) => (row ? [{ ...key, ...row }] : [])), gone: all.flatMap(({ key, row }) => (row ? [] : [key])) }] : [];
    });
    this.#dirty.clear();
    return structuredClone(out);
  }
  /** Writes before it erases: a member changes role in the same save that deletes the old one. Names come from this code, values are parameters. */
  async write(tx: PoolClient, copy: Copy): Promise<void> {
    for (const { table, rows } of copy) {
      if (!rows.length) continue;
      const columns = Object.keys(rows[0]!);
      const others = columns.filter((c) => !(KEYS[table] as readonly string[]).includes(c));
      const conflict = others.length ? `DO UPDATE SET ${others.map((c) => `${c} = excluded.${c}`).join(', ')}` : 'DO NOTHING';
      await tx.query(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.join(', ')} FROM jsonb_populate_recordset(null::${table}, $1) ON CONFLICT (${KEYS[table].join(', ')}) ${conflict}`, [JSON.stringify(rows)]);
    }
    for (const { table, gone } of copy.toReversed()) {
      if (gone.length) await tx.query(`DELETE FROM ${table} t USING jsonb_populate_recordset(null::${table}, $1) d WHERE ${KEYS[table].map((k) => `t.${k} = d.${k}`).join(' AND ')}`, [JSON.stringify(gone)]);
    }
  }
}
