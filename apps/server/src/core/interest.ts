import { type Snapshot, Writer } from '@bml/shared';
import { type Ent, World } from './world.ts';

/** What the lists of the protocol hold. The rest comes at the next tick. */
const MAX_LISTED = 4096;

/**
 * What one viewer must learn this tick. A viewer is a player, or a neighbouring process that keeps ghosts: both use
 * the same bytes, the `snapshot` layout of the protocol (a test checks that the schema reads what is written here).
 */
export function writeSnapshot(world: World, tick: number, view: { known: Set<number>; chunks: Iterable<number>; reset: boolean; self?: Snapshot['self']; ghosts: boolean; /** The player who looks. Without one, a process, which is told everything */ eye?: Ent }): Uint8Array<ArrayBuffer> | undefined {
  const { known } = view;
  if (view.reset) known.clear();
  const enter: Ent[] = [];
  const change: Ent[] = [];
  // A process is told only what we own: a ghost of a ghost would never die.
  const shown = (e: Ent): boolean => (view.ghosts || !e.ghost) && (!view.eye || e === view.eye || world.canPerceive(view.eye, e));
  let seen = 0;
  const before = known.size;
  for (const chunk of view.chunks) {
    for (const e of world.in(chunk)) {
      if (!shown(e)) continue;
      if (!known.has(e.id)) {
        if (enter.length < MAX_LISTED) enter.push(e);
      } else {
        seen++;
        if (!e.dirty) continue;
        if (change.length < MAX_LISTED) change.push(e);
        // Told as a whole next time.
        else known.delete(e.id);
      }
    }
  }
  const leave: number[] = [];
  if (seen < before) {
    const still = new Set<number>();
    for (const chunk of view.chunks) for (const e of world.in(chunk)) if (shown(e)) still.add(e.id);
    for (const id of known) {
      if (still.has(id)) continue;
      if (leave.length === MAX_LISTED) break;
      // On his way to that very process: a "leave" now would make him vanish until he is adopted.
      if (!view.ghosts && world.entities.get(id)?.frozen) continue;
      leave.push(id);
    }
    for (const id of leave) known.delete(id);
  }
  for (const e of enter) known.add(e.id);
  if (!enter.length && !change.length && !leave.length && !view.self && !view.reset) return undefined;

  const w = new Writer();
  w.varint(tick);
  w.u8(view.reset ? 1 : 0);
  w.u8(view.self ? 1 : 0);
  if (view.self) {
    w.varint(view.self.seq);
    w.u32(Math.floor(view.self.pos.x * 256));
    w.u32(Math.floor(view.self.pos.y * 256));
    w.u8(view.self.pos.level & 0xff);
    w.f32(view.self.speed);
  }
  w.varint(enter.length);
  for (const e of enter) w.raw(world.full(e));
  w.varint(change.length);
  for (const e of change) w.raw(world.delta(e));
  w.varint(leave.length);
  for (const id of leave) w.varint(id);
  return w.finish();
}
