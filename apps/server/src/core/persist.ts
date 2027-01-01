import type { Mail, MailTarget, TileChange } from '@bml/shared';
import { tileKey, zoneIdAt } from '@bml/shared';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { Persist } from './api.ts';
import { transaction } from './db.ts';
import type { Log } from './log.ts';
import { type Box, type Ent, PlayerEnt, type World } from './world.ts';

/** The database says that another process has taken over something we are writing. */
export class Fenced extends Error {
  override name = 'Fenced';
}
/** PostgreSQL may accept the same transaction later: conflicts, resources, shutdown, a replica taking over, internal errors. */
const PASSING = /^(25|40|53|55|57|58|XX)/;

type MailRow = { id: number; target: string; type: string; payload: unknown };
type PlayerRow = { id: number; x: number; y: number; level: number; epoch: number; next: number; owner: string | null; comps: object; data: object };
type Copy = {
  /** Row of `flushes` that tells whether it was written. */
  token: string;
  state: 'pending' | 'written' | 'dropped';
  /** Transaction that wrote it: see `inSnapshot`. */
  tx: number;
  now: number;
  zones: { id: number; epoch: number; data: object | null }[];
  services: { name: string; epoch: number }[];
  players: PlayerRow[];
  entities: { id: number; zone_id: number; kind: string; def: number; x: number; y: number; level: number; comps: object; data: object }[];
  removedEntities: number[];
  containers: { id: number; owner_kind: string; owner_id: string; kind: string; slots: unknown }[];
  removedContainers: number[];
  tiles: { tile: number; zone_id: number; ground: number | null; object: number | null }[];
  mailOut: MailRow[];
  mailDone: number[];
  // oxlint-disable-next-line typescript/no-explicit-any
  modules: { hook: Persist<any>; copy: unknown }[];
};
/** What must leave memory in the same instant as the copy is taken. */
export type Departure = { entity: Ent; owner: string | null };

export const targetKey = (to: MailTarget): string => ('player' in to ? `player:${to.player}` : 'zone' in to ? `zone:${to.zone}` : `service:${to.service}`);
/** `act` is an animation: replaying it after a restart would be wrong. */
const saved = ({ pos: _pos, act: _act, ...rest }: object & { pos?: unknown; act?: unknown }): object => rest;

/**
 * The only writer of the world. Everything dirty is copied in one go, without awaiting, then written in one
 * transaction: a transfer between two containers is always whole. After a failure the copy is kept and written again,
 * in order, before the next one.
 */
export class Persistence {
  #pool: Pool;
  #world: World;
  #log: Log;
  #now: () => number;
  #backlog: Copy[] = [];
  /** Written for sure: PostgreSQL may forget them. */
  #settled: string[] = [];
  #running: Promise<void> = Promise.resolve();
  // oxlint-disable-next-line typescript/no-explicit-any
  hooks: { hook: Persist<any>; active: () => boolean }[] = [];
  /** Name and epoch of the global services this process runs. */
  services: () => { name: string; epoch: number }[] = () => [];
  mailOut: MailRow[] = [];
  mailDone: number[] = [];
  /** Called when a copy can never be written: the whole process must forget its state. */
  onFenced: (why: Fenced) => void = () => undefined;
  lastMs = 0;
  /** Copies waiting for PostgreSQL. */
  get pending(): number {
    return this.#backlog.length;
  }

  constructor(pool: Pool, world: World, log: Log, now: () => number) {
    this.#pool = pool;
    this.#world = world;
    this.#log = log;
    this.#now = now;
  }

  queueMail<K extends keyof Mail>(id: number, to: MailTarget, type: K, payload: Mail[K]): void {
    this.mailOut.push({ id, target: targetKey(to), type, payload });
  }

