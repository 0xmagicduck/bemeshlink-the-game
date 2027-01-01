import { content } from '@bml/content';
import { type Goods, type PartialComponents, type Pos, type StructureDef, TILE_ZOOM, ZONE_ZOOM, distance, reaches, tileKey, wrapX } from '@bml/shared';
import { PATTERNS, TINTS } from '@bml/shared/rules/f-art/index';
import { movable } from '@bml/shared/rules/q-homes/placing';
import { type Blueprint, MAX_PLANS, PLAN_TILES_MAX, turned } from '@bml/shared/rules/q-homes/blueprint';
import type { Entity, Player } from '../../core/api.ts';
import { EDIT_REACH, type Home, type Memory, centreOf, defOf, tilesOf } from './home.ts';

const MAX_STEPS = 50;
/** One may turn back on what one did from the other side of the room, or from the floor below. */
const UNDO_REACH = 16;
const COVER_REACH = 9;
const PAINTED = new Set<StructureDef['category']>(['wall', 'door', 'window', 'roof', 'floor', 'furniture', 'decor', 'bed', 'storage', 'light']);

type Spot = { at: Pos; rot: number };
type Look = Pick<PartialComponents, 'paint' | 'display' | 'label'>;
/** What to do to come back. Each goes through the same doors as the way out: nothing is ever given that was not taken. */
type Step =
  | { do: 'move'; id: number; to: Spot }
  | { do: 'take'; id: number }
  | ({ do: 'place'; was: number; def: number; look: Look } & Spot)
  | { do: 'paint'; id: number; paint: PartialComponents['paint']; dye?: number }
  | { do: 'display'; id: number; display: PartialComponents['display'] }
  | { do: 'cover'; tiles: Pos[]; item: number }
  | { do: 'all'; steps: Step[] };

