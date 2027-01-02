import { content } from '@bml/content';
import { type ServerMessages, type StructureDef, type Vec, deltaX, distance, footprint, wrapX } from '@bml/shared';
import { PATTERNS, RAMPS, TINTS } from '@bml/shared/rules/f-art/index';
import type { Blueprint } from '@bml/shared/rules/q-homes/blueprint';
import { layerOf, movable, placing, stands } from '@bml/shared/rules/q-homes/placing';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { Container, Graphics, Sprite } from 'pixi.js';
import type { ClientContext, ClientEntity, Params } from '../../core/api.ts';
import { Button, Tabs } from '../../core/kit.tsx';
import { type Sketch, settled, sketch, stretch, unfold } from './drawing.ts';
import { type Model, corner, defOf } from './model.ts';

const ART = 32;
const [GOOD, BAD] = [0xe0eee6, 0xe9805a];
/** With the mouse still for so long, one aims by walking. */
const STILL_MS = 2000;
/** Tiles from the hand, as the server counts them. */
const [PUT_REACH, MOVE_REACH, COVER_REACH] = [5, 7, 9];
const MAX_TILES = 64;
const PLAN_SIDE = 24;
const FAMILY: readonly StructureDef['category'][] = ['wall', 'door', 'window', 'roof', 'stair'];
/** Made of planks on the spot, without a piece to carry. */
const LOOSE = new Set<StructureDef['category']>(['storage', 'bed', 'light', 'workshop']);
const PAINTED = new Set<StructureDef['category']>(['wall', 'door', 'window', 'roof', 'floor', 'furniture', 'decor', 'bed', 'storage', 'light']);
const COVERINGS = content.items.list.filter((i) => i.tags?.includes('covering'));
const TABS = ['pieces', 'walls', 'floors', 'colours', 'plans'] as const;

/** What the hand holds. */
type Tool =
  | { do: 'none' }
  | { do: 'piece'; def: StructureDef; rot: number; /** First corner of a row */ from?: Vec | undefined }
  | { do: 'move'; id: number; def: StructureDef; rot: number }
  | { do: 'cover'; item: number; from?: Vec | undefined }
  | { do: 'paint'; tint: number; pattern: number }
  | { do: 'copy'; from?: Vec | undefined; to?: Vec | undefined }
  | { do: 'plan'; plan: ServerMessages['home.plans']['list'][number]; rot: number };
/** Walls and roofs go up between two corners, as floors are laid. */
const inRows = (def: StructureDef): boolean => def.size.w === 1 && def.size.h === 1 && !def.opens && (def.category === 'wall' || !!def.roof);
type Why = { key: string; params?: Params };

