import { content } from '@bml/content';
import { type EntityKind, FLAG, type Vec, deltaX, footprint } from '@bml/shared';
import { Container, Sprite, type Texture } from 'pixi.js';
import type { ClientContext, ClientEntity } from '../../core/api.ts';
import { ART } from '../../core/ground.ts';
import { still } from '../../core/motion.ts';
import { isPerson, who } from './cast.ts';
import { FOOT, FRAME, type PoseName, type Way } from './figure.ts';
import type { Dress, Stance } from './compose.ts';
import type { Sheet } from './sheet.ts';

/** Tiles walked between two drawings of a step. */
const STRIDE = 0.42;
const RAISE_MS = 110;
const HIT_MS = 300;
/** Blows, and hands that work. The rest of the acts has no drawing of its own. */
const LONG = new Set(['swing', 'gather', 'craft', 'build', 'cast', 'charge', 'roar']);
const SHORT = new Set(['shoot', 'use', 'eat', 'transmit', 'reload']);

type Motion = { at: Vec; way: Way; left: boolean; gone: number; step: number; idle: number; age: number; seq: number | undefined; since: number };
const begin = (e: ClientEntity): Motion => {
  // Half a turn is 128: 0 looks east, 64 south.
  const turn = e.comps.dir ?? 64;
  const left = turn > 64 && turn < 192;
  return { at: { ...e.shown }, way: turn > 32 && turn < 96 ? 'down' : turn > 160 && turn < 224 ? 'up' : left ? 'left' : 'right', left, gone: 0, step: 0, idle: 0, age: (e.id % 16) * 130, seq: e.comps.act?.seq, since: Infinity };
};
function follow(m: Motion, e: ClientEntity, ms: number): Motion {
  const [dx, dy] = [deltaX(m.at.x, e.shown.x), e.shown.y - m.at.y];
  const far = Math.hypot(dx, dy);
  m.at = { ...e.shown };
  m.age += ms;
  const { seq } = m;
  strike(m, e, ms);
  // One looks where one strikes, even after a step back.
  if (m.seq !== seq) {
    const { way, left } = begin(e);
    [m.way, m.left] = [way, left];
  }
  // Farther than that in one image, it was carried.
  if (far > 0.0005 && far < 1) {
    m.idle = 0;
    if (Math.abs(dx) > 0.001) m.left = dx < 0;
    if (Math.abs(dx) > Math.abs(dy) * 1.2) m.way = m.left ? 'left' : 'right';
    else if (Math.abs(dy) > Math.abs(dx) * 1.2) m.way = dy < 0 ? 'up' : 'down';
    m.gone += far;
    m.step = Math.floor(m.gone / STRIDE) % 4;
  } else if ((m.idle += ms) > 90) [m.step, m.gone] = [0, 0];
  return m;
}
/** Since when it strikes. One blow for each new number. */
function strike(m: { seq: number | undefined; since: number }, { comps: { act } }: ClientEntity, ms: number): void {
  m.since += ms;
  if (act && act.seq !== m.seq) [m.seq, m.since] = [act.seq, LONG.has(act.kind) ? 0 : SHORT.has(act.kind) ? RAISE_MS : Infinity];
}
const poseOf = (step: number, since: number): PoseName => (since < RAISE_MS ? 'raise' : since < HIT_MS ? 'hit' : step === 1 ? 'a' : step === 3 ? 'b' : 'stand');

/** What others must read on a body: bent down or reeling, and what it holds raised across. */
const stanceOf = ({ comps: { flags = 0 } }: ClientEntity): Stance => ({ low: !!(flags & (FLAG.sneaking | FLAG.stunned)), guard: !!(flags & FLAG.guarding) });

export const NOBODY = { body: 0, skin: 0, hair: 0, hairTint: 0, top: 0, bottom: 0 };
/** Players are moved by the core, which asks here for their drawing at each image. */
export function players(sheet: Sheet): (e: ClientEntity, way: Way, step: number, ms: number) => Texture {
  const blows = new Map<number, { seq: number | undefined; since: number }>();
  return (e, way, step, ms) => {
    let b = blows.get(e.id);
    if (!b) {
      // Nobody meets so many people on one screen: the others are gone.
      if (blows.size > 300) blows.clear();
      blows.set(e.id, (b = { seq: e.comps.act?.seq, since: Infinity }));
    }
    strike(b, e, ms);
    return sheet.person({ look: e.comps.look ?? NOBODY, gear: e.comps.gear ?? [], held: e.comps.held ?? 0 }, way, e.comps.ride ? 'sit' : poseOf(step, b.since), e.comps.ride ? undefined : stanceOf(e));
  };
}