  #copy(leaving: Departure[]): Copy {
    const w = this.#world;
    const owners = new Map(leaving.map((l) => [l.entity, l.owner]));
    for (const { entity } of leaving) w.dirtyEntities.add(entity);
    const copy: Copy = {
      token: randomUUID(),
      state: 'pending',
      tx: 0,
      now: this.#now(),
      zones: [...w.zones.values()].map((z) => {
        const data = z.dataDirty ? structuredClone(z.data) : null;
        z.dataDirty = false;
        return { id: z.id, epoch: z.epoch, data };
      }),
      services: this.services(),
      players: [],
      entities: [],
      removedEntities: [...w.removedEntities],
      containers: [...w.dirtyContainers].map((c) => containerRow(w, c)),
      removedContainers: [...w.removedContainers],
      tiles: [...w.dirtyTiles.values()].map((t: TileChange) => ({ tile: tileKey(t.x, t.y, t.level), zone_id: zoneIdAt(t.x, t.y), ground: t.ground ?? null, object: t.object ?? null })),
      mailOut: this.mailOut,
      mailDone: this.mailDone,
      modules: [],
    };
    for (const e of w.dirtyEntities) {
      // Already saved with its departure: this state belongs to the next owner.
      if (e.frozen && !owners.has(e)) continue;
      const state = { id: e.id, x: e.pos.x, y: e.pos.y, level: e.pos.level, comps: structuredClone(saved(e.comps)), data: structuredClone(e.data) };
      if (e instanceof PlayerEnt) {
        const gone = owners.has(e);
        copy.players.push({ ...state, epoch: e.epoch, next: gone ? e.epoch + 1 : e.epoch, owner: gone ? owners.get(e)! : 'same' });
      } else copy.entities.push({ ...state, zone_id: e.zone, kind: e.kind, def: e.def });
    }
    for (const { hook, active } of this.hooks) {
      const own: unknown = active() ? hook.copy() : undefined;
      if (own !== undefined) copy.modules.push({ hook, copy: own });
    }
    w.dirtyEntities.clear();
    w.dirtyContainers.clear();
    w.removedEntities.clear();
    w.removedContainers.clear();
    w.dirtyTiles.clear();
    this.mailOut = [];
    this.mailDone = [];
    return copy;
  }

  #push(leaving: Departure[], after?: () => void): Copy {
    let copy: Copy;
    try {
      copy = this.#copy(leaving);
    } catch (e) {
      // Half of the dirty marks are gone: nothing can be saved from this memory any more.
      throw this.#drop(`cannot be copied: ${(e as Error).message}`);
    }
    this.#backlog.push(copy);
    after?.();
    return copy;
  }
  /** Writes the backlog once. Rejects if `copy` is not part of what was written. */
  #run(copy: Copy): Promise<void> {
    const run = this.#running.then(async () => {
      if (copy.state === 'pending') await this.#drain();
      if (copy.state === 'dropped') throw new Fenced('the state was dropped');
    });
    this.#running = run.catch(() => undefined);
    return run;
  }
  /**
   * Saves everything dirty now. `leaving` entities go together, and players change epoch in the same transaction. `after` runs synchronously
   * right after the copy, before anything else can change the state: this is where departures leave memory.
   */
  async flush(leaving: Departure[] = [], after?: () => void): Promise<void> {
    return this.#run(this.#push(leaving, after));
  }
  /** Tries the copies that wait for PostgreSQL once more. Without a new one: an outage would pile them up. */
  async retry(): Promise<void> {
    const last = this.#backlog.at(-1);
    if (last) await this.#run(last);
  }
  /** Like `flush`, but insists until it is written, and returns the transaction. Rejects only when another process has taken over. */
  async commit(leaving: Departure[] = [], after?: () => void): Promise<number> {
    const copy = this.#push(leaving, after);
    for (;;) {
      try {
        await this.#run(copy);
        return copy.tx;
      } catch (e) {
        if (e instanceof Fenced) throw e;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }
  #drop(why: string): Fenced {
    const fenced = new Fenced(why);
    this.forget();
    this.onFenced(fenced);
    return fenced;
  }
  forget(): void {
    for (const copy of this.#backlog) copy.state = 'dropped';
    this.#backlog = [];
    this.mailOut = [];
    this.mailDone = [];
  }

  async #drain(): Promise<void> {
    // Several flushes may have been asked while one was running: one transaction takes them all.
    const copies = [...this.#backlog];
    if (!copies.length) return;
    const started = performance.now();
    let refused = false;
    try {
      await transaction(this.#pool, async (tx) => {
        try {
          const written = await sign(tx, copies.map((c) => c.token));
          for (const copy of copies) {
            const { id, fresh } = written.get(copy.token)!;
            copy.tx = id;
            if (fresh) await write(tx, copy);
          }
          if (this.#settled.length) await tx.query('DELETE FROM flushes WHERE id = ANY($1)', [this.#settled]);
        } catch (e) {
          // The connection still answers: the failure comes from what we write, not from the network.
          refused = await tx.query('ROLLBACK').then(() => true, () => false);
          throw e;
        }
      });
    } catch (e) {
      // Forgotten while it was being written: what has been loaded since is good.
      if (copies.every((c) => c.state === 'dropped')) throw new Fenced('the state was dropped');
      if (e instanceof Fenced) throw this.#drop(e.message);
      // One value that PostgreSQL or a module refuses would come back for ever, and nobody would be saved any more.
      if (refused && !PASSING.test((e as { code?: string }).code ?? '')) throw this.#drop(`cannot be written: ${(e as Error).message}`);
      this.#log('error', 'flush failed, will retry', { error: (e as Error).message, pending: copies.length });
      throw e;
    }
    // Not the first ones: the backlog may have been dropped, and filled again, while this was running.
    this.#backlog = this.#backlog.filter((c) => !copies.includes(c));
    for (const copy of copies) copy.state = 'written';
    this.#settled = copies.map((c) => c.token);
    this.lastMs = performance.now() - started;
  }
}

/** Whether what a transaction wrote was visible to a query that also returned `pg_current_snapshot()`, `xmin:xmax:running`. */
export function inSnapshot(tx: number, snapshot: string): boolean {
  const [min, max, running] = snapshot.split(':') as [string, string, string];
  return tx < Number(min) || (tx < Number(max) && !running.split(',').includes(String(tx)));
}

function containerRow(world: World, c: Box): Copy['containers'][number] {
  const owner = world.entities.get(c.owner);
  return { id: c.id, owner_kind: owner?.kind === 'player' ? 'player' : 'entity', owner_id: String(c.owner), kind: c.kind, slots: c.slots.map((s) => (s ? { ...s } : null)) };
}

/**
 * A connection cut during a commit leaves us in doubt, and writing again what is there would send a mail a second time, after
 * the first has been delivered and erased. So each copy leaves its token in the same transaction: one that is already there was written.
 * Waits for the end of that first transaction if it still runs. Its number proves nothing: after a crash PostgreSQL gives it to another.
 */
async function sign(tx: PoolClient, tokens: string[]): Promise<Map<string, { /** Transaction that wrote the copy */ id: number; fresh: boolean }>> {
  const { rows } = await tx.query<{ token: string; id: number; fresh: boolean }>(
    `INSERT INTO flushes (id) SELECT unnest($1::uuid[]) ON CONFLICT (id) DO UPDATE SET id = excluded.id
     RETURNING id AS token, tx::text::bigint AS id, tx = pg_current_xact_id() AS fresh`,
    [tokens],
  );
  return new Map(rows.map((r) => [r.token, r]));
}

/** Each statement handles a whole table at once. The first ones check the epochs and lock the rows. */
async function write(tx: PoolClient, c: Copy): Promise<void> {
  const check = (what: string, expected: number, got: number | null): void => {
    if (got !== expected) throw new Fenced(`${what}: ${expected - (got ?? 0)} of ${expected} belong to another process`);
  };
  if (c.zones.length) {
    const r = await tx.query(
      `UPDATE zones z SET last_simulated_at = $2, data = coalesce(nullif(d.data, 'null'), z.data)
       FROM jsonb_to_recordset($1::jsonb) AS d(id bigint, epoch bigint, data jsonb) WHERE z.id = d.id AND z.epoch = d.epoch`,
      [JSON.stringify(c.zones), c.now],
    );
    check('zones', c.zones.length, r.rowCount);
  }
  if (c.services.length) {
    const r = await tx.query('SELECT s.name FROM services s JOIN jsonb_to_recordset($1::jsonb) AS d(name text, epoch bigint) ON s.name = d.name AND s.epoch = d.epoch FOR SHARE OF s', [JSON.stringify(c.services)]);
    check('services', c.services.length, r.rowCount);
  }
  if (c.players.length) {
    const r = await tx.query(
      `UPDATE players p SET x = d.x, y = d.y, level = d.level, epoch = d.next, owner = CASE WHEN d.owner = 'same' THEN p.owner ELSE d.owner END, comps = d.comps, data = d.data, updated_at = now()
       FROM jsonb_to_recordset($1::jsonb) AS d(id bigint, x float8, y float8, level int, epoch bigint, next bigint, owner text, comps jsonb, data jsonb)
       WHERE p.id = d.id AND p.epoch = d.epoch`,
      [JSON.stringify(c.players)],
    );
    check('players', c.players.length, r.rowCount);
  }
  if (c.entities.length) {
    await tx.query(
      `INSERT INTO entities (id, zone_id, kind, def, x, y, level, comps, data)
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(id bigint, zone_id bigint, kind text, def int, x float8, y float8, level int, comps jsonb, data jsonb)
       ON CONFLICT (id) DO UPDATE SET zone_id = excluded.zone_id, x = excluded.x, y = excluded.y, level = excluded.level, comps = excluded.comps, data = excluded.data`,
      [JSON.stringify(c.entities)],
    );
  }
  if (c.removedEntities.length) await tx.query('DELETE FROM entities WHERE id = ANY($1)', [c.removedEntities]);
  if (c.containers.length) {
    await tx.query(
      `INSERT INTO containers (id, owner_kind, owner_id, kind, slots)
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(id bigint, owner_kind text, owner_id text, kind text, slots jsonb)
       ON CONFLICT (id) DO UPDATE SET owner_kind = excluded.owner_kind, owner_id = excluded.owner_id, kind = excluded.kind, slots = excluded.slots`,
      [JSON.stringify(c.containers)],
    );
  }
  if (c.removedContainers.length) await tx.query('DELETE FROM containers WHERE id = ANY($1)', [c.removedContainers]);
  // Neither ground nor object: as it was generated.
  const [restored, tiles] = [c.tiles.filter((t) => t.ground === null && t.object === null), c.tiles.filter((t) => t.ground !== null || t.object !== null)];
  if (restored.length) await tx.query('DELETE FROM tile_changes WHERE tile = ANY($1)', [restored.map((t) => t.tile)]);
  if (tiles.length) {
    await tx.query(
      `INSERT INTO tile_changes (tile, zone_id, ground, object, changed_at)
       SELECT d.tile, d.zone_id, d.ground, d.object, $2 FROM jsonb_to_recordset($1::jsonb) AS d(tile bigint, zone_id bigint, ground int, object int)
       ON CONFLICT (tile) DO UPDATE SET ground = excluded.ground, object = excluded.object, changed_at = excluded.changed_at`,
      [JSON.stringify(tiles), c.now],
    );
  }
  if (c.mailOut.length) {
    await tx.query('INSERT INTO mail (id, target, type, payload) SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(id bigint, target text, type text, payload jsonb) ON CONFLICT (id) DO NOTHING', [JSON.stringify(c.mailOut)]);
  }
  if (c.mailDone.length) await tx.query('DELETE FROM mail WHERE id = ANY($1)', [c.mailDone]);
  for (const { hook, copy } of c.modules) await hook.write(tx, copy);
}
