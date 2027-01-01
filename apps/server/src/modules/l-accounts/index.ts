import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { Role } from '@bml/shared';
import type { ServerModule, Session } from '../../core/api.ts';
import { transaction } from '../../core/db.ts';
import { ZONE_TILES, zoneIdAt, zoneOrigin } from '@bml/shared';

const SESSION_DAYS = 90;
const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();
const nameKey = (name: string): string => name.normalize('NFKC').toLocaleLowerCase('en').replaceAll(/\s+/g, ' ');

/** Provisional: guests and resume tokens. Lot L adds passwords, recovery, limits, export and deletion. */
export const module: ServerModule = {
  setup(ctx) {
    /** Token each socket came in with, revoked when it logs out. */
    const tokens = new WeakMap<Session, Buffer>();
    /** Refused as suspended: playing on as a new guest would be one click away. */
    const suspended = new WeakSet<Session>();
    async function open(session: Session, account: { id: number; name: string; guest: boolean; role: Role }, token?: string): Promise<void> {
      session.login({ account: account.id, role: account.role });
      const { rows } = await ctx.db.query<{ id: number }>('SELECT id FROM players WHERE account_id = $1', [account.id]);
      session.send('session.ok', { account: account.id, name: account.name, guest: account.guest, role: account.role, spawned: !!rows[0], ...(token && { token }) });
      if (rows[0]) await session.enter(rows[0].id);
    }

    ctx.session('session.guest', async (session, { name }) => {
      if (session.account !== undefined) return session.refuse('error.alreadyLoggedIn');
      if (suspended.has(session)) return session.refuse('error.banned');
      const wanted = ctx.cleanText(name ?? '');
      const token = randomBytes(32).toString('base64url');
      for (let attempt = 0; attempt < 5; attempt++) {
        const id = ctx.newId();
        const chosen = wanted && attempt === 0 ? wanted : `${wanted.slice(0, 16) || 'Nomad'}-${randomInt(10_000, 100_000)}`;
        const created = await transaction(ctx.db, async (tx) => {
          const r = await tx.query('INSERT INTO accounts (id, name, name_key) VALUES ($1, $2, $3) ON CONFLICT (name_key) DO NOTHING', [id, chosen, nameKey(chosen)]);
          if (!r.rowCount) return false;
          await tx.query(`INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [hashToken(token), id, SESSION_DAYS]);
          return true;
        });
        if (created) tokens.set(session, hashToken(token));
        if (created) return open(session, { id, name: chosen, guest: true, role: 'player' }, token);
      }
      session.refuse('error.nameTaken');
    });

    ctx.session('session.resume', async (session, { token }) => {
      if (session.account !== undefined) return session.refuse('error.alreadyLoggedIn');
      const { rows } = await ctx.db.query<{ id: number; name: string; guest: boolean; role: Role; banned: boolean | null }>(
        `UPDATE accounts a SET last_seen_at = now() FROM sessions s
         WHERE s.token_hash = $1 AND s.expires_at > now() AND a.id = s.account_id
         RETURNING a.id, a.name, a.password_hash IS NULL AS guest, a.role, a.banned_until > now() AS banned`,
        [hashToken(token)],
      );
      if (!rows[0]) return session.refuse('error.sessionExpired');
      // Not "expired": the client would throw away the only key of a guest.
      if (rows[0].banned) {
        suspended.add(session);
        return session.refuse('error.banned');
      }
      tokens.set(session, hashToken(token));
      await open(session, rows[0]);
    });

    ctx.session('session.logout', async (session, { everywhere }) => {
      if (session.account === undefined) return;
      if (everywhere) await ctx.db.query('DELETE FROM sessions WHERE account_id = $1', [session.account]);
      else await ctx.db.query('DELETE FROM sessions WHERE token_hash = $1', [tokens.get(session)]);
      session.end('logout');
    });

    ctx.session('spawn.choose', async (session, { pos }) => {
      if (session.account === undefined) return session.refuse('error.notLoggedIn');
      const id = ctx.newId();
      // Blurred in the browser, and drawn again here: one chooses a cell, not the courtyard of somebody. Tests choose.
      const cell = zoneOrigin(zoneIdAt(pos.x, pos.y));
      const at = ctx.config.testMode ? pos : { x: cell.x + ctx.rng.int(0, ZONE_TILES - 1), y: cell.y + ctx.rng.int(0, ZONE_TILES - 1) };
      const r = await ctx.db.query('INSERT INTO players (id, account_id, name, x, y) SELECT $1, id, name, $3, $4 FROM accounts WHERE id = $2 ON CONFLICT (account_id) DO NOTHING', [id, session.account, at.x, at.y]);
      if (!r.rowCount) return session.refuse('error.alreadySpawned');
      await session.enter(id);
    });
  },
};
