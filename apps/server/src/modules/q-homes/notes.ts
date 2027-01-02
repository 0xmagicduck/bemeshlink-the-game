import { reaches } from '@bml/shared';
import { type Home, EDIT_REACH, defOf } from './home.ts';

const MAX_NOTES = 50;
const MINE = 5;
const TAKES = new Set(['write', 'display', 'radio']);

/** What guests leave. One has to be there to write and to read: a note is not a message. */
export function notes({ ctx, warn, decorates, inView }: Home): void {
  async function tell(player: number, entity: number): Promise<void> {
    const { rows } = await ctx.db.query<{ id: string; at: string; author: string; text: string }>('SELECT id, at, author, text FROM home_notes WHERE entity_id = $1 ORDER BY id DESC LIMIT $2', [entity, MAX_NOTES]);
    ctx.send(player, 'home.notes', { entity, notes: rows.map((r) => ({ id: Number(r.id), at: Number(r.at), from: r.author, text: r.text })) });
  }
  const at = (p: Parameters<typeof warn>[0], id: number) => {
    const e = ctx.entities.get(id);
    const use = e && defOf(e)?.furniture?.use;
    const why = !e || !inView(p, e) ? 'error.gone' : e.comps.build?.owner === undefined || !use || !TAKES.has(use) ? 'home.no.note' : !reaches(p.pos, e.pos, EDIT_REACH) ? 'error.tooFar' : undefined;
    if (why) return warn(p, why), undefined;
    return e;
  };
  ctx.intent('home.notes', async (p, { entity }) => {
    if (at(p, entity)) await tell(p.id, entity);
  });
  ctx.intent('home.note', async (p, { entity, text }) => {
    const e = at(p, entity);
    if (!e) return;
    const clean = ctx.cleanText(text).trim();
    // Nothing to say: the host clears the book, a guest takes his own words back.
    if (!clean) await (e.comps.build!.owner === p.id || decorates(p, e.pos) ? ctx.db.query('DELETE FROM home_notes WHERE entity_id = $1', [entity]) : ctx.db.query('DELETE FROM home_notes WHERE entity_id = $1 AND author_id = $2', [entity, p.id]));
    else {
      const { rowCount } = await ctx.db.query(
        `INSERT INTO home_notes (id, entity_id, author_id, author, at, text) SELECT $1, $2, $3, $4, $5, $6
         WHERE (SELECT count(*) FROM home_notes WHERE entity_id = $2 AND author_id = $3) < $7 AND (SELECT count(*) FROM home_notes WHERE entity_id = $2) < $8`,
        [ctx.newId(), entity, p.id, p.name, ctx.clock.now(), clean.slice(0, 140), MINE, MAX_NOTES]);
      if (!rowCount) return warn(p, 'home.no.notes');
    }
    await tell(p.id, entity);
  });
  ctx.events.on('structure.removed', ({ entity }) => {
    void ctx.db.query('DELETE FROM home_notes WHERE entity_id = $1', [entity]).catch((e: Error) => ctx.log('warn', 'notes not cleared', { error: e.message }));
  });
}