const show = (s: Sprite, texture: Texture): void => void (s.texture !== texture && (s.texture = texture));
const COLLECTIONS: Partial<Record<EntityKind, readonly ('mobs' | 'bosses' | 'merchants' | 'characters' | 'vehicles' | 'animals')[]>> = { mob: ['mobs', 'bosses'], npc: ['merchants', 'characters'], vehicle: ['vehicles'], animal: ['animals'] };
/** `mobs.wolf`, from the kind and the number. */
function keyOf(kind: EntityKind, def: number): string | undefined {
  for (const c of COLLECTIONS[kind] ?? []) {
    const found = content[c].byId(def);
    if (found) return found.sprite ?? `${c}.${found.key}`;
  }
  return undefined;
}

export function drawActors({ scene, sprites, state }: ClientContext, sheet: Sheet): void {
  const { get } = sprites;
  /** Until then, the core draws. */
  const ready = (): boolean => sheet.ready;
  const motions = new WeakMap<Container, Motion>();

  // ---- People the server plays ------------------------------------------------------------------------------------
  const dresses = new Map<string, Dress>();
  const dressOf = (key: string): Dress => dresses.get(key) ?? dresses.set(key, who(key)).get(key)!;
  const person = {
    create: (e: ClientEntity) => {
      const s = new Sprite();
      s.anchor.set(0.5, FOOT.y / FRAME.h);
      motions.set(s, begin(e));
      return s;
    },
    update: (view: Container, e: ClientEntity, ms: number) => {
      const m = follow(motions.get(view)!, e, ms);
      const known = dressOf(keyOf(e.kind, e.def)!);
      // What the server says he wears wins over how he is known.
      const { look = known.look, gear = known.gear, held = known.held } = e.comps;
      show(view as Sprite, sheet.person({ look, gear, held }, m.way, e.comps.mood === 'winding' ? 'raise' : poseOf(m.step, m.since), stanceOf(e)));
    },
  };
  // ---- Beasts, mounts and wheels ----------------------------------------------------------------------------------
  const beast = {
    create: (e: ClientEntity) => {
      const s = new Sprite();
      motions.set(s, begin(e));
      return s;
    },
    update: (view: Container, e: ClientEntity, ms: number) => {
      const m = follow(motions.get(view)!, e, ms);
      let key = keyOf(e.kind, e.def) ?? 'fx.missing';
      const coat = `${key}~${(e.comps.animal?.coat ?? 0) % 4}`;
      if (sheet.has(coat)) key = coat;
      const { mood } = e.comps;
      const state = (e.comps.flags ?? 0) & FLAG.stunned ? '.rest'
        : mood === 'winding' || m.since < RAISE_MS ? '.attack.0'
        : m.since < HIT_MS ? '.attack.1'
        : m.step ? (sheet.has(`${key}.walk.${m.step}`) ? `.walk.${m.step}` : m.step === 3 ? '.walk.1' : '')
        : mood === 'sleeping' || (!still() && m.age % 2200 > 1400) ? '.rest' : '';
      const side = m.left ? '.l' : '';
      const s = view as Sprite;
      show(s, get([`${key}${state}${side}`, `${key}${side}`].find(sheet.has) ?? key));
      s.anchor.set(0.5, 1 - 4 / s.texture.orig.height);
      s.scale.set(e.comps.animal?.age === 'young' ? 0.75 : 1);
    },
  };
  for (const kind of ['mob', 'npc', 'vehicle', 'animal'] as const) {
    scene.draw(kind, beast, ready);
    scene.draw(kind, person, (e) => sheet.ready && isPerson(keyOf(e.kind, e.def) ?? ''));
  }

  // ---- Things -----------------------------------------------------------------------------------------------------
  scene.draw('item', {
    create: (e) => {
      const key = content.items.byId(e.comps.stack?.item ?? e.def)?.key;
      const dye = e.comps.stack?.tint ? `.${e.comps.stack.tint}` : '';
      const s = new Sprite(get(`${sheet.has(`small.${key}`) ? 'small' : 'items'}.${key}${dye}`));
      s.anchor.set(0.5, 0.7);
      return s;
    },
  }, ready);
  scene.draw('corpse', {
    create: (e) => {
      const key = keyOf('mob', e.def) ?? keyOf('animal', e.def);
      const s = new Sprite(get(key && sheet.has(`${key}.dead`) ? `${key}.dead` : 'fx.corpse'));
      s.anchor.set(0.5, 0.8);
      return s;
    },
  }, ready);
  scene.draw('projectile', {
    create: () => {
      const s = new Sprite(get('fx.projectile'));
      s.anchor.set(0.5);
      return s;
    },
    update: (view, { comps: { velocity: v, dir = 0 } }) => void (view.rotation = v ? Math.atan2(v.y, v.x) : (dir / 128) * Math.PI),
  }, ready);

  // ---- What people build ------------------------------------------------------------------------------------------
  /** Walls, fences, doors and windows by tile: a wall that goes on towards the viewer shows its top. */
  let joined = new Map<string, boolean>();
  let seen = -1;
  const JOINS = new Set(['wall', 'door', 'window']);
  scene.onFrame(() => {
    if (seen === state.revision.peek()) return;
    seen = state.revision.peek();
    joined = new Map();
    for (const e of state.entities.values()) {
      const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
      if (def && (JOINS.has(def.category) || sheet.has(`structures.${def.key}.top`))) for (const t of footprint(e.shown.x, e.shown.y, def.size, e.comps.build?.rot ?? 0)) joined.set(`${Math.floor(t.x)},${Math.floor(t.y)}`, !!def.encloses);
    }
  });
  const frames = new Map<string, number>();
  const framesOf = (key: string): number => {
    let n = frames.get(key);
    if (n === undefined) {
      n = 0;
      while (sheet.has(`${key}.on.${n}`)) n++;
      frames.set(key, n);
    }
    return n;
  };
  scene.draw('structure', {
    create: (e) => {
      const size = content.structures.byId(e.def)?.size ?? { w: 1, h: 1 };
      const [w, h] = (e.comps.build?.rot ?? 0) % 2 ? [size.h, size.w] : [size.w, size.h];
      const body = new Sprite();
      body.anchor.set(0.5, 1);
      // It covers its tiles from the top left one, whose centre is its position.
      body.position.set(((w - 1) * ART) / 2, (h - 0.5) * ART);
      const smoke = new Sprite();
      smoke.anchor.set(0.5, 1);
      smoke.visible = false;
      return new Container({ children: [body, smoke] });
    },
    update: (view, e, ms) => {
      const [body, smoke] = view.children as [Sprite, Sprite];
      const def = content.structures.byId(e.def);
      if (!def) return show(body, get('fx.missing'));
      const { build, open, power, stage, paint } = e.comps;
      let key = def.sprite ?? `structures.${def.key}`;
      if ((build?.rot ?? 0) % 2 && sheet.has(`${key}.r`)) key += '.r';
      if (open && sheet.has(`${key}.open`)) key += '.open';
      else if (stage !== undefined && sheet.has(`${key}.${stage}`)) key += `.${stage}`;
      else if (sheet.has(`${key}.top`) && joined.get(`${Math.floor(e.shown.x)},${Math.floor(e.shown.y) + 1}`) === !!def.encloses) key += '.top';
      // The same rule as its light.
      const on = !power || (power.on && power.supplied);
      const n = framesOf(key);
      const now = still() ? 0 : performance.now() + e.id * 137;
      if (on && n) key += `.on.${Math.floor(now / 150) % n}`;
      const vent = on ? sheet.vent(key) : undefined;
      if (paint && paint.tint) key += `.paint.${paint.tint}.${paint.pattern}`;
      show(body, get(key));
      smoke.visible = !!vent && !still();
      if (!vent || !smoke.visible) return;
      const t = (now / 1800) % 1;
      show(smoke, get(`fx.smoke.${Math.min(Math.floor(t * 4), 3)}`));
      smoke.position.set(Math.round(body.x + vent.x + t * 5), Math.round(body.y - vent.up - t * 22));
      smoke.alpha = t < 0.75 ? 0.8 : 0.45;
      // Only an open fire.
      if (def.key === 'campfire' && Math.random() < ms / 700) scene.burst({ x: e.shown.x + (body.x + vent.x + Math.random() * 14 - 7) / ART, y: e.shown.y + (body.y - vent.up - Math.random() * 12) / ART }, { color: 0xf2b65c, ms: 360, look: 'fx.spark' });
    },
  }, ready);
}
