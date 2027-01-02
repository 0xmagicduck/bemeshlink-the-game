import { content } from '@bml/content';
import { type Pos, zoneIdAt } from '@bml/shared';
import type { Entity, ServerContext } from '../../core/api.ts';

/** Seconds of the real clock: whoever looks for it says so once a second. */
const WANTED_MS = 5000;
/** Tiles: nobody sees it come, nobody sees it go. */
export const IN_SIGHT = 45;
const ROOM = 4;

/** What marks the place of a story: it stands there while somebody looks for it, and is never written in the database. */
export function signs(ctx: ServerContext, person: (key: string, at: Pos) => Entity | undefined) {
  const up = new Map<string, { id: number; at: Pos; until: number }>();
  const mine = (at: Pos): boolean => [...ctx.zones.list()].some((z) => z.id === zoneIdAt(at.x, at.y));
  const keyOf = (what: string, at: Pos): string => `${what}:${Math.floor(at.x)}:${Math.floor(at.y)}:${at.level}`;
  function stand(what: string, at: Pos): void {
    const key = keyOf(what, at);
    const known = up.get(key);
    const until = Date.now() + WANTED_MS;
    if (known && ctx.entities.get(known.id)) return void (known.until = until);
    for (let r = 0; r <= ROOM; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const pos = { x: Math.floor(at.x) + dx + 0.5, y: Math.floor(at.y) + dy + 0.5, level: at.level };
      // Not read yet: it is asked for again in a second.
      if (!ctx.tiles.get(pos.x, pos.y, pos.level)) return;
      if (ctx.tiles.blocked(Math.floor(pos.x), Math.floor(pos.y), pos.level) || ctx.entities.structureAt(Math.floor(pos.x), Math.floor(pos.y), pos.level)) continue;
      const def = content.structures.get(what);
      const e = def ? ctx.entities.spawn({ kind: 'structure', def: def.id, pos, persistent: false, comps: { hp: { now: def.hp, max: def.hp } } }) : person(what, pos);
      if (e) up.set(key, { id: e.id, at: pos, until });
      return;
    }
  }
  function away(what: string, at: Pos): void {
    const known = up.get(keyOf(what, at));
    up.delete(keyOf(what, at));
    const e = known && ctx.entities.get(known.id);
    if (e) ctx.entities.remove(e);
  }
  const act = (what: string, at: Pos, gone: boolean): void => (gone ? away : stand)(what, at);
  ctx.bus.on('story.sign', ({ what, at, gone }) => {
    if (mine(at)) act(what, at, gone);
  });
  ctx.system(1000, () => {
    for (const [key, s] of up) {
      const e = ctx.entities.get(s.id);
      if (e && (s.until > Date.now() || ctx.entities.near(s.at, IN_SIGHT, 'player').length)) continue;
      up.delete(key);
      if (e) ctx.entities.remove(e);
    }
  });
  ctx.onReset(() => up.clear());
  /** The zone may belong to another process: whoever looks for it is then close to a border. */
  return (what: string, at: Pos, gone = false): void => (mine(at) ? act(what, at, gone) : ctx.bus.send('all', 'story.sign', { what, at, gone }));
}
