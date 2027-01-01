import { chunkIdAt } from '@bml/shared';
import { callsignKey } from '@bml/shared/rules/d-radio/callsign';
import type { Entity, Player, ServerContext } from '../../core/api.ts';
import { SIGHT_CHUNKS } from '../../core/players.ts';
import { chunksAround } from '../../core/world.ts';
import { MASK, filterText } from './filter.ts';
import { Limit } from './limits.ts';

declare module '@bml/shared/registry' {
  interface BusMessages {
    /** All the rules about one player, each time they change and each time he connects: one that was lost is replaced by the next. */
    'accounts.rules': { player: number; blocked: number[]; /** Ms left, real time */ mutedFor: number };
    'accounts.deleted': { player: number };
    'accounts.renamed': { player: number; name: string };
  }
  interface ServerEvents {
    /** Lot L, in every process, before his rows are erased. What he built belongs to nobody any more. */
    'player.deleted': { player: number };
  }
  interface Questions {
    /** Lot L. Silenced by a moderator: ask it before anything he writes reaches somebody (notes, letters, notices, signs). */
    muted: [{ player: number }, boolean];
  }
}

/** Voice, core. */
const VOICE_RANGE = 20;
const MAX_BLOCKS = 256;
/** What one heard lately, to name somebody who has walked away and to show what he said. */
const HEARD = { lines: 30, ms: 15 * 60_000, shown: 10 };
type Line = { from: number; name: string; text: string; at: number };

