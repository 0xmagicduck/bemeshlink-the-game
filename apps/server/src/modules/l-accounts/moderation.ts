import { ROLES, type Role } from '@bml/shared';
import type { ServerContext, Session } from '../../core/api.ts';

type Target = { account: number; player: number | null; name: string; role: Role; guest: boolean; created: Date; seen: Date; banned: Date | null; muted: Date | null; reports: number };
/** An answer is a list of lines; the cells of a line are parted by a tab, which no name and no text holds. */
const line = (...cells: (string | number | Date | null | undefined)[]): string => cells.map((c) => (c instanceof Date ? c.toISOString() : String(c ?? '')).replaceAll(/[\t\n\r]+/g, ' ')).join('\t').slice(0, 400);
/** PostgreSQL refuses a NUL, and the other control signs have nothing to say. */
const flat = (text: string): string => text.replaceAll(/\p{Cc}+/gu, ' ').trim();
const LONGEST = 10 * 365 * 24 * 60;

/** Commands of those who watch over the game. Each one is written in the journal, reading included. Never a place: nobody needs it to judge words. */
export function moderation(ctx: ServerContext, refresh: (player: number) => Promise<void>): void {
  const write = (by: number, action: string, target: number | null, args: string[]): Promise<unknown> =>
    ctx.db.query('INSERT INTO audit_log (id, actor_id, action, target_id, detail) VALUES ($1, $2, $3, $4, $5)', [ctx.newId(), by, action, target, JSON.stringify({ args: args.map(flat) })]);
  // Those of the other lots. Ours are written below, before they act.
  ctx.events.on('command.run', ({ account, command, args }) => void (command.startsWith('mod.') || write(account, command, null, args).catch((e: Error) => ctx.log('error', 'command not written in the journal', { command, error: e.message }))));
  /** No line in the journal, no command. `about`: its first word names somebody, kept as the number of his account, so that nothing of him stays once he is erased. */
  const command = (name: string, options: { role?: 'moderator'; about?: true }, run: (session: Session, args: string[]) => ReturnType<Parameters<ServerContext['command']>[2]>): void =>
    ctx.command(name, { test: false, ...(options.role && { role: options.role }) }, async (session, given) => {
      const args = given.map(flat);
      const target = options.about && (await find(args[0]).catch(() => undefined));
      await write(session.account!, name, target?.account ?? null, options.about ? args.slice(1) : args).catch((e: Error) => {
        ctx.log('error', 'command refused: not written in the journal', { command: name, error: e.message });
        throw new Error('mod.noJournal');
      });
      // By his number from here on: the one who was written is the one who is concerned.
      return run(session, target ? [String(target.account), ...args.slice(1)] : args);
    });

  const find = async (who = ''): Promise<Target> => {
    const { rows } = await ctx.db.query<Target>(
      `SELECT a.id AS account, p.id AS player, a.name, a.role, a.password_hash IS NULL AS guest, a.created_at AS created, a.last_seen_at AS seen,
         CASE WHEN a.banned_until > now() THEN a.banned_until END AS banned, CASE WHEN a.muted_until > now() THEN a.muted_until END AS muted, (SELECT count(*)::int FROM reports WHERE target_id = p.id) AS reports
       FROM accounts a LEFT JOIN players p ON p.account_id = a.id WHERE a.id = $1 OR p.id = $1 OR lower(a.name) = lower($2)
       -- One may take the number of somebody else for a name.
       ORDER BY a.id = $1 DESC, p.id = $1 DESC NULLS LAST LIMIT 1`,
      [/^\d{1,15}$/.test(who) ? who : 0, who],
    );
    if (!rows[0]) throw new Error('mod.nobody');
    return rows[0];
  };
  /** A moderator acts on players, an administrator on everybody but himself. */
  const under = async (session: Session, who: string | undefined): Promise<Target> => {
    const t = await find(who);
    if (t.account === session.account || (session.role !== 'admin' && t.role !== 'player')) throw new Error('mod.notAllowed');
    return t;
  };
  const minutes = (text: string | undefined): number => {
    const n = Number(text);
    if (!text || !Number.isInteger(n) || n < 0 || n > LONGEST) throw new Error('mod.duration');
    return n;
  };

  const MOD = { role: 'moderator' } as const;
  const ABOUT = { ...MOD, about: true } as const;
  command('mod.reports', MOD, async () => {
    const { rows } = await ctx.db.query<{ id: number; at: Date; reason: string; name: string; account: number; open: number }>(
      `SELECT r.id, r.created_at AS at, r.reason, a.name, a.id AS account, count(*) OVER (PARTITION BY r.target_id)::int AS open
       FROM reports r JOIN players p ON p.id = r.target_id JOIN accounts a ON a.id = p.account_id WHERE r.handled_at IS NULL ORDER BY open DESC, r.created_at LIMIT 60`,
    );
    return rows.map((r) => line(r.id, r.at, r.reason, r.name, r.account, r.open));
  });
  command('mod.report', MOD, async (_s, [id]) => {
    const { rows } = await ctx.db.query<{ body: string; by: string | null; evidence: { named?: string; said?: { text: string }[]; message?: string } | null }>(
      'SELECT r.body, r.evidence, p.name AS by FROM reports r LEFT JOIN players p ON p.id = r.reporter_id WHERE r.id = $1', [Number(id)]);
    const r = rows[0];
    if (!r) throw new Error('mod.noReport');
    const body = r.body.match(/[^]{1,380}/g) ?? [];
    return [line('by', r.by), line('named', r.evidence?.named), ...body.map((t) => line('text', t)), ...[...(r.evidence?.said ?? []).map((s) => s.text), ...(r.evidence?.message ? [r.evidence.message] : [])].map((t) => line('said', t))];
  });
  command('mod.close', MOD, async (session, [id, outcome]) => {
    if (outcome !== 'sanctioned' && outcome !== 'dismissed') throw new Error('mod.outcome');
    const r = await ctx.db.query('UPDATE reports SET handled_by = $2, handled_at = now(), outcome = $3 WHERE id = $1 AND handled_at IS NULL', [Number(id), session.account, outcome]);
    if (!r.rowCount) throw new Error('mod.noReport');
  });
  command('mod.player', ABOUT, async (_s, [who]) => {
    const t = await find(who);
    const { rows } = await ctx.db.query<{ at: Date; action: string; detail: { args?: string[] } }>("SELECT at, action, detail FROM audit_log WHERE target_id = $1 AND action IN ('mod.mute', 'mod.ban', 'mod.kick') ORDER BY id DESC LIMIT 20", [t.account]);
    return [line(t.account, t.name, t.role, t.guest ? 'guest' : 'kept', t.created, t.seen, t.banned, t.muted, t.reports), ...rows.map((r) => line(r.at, r.action, ...(r.detail.args ?? [])))];
  });
  /** `<account> <minutes> <reason>`, 0 gives the voice back. */
  command('mod.mute', ABOUT, async (session, [who, time]) => {
    const t = await under(session, who);
    const n = minutes(time);
    await ctx.db.query('UPDATE accounts SET muted_until = now() + make_interval(mins => $2) WHERE id = $1', [t.account, n]);
    if (t.player === null) return;
    await refresh(t.player);
    ctx.toast(t.player, n ? 'warning' : 'info', n ? 'account.muted' : 'account.unmuted', { until: { t: 'time', v: Date.now() + n * 60_000 } });
  });
  /** `<account> <minutes> <reason>`, 0 lifts it. */
  command('mod.ban', ABOUT, async (session, [who, time]) => {
    const t = await under(session, who);
    const n = minutes(time);
    await ctx.db.query('UPDATE accounts SET banned_until = now() + make_interval(mins => $2) WHERE id = $1', [t.account, n]);
    if (n) ctx.players.kick(t.account, 'banned');
  });
  command('mod.kick', ABOUT, async (session, [who]) => ctx.players.kick((await under(session, who)).account, 'kicked'));
  command('mod.role', { about: true }, async (session, [who, role]) => {
    const t = await under(session, who);
    if (!(ROLES as readonly string[]).includes(role ?? '')) throw new Error('mod.noRole');
    // A guest loses everything with his device: not somebody to give keys to.
    if (t.guest && role !== 'player') throw new Error('mod.guest');
    await ctx.db.query('UPDATE accounts SET role = $2 WHERE id = $1', [t.account, role]);
    // His socket still has the former one.
    ctx.players.kick(t.account, 'kicked');
  });
  command('mod.journal', {}, async (_s, [before]) => {
    const { rows } = await ctx.db.query<{ id: number; at: Date; by: string | null; action: string; name: string | null; detail: { args?: string[] } }>(
      `SELECT l.id, l.at, a.name AS by, l.action, t.name, l.detail FROM audit_log l LEFT JOIN accounts a ON a.id = l.actor_id LEFT JOIN accounts t ON t.id = l.target_id
       WHERE ($1::bigint IS NULL OR l.at < (SELECT at FROM audit_log WHERE id = $1)) ORDER BY l.at DESC LIMIT 50`, [before ? Number(before) : null]);
    return rows.map((r) => line(r.id, r.at, r.by, r.action, r.name, ...(r.detail.args ?? [])));
  });
}
