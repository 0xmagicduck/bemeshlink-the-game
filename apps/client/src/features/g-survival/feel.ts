import { content } from '@bml/content';
import { type Vec, deltaX } from '@bml/shared';
import { Graphics, Text } from 'pixi.js';
import type { ClientContext } from '../../core/api.ts';
import type { Model } from './model.ts';

/** The tool comes down so long after the gesture begins: lot F draws it raised until then. */
const CONTACT_MS = 110;
const RISE_MS = 1100;
/** What comes in so long after a piece of work comes from it. */
const FRUIT_MS = 900;
const DUST = 0x9dbdb4;

/** The weight of a blow: debris, a push, a sound; then what it gave, where it was. */
export function feel(ctx: ClientContext, m: Model): void {
  const seqs = new Map<number, number>();
  const blows: { at: number; on: Vec; color: number; material: string; mine: boolean; dir: Vec }[] = [];
  const bar = new Graphics();
  ctx.scene.layer(240).addChild(bar);
  ctx.scene.onFrame((_ms, view) => {
    const now = performance.now();
    const me = ctx.state.me.peek()?.id;
    for (const e of ctx.state.entities.values()) {
      const act = e.kind === 'player' ? e.comps.act : undefined;
      if (!act || seqs.get(e.id) === act.seq) continue;
      const first = !seqs.has(e.id);
      seqs.set(e.id, act.seq);
      if (first || (act.kind !== 'gather' && act.kind !== 'build' && act.kind !== 'craft')) continue;
      const turn = (act.dir / 128) * Math.PI;
      const dir = { x: Math.cos(turn), y: Math.sin(turn) };
      const work = e.id === me ? m.work.peek() : undefined;
      const on = work ? { x: work.x + 0.5, y: work.y + 0.5 } : { x: e.shown.x + dir.x, y: e.shown.y + dir.y };
      const object = content.objects.byId(ctx.state.tile(Math.floor(on.x), Math.floor(on.y))?.object ?? 0);
      blows.push({ at: now + CONTACT_MS, on, color: act.kind === 'gather' && object ? object.color : DUST, material: act.kind === 'gather' ? (object?.gather?.tool ?? 'hand') : act.kind, mine: e.id === me, dir });
    }
    if (seqs.size > 300) seqs.clear();
    while (blows[0] && blows[0].at <= now) {
      const b = blows.shift()!;
      const hard = b.material !== 'hand' && b.material !== 'craft';
      ctx.scene.burst(b.on, { color: b.color, count: hard ? 7 : 4, speed: hard ? 46 : 26, ms: 420, size: hard ? 2 : 1 });
      if (b.mine && hard) ctx.scene.push(b.dir.x * 2, b.dir.y * 2);
      ctx.sound.cue('gather.hit', { at: b.on, material: b.material });
    }
    // How far this piece of work is: a rule under it.
    bar.clear();
    const w = m.work.peek();
    if (w) {
      const done = Math.min(Math.max((ctx.state.now() - w.startedAt) / Math.max(w.endsAt - w.startedAt, 1), 0), 1);
      const on = ctx.scene.toScreen({ x: w.x, y: w.y + 1.08 });
      const [x, y, s, h] = [Math.round(on.x), Math.round(on.y), Math.round(view.scale), Math.max(Math.round(view.scale / 9), 3)];
      bar.rect(x - 1, y - 1, s + 2, h + 2).fill(0x08212a).rect(x, y, Math.round(s * done), h).fill(0xf2b65c);
    }
    for (const f of fruits) {
      const age = (now - f.since) / RISE_MS;
      if (age >= 1) {
        f.text.destroy();
        fruits.delete(f);
        continue;
      }
      const on = ctx.scene.toScreen(f.on);
      f.text.visible = age >= 0;
      f.text.position.set(Math.round(on.x), Math.round(on.y - view.scale * (0.9 + 0.6 * Math.max(age, 0)) - f.line * 18));
      f.text.alpha = age < 0.7 ? 1 : (1 - age) / 0.3;
    }
  });

  // ---- What it gave --------------------------------------------------------------------------------------------------
  const fruits = new Set<{ text: Text; on: Vec; since: number; /** One above the other */ line: number }>();
  let held: Map<number, number> | undefined;
  let worked = { until: 0, on: { x: 0, y: 0 } as Vec };
  const shown = (): Vec => m.here() ?? { x: 0, y: 0 };
  m.work.subscribe((w) => void (worked = w ? { until: Infinity, on: { x: w.x + 0.5, y: w.y + 0.5 } } : { until: performance.now() + FRUIT_MS, on: worked.on }));
  m.craft.subscribe(() => void (worked.until === Infinity || (worked = { until: performance.now() + FRUIT_MS, on: shown() })));
  ctx.state.containers.subscribe((all) => {
    const now = new Map<number, number>();
    for (const c of all.values()) if (c.entity === undefined) for (const s of c.slots) if (s) now.set(s.item, (now.get(s.item) ?? 0) + s.qty);
    const before = held;
    held = now;
    if (!before || performance.now() > worked.until) return;
    let line = Math.max(-1, ...[...fruits].map((f) => f.line));
    for (const [item, qty] of now) {
      const more = qty - (before.get(item) ?? 0);
      if (more <= 0) continue;
      const on = Math.abs(deltaX(worked.on.x, shown().x)) < 6 ? worked.on : shown();
      const text = new Text({ text: `+${more} ${ctx.name(content.items.byId(item))}`, resolution: 2, style: { fontFamily: 'B612, sans-serif', fontSize: 15, fontWeight: '700', fill: '#e0eee6', stroke: { color: '#08212a', width: 4 } } });
      text.anchor.set(0.5, 1);
      text.visible = false;
      ctx.scene.layer(400).addChild(text);
      fruits.add({ text, on: { ...on }, since: performance.now() + ++line * 120, line });
      ctx.sound.cue('item.gain', { material: content.items.byId(item)?.tags?.[0] ?? '' });
    }
  });
}