/** Blocks, silence, limits of speech and reports. */
export async function people(ctx: ServerContext): Promise<{ refresh(player: number): Promise<void> }> {
  // Every process knows them all: the radio service asks for people who are anywhere, or absent.
  // shortcut: a few dozen bytes for each block in each process; by player present when they count in millions.
  const blocked = new Map<number, Set<number>>();
  const mutedUntil = new Map<number, number>();
  const heard = new Map<number, Line[]>();
  const free = ctx.config.testMode;
  const speech = new Limit(6, 1500);
  const blocks = new Limit(30, 2000);
  const reports = new Limit(6, 10 * 60_000);

  const isMuted = (player: number): boolean => (mutedUntil.get(player) ?? 0) > performance.now();
  const apply = ({ player, blocked: list, mutedFor }: { player: number; blocked: number[]; mutedFor: number }): void => {
    if (list.length) blocked.set(player, new Set(list));
    else blocked.delete(player);
    if (mutedFor > 0) mutedUntil.set(player, performance.now() + mutedFor);
    else mutedUntil.delete(player);
  };
  ctx.bus.on('accounts.rules', apply);
  ctx.bus.on('accounts.deleted', ({ player }) => {
    apply({ player, blocked: [], mutedFor: 0 });
    for (const list of blocked.values()) list.delete(player);
    ctx.events.emit('player.deleted', { player });
  });
  const RULES = `SELECT p.id AS player, coalesce((SELECT array_agg(DISTINCT blocked_id) FROM blocks WHERE player_id = p.id), '{}')::text[] AS blocked,
      coalesce(greatest(extract(epoch FROM a.muted_until - now()) * 1000, 0), 0)::float8 AS "mutedFor"
    FROM players p JOIN accounts a ON a.id = p.account_id`;
  const rules = async (where: string, values: unknown[]): Promise<Parameters<typeof apply>[0][]> =>
    (await ctx.db.query<{ player: number; blocked: string[]; mutedFor: number }>(`${RULES} WHERE ${where}`, values)).rows.map((r) => ({ ...r, blocked: r.blocked.map(Number) }));
  for (const r of await rules('a.muted_until > now() OR EXISTS (SELECT FROM blocks b WHERE b.player_id = p.id)', [])) apply(r);

  const refresh = async (player: number): Promise<void> => {
    const [r] = await rules('p.id = $1', [player]);
    if (r) ctx.bus.send('all', 'accounts.rules', r);
  };
  const tellBlocks = async (player: number): Promise<void> => {
    const { rows } = await ctx.db.query<{ id: number; callsign: string; name: string }>('SELECT blocked_id AS id, callsign, name FROM blocks WHERE player_id = $1 ORDER BY created_at DESC LIMIT $2', [player, MAX_BLOCKS]);
    ctx.send(player, 'block.list', { list: rows.map((b) => ({ who: b.callsign ? { t: 'radio', callsign: b.callsign } : { t: 'near', player: b.id }, name: b.name || b.callsign })) });
  };
  ctx.events.on('player.connected', ({ player }) => void Promise.all([refresh(player), tellBlocks(player)]).catch((e: Error) => ctx.log('warn', 'rules of a player not read', { error: e.message })));
  for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => void heard.delete(player));

  // ---- Speech --------------------------------------------------------------------------------------------------------
  ctx.onText(filterText);
  ctx.answer('muted', ({ player }) => isMuted(player));
  ctx.guard('hear', (listener, speaker) => (blocked.get(listener)?.has(speaker) ? 'error.blocked' : undefined));
  ctx.guard('radio.send', (p) => (isMuted(p.id) ? 'error.muted' : undefined));
  ctx.guard('radio.callsign', (_p, callsign) => (callsign.includes(MASK) ? 'error.nameRefused' : undefined));
  ctx.guard('talk', (p, text) => {
    if (isMuted(p.id)) return 'error.muted';
    if (!free && !speech.take(p.id)) return 'error.tooFast';
    const line = { from: p.id, name: p.name, text, at: ctx.clock.now() };
    for (const e of ctx.entities.near(p.pos, VOICE_RANGE, 'player')) {
      if (e.id === p.id || e.ghost || !ctx.canPerceive(e, p) || ctx.allowed('hear', e.id, p.id)) continue;
      heard.set(e.id, [...(heard.get(e.id) ?? []).filter((l) => line.at - l.at < HEARD.ms).slice(1 - HEARD.lines), line]);
    }
    return undefined;
  });

  // ---- Who is meant ----------------------------------------------------------------------------------------------------
  const inView = (p: Player, e: Entity | undefined): boolean => e?.kind === 'player' && chunksAround(p.pos, SIGHT_CHUNKS).includes(chunkIdAt(e.pos.x, e.pos.y, e.pos.level)) && ctx.canPerceive(p, e);
  /** In view, or heard a moment ago. An id that is neither answers like one that does not exist. */
  const near = (p: Player, id: number): string | undefined => {
    const e = ctx.entities.get(id);
    return (inView(p, e) ? e!.comps.name : undefined) ?? heard.get(p.id)?.findLast((l) => l.from === id)?.name;
  };
  const onAir = (p: Player, callsign: string, message?: number): Promise<number | undefined> =>
    ctx.service('radio').call('person', { by: p.id, callsign, ...(message !== undefined && { message }) }).catch(() => undefined);
  const warn = (p: Player, key: string): void => ctx.toast(p.id, 'warning', key);

  ctx.intent('block.set', async (p, { who, on }) => {
    if (!free && !blocks.take(p.id)) return warn(p, 'error.tooFast');
    if (!on) {
      // By the name he gave, so that it works for somebody who is far away or has changed callsign.
      if (who.t === 'near') await ctx.db.query("DELETE FROM blocks WHERE player_id = $1 AND blocked_id = $2 AND callsign = ''", [p.id, who.player]);
      else {
        const { rows } = await ctx.db.query<{ callsign: string }>("SELECT DISTINCT callsign FROM blocks WHERE player_id = $1 AND callsign <> ''", [p.id]);
        await ctx.db.query('DELETE FROM blocks WHERE player_id = $1 AND callsign = ANY($2)', [p.id, rows.map((r) => r.callsign).filter((c) => callsignKey(c) === callsignKey(who.callsign))]);
      }
    } else {
      const name = who.t === 'near' ? near(p, who.player) : who.callsign;
      const id = who.t === 'near' ? name && who.player : await onAir(p, who.callsign);
      if (!id || id === p.id) return warn(p, 'error.notPerson');
      // Only somebody: one does not block a relay, and what it answers must not tell who keeps it.
      const r = await ctx.db.query(
        `INSERT INTO blocks (player_id, blocked_id, callsign, name) SELECT $1, id, $3, $4 FROM players WHERE id = $2 AND (SELECT count(*) FROM blocks WHERE player_id = $1) < $5
         ON CONFLICT (player_id, blocked_id, callsign) DO UPDATE SET name = excluded.name`,
        [p.id, id, who.t === 'near' ? '' : ctx.cleanText(who.callsign), name, MAX_BLOCKS],
      );
      if (!r.rowCount) return warn(p, 'error.notPerson');
    }
    await Promise.all([refresh(p.id), tellBlocks(p.id)]);
  }, { dead: true });

  ctx.intent('report.send', async (p, { who, reason, text, message }) => {
    if (!free && !reports.take(p.id)) return warn(p, 'error.tooFast');
    const shown = who.t === 'near' && message === undefined ? near(p, who.player) : undefined;
    const meant = message === undefined && who.t === 'near' ? shown && who.player : await onAir(p, who.t === 'radio' ? who.callsign : '', message);
    // A station is its owner: a repeater may carry an insult for a name.
    const { rows } = await ctx.db.query<{ id: number }>('SELECT id FROM players WHERE id = $1 OR id = (SELECT owner_id FROM radio_nodes WHERE id = $1 OR entity_id = $1 LIMIT 1)', [meant || 0]);
    const target = rows[0]?.id;
    if (target === undefined || target === p.id) return warn(p, 'error.notPerson');
    const said = who.t === 'near' ? (heard.get(p.id) ?? []).filter((l) => l.from === target).slice(-HEARD.shown).map(({ at, text: words }) => ({ at, text: words })) : [];
    // Only what a room keeps: the server holds no other message once it has arrived.
    const kept = message === undefined ? [] : (await ctx.db.query<{ body: string }>('SELECT body FROM radio_messages WHERE id = $1 AND from_player = $2', [message, target])).rows;
    await ctx.db.query('INSERT INTO reports (id, reporter_id, target_id, reason, body, evidence) VALUES ($1, $2, $3, $4, $5, $6)', [
      ctx.newId(), p.id, target, reason, text.trim(), JSON.stringify({ named: who.t === 'near' ? shown : who.callsign, said, ...(kept[0] && { message: kept[0].body }) }),
    ]);
    ctx.toast(p.id, 'success', 'report.sent');
  }, { dead: true });

  return { refresh };
}
