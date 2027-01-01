import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

// Every bigint of the schema is an id or a date below 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export function openDb(url: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // The pool listens to idle connections only: one cut during a transaction would end the process. Its query fails anyway.
  pool.on('connect', (client) => void client.on('error', () => undefined));
  return pool;
}

export async function transaction<T>(pool: pg.Pool, run: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  let broken: Error | undefined;
  try {
    await tx.query('BEGIN');
    const out = await run(tx);
    await tx.query('COMMIT');
    return out;
  } catch (e) {
    await tx.query('ROLLBACK').catch((failure: Error) => (broken = failure));
    throw e;
  } finally {
    tx.release(broken);
  }
}

const here = import.meta.dirname;

/** Core migrations and those of every module, ordered by the timestamp in their name. */
async function findMigrations(): Promise<{ name: string; path: string }[]> {
  const modules = join(here, '../modules');
  const folders = [join(here, 'migrations'), ...(await readdir(modules)).map((m) => join(modules, m, 'migrations'))];
  const found: { name: string; path: string }[] = [];
  for (const folder of folders) {
    const files = await readdir(folder).catch((e: NodeJS.ErrnoException) => (e.code === 'ENOENT' || e.code === 'ENOTDIR' ? [] : Promise.reject(e)));
    for (const name of files.filter((f) => f.endsWith('.sql'))) {
      if (!/^\d{14}_[a-z0-9_-]+\.sql$/.test(name)) throw new Error(`bad migration name: ${name}`);
      found.push({ name, path: join(folder, name) });
    }
  }
  return found.toSorted((a, b) => (a.name < b.name ? -1 : 1));
}

/** One transaction per migration; the advisory lock makes the processes that start together wait for each other. */
export async function migrate(pool: pg.Pool): Promise<string[]> {
  const files = await findMigrations();
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock(7_266_536)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await client.query<{ name: string }>('SELECT name FROM migrations')).rows.map((r) => r.name));
    for (const { name, path } of files) {
      if (done.has(name)) continue;
      const sql = await readFile(path, 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`migration ${name} failed`, { cause: e });
      }
      applied.push(name);
    }
  } finally {
    // Closing the connection releases the lock even if the unlock query cannot run.
    client.release(true);
  }
  return applied;
}

/** Synchronous ids, taken in blocks from one sequence. */
export class Ids {
  static readonly BLOCK = 1_048_576;
  #pool: pg.Pool;
  #next = 0;
  #end = 0;
  #reserve: number | undefined;
  #loading = false;
  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }
  async #block(): Promise<number> {
    const { rows } = await this.#pool.query<{ v: number }>("SELECT nextval('global_id') AS v");
    return rows[0]!.v;
  }
  async start(): Promise<void> {
    this.#next = await this.#block();
    this.#end = this.#next + Ids.BLOCK;
  }
  next(): number {
    if (this.#reserve === undefined && !this.#loading && this.#end - this.#next < Ids.BLOCK / 2) {
      this.#loading = true;
      this.#block().then((v) => (this.#reserve = v)).catch(() => undefined).finally(() => (this.#loading = false));
    }
    if (this.#next === this.#end) {
      if (this.#reserve === undefined) throw new Error('out of ids: PostgreSQL has been unreachable for too long');
      this.#next = this.#reserve;
      this.#end = this.#next + Ids.BLOCK;
      this.#reserve = undefined;
    }
    return this.#next++;
  }
}