/** Editing mode: move, turn, paint, lay, hang, copy, and go back. */
export function edit(h: Home): void {
  const { ctx } = h;
  const editing = new Map<number, Step[]>();
  const tell = (p: number): void => void ctx.send(p, 'home.edit', { on: editing.has(p), undo: editing.get(p)?.length ?? 0 });
  /** Gathers the steps of one gesture. */
  let batch: Step[] | undefined;
  function done(p: number, step: Step): void {
    if (batch) return void batch.push(step);
    const steps = editing.get(p);
    if (!steps) return;
    steps.push(step);
    if (steps.length > MAX_STEPS) steps.shift();
    tell(p);
  }
  const together = (p: number, run: () => void): void => {
    const steps: Step[] = (batch = []);
    try {
      run();
    } finally {
      batch = undefined;
    }
    if (steps.length) done(p, steps.length === 1 ? steps[0]! : { do: 'all', steps });
  };
  for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => void editing.delete(player));
  // Another process holds him now, and knows nothing of his crate: the browser opens it again.
  for (const here of ['player.arrived', 'player.connected'] as const) ctx.events.on(here, ({ player }) => tell(player));
  ctx.onReset(() => editing.clear());
  ctx.intent('home.edit', (p, { on }) => {
    if (on && !editing.has(p.id)) {
      editing.set(p.id, []);
      void tellPlans(p.id);
    } else if (!on) editing.delete(p.id);
    tell(p.id);
  });

  // ---- Put down, taken away ------------------------------------------------------------------------------------------
  const spotOf = (e: Entity): Spot => ({ at: { x: Math.floor(e.pos.x), y: Math.floor(e.pos.y), level: e.pos.level }, rot: e.comps.build?.rot ?? 0 });
  const lookOf = ({ paint, display, label }: PartialComponents): Look => ({ ...(paint && { paint }), ...(display && { display }), ...(label && { label }) });
  ctx.events.on('structure.built', ({ entity, by }) => {
    if (by !== undefined && !undoing && (batch || editing.has(by))) done(by, { do: 'take', id: entity });
  });
  const leaving = new Map<number, Step>();
  ctx.guard('structure.remove', (p, e) => {
    if (editing.has(p.id)) leaving.set(e.id, { do: 'place', was: e.id, def: e.def, look: lookOf(e.comps), ...spotOf(e) });
    return undefined;
  });
  ctx.events.on('structure.removed', ({ entity, by, destroyed }) => {
    const step = leaving.get(entity);
    leaving.clear();
    if (step && by !== undefined && !destroyed && !undoing) done(by, step);
  });

  // ---- Move ----------------------------------------------------------------------------------------------------------
  function move(p: Player, e: Entity, { at, rot }: Spot, reach: number): string | undefined {
    const def = defOf(e)!;
    if (!movable(def)) return 'home.no.fixed';
    if (!reaches(p.pos, centreOf(def, at, rot), reach)) return 'error.tooFar';
    const why = h.refusal(p, def, at, rot, e);
    if (why) return why;
    // Towards another process it would leave with what it holds: it stays on its side.
    if (!ctx.entities.move(e, { x: at.x + 0.5, y: at.y + 0.5 })) return 'error.acrossBorder';
    if ((e.comps.build?.rot ?? 0) !== rot) ctx.entities.set(e, { build: { ...e.comps.build!, rot } });
    ctx.events.emit('structure.changed', { entity: e.id });
    return undefined;
  }
  ctx.intent('home.move', (p, { entity, x, y, rot }) => {
    const e = h.mine(p, entity);
    if (!e) return;
    const from = spotOf(e);
    const why = move(p, e, { at: { x, y, level: p.pos.level }, rot: rot % 4 }, EDIT_REACH);
    if (why) return h.warn(p, why);
    done(p.id, { do: 'move', id: e.id, to: from });
  });

  // ---- Paint ---------------------------------------------------------------------------------------------------------
  ctx.intent('home.paint', (p, { entity, paint }) => {
    const e = h.mine(p, entity);
    if (!e) return;
    const def = defOf(e)!;
    const tint = TINTS[paint.tint];
    if (!tint || !PATTERNS[paint.pattern] || !PAINTED.has(def.category) || (paint.pattern && def.category !== 'wall')) return h.warn(p, 'home.no.paint');
    const before = e.comps.paint;
    if ((before?.tint ?? 0) === paint.tint && (before?.pattern ?? 0) === paint.pattern) return;
    const dye = tint.item ? content.items.need(tint.item) : undefined;
    // The pattern alone is drawn with what is already on the wall.
    const pays = dye && before?.tint !== paint.tint;
    if (pays && !ctx.inventory.take(p, [{ item: dye.id, qty: 1 }])) return h.short(p, dye, 1);
    ctx.entities.set(e, { paint });
    done(p.id, { do: 'paint', id: e.id, paint: before, ...(pays && { dye: dye.id }) });
  });

  // ---- Floors --------------------------------------------------------------------------------------------------------
  /** Lays a covering, one for each tile, or takes up what was laid with item 0. Gives back what was there. */
  function cover(p: Player, item: number, tiles: readonly Pos[], back = false): { laid: Pos[]; before: number; why?: string } {
    const def = item ? content.items.byId(item) : undefined;
    const [open, inside] = [def && content.grounds.get(def.key), def && content.grounds.get(`${def.key}-in`)];
    if (item && (!def || !open?.covering || !inside)) return { laid: [], before: 0, why: 'error.gone' };
    const laid: Pos[] = [];
    let before = 0;
    let why: string | undefined;
    for (const t of tiles) {
      const centre = { x: t.x + 0.5, y: t.y + 0.5, level: t.level };
      const key = String(tileKey(t.x, t.y, t.level));
      const [now, zone] = [ctx.tiles.get(t.x, t.y, t.level), h.ground(t)];
      if (!now || !zone) why ??= 'error.acrossBorder';
      else {
        const ground = content.grounds.byId(now.ground);
        const old = zone.laid[key];
        if (old?.item === item || (!item && !old)) continue;
        const no = (back ? distance(p.pos, centre) > UNDO_REACH : !reaches(p.pos, centre, COVER_REACH) || !ctx.canPerceive(p, centre)) ? 'error.tooFar'
          : !ground || ground.water || ground.solid || (ground.unbuildable && !ground.cover && !old) ? 'home.no.ground'
          : content.objects.byId(now.object)?.encloses || content.objects.byId(now.object)?.leads ? 'home.no.object'
          : ctx.allowed('tile.change', p, centre);
        if (no) {
          why ??= no;
          continue;
        }
        if (def && !ctx.inventory.take(p, [{ item, qty: 1 }])) {
          h.short(p, def, 1);
          break;
        }
        const under = old?.under ?? now.ground;
        const roofed = !!content.grounds.byId(under)?.cover;
        if (item) zone.laid[key] = { under, item };
        else delete zone.laid[key];
        h.touch(t);
        ctx.tiles.set({ ...t, ground: item ? (roofed ? inside! : open!).id : under });
        if (old) h.hand(p, old.item, 1);
        // One undoes a row of the same kind: it is what the hand drew.
        before = old?.item ?? 0;
        laid.push(t);
      }
    }
    return { laid, before, ...(why && { why }) };
  }
  ctx.intent('home.cover', (p, { item, tiles }) => {
    together(p.id, () => {
      let why: string | undefined;
      for (const t of tiles) {
        const r = cover(p, item, [{ ...t, level: p.pos.level }]);
        if (r.laid.length) done(p.id, { do: 'cover', tiles: r.laid, item: r.before });
        why ??= r.why;
        // The bag is empty: once is enough to say it.
        if (!r.laid.length && !r.why && item && ctx.inventory.count(p, item) < 1) break;
      }
      if (why) h.warn(p, why);
    });
  });

  // ---- On the walls --------------------------------------------------------------------------------------------------
  const memory = (p: Player): Memory => ctx.data<Memory>(p, () => ({ bosses: [], sheets: [] }));
  const tellMemory = (p: Player): void => void ctx.send(p.id, 'home.memories', { bosses: memory(p).bosses.slice(-64), sheets: memory(p).sheets });
  ctx.events.on('player.connected', ({ player }) => {
    const p = ctx.players.get(player);
    if (p) tellMemory(p);
  });
  ctx.events.on('mob.killed', ({ mob, boss, killer }) => {
    const p = boss && killer !== undefined ? ctx.players.get(killer) : undefined;
    const id = (content.bosses.get(mob) ?? content.mobs.get(mob))?.id;
    if (!p || id === undefined || memory(p).bosses.includes(id)) return;
    memory(p).bosses.push(id);
    ctx.touch(p);
    tellMemory(p);
  });
  let walked = 0;
  ctx.system(950, () => {
    const t = performance.now();
    if (t < walked) return;
    walked = t + 5000;
    for (const p of ctx.players.list()) {
      if (p.pos.level !== 0) continue;
      const side = 2 ** (TILE_ZOOM - ZONE_ZOOM);
      const cell = Math.floor(p.pos.y / side) * 2 ** ZONE_ZOOM + Math.floor(p.pos.x / side);
      const m = memory(p);
      if (m.sheets.includes(cell)) continue;
      m.sheets.push(cell);
      if (m.sheets.length > MAX_SHEETS) m.sheets.shift();
      ctx.touch(p);
      tellMemory(p);
    }
  });
  type Shown = NonNullable<PartialComponents['display']>;
  /** What he shows is his: a card he was given, a beast he brought down, a sheet he walked, a page he can read. */
  async function checked(p: Player, d: Shown): Promise<Shown | undefined> {
    if (d.t === 'text') return { t: 'text', v: ctx.cleanText(d.v).trim().slice(0, 140) };
    if (d.t === 'trophy') return memory(p).bosses.includes(d.boss) ? d : undefined;
    if (d.t === 'sheet') return memory(p).sheets.includes(d.cell) ? d : undefined;
    if (d.t === 'fragment') return (await ctx.db.query('SELECT 1 FROM story_fragments WHERE player_id = $1 AND fragment = $2 AND readable', [p.id, d.fragment])).rowCount ? d : undefined;
    const row = (await ctx.db.query('SELECT * FROM contact_cards WHERE player_id = $1 AND id = $2', [p.id, d.card.id])).rows[0];
    return row && { t: 'card', card: { id: Number(row.id), callsign: row.callsign, at: Number(row.at), distance: row.distance, band: row.band, signal: { snr: row.snr, rssi: row.rssi }, equipment: row.equipment } };
  }
  const shows = (e: Entity): boolean => defOf(e)?.furniture?.use === 'display';
  ctx.intent('home.display', async (p, { entity, display }) => {
    if (!h.mine(p, entity)) return;
    const what = display && (await checked(p, display));
    if (display && !what) return h.warn(p, 'home.no.yours');
    // The question took a moment: everything is looked at again.
    const e = ctx.players.get(p.id) === p && !p.frozen ? h.mine(p, entity) : undefined;
    if (!e) return;
    if (!shows(e)) return h.warn(p, 'home.no.frame');
    const before = e.comps.display;
    const empty = !what || (what.t === 'text' && !what.v);
    ctx.entities.set(e, { display: empty ? undefined : what });
    done(p.id, { do: 'display', id: e.id, display: before });
  });

  // ---- Back ----------------------------------------------------------------------------------------------------------
  let undoing = false;
  /** Put back, it has another number: what was done to it before can still be undone. */
  function rename(step: Step, was: number, id: number): void {
    if (step.do === 'all') for (const s of step.steps) rename(s, was, id);
    else if ('id' in step && step.id === was) step.id = id;
  }
  /** The reason it cannot be undone, or nothing. */
  function back(p: Player, step: Step): string | undefined {
    if (step.do === 'all') {
      // What can go back does; the rest stays as it is, and says why.
      let why: string | undefined;
      for (const s of step.steps.toReversed()) why = back(p, s) ?? why;
      return why;
    }
    if (step.do === 'cover') return cover(p, step.item, step.tiles, true).why;
    if (step.do === 'place') {
      const def = content.structures.byId(step.def)!;
      if (distance(p.pos, centreOf(def, step.at, step.rot)) > UNDO_REACH) return 'error.tooFar';
      const why = h.refusal(p, def, step.at, step.rot);
      if (why) return why;
      const made = ctx.ask('structure.place', { player: p.id, structure: step.def, at: step.at, rot: step.rot });
      if (!made || 'why' in made) return made?.why ?? 'error.gone';
      const e = ctx.entities.get(made.entity);
      if (e) ctx.entities.set(e, step.look);
      for (const s of editing.get(p.id) ?? []) rename(s, step.was, made.entity);
      return undefined;
    }
    const e = ctx.entities.get(step.id);
    if (!e || e.ghost) return 'error.gone';
    if (distance(e.pos, p.pos) > UNDO_REACH) return 'error.tooFar';
    if (e.comps.build?.owner !== p.id && !h.decorates(p, e.pos)) return 'home.no.right';
    if (step.do === 'take') {
      if (e.containers.some((c) => c.slots.some(Boolean))) return 'home.no.full';
      return ctx.allowed('structure.remove', p, e) ?? ctx.ask('structure.take', { player: p.id, entity: e.id })?.why;
    }
    if (step.do === 'move') return move(p, e, step.to, UNDO_REACH);
    if (step.do === 'display') ctx.entities.set(e, { display: step.display });
    else {
      ctx.entities.set(e, { paint: step.paint ?? { tint: 0, pattern: 0 } });
      if (step.dye) h.hand(p, step.dye, 1);
    }
    return undefined;
  }
  ctx.intent('home.undo', (p) => {
    const step = editing.get(p.id)?.pop();
    if (!step) return h.warn(p, 'home.no.undo');
    undoing = true;
    let why: string | undefined;
    try {
      why = back(p, step);
    } finally {
      undoing = false;
      leaving.clear();
    }
    if (why) {
      h.warn(p, why);
      // One step nearer, or with an empty chest, it may work: it is kept. A half undone plan is not.
      if (step.do !== 'all' && why !== 'error.gone') editing.get(p.id)?.push(step);
    }
    tell(p.id);
  });

  // ---- Plans of houses -----------------------------------------------------------------------------------------------
  type Row = { id: string; name: string; plan: Blueprint };
  const plansOf = async (player: number): Promise<Row[]> => (await ctx.db.query<Row>('SELECT id, name, plan FROM home_plans WHERE player_id = $1 ORDER BY id LIMIT $2', [player, MAX_PLANS])).rows;
  async function tellPlans(player: number): Promise<void> {
    const list = (await plansOf(player)).map(({ id, name, plan }) => ({ id: Number(id), name, w: plan.w, h: plan.h, cost: costOf(plan) }));
    ctx.send(player, 'home.plans', { list });
  }
  const priceOf = (def: StructureDef): readonly { item: string; qty: number }[] => {
    const piece = content.items.list.find((i) => i.places === def.key);
    return piece ? [{ item: piece.key, qty: 1 }] : def.cost;
  };
  /** All it takes, the same things together. */
  function costOf(plan: Blueprint): Goods[] {
    const sum = new Map<number, number>();
    const add = (item: number, qty: number): void => void sum.set(item, Math.min((sum.get(item) ?? 0) + qty, 65_535));
    for (const [id] of plan.pieces) {
      const def = content.structures.byId(id);
      for (const { item, qty } of def ? priceOf(def) : []) add(content.items.need(item).id, qty);
    }
    for (const [, , , item] of plan.floors) add(item, 1);
    return [...sum].map(([item, qty]) => ({ item, qty })).toSorted((a, b) => b.qty - a.qty).slice(0, 64);
  }
  ctx.intent('home.plan.save', async (p, { name, x, y, w, h: height }) => {
    const clean = ctx.cleanText(name).trim();
    if (!w || !height || w > PLAN_TILES_MAX || height > PLAN_TILES_MAX) return h.warn(p, 'home.no.planSize', { n: PLAN_TILES_MAX });
    if (!clean) return h.warn(p, 'home.no.planName');
    if (!reaches(p.pos, { x: x + w / 2, y: y + height / 2, level: p.pos.level }, PLAN_TILES_MAX)) return h.warn(p, 'error.tooFar');
    const plan: Blueprint = { w, h: height, pieces: [], floors: [] };
    const seen = new Set<number>();
    for (let level = 0; level <= 3; level++) {
      for (let dy = 0; dy < height; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const t = { x: wrapX(x + dx), y: y + dy, level: p.pos.level + level };
          const laid = h.ground(t)?.laid[String(tileKey(t.x, t.y, t.level))];
          // One copies what one may build again there, and never what a stranger keeps behind his door.
          const his = (e: Entity): boolean => e.comps.build?.owner === p.id || h.decorates(p, e.pos);
          if (laid && h.decorates(p, { ...t, x: t.x + 0.5, y: t.y + 0.5 })) plan.floors.push([dx, dy, level, laid.item]);
          for (const e of ctx.entities.structuresAt(t.x, t.y, t.level)) {
            const def = defOf(e);
            if (seen.has(e.id) || !def || def.claim || !priceOf(def).length || !his(e)) continue;
            // All of it inside the frame, or not at all.
            if (!tilesOf(e).every((q) => wrapX(q.x - x) < w && q.y >= y && q.y < y + height)) continue;
            seen.add(e.id);
            const { paint, build } = e.comps;
            plan.pieces.push([e.def, wrapX(Math.floor(e.pos.x) - x), Math.floor(e.pos.y) - y, level, build?.rot ?? 0, ...((paint?.tint || paint?.pattern ? [paint.tint, paint.pattern] : []) as [number?, number?])]);
          }
        }
      }
    }
    if (!plan.pieces.length) return h.warn(p, 'home.no.planEmpty');
    const { rowCount } = await ctx.db.query('INSERT INTO home_plans (id, player_id, name, plan) SELECT $1, $2, $3, $4 WHERE (SELECT count(*) FROM home_plans WHERE player_id = $2) < $5', [ctx.newId(), p.id, clean, JSON.stringify(plan), MAX_PLANS]);
    if (!rowCount) return h.warn(p, 'home.no.planMany', { n: MAX_PLANS });
    ctx.toast(p.id, 'success', 'home.plan.saved', { name: clean });
    await tellPlans(p.id);
  });
  ctx.intent('home.plan.delete', async (p, { plan }) => {
    await ctx.db.query('DELETE FROM home_plans WHERE id = $1 AND player_id = $2', [plan, p.id]);
    await tellPlans(p.id);
  });
  const applying = new Set<number>();
  ctx.intent('home.plan.apply', async (p, { plan: id, x, y, rot }) => {
    const row = (await ctx.db.query<Row>('SELECT id, name, plan FROM home_plans WHERE id = $1 AND player_id = $2', [id, p.id])).rows[0];
    if (!row || ctx.players.get(p.id) !== p || p.frozen || applying.has(p.id)) return;
    // He may climb a stair meanwhile.
    const origin = p.pos.level;
    const plan = turned(row.plan, rot % 4, (def) => content.structures.byId(def)?.size);
    const middle = { x: x + plan.w / 2, y: y + plan.h / 2, level: p.pos.level };
    if (p.pos.level < 0) return h.warn(p, 'home.no.planUnder');
    if (!reaches(p.pos, middle, Math.max(plan.w, plan.h) / 2 + EDIT_REACH)) return h.warn(p, 'error.tooFar');
    let [put, missing] = [0, 0];
    let why: string | undefined;
    // What holds the rest comes first: walls, doors, then roofs, then the stairs that open the floor above.
    const dry = new Set<number>();
    function raise([def, dx, dy, level, r, tint, pattern]: Blueprint['pieces'][number]): void {
      const s = content.structures.byId(def);
      if (!s) return;
      const at = { x: wrapX(x + dx), y: y + dy, level: origin + level };
      // Already there: one comes back with the rest of the planks and goes on.
      if (ctx.entities.structuresAt(at.x, at.y, at.level).some((e) => e.def === def)) return;
      const no = dry.has(def) ? '' : h.refusal(p, s, at, r);
      const made = no === undefined ? ctx.ask('structure.place', { player: p.id, structure: def, at, rot: r }) : undefined;
      if (!made || 'why' in made) {
        if (no) why ??= no;
        else dry.add(def);
        missing++;
        return;
      }
      put++;
      // A plan says the colours; the dye has to be there.
      const dye = tint ? TINTS[tint]?.item : undefined;
      const e = ctx.entities.get(made.entity);
      if (e && tint !== undefined && (!dye || ctx.inventory.take(p, [{ item: content.items.need(dye).id, qty: 1 }]))) {
        ctx.entities.set(e, { paint: { tint, pattern: pattern ?? 0 } });
        if (dye) done(p.id, { do: 'paint', id: e.id, paint: undefined, dye: content.items.need(dye).id });
      }
    }
    function lay([dx, dy, level, item]: Blueprint['floors'][number]): void {
      const r = ctx.inventory.count(p, item) ? coverAny(p, item, { x: wrapX(x + dx), y: y + dy, level: origin + level }) : void missing++;
      if (r) done(p.id, r);
    }
    applying.add(p.id);
    const steps: Step[] = [];
    try {
      const todo = [...ORDER(plan).map((piece) => () => raise(piece)), ...plan.floors.map((floor) => () => lay(floor))];
      // A large house is a few hundred walls, each looked at: the others must not wait for it.
      for (let i = 0; i < todo.length; ) {
        batch = steps;
        try {
          for (const end = performance.now() + SLICE_MS; i < todo.length && performance.now() < end; i++) todo[i]!();
        } finally {
          batch = undefined;
        }
        await new Promise((r) => setTimeout(r, SLICE_MS));
        // Gone, or on the other side of a border: what stands, stands.
        if (ctx.players.get(p.id) !== p || p.frozen) return;
      }
    } finally {
      applying.delete(p.id);
      if (steps.length) done(p.id, { do: 'all', steps });
    }
    if (!put) return h.warn(p, why ?? 'home.no.planShort');
    ctx.toast(p.id, missing ? 'info' : 'success', missing ? 'home.plan.part' : 'home.plan.built', { n: put, left: missing });
  });
  /** A floor of a plan: the whole frame was accepted at once. */
  function coverAny(p: Player, item: number, at: Pos): Step | undefined {
    const zone = h.ground(at);
    const key = String(tileKey(at.x, at.y, at.level));
    const now = ctx.tiles.get(at.x, at.y, at.level) ?? (zone?.upper[key] ? { ground: content.grounds.need('plank-floor').id, object: 0 } : undefined);
    const ground = content.grounds.byId(now?.ground ?? 0);
    const def = content.items.byId(item);
    const covering = def && content.grounds.get(def.key);
    if (!zone || !covering?.covering || !ground || ground.water || ground.solid || ground.cover || zone.laid[key] || ctx.allowed('tile.change', p, { x: at.x + 0.5, y: at.y + 0.5, level: at.level })) return undefined;
    if (!ctx.inventory.take(p, [{ item, qty: 1 }])) return undefined;
    zone.laid[key] = { under: now!.ground, item };
    h.touch(at);
    ctx.tiles.set({ ...at, ground: covering.id });
    return { do: 'cover', tiles: [at], item: 0 };
  }
}
const MAX_SHEETS = 200;
/** Of work, then as much for the others. */
const SLICE_MS = 8;
const RANK: Partial<Record<StructureDef['category'], number>> = { wall: 0, window: 0, door: 1, roof: 2, stair: 3, floor: 6 };
/** Walls before what hangs on them, roofs before the stairs they need, each floor before the one above. */
const ORDER = (plan: Blueprint): Blueprint['pieces'] => plan.pieces.toSorted((a, b) => a[3] - b[3] || rank(a[0]) - rank(b[0]));
const rank = (def: number): number => RANK[content.structures.byId(def)?.category ?? 'furniture'] ?? 4;