/** The crate at the thumb: one takes, one touches the place, one puts down. */
export function edit(ctx: ClientContext, m: Model) {
  const { t } = ctx;
  const tab = signal<string>('pieces');
  const tool = signal<Tool>({ do: 'none' });
  const refused = signal<Why | undefined>(undefined);
  const undo = signal(0);
  const plans = signal<ServerMessages['home.plans']['list']>([]);
  /** What each plan looks like, asked when it is first held. */
  const drawings = new Map<number, ServerMessages['home.plan']>();
  /** Where the last thing was put down: a second touch on the button does not pick it up again. */
  const laid = signal<Vec | undefined>(undefined);
  const on = m.arranging;
  /** What the hand is over. */
  const over = signal<ClientEntity | undefined>(undefined);
  const aim = signal<Vec>({ x: 0, y: 0 });
  let aimed: 'walk' | 'mouse' | 'finger' = 'walk';
  let heading: Vec = { x: 0, y: 1 };
  let [moved, before] = [0, undefined as Vec | undefined];
  ctx.on('home.edit', (e) => {
    undo.value = e.undo;
    if (!e.on && on.peek()) ctx.send('home.edit', { on: true });
  });
  ctx.on('home.plans', ({ list }) => void (plans.value = list));
  ctx.on('home.plan', (d) => void drawings.set(d.plan, d));

  // ---- In and out ------------------------------------------------------------------------------------------------------
  function start(first: Tool = { do: 'none' }): void {
    if (!ctx.state.playing.peek()) return;
    const sheet = ctx.ui.opened.peek();
    ctx.ui.close();
    const dir = ((ctx.state.me.peek()?.comps.dir ?? 64) / 128) * Math.PI;
    heading = { x: Math.cos(dir), y: Math.sin(dir) };
    aimed = 'walk';
    tool.value = first;
    if (first.do === 'move') [aim.value, aimed] = [corner(ctx.state.entities.get(first.id)!), 'finger'];
    // Once the sheet has given the focus back to its button, which the crate then hides.
    if (sheet) setTimeout(show);
    else show();
  }
  /** What had the focus before the crate. */
  let opener: Element | null = null;
  function show(): void {
    if (on.peek() || !ctx.state.playing.peek()) return;
    opener = document.activeElement;
    ctx.send('home.edit', { on: true });
    on.value = tab.peek();
    ctx.sound.cue('home.crate.open');
  }
  function stop(): void {
    if (!on.peek()) return;
    on.value = undefined;
    tool.value = { do: 'none' };
    if (ctx.state.connection.peek() === 'online') ctx.send('home.edit', { on: false });
    ctx.sound.cue('home.crate.shut');
  }
  tab.subscribe((id) => {
    if (on.peek()) on.value = id;
    tool.value = { do: 'none' };
  });
  /** The world slides up to make room for the crate: the scene only measures it again when told. */
  const measure = (): void => void dispatchEvent(new Event('resize'));
  const height = new ResizeObserver(measure);
  on.subscribe((open) => {
    document.documentElement.classList.toggle('is-homing', !!open);
    if (!open) setTimeout(measure);
  });
  ctx.state.playing.subscribe((playing) => void (playing || stop()));
  ctx.state.connection.subscribe((c) => void (c === 'online' || stop()));
  ctx.ui.opened.subscribe((id) => void (id && stop()));
  const hold = (next: Tool): void => {
    tool.value = next;
    laid.value = undefined;
    if (next.do === 'plan' && !drawings.has(next.plan.id)) ctx.send('home.plan.look', { plan: next.plan.id });
    ctx.sound.cue('ui.move');
  };

  // ---- What the thumb does ---------------------------------------------------------------------------------------------
  const spriteOf = (def: StructureDef): string => def.sprite ?? `structures.${def.key}`;
  const isDrawn = (sprite: string): boolean => ctx.sprites.get(sprite) !== ctx.sprites.get('fx.missing');
  /** What looks the same from the side does not turn. */
  const turnsOver = (def: StructureDef): boolean => isDrawn(`${spriteOf(def)}.r`);
  const turns = (now: Tool): boolean => now.do === 'plan' || ((now.do === 'piece' || now.do === 'move') && (now.def.size.w !== now.def.size.h || turnsOver(now.def)));
  const turn = (): void => {
    const now = tool.peek();
    if (!turns(now)) return;
    // A piece has a front and a side. A house has four.
    if (now.do === 'plan') hold({ ...now, rot: (now.rot + 1) % 4 });
    else if (now.do === 'piece' || now.do === 'move') hold({ ...now, rot: now.rot % 2 ? 0 : 1 });
  };
  const back = (): void => {
    if (!undo.peek()) return ctx.sound.cue('ui.refuse');
    ctx.send('home.undo', {});
    tool.value = { do: 'none' };
    ctx.sound.cue('home.undo');
  };
  const store = (): void => {
    const now = tool.peek();
    const id = now.do === 'move' ? now.id : now.do === 'none' && fixed(over.peek()) ? over.peek()!.id : undefined;
    if (id === undefined) return;
    ctx.send('build.remove', { entity: id });
    ctx.sound.cue('build.remove', { at: aim.peek() });
    tool.value = { do: 'none' };
  };
  /** Mine to take down, and nothing one carries: a wall, a door, a roof. */
  const fixed = (e: ClientEntity | undefined): boolean => e?.comps.build?.owner !== undefined && !movable(defOf(e)!);
  /** Takes what stands there. */
  function take(e: ClientEntity | undefined): void {
    const def = defOf(e);
    if (!e || !def || !movable(def)) return;
    hold({ do: 'move', id: e.id, def, rot: e.comps.build?.rot ?? 0 });
    [aim.value, aimed] = [corner(e), 'finger'];
  }
  const area = (a: Vec, b: Vec): { x: number; y: number; w: number; h: number } => {
    const dx = deltaX(a.x, b.x);
    return { x: wrapX(a.x + Math.min(dx, 0)), y: Math.min(a.y, b.y), w: Math.abs(dx) + 1, h: Math.abs(a.y - b.y) + 1 };
  };
  /** The row between the first corner and the hand. */
  const row = (now: Tool & { do: 'piece' }, from: Vec): ReturnType<typeof stretch> => stretch(now.def, area(from, aim.peek()), m.probe.encloses, (x, y) => !!m.tile(x, y)?.object?.toggles || m.at(x, y).some((e) => defOf(e)?.opens));
  /** What of it is still to build. */
  const toBuild = (def: StructureDef, tiles: readonly Vec[]): Vec[] => tiles.filter((t) => (def.roof ? !m.tile(t.x, t.y)?.ground?.cover && !m.at(t.x, t.y).some((e) => defOf(e)?.roof) : !m.probe.encloses(t.x, t.y)));
  const misplaced = (def: StructureDef, tiles: readonly Vec[], level: number): (string | undefined)[] => {
    const site = m.site();
    return tiles.map((t) => stands(def, wrapX(t.x), t.y, 0, level, site));
  };
  const put = (): void => {
    tool.value = { do: 'none' };
    laid.value = aim.peek();
  };
  /** Does what the hand is for, there. */
  function act(): void {
    const now = tool.peek();
    const at = aim.peek();
    const to = { x: wrapX(at.x), y: at.y };
    if (now.do === 'none') return laid.peek() && same(laid.peek()!, at) ? undefined : take(over.peek());
    if (refused.peek()) return ctx.sound.cue('ui.refuse');
    const sound = (): void => ctx.sound.cue('build.place', { at });
    if (now.do === 'piece' && inRows(now.def)) {
      if (!now.from) return hold({ ...now, from: to });
      ctx.send('home.build', { structure: now.def.id, rot: now.rot, tiles: toBuild(now.def, row(now, now.from).tiles) });
      sound();
      tool.value = { ...now, from: undefined };
    } else if (now.do === 'piece') {
      ctx.send('build.place', { structure: now.def.id, ...to, rot: now.rot });
      sound();
      if (m.times(now.def) <= 1) put();
    } else if (now.do === 'move') {
      ctx.send('home.move', { entity: now.id, ...to, rot: now.rot });
      sound();
      put();
    } else if (now.do === 'paint') {
      const e = over.peek();
      if (!e) return;
      const wall = defOf(e)!.category === 'wall';
      ctx.send('home.paint', { entity: e.id, paint: { tint: now.tint, pattern: wall ? now.pattern : 0 } });
      ctx.sound.cue('home.paint', { at });
    } else if (now.do === 'cover') {
      if (!now.from) return hold({ ...now, from: to });
      const { x, y, w, h } = area(now.from, to);
      ctx.send('home.cover', { item: now.item, tiles: Array.from({ length: w * h }, (_, i) => ({ x: wrapX(x + (i % w)), y: y + Math.floor(i / w) })) });
      sound();
      tool.value = { ...now, from: undefined };
    } else if (now.do === 'copy') {
      if (!now.from) hold({ ...now, from: to });
      else if (!now.to) hold({ ...now, to });
    } else {
      ctx.send('home.plan.apply', { plan: now.plan.id, ...to, rot: now.rot });
      sound();
      put();
    }
  }
  const KEYS: Record<string, () => void> = {
    KeyE: act, KeyF: turn, KeyR: store,
    Escape: () => (tool.peek().do === 'none' ? stop() : hold({ do: 'none' })),
  };
  // Before the others: they would open the door next to it.
  addEventListener('keydown', (e) => {
    if (!on.peek() || (e.target as HTMLElement).matches?.('input, textarea')) return;
    const run = e.ctrlKey || e.metaKey ? (e.key.toLowerCase() === 'z' ? back : undefined) : e.altKey ? undefined : KEYS[e.code];
    if (!run) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) run();
  }, { capture: true });
  /** A mouse shows its place before it clicks; a finger only once it has touched. */
  let finger = false;
  addEventListener('pointerdown', (e) => void (finger = e.pointerType !== 'mouse'), { capture: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && e.target instanceof HTMLCanvasElement) [aimed, moved] = ['mouse', performance.now()];
  });

  // ---- Where -----------------------------------------------------------------------------------------------------------
  const sizeOf = (now: Tool): { w: number; h: number } => {
    const size = now.do === 'piece' || now.do === 'move' ? now.def.size : now.do === 'plan' ? now.plan : { w: 1, h: 1 };
    return 'rot' in now && now.rot % 2 ? { w: size.h, h: size.w } : { w: size.w, h: size.h };
  };
  const around = (p: Vec): Vec => {
    const { w, h } = sizeOf(tool.peek());
    return pulled({ x: Math.floor(p.x) - ((w - 1) >> 1), y: Math.floor(p.y) - ((h - 1) >> 1) });
  };
  /** Kept while nothing changes: a house is judged wall by wall. */
  const kept = { paper: { key: '', plan: undefined as Blueprint | undefined }, pull: { key: '', at: { x: 0, y: 0 } }, sketch: { key: '', drawn: undefined as Sketch | undefined } };
  function paper(now: Tool & { do: 'plan' }): Blueprint | undefined {
    const drawing = drawings.get(now.plan.id);
    const key = `${now.plan.id} ${now.rot} ${!!drawing}`;
    if (kept.paper.key !== key) kept.paper = { key, plan: drawing && unfold(drawing, now.plan, now.rot) };
    return kept.paper.plan;
  }
  /** A plan falls on the house it began. */
  function pulled(at: Vec): Vec {
    const now = tool.peek();
    const plan = now.do === 'plan' ? paper(now) : undefined;
    if (!plan) return at;
    const key = `${kept.paper.key} ${at.x} ${at.y} ${ctx.state.revision.peek()}`;
    if (kept.pull.key !== key) kept.pull = { key, at: settled(plan, at, m) };
    return kept.pull.at;
  }
  function sketched(now: Tool & { do: 'plan' }): Sketch | undefined {
    const plan = paper(now);
    const me = m.here();
    if (!plan || !me) return undefined;
    const at = aim.peek();
    const key = `${kept.paper.key} ${at.x} ${at.y} ${me.level} ${ctx.state.revision.peek()}`;
    if (kept.sketch.key !== key) kept.sketch = { key, drawn: sketch(plan, at, me.level, m) };
    return kept.sketch.drawn;
  }
  const same = (a: Vec, b: Vec): boolean => a.x === b.x && a.y === b.y;
  ctx.onTap(60, (to) => {
    if (!on.peek()) return false;
    const now = tool.peek();
    const at = around(to);
    const again = !finger || same(at, aim.peek());
    aim.value = at;
    look();
    // What can be undone in one touch is done in one touch. What one carries is first shown in its place.
    laid.value = undefined;
    if (now.do === 'none' || now.do === 'paint' || now.do === 'cover' || now.do === 'copy' || (now.do === 'piece' && inRows(now.def)) || again) {
      act();
      if (finger) aimed = 'finger';
    } else aimed = 'finger';
    return true;
  });
  /** The dearest first, and no more than a hand has fingers. */
  const lack = (cost: Iterable<readonly [item: string, qty: number]>): string | undefined => {
    const list = [...cost].map(([item, qty]) => [item, qty - m.count(item)] as const).filter(([, n]) => n > 0).toSorted((a, b) => b[1] - a[1]);
    if (!list.length) return undefined;
    return list.slice(0, 4).map(([item, n]) => `${n} × ${ctx.name(content.items.get(item))}`).join(', ') + (list.length > 4 ? t('home.andMore') : '');
  };
  const lacking = (def: StructureDef, n = 1): string | undefined => lack(m.costOf(def).map(({ item, qty }) => [item, qty * n] as const));
  function judge(now: Tool, me: Vec & { level: number }): Why | undefined {
    const at = aim.peek();
    const { w, h } = sizeOf(now);
    const far = distance({ x: at.x + w / 2, y: at.y + h / 2 }, me);
    const no = (key: string): Why => ({ key: `home.no.${key}` });
    const e = over.peek();
    if (now.do === 'none') return undefined;
    if (now.do === 'copy') return now.from && !now.to && Math.max(area(now.from, at).w, area(now.from, at).h) > PLAN_SIDE ? { ...no('planSize'), params: { n: PLAN_SIDE } } : undefined;
    if (now.do === 'plan') {
      const why = me.level < 0 ? no('planUnder') : far > Math.max(w, h) / 2 + MOVE_REACH ? no('tooFar') : undefined;
      const stopped = why ? undefined : sketched(now)?.no;
      return why ?? (stopped ? { key: stopped } : undefined);
    }
    if (now.do === 'cover') {
      const tile = m.tile(at.x, at.y);
      const size = now.from && area(now.from, at);
      return far > COVER_REACH ? no('tooFar') : size && size.w * size.h > MAX_TILES ? { ...no('planSize'), params: { n: 8 } } : now.item && (!tile?.ground || tile.ground.water || tile.ground.solid) ? no('ground') : undefined;
    }
    if (now.do === 'paint') return !e ? undefined : far > MOVE_REACH ? no('tooFar') : e.comps.build?.owner === undefined ? no('map') : !PAINTED.has(defOf(e)!.category) ? no('paint') : undefined;
    if (now.do === 'move') {
      const moved = ctx.state.entities.get(now.id);
      if (!moved) return undefined;
      if (moved.comps.build?.owner === undefined) return no('map');
    } else {
      const short = lacking(now.def);
      if (short) return { ...no('materials'), params: { cost: short } };
    }
    if (now.do === 'piece' && inRows(now.def)) {
      const todo = now.from ? toBuild(now.def, row(now, now.from).tiles) : [at];
      const size = now.from && area(now.from, at);
      if (size && size.w * size.h > PLAN_SIDE ** 2) return { ...no('planSize'), params: { n: PLAN_SIDE } };
      if (todo.length > MAX_TILES) return { ...no('rowMany'), params: { n: MAX_TILES } };
      if (todo.some((t) => distance({ x: t.x + 0.5, y: t.y + 0.5 }, me) > MOVE_REACH)) return no('tooFar');
      if (!todo.length) return now.def.roof ? no('roofed') : no('taken');
      // One that has its place is enough: the others are crossed out.
      const bad = now.from ? misplaced(now.def, todo, me.level) : [];
      return bad.length && bad.every(Boolean) ? { key: bad[0]! } : undefined;
    }
    if (far > (now.do === 'move' ? MOVE_REACH : PUT_REACH)) return no('tooFar');
    const key = placing(now.def, wrapX(at.x), at.y, now.rot, me.level, m.site(now.do === 'move' ? now.id : undefined));
    return key ? { key } : undefined;
  }
  function look(): void {
    const me = m.here();
    if (!me) return;
    const e = m.touched(aim.peek().x, aim.peek().y);
    if (over.peek() !== e) over.value = e;
    const why = judge(tool.peek(), me);
    if (why?.key !== refused.peek()?.key || why?.params?.cost !== refused.peek()?.params?.cost) refused.value = why;
  }

  // ---- On the ground ---------------------------------------------------------------------------------------------------
  const layer = ctx.scene.layer(260);
  const shape = new Sprite();
  shape.anchor.set(0.5, 1);
  const frame = new Graphics();
  /** The house of a plan, drawn where it would stand. Its roofs are only marked: one looks inside. */
  const house = new Container();
  let drawnHouse: Sketch | undefined;
  layer.addChild(house, frame, shape);
  function onPaper(drawn: Sketch, at: Vec, scale: number): void {
    const origin = ctx.scene.toScreen(at);
    house.visible = true;
    house.position.set(Math.round(origin.x), Math.round(origin.y));
    house.scale.set(scale / ART);
    if (drawnHouse === drawn) return;
    drawnHouse = drawn;
    for (const old of house.removeChildren()) old.destroy();
    const walls = new Set(drawn.pieces.flatMap((p) => (p.def.encloses ? [`${p.x},${p.y}`] : [])));
    for (const p of drawn.pieces) {
      if (p.there) continue;
      const roof = layerOf(p.def) === 'roof';
      if (roof) {
        house.addChild(new Graphics().rect((p.x - at.x) * ART, (p.y - at.y) * ART, ART, ART).fill({ color: GOOD, alpha: 0.07 }));
        continue;
      }
      const key = spriteOf(p.def);
      const side = p.rot % 2 && turnsOver(p.def) ? '.r' : p.def.encloses && walls.has(`${p.x},${p.y + 1}`) ? '.top' : '';
      const [w, h] = p.rot % 2 ? [p.def.size.h, p.def.size.w] : [p.def.size.w, p.def.size.h];
      const s = new Sprite({ texture: ctx.sprites.get(side === '.top' && !isDrawn(`${key}.top`) ? key : key + side), anchor: { x: 0.5, y: 1 }, alpha: p.no ? 0.45 : 0.65, tint: p.no ? BAD : 0xffffff });
      s.position.set((p.x - at.x + w / 2) * ART, (p.y - at.y + h) * ART);
      house.addChild(s);
    }
  }
  ctx.scene.onFrame((_ms, view) => {
    frame.clear();
    const open = on.peek();
    shape.visible = house.visible = false;
    if (!open) return;
    const now = tool.peek();
    const here = { x: view.centre.x, y: view.centre.y };
    const size = sizeOf(now);
    if (now.do === 'move' && !ctx.state.entities.has(now.id)) tool.value = { do: 'none' };
    if (before) {
      const far = distance(before, here);
      if (far > 0.02 && far < 2) heading = { x: deltaX(before.x, here.x) / far, y: (here.y - before.y) / far };
      if (far > 0.02 && (aimed === 'finger' ? distance(aim.peek(), here) > MOVE_REACH : performance.now() - moved > STILL_MS)) aimed = 'walk';
    }
    before = here;
    const p = aimed === 'mouse' ? ctx.scene.pointer() : undefined;
    const far = 0.9 + Math.max(size.w, size.h) / 2;
    const next = p ? around(p) : aimed === 'walk' ? { x: Math.floor(here.x + heading.x * far - (size.w - 1) / 2), y: Math.floor(here.y + heading.y * far - (size.h - 1) / 2) } : aim.peek();
    if (!same(next, aim.peek())) aim.value = next;
    look();
    const at = aim.peek();
    const why = refused.peek();
    const box = (x: number, y: number, w: number, h: number, fill: number, line: number, bad = !!why): void => {
      const a = ctx.scene.toScreen({ x, y });
      const [px, py] = [Math.round(a.x), Math.round(a.y)];
      const [pw, ph] = [Math.round(w * view.scale), Math.round(h * view.scale)];
      const color = bad ? BAD : GOOD;
      frame.rect(px, py, pw, ph).fill({ color, alpha: fill });
      // Corners, as one marks a place on a sheet.
      const c = Math.min(pw, ph) * 0.28;
      for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const [cx, cy] = [px + sx * pw, py + sy * ph];
        frame.moveTo(cx + (sx ? -c : c), cy).lineTo(cx, cy).lineTo(cx, cy + (sy ? -c : c));
      }
      frame.stroke({ width: line, color });
      // Crossed out: one reads it without the colour.
      if (bad) frame.moveTo(px + pw * 0.3, py + ph * 0.3).lineTo(px + pw * 0.7, py + ph * 0.7).moveTo(px + pw * 0.7, py + ph * 0.3).lineTo(px + pw * 0.3, py + ph * 0.7).stroke({ width: line, color });
    };
    const e = over.peek();
    if (now.do === 'none' || now.do === 'paint') {
      const def = defOf(e);
      const [c, rot] = [e ? corner(e) : at, e?.comps.build?.rot ?? 0];
      box(c.x, c.y, (rot % 2 ? def?.size.h : def?.size.w) ?? 1, (rot % 2 ? def?.size.w : def?.size.h) ?? 1, e ? 0.16 : 0.06, 2);
      return;
    }
    if (now.do === 'cover' || now.do === 'copy') {
      const a = now.from ? area(now.from, now.do === 'copy' && now.to ? now.to : at) : { ...at, w: 1, h: 1 };
      box(a.x, a.y, a.w, a.h, 0.16, 2);
      return;
    }
    if (now.do === 'plan') {
      const drawn = sketched(now);
      box(at.x, at.y, size.w, size.h, drawn ? 0 : 0.12, 3);
      if (drawn) onPaper(drawn, at, view.scale);
      for (const p of drawn?.pieces ?? []) if (p.no) for (const q of footprint(p.x, p.y, p.def.size, p.rot)) box(q.x, q.y, 1, 1, 0.16, 2, true);
      return;
    }
    if (now.do === 'piece' && inRows(now.def) && now.from) {
      const { tiles, door } = row(now, now.from);
      const todo = toBuild(now.def, tiles);
      const bad = why ? [] : misplaced(now.def, todo, m.here()?.level ?? 0);
      todo.forEach((q, i) => box(q.x, q.y, 1, 1, 0.2, 2, !!why || (!now.def.roof && !!bad[i])));
      // The place of the door, left open: a threshold, and nothing on it.
      if (door) {
        const a = ctx.scene.toScreen({ x: door.x, y: door.y + 0.5 });
        frame.moveTo(Math.round(a.x + view.scale * 0.2), Math.round(a.y)).lineTo(Math.round(a.x + view.scale * 0.8), Math.round(a.y)).stroke({ width: 2, color: GOOD, alpha: 0.7 });
      }
      return;
    }
    for (const tile of footprint(at.x, at.y, now.def.size, now.rot)) box(tile.x, tile.y, 1, 1, 0.16, 2);
    const key = spriteOf(now.def);
    const texture = ctx.sprites.get(now.rot % 2 && turnsOver(now.def) ? `${key}.r` : key);
    if (shape.texture !== texture) shape.texture = texture;
    const foot = ctx.scene.toScreen({ x: at.x + size.w / 2, y: at.y + size.h });
    shape.visible = true;
    shape.position.set(Math.round(foot.x), Math.round(foot.y));
    shape.scale.set(view.scale / ART);
    shape.alpha = why ? 0.5 : 0.9;
    shape.tint = why ? BAD : 0xffffff;
  });

  // ---- At the thumb ----------------------------------------------------------------------------------------------------
  const Pick = ({ id, sprite, color, name, end, chosen, faded, run }: { id: string | number; sprite?: string; color?: string; name: string; end?: ComponentChildren; chosen: boolean; faded?: boolean; run: () => void }) => (
    <button key={id} type="button" class={`crate-pick${faded ? ' crate-faded' : ''}`} aria-pressed={chosen} aria-label={name} title={name} onClick={run}>
      {sprite && <canvas key={sprite} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, sprite))} />}
      {color && <i aria-hidden="true" style={{ background: color }} />}
      {end !== undefined && <b>{end}</b>}
    </button>
  );
  const pickPiece = (def: StructureDef, sprite: string) => {
    const now = tool.value;
    const n = m.times(def);
    return <Pick id={def.id} sprite={sprite} name={ctx.name(def)} end={n || undefined} faded={!n} chosen={now.do === 'piece' && now.def === def} run={() => hold({ do: 'piece', def, rot: 0 })} />;
  };
  const Tray = ({ empty, children }: { empty?: string | false | undefined; children?: ComponentChildren }) => <div class="crate-tray">{empty ? <p class="crate-empty">{empty}</p> : children}</div>;
  const Pieces = () => {
    void ctx.state.containers.value;
    const list = content.items.list.flatMap((i) => (i.places && m.count(i.key) ? [[content.structures.get(i.places)!, `items.${i.key}`] as const] : []));
    const loose = content.structures.list.filter((d) => LOOSE.has(d.category) && d.cost.length && !content.items.get(d.key)?.places && m.times(d) > 0).map((d) => [d, d.sprite ?? `structures.${d.key}`] as const);
    const all = [...list, ...loose];
    return <Tray empty={!all.length && t('home.none.pieces')}>{all.map(([d, sprite]) => pickPiece(d, sprite))}</Tray>;
  };
  const Walls = () => {
    void ctx.state.containers.value;
    const all = content.structures.list.filter((d) => FAMILY.includes(d.category) && m.costOf(d).length).toSorted((a, b) => +!m.times(a) - +!m.times(b) || FAMILY.indexOf(a.category) - FAMILY.indexOf(b.category));
    return <Tray>{all.map((d) => pickPiece(d, d.sprite ?? `structures.${d.key}`))}</Tray>;
  };
  const Floors = () => {
    void ctx.state.containers.value;
    const now = tool.value;
    const has = COVERINGS.filter((i) => m.count(i.key));
    return (
      <Tray>
        {has.map((i) => <Pick key={i.key} id={i.key} sprite={`items.${i.key}`} name={ctx.name(i)} end={m.count(i.key)} chosen={now.do === 'cover' && now.item === i.id} run={() => hold({ do: 'cover', item: i.id })} />)}
        <button type="button" class="crate-word" aria-pressed={now.do === 'cover' && !now.item} onClick={() => hold({ do: 'cover', item: 0 })}>{t('home.takeUp')}</button>
        {!has.length && <p class="crate-empty">{t('home.none.floors')}</p>}
      </Tray>
    );
  };
  const Colours = () => {
    void ctx.state.containers.value;
    const now = tool.value;
    const [tint, pattern] = now.do === 'paint' ? [now.tint, now.pattern] : [-1, 0];
    const has = TINTS.flatMap((c, i) => (!i || m.count(c.item!) ? [[c, i] as const] : []));
    return (
      <Tray>
        {has.map(([c, i]) => <Pick key={c.key} id={c.key} color={c.ramp ? `#${RAMPS[c.ramp][3]!.toString(16).padStart(6, '0')}` : 'repeating-linear-gradient(135deg, var(--muted) 0 2px, transparent 2px 7px)'} name={`${ctx.name(c)}`} end={c.item && m.count(c.item)} chosen={tint === i} run={() => hold({ do: 'paint', tint: i, pattern })} />)}
        {tint > 0 && <span class="crate-gap" aria-hidden="true" />}
        {tint > 0 && PATTERNS.map((p, i) => <button key={p.key} type="button" class="crate-word" aria-pressed={pattern === i} onClick={() => hold({ do: 'paint', tint, pattern: i })}>{ctx.name(p)}</button>)}
        {has.length < 2 && <p class="crate-empty">{t('home.none.colours')}</p>}
      </Tray>
    );
  };
  const Plans = () => {
    const now = tool.value;
    return (
      <Tray>
        <button type="button" class="crate-word" aria-pressed={now.do === 'copy'} onClick={() => hold({ do: 'copy' })}>{t('home.copy')}</button>
        {plans.value.map((p) => <button key={p.id} type="button" class="crate-word crate-plan" aria-pressed={now.do === 'plan' && now.plan.id === p.id} onClick={() => hold({ do: 'plan', plan: p, rot: 0 })}>{p.name}<small>{p.w} × {p.h}</small></button>)}
      </Tray>
    );
  };
  const CONTENT = { pieces: Pieces, walls: Walls, floors: Floors, colours: Colours, plans: Plans };
  function forget(now: Tool & { do: 'plan' }): void {
    void ctx.ui.confirm({ title: t('home.planForgetAsk', { name: now.plan.name }), text: t('home.planForgetText'), confirm: t('home.planForget'), cancel: t('home.leave'), danger: true }).then((yes) => {
      if (!yes) return;
      ctx.send('home.plan.delete', { plan: now.plan.id });
      tool.value = { do: 'none' };
    });
  }
  /** What one does next, in the words of the thing in hand. */
  function hint(now: Tool): { name: string | undefined; text: string } {
    const e = over.value;
    const say = (key: string, params?: Params): string => t(`home.hint.${key}`, params);
    if (now.do === 'none') return { name: defOf(e) && ctx.name(defOf(e)), text: say(!e ? 'none' : e.comps.build?.owner === undefined ? 'map' : fixed(e) ? 'fixed' : 'none') };
    if (now.do === 'piece' && inRows(now.def)) {
      if (!now.from) return { name: ctx.name(now.def), text: say(now.def.roof ? 'roof' : 'wall', { n: m.times(now.def) }) };
      const { tiles, door } = row(now, now.from);
      const n = toBuild(now.def, tiles).length;
      const short = lacking(now.def, n);
      return { name: ctx.name(now.def), text: `${say(short ? 'rowShort' : 'row', { ...area(now.from, aim.value), n, cost: short ?? '' })}${door ? ` ${say('door')}` : ''}` };
    }
    if (now.do === 'piece') return { name: ctx.name(now.def), text: m.times(now.def) > 1 ? say('piece', { n: m.times(now.def) }) : say('last') };
    if (now.do === 'move') return { name: ctx.name(now.def), text: say('move') };
    if (now.do === 'paint') return { name: ctx.name(TINTS[now.tint]), text: say('paint') };
    const size = (from: Vec, to: Vec = aim.value): Params => ({ w: area(from, to).w, h: area(from, to).h });
    if (now.do === 'cover') return { name: now.item ? ctx.name(content.items.byId(now.item)) : t('home.takeUp'), text: now.from ? say('other', size(now.from)) : say('corner') };
    if (now.do === 'copy') return { name: t('home.copy'), text: !now.from ? say('copy') : say(now.to ? 'name' : 'other', size(now.from, now.to)) };
    const known = sketched(now)?.cost;
    const missing = lack(known ?? now.plan.cost.flatMap(({ item, qty }) => (content.items.byId(item) ? [[content.items.byId(item)!.key, qty] as const] : [])));
    return { name: now.plan.name, text: say(missing ? 'plan' : 'planReady', { ...sizeOf(now), cost: missing ?? '' }) };
  }
  const label = (now: Tool): string | undefined => {
    if (now.do === 'none') return over.value?.comps.build?.owner !== undefined && !fixed(over.value) && !(laid.value && same(laid.value, aim.value)) ? 'home.take' : undefined;
    if (now.do === 'piece' && inRows(now.def)) return now.from ? 'home.raise' : 'home.start';
    if (now.do === 'move') return 'home.put';
    if (now.do === 'paint') return 'home.paintIt';
    if (now.do === 'cover') return !now.from ? 'home.start' : now.item ? 'home.lay' : 'home.takeUp';
    return now.do === 'copy' ? (now.to ? undefined : now.from ? 'home.copyIt' : 'home.start') : 'home.put';
  };
  const measured = (section: HTMLElement | null): void => {
    height.disconnect();
    if (section) height.observe(section);
    section?.focus({ preventScroll: true });
    // Once the page is up to date: what it gives the focus to is hidden while one arranges.
    if (!section) setTimeout(() => document.activeElement === document.body && opener instanceof HTMLElement && opener.focus());
  };
  const Crate = () => {
    if (!on.value) return null;
    void ctx.state.revision.value;
    const now = tool.value;
    const why = refused.value;
    const { name, text } = hint(now);
    const touch = matchMedia('(pointer: coarse)').matches;
    const go = label(now);
    const key = (k: string) => !touch && <kbd>{k}</kbd>;
    return (
      <section class="crate" aria-label={t('home.edit')} aria-describedby="crate-say" tabIndex={-1} ref={measured}>
        <div class="crate-head">
          <p id="crate-say" class={why ? 'crate-say crate-no' : 'crate-say'} role="status">
            {name && <b>{name}</b>}
            <span>{why ? t(why.key, why.params) : text}</span>
          </p>
          <button type="button" class="more" onClick={stop}>{t('home.done')}</button>
        </div>
        {now.do === 'copy' && now.to ? (
          <form
            class="crate-name"
            onSubmit={(e) => {
              e.preventDefault();
              const name = (e.currentTarget.elements.namedItem('name') as HTMLInputElement).value.trim();
              if (!name) return;
              ctx.send('home.plan.save', { name, ...area(now.from!, now.to!) });
              tool.value = { do: 'none' };
            }}
          >
            <input name="name" aria-label={t('home.planName')} placeholder={t('home.planName')} maxLength={24} autoComplete="off" required ref={(i) => void i?.focus()} />
            <Button tone="primary" type="submit">{t('home.planKeep')}</Button>
          </form>
        ) : (
          <div class="crate-body">
            <Tabs label={t('home.tray')} value={tab} tabs={TABS.map((id) => ({ id, title: t(`home.tab.${id}`), content: () => { const C = CONTENT[id]; return <C />; } }))} />
          </div>
        )}
        <div class="crate-hand">
          <button type="button" class="more" aria-disabled={!undo.value} onClick={back}>{t('home.undo')}{undo.value > 0 && ` ${undo.value}`}</button>
          {turns(now) && <button type="button" class="more" onClick={turn}>{t('home.turn')}{key('F')}</button>}
          {now.do === 'move' && <button type="button" class="more" onClick={store}>{t('home.bag')}{key('R')}</button>}
          {now.do === 'none' && fixed(over.value) && <button type="button" class="more crate-down" onClick={store}>{t('home.takeDown')}{key('R')}</button>}
          {now.do === 'plan' && <button type="button" class="more" onClick={() => forget(now)}>{t('home.planForget')}</button>}
          {go && <button type="button" class="main-action crate-go" aria-disabled={!!why} onClick={act}><span>{t(go)}</span>{key('E')}</button>}
        </div>
      </section>
    );
  };
  ctx.ui.hud('dock', { order: 0, component: Crate });
  return { start, stop, take: (e: ClientEntity) => { start(); take(e); } };
}
