import { content } from '@bml/content';
import { LAMPS, ORES } from '@bml/content/p-mines/rocks';
import { type ServerMessages, type Vec, deltaX, hash } from '@bml/shared';
import { flame } from '@bml/shared/rules/p-mines/index';
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { ClientEntity } from '../../core/api.ts';
import type { Mine } from './state.ts';

const ART = 32;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const DUST = 0x8ba3a3;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const rockAt = (ground: number | undefined): boolean => !!content.grounds.byId(ground ?? 0)?.solid;
const colorOf = (ground: number | undefined): number => content.grounds.byId(ground ?? 0)?.color ?? DUST;
const lighter = (c: number): number => [16, 8, 0].reduce((sum, s) => sum | (Math.min(((c >> s) & 255) + 60, 255) << s), 0);
const railKey = (e: ClientEntity): string => `${Math.floor(e.shown.x)},${Math.floor(e.shown.y)}`;
const isRail = (e: ClientEntity): boolean => e.kind === 'structure' && !!content.structures.byId(e.def)?.rail;

/** What one sees and feels of the mine: light, cracks, dust, water, and where the instruments point. */
export function draw(m: Mine): void {
  const { ctx, air, digging, echo, drills } = m;
  const { scene, state, sound } = ctx;
  const floor = new Graphics();
  const marks = new Graphics();
  scene.layer(100).addChild(floor);
  scene.layer(350).addChild(marks);

  // ---- Light ----------------------------------------------------------------------------------------------------------
  scene.lamp((e) => {
    if ((e.comps.pos?.level ?? 0) >= 0) return undefined;
    if (e.id !== state.me.peek()?.id) return { tiles: LAMPS[content.items.byId(e.comps.held ?? 0)?.key ?? '']?.tiles ?? 3.5, strength: 0.85 };
    const lamp = m.lamp();
    // Without one, the eyes get used to it: one's own hands, and the nearest wall.
    return lamp ? { tiles: Math.max(lamp.tiles * (lamp.naked || lamp.tiles < 5 ? flame(air.peek().oxygen) : 1), 1.8), strength: 0.95 } : { tiles: 1.9, strength: 0.5 };
  });

  // ---- The pick --------------------------------------------------------------------------------------------------------
  let blow = 0;
  const strike = (at: Vec, ms: number): void => {
    blow -= ms;
    if (blow > 0) return;
    blow = 450;
    const me = state.me.peek()!.shown;
    const way = { x: deltaX(me.x, at.x + 0.5), y: at.y + 0.5 - me.y };
    const far = Math.hypot(way.x, way.y) || 1;
    scene.burst({ x: at.x + 0.5 - (way.x / far) * 0.4, y: at.y + 0.5 - (way.y / far) * 0.4 }, { color: lighter(colorOf(state.tile(at.x, at.y)?.ground)), count: 4, speed: 30, ms: 380 });
    scene.push((-way.x / far) * 0.8, (-way.y / far) * 0.8);
    sound.cue('mine.pick', { at, material: content.grounds.byId(state.tile(at.x, at.y)?.ground ?? 0)?.key ?? 'rock' });
  };
  /** The rock opens by four degrees, always along the same lines for the same tile. */
  const cracks = (at: Vec, done: number): void => {
    const p = scene.toScreen(at);
    const px = view.scale / ART;
    const grade = Math.min(Math.floor(done * 4) + 1, 4);
    for (const [shift, color] of [[1, 0xc3d4cd], [0, 0x060c10]] as const) {
      for (let arm = 0; arm < grade + 1; arm++) {
        let [x, y] = [16 + (hash(at.x, at.y, arm) % 7) - 3, 16 + (hash(at.y, at.x, arm) % 7) - 3];
        const angle = ((arm * 137 + (hash(at.x, at.y, 9) % 360)) * Math.PI) / 180;
        for (let i = 0; i < 3 + grade * 3; i++) {
          const bend = ((hash(at.x + i, at.y, arm) % 100) / 100 - 0.5) * 1.6;
          x += Math.cos(angle + bend) * 1.6;
          y += Math.sin(angle + bend) * 1.6;
          if (x > 1 && y > 1 && x < 30 && y < 30) marks.rect(Math.round(p.x + Math.floor(x + shift) * px), Math.round(p.y + Math.floor(y + shift) * px), Math.ceil(px * (shift ? 1 : 2)), Math.ceil(px));
        }
      }
      marks.fill({ color, alpha: shift ? 0.35 : 0.9 });
    }
  };

  // ---- The roof -------------------------------------------------------------------------------------------------------
  type Warning = ServerMessages['mine.warning'] & { until: number; next: number };
  let warnings: Warning[] = [];
  let veil = 0;
  const on = (f: (at: { x: number; y: number }) => void, { x, y }: Vec, radius: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      const at = { x: x + (Math.random() * 2 - 1) * radius, y: y + (Math.random() * 2 - 1) * radius };
      if (!rockAt(state.tile(Math.floor(at.x), Math.floor(at.y))?.ground)) f(at);
    }
  };
  ctx.on('mine.warning', (w) => {
    const known = warnings.find((o) => Math.hypot(deltaX(o.pos.x, w.pos.x), o.pos.y - w.pos.y) < 4);
    warnings = [...warnings.filter((o) => o !== known), { ...w, until: performance.now() + 10_000, next: 0 }];
    if (known?.sign !== w.sign) ctx.ui.toast(w.sign === 'cracks' ? 'error' : 'warning', `mines.sign.${w.sign}`);
    sound.cue(`mine.${w.sign}`, { at: w.pos, intensity: w.sign === 'cracks' ? 1 : w.sign === 'creak' ? 0.6 : 0.3 });
    if (w.sign !== 'dust') scene.push(0, w.sign === 'cracks' ? 3 : 1.5);
  });
  ctx.on('mine.collapse', ({ pos, radius }) => {
    warnings = warnings.filter((o) => Math.hypot(deltaX(o.pos.x, pos.x), o.pos.y - pos.y) > radius + 3);
    on((at) => scene.burst(at, { color: Math.random() < 0.5 ? 0x5f7a80 : DUST, count: 5, speed: 60, ms: 900, size: 3 }), pos, radius + 1, 34);
    scene.push(0, 3);
    veil = calm.matches ? 0 : 1;
    sound.cue('mine.collapse', { at: pos, intensity: 1 });
    ctx.ui.toast('error', 'mines.collapsed');
  });
  ctx.on('effect', ({ key, pos }) => {
    if (key === 'mine.blast') {
      on((at) => scene.burst(at, { color: Math.random() < 0.6 ? 0xf2b65c : 0xc57a2c, count: 5, speed: 90, ms: 520, size: 3 }), pos, 4, 30);
      scene.push(3, -2);
      sound.cue('mine.blast', { at: pos, intensity: 1 });
      ctx.ui.toast('error', 'mines.blast');
    } else if (key === 'mine.spring') {
      on((at) => scene.burst(at, { color: 0x76a5bf, count: 6, speed: 40, ms: 600 }), pos, 0.6, 8);
      sound.cue('mine.water', { at: pos });
      ctx.ui.toast('warning', 'mines.spring');
    }
  });

  // ---- Water ------------------------------------------------------------------------------------------------------------
  let lake: { key: string; tiles: { x: number; y: number; shore: number }[] } = { key: '', tiles: [] };
  /** The gallery one stands in: water has one height in it. */
  const gallery = (me: { x: number; y: number; level: number }): typeof lake.tiles => {
    const key = `${Math.floor(me.x)},${Math.floor(me.y)},${me.level},${state.revision.peek()}`;
    if (key === lake.key) return lake.tiles;
    const open = (x: number, y: number): boolean => { const t = state.tile(x, y); return !!t && !rockAt(t.ground); };
    const seen = new Set<string>();
    const queue = [{ x: Math.floor(me.x), y: Math.floor(me.y) }];
    const tiles: typeof lake.tiles = [];
    for (const t of queue) {
      if (seen.has(`${t.x},${t.y}`) || !open(t.x, t.y) || Math.hypot(t.x - me.x, t.y - me.y) > 22) continue;
      seen.add(`${t.x},${t.y}`);
      tiles.push({ ...t, shore: AROUND.reduce((bits, [dx, dy], i) => bits | (open(t.x + dx, t.y + dy) ? 0 : 1 << i), 0) });
      queue.push(...AROUND.map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })));
    }
    lake = { key, tiles };
    return tiles;
  };
  const flood = (me: { x: number; y: number; level: number }, percent: number): void => {
    const px = view.scale / ART;
    const t = calm.matches ? 0 : Math.floor(performance.now() / 260);
    // As it rises it reaches the walls, then hides the floor.
    const gap = Math.max(Math.round(9 - percent / 8), 1);
    const rect = (x: number, y: number, w: number, h: number, p: Vec): void => void floor.rect(Math.round(p.x + x * px), Math.round(p.y + y * px), Math.round(w * px), Math.round(h * px));
    const tiles = gallery(me).map((t) => ({ ...t, p: scene.toScreen(t) }));
    for (const { shore, p } of tiles) { const [e, w, s, n] = [1, 2, 4, 8].map((b) => (shore & b ? gap : 0)) as [number, number, number, number]; rect(w, n, ART - w - e, ART - n - s, p); }
    floor.fill({ color: 0x1b2f50, alpha: 0.35 + (percent / 100) * 0.45 });
    for (const { shore, p } of tiles) { if (shore & 8) rect(0, gap, ART, 1, p); if (shore & 4) rect(0, ART - gap - 1, ART, 1, p); if (shore & 2) rect(gap, 0, 1, ART, p); if (shore & 1) rect(ART - gap - 1, 0, 1, ART, p); }
    floor.fill({ color: 0x76a5bf, alpha: 0.5 });
    for (const { x, y, p } of tiles) { const h = hash(x, y, t >> 2); if (h % 3 === 0) rect(8 + (h % 11) + (t % 4), 10 + (h % 13), 4 + (h % 4), 1, p); }
    floor.fill({ color: 0xb4d5da, alpha: 0.55 });
  };

  // ---- Instruments ------------------------------------------------------------------------------------------------------
  ctx.on('prospect.result', (r) => {
    const me = state.me.peek();
    if (!me) return;
    echo.value = { ...r, until: performance.now() + 20_000, from: { x: me.shown.x, y: me.shown.y } };
    sound.cue(r.readings.length ? 'mine.echo' : 'mine.dull', { at: me.shown, intensity: Math.max(0, ...r.readings.map((o) => o.richness)) / 5 });
  });
  /** An open angle from where one struck: a direction, never a place. */
  const wedges = ({ readings, from }: NonNullable<typeof echo.value>): void => {
    const px = Math.max(Math.round(view.scale / ART), 1);
    const c = scene.toScreen(from);
    readings.forEach(({ ore, dir, spread, richness }, i) => {
      const [mid, half] = [(dir / 128) * Math.PI, (spread / 128) * Math.PI];
      const r = view.scale * (1.5 + i * 0.35);
      for (let d = 0; d <= richness; d++) for (let a = -half; a <= half; a += (px * 3) / (r + d * px * 3)) {
        const edge = Math.abs(a) > half - 0.06;
        if (d && !edge && (Math.round(a * 60) + d) % 3) continue;
        const at = r + d * px * 3;
        marks.rect(Math.round((c.x + Math.cos(mid + a) * at) / px) * px, Math.round((c.y + Math.sin(mid + a) * at) / px) * px, px * 2, px * 2);
      }
      marks.fill(lighter(ORES.find((o) => content.items.get(o.item)?.id === ore)?.color ?? 0x9dbdb4));
    });
  };

  // ---- Rails --------------------------------------------------------------------------------------------------------------
  let rails = new Set<string>();
  let counted = -1;
  const lines = (): Set<string> => {
    if (counted === state.revision.peek()) return rails;
    counted = state.revision.peek();
    return (rails = new Set([...state.entities.values()].filter(isRail).map(railKey)));
  };
  const PAIRS: Record<number, string> = { 1: '', 2: '', 3: '', 4: '.r', 8: '.r', 12: '.r', 5: '.se', 6: '.sw', 9: '.ne', 10: '.nw' };
  scene.draw('structure', {
    create: () => { const s = new Sprite(); s.anchor.set(0.5); return s; },
    update: (s, e) => {
      const all = lines();
      const [x, y] = [Math.floor(e.shown.x), Math.floor(e.shown.y)];
      const ends = AROUND.reduce((bits, [dx, dy], i) => bits | (all.has(`${x + dx},${y + dy}`) ? 1 << i : 0), 0);
      (s as Sprite).texture = ctx.sprites.get(`structures.mine-rail${ends ? PAIRS[ends] ?? '.cross' : (e.comps.build?.rot ?? 0) % 2 ? '.r' : ''}`);
    },
  }, (e) => content.structures.byId(e.def)?.key === 'mine-rail');

  // ---- The plate of the drill ---------------------------------------------------------------------------------------------
  const plate = new Container();
  const plateText = new Text({ text: '', resolution: 2, style: { fontFamily: 'B612, sans-serif', fontSize: 13, fill: '#e0eee6', align: 'center' } });
  const plateBack = new Graphics();
  plate.addChild(plateBack, plateText);
  scene.layer(400).addChild(plate);
  const label = (): void => {
    const me = state.me.peek()?.shown;
    const near = me && [...drills.values()].flatMap((d) => { const e = state.entities.get(d.entity); return e && Math.hypot(deltaX(me.x, e.shown.x), e.shown.y - me.y) < 3 ? [{ d, e }] : []; })[0];
    plate.visible = !!near;
    if (!near) return;
    const text = `${ctx.t(`mines.drill.${near.d.state}`)}\n${near.d.stored} / ${near.d.capacity}${near.d.ore ? `  ${ctx.name(content.items.byId(near.d.ore))}` : ''}`;
    if (plateText.text !== text) {
      plateText.text = text;
      const [w, h] = [Math.ceil(plateText.width) + 16, Math.ceil(plateText.height) + 10];
      plateBack.clear().rect(-w / 2, -h, w, h).fill({ color: 0x0c2b33, alpha: 0.95 }).rect(-w / 2, -2, w, 2).fill(near.d.state === 'running' ? 0xf2b65c : 0x4f8f88);
      plateText.position.set(-Math.ceil(plateText.width) / 2, -h + 5);
    }
    const at = scene.toScreen(near.e.shown);
    plate.position.set(Math.round(at.x), Math.round(at.y - view.scale * 1.5));
  };

  let view = { scale: ART, width: 0, height: 0 };
  scene.onFrame((ms, v) => {
    view = v;
    floor.clear();
    marks.clear();
    const me = state.me.peek();
    label();
    if (!me) return;
    const now = performance.now();
    const pos = { ...me.shown, level: v.centre.level };
    if (v.centre.level < 0 && air.peek().water > 2) flood(pos, air.peek().water);
    const job = digging.peek();
    if (job && v.centre.level < 0 && rockAt(state.tile(job.x, job.y)?.ground)) {
      cracks(job, (state.now() - job.startedAt) / Math.max(job.endsAt - job.startedAt, 1));
      strike(job, ms);
    } else if (job) strike(job, ms);
    warnings = warnings.filter((w) => w.until > now);
    for (const w of warnings) {
      if (now < w.next || w.pos.level !== v.centre.level) continue;
      w.next = now + { dust: 420, creak: 260, cracks: 110 }[w.sign];
      on((at) => scene.burst({ x: at.x, y: at.y - 0.6 }, { color: DUST, count: w.sign === 'cracks' ? 5 : 3, speed: 14, ms: 700, size: w.sign === 'cracks' ? 3 : 2 }), w.pos, w.radius, 2);
    }
    const heard = echo.peek();
    if (heard && heard.until < now) echo.value = undefined;
    else if (heard && Math.hypot(deltaX(heard.from.x, me.shown.x), heard.from.y - me.shown.y) < 12) wedges(heard);
    if (veil > 0) {
      marks.rect(-v.width, -v.height, v.width * 2, v.height * 2).fill({ color: 0x5f7a80, alpha: Math.ceil(veil * 4) / 4 * 0.55 });
      veil -= ms / 1400;
    }
  });
}
