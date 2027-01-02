import { type BusMessages, type Role, ZONE_TILES, zoneIdAt, zoneOrigin } from '@bml/shared';
import { nameKey, nameProblem, passwordProblem, readCode, recoveryCode } from '@bml/shared/rules/l-accounts/index';
import { randomBytes, randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { ServerModule, Session } from '../../core/api.ts';
import { transaction } from '../../core/db.ts';
import { Limit, lineOf } from './limits.ts';
import { moderation } from './moderation.ts';
import { people } from './people.ts';
import { erase, exportOf } from './personal.ts';
import { checkPassword, digest, hashPassword, newToken } from './secrets.ts';

/** From the last time one played, not from the first. */
const SESSION_DAYS = 90;
/** Devices that stay connected to one account; the oldest gives its place. */
const DEVICES = 10;
const PART_BYTES = 32_768;
const YEAR = '1 year';
type Account = { id: number; name: string; guest: boolean; role: Role };
type Row = Account & { hash: string | null; recovery: string | null; /** End of the suspension that runs */ banned: Date | null };
const ACCOUNT = 'a.id, a.name, a.password_hash IS NULL AS guest, a.role, a.password_hash AS hash, a.recovery_hash AS recovery, CASE WHEN a.banned_until > now() THEN a.banned_until END AS banned';

export const module: ServerModule = {
  async setup(ctx) {
    const { db } = ctx;
    /** Token each socket came in with, revoked when it logs out. */
    const tokens = new WeakMap<Session, Buffer>();
    /** Refused as suspended, and his account. Playing on as a new guest would be one click away; his data stay his. */
    const suspended = new WeakMap<Session, number>();
    /** By address. A school or a mobile operator shares one between many people: these stop a machine, not a classroom. */
    const limits = { connect: new Limit(60, 1000), guest: new Limit(40, 60_000), spawn: new Limit(40, 60_000), password: new Limit(20, 10_000) };
    /** By account: whoever tries from a thousand addresses. Its owner, who keeps his token, is not shut out. */
    const tries = new Limit(15, 60_000);
    const exports = new Limit(2, 30 * 60_000);
    const within = (limit: Limit, key: string | number): boolean => ctx.config.testMode || limit.take(key);
    ctx.guard('connect', (ip) => (within(limits.connect, lineOf(ip)) ? undefined : 'error.slowDown'));

    const { refresh } = await people(ctx);
    moderation(ctx, refresh);

    async function open(session: Session, account: Account & { hash: string | null }, token?: string): Promise<void> {
      session.login({ account: account.id, role: account.role });
      // Read again now that a kick would find this socket: what was decided while his password was checked counts.
      const now = await current(session);
      if (!now) return session.end('deleted');
      if (now.banned) return session.end('banned');
      if (now.role !== account.role || now.hash !== account.hash) return session.end('replaced');
      const { rows } = await db.query<{ id: number }>('SELECT id FROM players WHERE account_id = $1', [account.id]);
      tell(session, account, !!rows[0], token);
      if (rows[0]) await session.enter(rows[0].id);
    }
    /** Until when, and what the moderator wrote: a cause one can understand. */
    async function refuseSuspended(session: Session, account: Row): Promise<void> {
      suspended.set(session, account.id);
      const { rows } = await db.query<{ why: string | null }>(
        // The one that ends then: another may have been refused since, and is written too.
        `SELECT detail->'args'->>1 AS why FROM audit_log WHERE target_id = $1 AND action = 'mod.ban'
         AND CASE WHEN detail->'args'->>0 ~ '^[0-9]{1,7}$' THEN abs(extract(epoch FROM at - $2) + 60 * (detail->'args'->>0)::int) < 60 END ORDER BY id DESC LIMIT 1`, [account.id, account.banned]);
      session.send('session.suspended', { name: account.name, guest: account.guest, until: account.banned!.getTime(), why: rows[0]?.why ?? '' });
      // Not "expired": the client would throw away the only key of a guest.
      session.refuse('error.banned');
    }
    const tell = (session: Session, { id, name, guest, role }: Account, spawned: boolean, token?: string): void => session.send('session.ok', { account: id, name, guest, role, spawned, ...(token && { token }) });
    const byName = async (name: string): Promise<Row | undefined> => (await db.query<Row>(`SELECT ${ACCOUNT} FROM accounts a WHERE a.name_key = $1 AND a.deleted_at IS NULL`, [nameKey(name)])).rows[0];
    const byId = async (id: number | undefined): Promise<Row | undefined> => (id === undefined ? undefined : (await db.query<Row>(`SELECT ${ACCOUNT} FROM accounts a WHERE a.id = $1 AND a.deleted_at IS NULL`, [id])).rows[0]);
    const current = (session: Session): Promise<Row | undefined> => byId(session.account);
    /** A suspension takes the game away, not the right to read or to erase what is kept about oneself. */
    const owner = (session: Session): number | undefined => session.account ?? suspended.get(session);
    /** A token for this device, in the transaction that made it deserve one. None if the account was deleted or got another password since `hash` was read. */
    async function newSession(tx: PoolClient | typeof db, session: Session, account: number, hash: string | null): Promise<string | undefined> {
      const token = newToken();
      const r = await tx.query(
        `INSERT INTO sessions (token_hash, account_id, expires_at) SELECT $1, id, now() + make_interval(days => $3) FROM accounts
         WHERE id = $2 AND deleted_at IS NULL AND password_hash IS NOT DISTINCT FROM $4 FOR SHARE`, [digest(token), account, SESSION_DAYS, hash]);
      if (!r.rowCount) return undefined;
      await tx.query('DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE account_id = $1 ORDER BY expires_at DESC OFFSET $2)', [account, DEVICES]);
      tokens.set(session, digest(token));
      return token;
    }
    const newCode = (): { code: string; hash: string } => {
      const code = recoveryCode(randomBytes(32));
      return { code, hash: digest(code).toString('base64url') };
    };
    const say = (session: Session, key: string): void => session.send('toast', { level: 'success', text: { key, params: [] } });
    /** True when one more try is allowed, for this address and this account. */
    const mayTry = (session: Session, account: string | number): boolean => within(limits.password, lineOf(session.ip)) && within(tries, account);
    const right = (session: Session, account: string | number): void => {
      limits.password.giveBack(lineOf(session.ip));
      tries.giveBack(account);
    };

    ctx.session('session.guest', async (session, { name }) => {
      if (session.account !== undefined) return session.refuse('error.alreadyLoggedIn');
      if (suspended.has(session)) return session.refuse('error.banned');
      if (!within(limits.guest, lineOf(session.ip))) return session.refuse('error.slowDown');
      const wanted = ctx.cleanText(name ?? '');
      if (wanted && (wanted !== name?.trim() || nameProblem(wanted))) return session.refuse(nameProblem(wanted) ?? 'error.nameRefused');
      for (let attempt = 0; attempt < 5; attempt++) {
        const id = ctx.newId();
        const chosen = wanted && attempt === 0 ? wanted : `${wanted.slice(0, 14) || 'Nomad'}-${randomInt(10_000, 100_000)}`;
        const token = await transaction(db, async (tx) => {
          const r = await tx.query('INSERT INTO accounts (id, name, name_key) VALUES ($1, $2, $3) ON CONFLICT (name_key) DO NOTHING', [id, chosen, nameKey(chosen)]);
          return r.rowCount ? newSession(tx, session, id, null) : undefined;
        });
        if (token) return open(session, { id, name: chosen, guest: true, role: 'player', hash: null }, token);
      }
      session.refuse('error.nameTaken');
    });

    ctx.session('session.resume', async (session, { token }) => {
      if (session.account !== undefined) return session.refuse('error.alreadyLoggedIn');
      const { rows } = await db.query<Row>(
        `WITH s AS (UPDATE sessions SET expires_at = now() + make_interval(days => $2) WHERE token_hash = $1 AND expires_at > now() RETURNING account_id)
         UPDATE accounts a SET last_seen_at = now() FROM s WHERE a.id = s.account_id AND a.deleted_at IS NULL RETURNING ${ACCOUNT}`,
        [digest(token), SESSION_DAYS],
      );
      if (!rows[0]) return session.refuse('error.sessionExpired');
      if (rows[0].banned) return refuseSuspended(session, rows[0]);
      tokens.set(session, digest(token));
      await open(session, rows[0]);
    });

    ctx.session('session.login', async (session, { name, password }) => {
      if (session.account !== undefined) return session.refuse('error.alreadyLoggedIn');
      const key = nameKey(name);
      if (!mayTry(session, key)) return session.refuse('error.slowDown');
      const account = await byName(name);
      // One answer for a name nobody has and for a wrong password.
      if (!(await checkPassword(password, account?.hash)) || !account) return session.refuse('error.badLogin');
      right(session, key);
      if (account.banned) return refuseSuspended(session, account);
      await db.query('UPDATE accounts SET last_seen_at = now() WHERE id = $1', [account.id]);
      const token = await newSession(db, session, account.id, account.hash);
      if (!token) return session.refuse('error.badLogin');
      await open(session, account, token);
    });

    ctx.session('session.convert', async (session, { name, password }) => {
      const account = await current(session);
      if (!account) return session.refuse('error.notLoggedIn');
      if (!account.guest) return session.refuse('error.alreadyKept');
      if (!mayTry(session, account.id)) return session.refuse('error.slowDown');
      const chosen = name.trim();
      const problem = nameProblem(chosen) ?? (ctx.cleanText(chosen) === chosen ? passwordProblem(password, chosen) : 'error.nameRefused');
      if (problem) return session.refuse(problem);
      const { code, hash } = newCode();
      const stored = await hashPassword(password);
      try {
        const done = await transaction(db, async (tx) => {
          const r = await tx.query('UPDATE accounts SET name = $2, name_key = $3, password_hash = $4, recovery_hash = $5 WHERE id = $1 AND password_hash IS NULL', [account.id, chosen, nameKey(chosen), stored, hash]);
          if (r.rowCount) await tx.query('UPDATE players SET name = $2 WHERE account_id = $1', [account.id, chosen]);
          return r.rowCount;
        });
        if (!done) return session.refuse('error.alreadyKept');
      } catch (e) {
        if ((e as { code?: string }).code === '23505') return session.refuse('error.nameTaken');
        throw e;
      }
      if (session.player !== undefined) rename({ player: session.player, name: chosen, tries: 20 });
      session.send('session.recovery', { code });
      tell(session, { ...account, name: chosen, guest: false }, session.player !== undefined);
    });
    const rename = (to: BusMessages['accounts.renamed']): void => ctx.bus.send({ owner: to.player }, 'accounts.renamed', to);
    ctx.bus.on('accounts.renamed', ({ player, name, tries }) => {
      const p = ctx.players.get(player);
      if (p && !p.frozen) ctx.players.rename(p, name);
      // Changing process: the name that travels is the former one. Who has left is read from PostgreSQL when he comes back.
      else if (tries > 0) setTimeout(() => rename({ player, name, tries: tries - 1 }), 250).unref();
    });

    ctx.session('session.recover', async (session, { name, code, password }) => {
      if (session.account !== undefined) return session.refuse('error.alreadyLoggedIn');
      const key = nameKey(name);
      if (!mayTry(session, key)) return session.refuse('error.slowDown');
      const account = await byName(name);
      // Compared by the database on a digest: how long it takes says nothing of the code.
      if (!account?.recovery || account.recovery !== digest(readCode(code)).toString('base64url')) return session.refuse('error.badCode');
      const problem = passwordProblem(password, account.name);
      if (problem) return session.refuse(problem);
      const next = newCode();
      const stored = await hashPassword(password);
      const token = await transaction(db, async (tx) => {
        // A code serves once. Whoever had the password, or a device that was lost, is put out.
        const r = await tx.query('UPDATE accounts SET password_hash = $2, recovery_hash = $3, last_seen_at = now() WHERE id = $1 AND recovery_hash = $4 AND deleted_at IS NULL', [account.id, stored, next.hash, account.recovery]);
        if (!r.rowCount) return undefined;
        await tx.query('DELETE FROM sessions WHERE account_id = $1', [account.id]);
        return newSession(tx, session, account.id, stored);
      });
      if (!token) return session.refuse('error.badCode');
      right(session, key);
      session.send('session.recovery', { code: next.code });
      if (account.banned) return refuseSuspended(session, account);
      await open(session, { ...account, hash: stored }, token);
    });

    ctx.session('session.password', async (session, { old, password }) => {
      const account = await current(session);
      if (!account?.hash) return session.refuse('error.notLoggedIn');
      if (!mayTry(session, account.id)) return session.refuse('error.slowDown');
      if (!(await checkPassword(old, account.hash))) return session.refuse('error.badPassword');
      right(session, account.id);
      const problem = passwordProblem(password, account.name);
      if (problem) return session.refuse(problem);
      const stored = await hashPassword(password);
      // With a new code: it is also what one does when the paper is lost, or was read by somebody.
      const { code, hash } = newCode();
      await transaction(db, async (tx) => {
        await tx.query('UPDATE accounts SET password_hash = $2, recovery_hash = $3 WHERE id = $1', [account.id, stored, hash]);
        await tx.query('DELETE FROM sessions WHERE account_id = $1 AND token_hash <> $2', [account.id, tokens.get(session)]);
      });
      // Somebody may have come in with the former one in the meantime.
      session.login({ account: account.id, role: account.role });
      session.send('session.recovery', { code });
      say(session, 'account.passwordChanged');
    });

    ctx.session('session.logout', async (session, { everywhere }) => {
      if (session.account === undefined) return;
      if (everywhere) await db.query('DELETE FROM sessions WHERE account_id = $1', [session.account]);
      else await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokens.get(session)]);
      session.end('logout');
    });

    ctx.session('spawn.choose', async (session, { pos }) => {
      if (session.account === undefined) return session.refuse('error.notLoggedIn');
      if (!within(limits.spawn, lineOf(session.ip))) return session.refuse('error.slowDown');
      const id = ctx.newId();
      // Blurred in the browser, and drawn again here: one chooses a cell, not the courtyard of somebody. Tests choose.
      const cell = zoneOrigin(zoneIdAt(pos.x, pos.y));
      const at = ctx.config.testMode ? pos : { x: cell.x + ctx.rng.int(0, ZONE_TILES - 1), y: cell.y + ctx.rng.int(0, ZONE_TILES - 1) };
      const r = await db.query('INSERT INTO players (id, account_id, name, x, y) SELECT $1, id, name, $3, $4 FROM accounts WHERE id = $2 AND deleted_at IS NULL FOR SHARE ON CONFLICT (account_id) DO NOTHING', [id, session.account, at.x, at.y]);
      if (!r.rowCount) return session.refuse('error.alreadySpawned');
      await session.enter(id);
    });

    ctx.session('account.export', async (session) => {
      const account = owner(session);
      if (account === undefined) return session.refuse('error.notLoggedIn');
      if (!within(exports, account)) return session.refuse('error.exportTooSoon');
      // What he did in the last seconds, if his zone is here.
      await ctx.flush().catch(() => undefined);
      const bytes = Buffer.from(JSON.stringify({ game: 'BeMeshLink: The Game', ...(await exportOf(db, account)) }, null, 1));
      for (let part = 0; part * PART_BYTES < bytes.length; part++) {
        const end = (part + 1) * PART_BYTES;
        session.send('account.export', { part, last: end >= bytes.length, data: bytes.subarray(part * PART_BYTES, end) });
        // A slow line would take a large file for a client that no longer reads, and be cut.
        if (end < bytes.length) await new Promise((r) => setTimeout(r, 50));
      }
    });

    ctx.session('account.delete', async (session, { confirm, password }) => {
      const account = await byId(owner(session));
      if (!account) return session.refuse('error.notLoggedIn');
      if (nameKey(confirm) !== nameKey(account.name)) return session.refuse('error.nameMismatch');
      if (account.hash) {
        if (!mayTry(session, account.id)) return session.refuse('error.slowDown');
        if (!(await checkPassword(password ?? '', account.hash))) return session.refuse('error.badPassword');
        right(session, account.id);
      }
      await transaction(db, async (tx) => {
        await tx.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [account.id]);
        await tx.query('DELETE FROM sessions WHERE account_id = $1', [account.id]);
      });
      session.end('deleted');
      forget(account.id);
    });
    const forget = (account: number): void => void erase(ctx, account).catch((e: Error) => ctx.log('error', 'erasure stopped, it goes on at the next start', { error: e.message }));

    // ---- At each start -------------------------------------------------------------------------------------------------
    // shortcut: the purge waits for a restart, which each new version brings; a timer if a process ever runs for months.
    await db.query('DELETE FROM sessions WHERE expires_at < now()');
    await db.query('DELETE FROM reports WHERE handled_at < now() - $1::interval', [YEAR]);
    await db.query('DELETE FROM audit_log WHERE at < now() - $1::interval', [YEAR]);
    const { rows } = await db.query<{ id: number }>('SELECT id FROM accounts WHERE deleted_at IS NOT NULL');
    // Once the bus and the services are there.
    if (rows.length) setTimeout(() => rows.forEach((r) => forget(r.id)), 5000).unref();
  },
};
