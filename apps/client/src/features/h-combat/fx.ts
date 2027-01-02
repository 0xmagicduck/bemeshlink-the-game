import { content } from '@bml/content';
import { FLAG, type MobDef, type Pos, type Vec, distance } from '@bml/shared';
import { RUN, RUN_TILES, TELLS, TELL_STEP_MS, THROWN, type Tell, ahead, dirOf, unit, windupOf } from '@bml/shared/rules/h-combat/index';
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { ClientContext, ClientEntity } from '../../core/api.ts';
import { still } from '../../core/motion.ts';
import { type Body, CELL, ground, touched } from './aim.ts';

const COLOR = { text: 0xe0eee6, deep: 0x08212a, hurt: 0xe9805a, lamp: 0xf2b65c, contour: 0x4f8f88, steel: 0x9dbdb4, dust: 0x9a8f7a };
/** Art pixels per tile. */
const ART = 32;
/** Time to raise the arm: the blow is drawn when it comes down. */
const RAISE_MS = 90;
/** How long one still sees the state of somebody who was hit. */
const RULER_MS = 6000;

type Mark = { view: Sprite; frames: string[]; at: Vec; /** Follows somebody */ on?: number; left: number; life: number; wait: number };
type Shot = { view: Sprite; at: Pos; dir: number; left: number; speed: number; by: number | undefined };
type Fire = { at: Vec; radius: number; left: number; views: Sprite[] };
type Warning = { view: Container; /** The same lines over the night, thin: what is announced is announced in the dark too */ veil: Container; steps: Graphics[]; at: Vec; age: number; life: number; /** Ends with it: a boar that is stopped no longer threatens */ by?: number };
type Strokes = { view: Graphics; on: number | undefined; at: Vec; left: number };

export const mobOf = (e: ClientEntity | undefined) => (e?.kind === 'mob' ? (content.mobs.byId(e.def) ?? content.bosses.byId(e.def)) : undefined);
export const radiusOf = (e: ClientEntity): number => mobOf(e)?.radius ?? (e.kind === 'vehicle' ? 0.9 : 0.35);
/** What flies, and how fast: the weapon that fires it says so. */
const speedOf = (ammo: string): number => {
  const type = content.items.get(ammo)?.ammo?.type;
  return content.items.list.find((i) => i.weapon?.ranged && i.weapon.ranged.ammo === type)?.weapon?.ranged?.speed ?? 20;
};
const pictureOf = (ammo: string): string => {
  const type = content.items.get(ammo)?.ammo?.type ?? '';
  return ['arrow', 'bolt'].includes(type) ? 'fx.projectile' : type === 'flare' ? 'fx.shot.flare' : type === 'pellet' ? 'fx.shot.ball' : 'fx.shot.bullet';
};
/** The attack of this name, and who has it. */
const attackOf = (key: string) => content.bosses.list.flatMap((b) => b.phases.flatMap((p) => p.attacks.filter((a) => a.key === key).map((attack) => ({ attack, boss: b }))))[0];

/** Everything a fight adds to the picture. The world is drawn by the others: here are the blows. */
export function effects(ctx: ClientContext) {
  const { scene, sprites, state, sound } = ctx;
  // Above the night: these are marks on the map.
  const layer = scene.layer(310);
  const floor = scene.layer(60);
  const rulers = new Graphics();
  const reeling = new Graphics();
  const name = new Text({ text: '', resolution: 2, style: { fontFamily: 'B612, sans-serif', fontSize: 13, fill: COLOR.text, stroke: { color: COLOR.deep, width: 3 } } });
  name.anchor.set(0.5, 0);
  layer.addChild(rulers, reeling, name);
  let marks: Mark[] = [];
  let shots: Shot[] = [];
  let fires: Fire[] = [];
  let warnings: Warning[] = [];
  let strokes: Strokes[] = [];
  /** Whose state one sees, and until when. */
  const wounded = new Map<number, number>();
  const acts = new Map<number, number | undefined>();
  const charging = new Set<number>();
  let target: number | undefined;

  /** Where one is now: the signal only follows what the server says. */
  const me = (): ClientEntity | undefined => state.entities.get(state.me.peek()?.id ?? 0);
  const sprite = (key: string, into = layer): Sprite => {
    const s = new Sprite(sprites.get(key));
    s.anchor.set(0.5);
    into.addChild(s);
    return s;
  };
  function mark(frames: string[], at: Vec, life: number, { dir = 0, on, wait = 0 }: { dir?: number; on?: number; wait?: number } = {}): void {
    const view = sprite(frames[0]!);
    view.visible = false;
    view.rotation = (dir / 128) * Math.PI;
    // Drawn to the right: to the left it would be upside down.
    if (dir > 64 && dir < 192) view.scale.y = -1;
    marks.push({ view, frames, at, left: life, life, wait, ...(on !== undefined && { on }) });
  }
  const three = (key: string, n = 3): string[] => Array.from({ length: n }, (_, i) => `${key}.${i}`);

  function swing(e: ClientEntity, dir: number, wait = RAISE_MS): void {
    mark(three('fx.slash'), ahead(e.shown, dir, 0.55), 150, { dir, on: e.id, wait });
  }
  /** Three short strokes above a head: it has seen you, it warns you. */
  function startle(at: Vec, on: number | undefined, color: number): void {
    const g = new Graphics();
    for (const [x, y, u, v] of [[-7, -4, -11, -11], [0, -6, 0, -15], [7, -4, 11, -11]] as const) g.moveTo(x, y).lineTo(u, v);
    g.stroke({ color: COLOR.deep, width: 5 });
    for (const [x, y, u, v] of [[-7, -4, -11, -11], [0, -6, 0, -15], [7, -4, 11, -11]] as const) g.moveTo(x, y).lineTo(u, v);
    g.stroke({ color, width: 2.5 });
    layer.addChild(g);
    strokes.push({ view: g, on, at, left: 700 });
  }
  /** Hatched like a danger area on a map. Each step turns bright as the blow comes. */
  function warn(tell: Tell, at: Vec, dir: number, range: number, life: number, by?: number): void {
    const view = new Container();
    const cells = ground(tell, dir, range);
    const steps = Array.from({ length: 8 }, () => new Graphics());
    for (const c of cells) {
      const g = steps[Math.min(Math.floor(c.when * 8), 7)]!;
      const [l, r, t, b] = [c.x - CELL / 2, c.x + CELL / 2, c.y - CELL / 2, c.y + CELL / 2];
      g.moveTo(l, b).lineTo(r, t);
      if (c.edge & 1) g.moveTo(l, t).lineTo(r, t);
      if (c.edge & 2) g.moveTo(r, t).lineTo(r, b);
      if (c.edge & 4) g.moveTo(l, b).lineTo(r, b);
      if (c.edge & 8) g.moveTo(l, t).lineTo(l, b);
    }
    for (const g of steps) {
      g.stroke({ color: COLOR.hurt, width: 0.07 });
      g.alpha = 0.45;
      view.addChild(g);
    }
    const veil = new Container({ alpha: 0.35, children: steps.map((g) => new Graphics(g.context)) });
    floor.addChild(view);
    layer.addChild(veil);
    warnings.push({ view, veil, steps, at, age: 0, life, ...(by !== undefined && { by }) });
  }
  const bodies = (): Body[] => [...state.entities.values()].filter((e) => ['player', 'mob', 'animal'].includes(e.kind)).map((e) => ({ id: e.id, at: e.shown, radius: radiusOf(e) }));
  const debris = (at: Vec, color: number, count: number, speed = 40): void => scene.burst({ x: at.x, y: at.y - 0.35 }, { color, count, speed, size: 2 });
  const push = (dir: number, px: number): void => scene.push(unit(dir).x * px, unit(dir).y * px);
  /** Felt less from afar. */
  const shake = (at: Vec, px: number): void => {
    const from = me();
    if (from) push(dirOf(at, from.shown), px * Math.max(1 - distance(from.shown, at) / 24, 0));
  };

  /** What one of these is made of, when it is struck. */
  const matter = (e: ClientEntity): { color: number; material: string } => {
    const mob = mobOf(e);
    if (mob?.faction === 'machine') return { color: COLOR.steel, material: 'metal' };
    if (mob || e.kind === 'player' || e.kind === 'animal') return { color: mob?.color ?? COLOR.dust, material: 'body' };
    return { color: COLOR.dust, material: e.kind === 'vehicle' ? 'metal' : 'wood' };
  };
  /** A blow of one's own has landed. */
  function landed(id: number, amount: number, critical: boolean, lethal: boolean): void {
    const e = state.entities.get(id);
    const from = me();
    if (!e || !from) return;
    const dir = dirOf(from.shown, e.shown);
    const { color, material } = matter(e);
    const at = { x: e.shown.x, y: e.shown.y - 0.35 };
    if (!amount) {
      // It slides off: sparks, and nothing else.
      debris(e.shown, COLOR.text, 4, 60);
      return sound.cue('combat.glance', { at, material });
    }
    scene.strike(id, lethal || critical ? 110 : 65);
    mark(three('fx.hit'), at, critical ? 220 : 150);
    debris(e.shown, color, lethal ? 12 : critical ? 9 : 5, lethal ? 60 : 42);
    push(dir, lethal || critical ? 3 : 1.6);
    wounded.set(id, performance.now() + RULER_MS);
    sound.cue('combat.hit', { at, intensity: lethal ? 1 : Math.min(amount / 40, 1), material, variant: critical ? 'surprise' : lethal ? 'last' : 'plain' });
  }
  /** One is hit. */
  function suffered(amount: number, kind: string): void {
    const from = me();
    if (!from) return;
    wounded.set(from.id, performance.now() + RULER_MS);
    const foe = [...state.entities.values()].filter((e) => e.id !== from.id && (e.comps.mood === 'attacking' || e.comps.mood === 'winding' || e.comps.act?.kind === 'swing')).toSorted((a, b) => distance(a.shown, from.shown) - distance(b.shown, from.shown))[0];
    if (amount >= 4) {
      push(foe ? dirOf(foe.shown, from.shown) : 64, Math.min(1 + amount / 12, 3));
      debris(from.shown, COLOR.hurt, 4);
      scene.strike(from.id, 65);
      if (!still()) navigator.vibrate?.(Math.min(amount, 40));
    }
    sound.cue('combat.hurt', { at: from.shown, intensity: Math.min(amount / 50, 1), material: kind });
  }

  function shot(ammo: string, at: Pos, dir: number, power: number): void {
    const view = sprite(pictureOf(ammo));
    view.rotation = (dir / 128) * Math.PI;
    view.visible = false;
    const by = [...state.entities.values()].filter((e) => (e.kind === 'player' || e.kind === 'mob') && distance(e.shown, at) < 1.2).toSorted((a, b) => distance(a.shown, at) - distance(b.shown, at))[0]?.id;
    shots.push({ view, at: { ...at }, dir, left: power / 4, speed: speedOf(ammo), by });
    sound.cue('combat.shoot', { at, material: content.items.get(ammo)?.ammo?.type ?? 'arrow' });
  }
  function burn(at: Vec, radius: number, ms: number): void {
    const views = Array.from({ length: 7 }, () => sprite('fx.flame.0', scene.layer(205)));
    fires.push({ at, radius, left: ms, views });
  }
  function boom(key: string, at: Vec): void {
    const how = THROWN[key];
    mark(three('fx.boom', 4), at, 420);
    shake(at, 3);
    debris(at, COLOR.lamp, 8, 90);
    debris(at, COLOR.dust, 10, 70);
    if (how?.burnMs) burn(at, how.radius, how.burnMs);
    sound.cue('combat.boom', { at, intensity: how?.burnMs ? 0.5 : 1, variant: key });
  }

  ctx.on('effect', ({ key, pos, dir, power }) => {
    if (pos.level !== me()?.comps.pos?.level) return;
    const [what, rest] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
    if (what === 'shot') return shot(rest, pos, dir, power);
    if (what === 'boom') return boom(rest, pos);
    if (what === 'tell') {
      const found = attackOf(rest);
      const tell = TELLS[rest];
      if (!found || !tell) return;
      const range = tell.shape === 'disc' ? (tell.radius ?? found.attack.range) : found.attack.range + (tell.shape === 'cone' ? (found.boss.radius ?? 0) : 0);
      const near = [...state.entities.values()].find((e) => mobOf(e)?.key === found.boss.key);
      // A howl reaches everywhere: there is nowhere to step aside to.
      if (rest === 'howl') startle(pos, near?.id, COLOR.lamp);
      else warn(tell, pos, dir, range, power * TELL_STEP_MS, near?.id);
      return sound.cue('boss.tell', { at: pos, variant: rest });
    }
    if (what === 'hit') {
      shake(pos, 3);
      for (let n = 0; n < 5; n++) debris(ahead(pos, dir + (n - 2) * 9, (power / 8) * (TELLS[rest]?.shape === 'disc' ? 0.35 : 0.2 * (n + 1))), COLOR.dust, 5, 60);
      if (rest === 'stubble-fire') burn(pos, power / 8, 1600);
      return sound.cue('boss.hit', { at: pos, variant: rest, intensity: 1 });
    }
    if (what === 'dies') {
      debris(pos, content.mobs.get(rest)?.faction === 'machine' ? COLOR.steel : COLOR.dust, 10, 50);
      if (content.bosses.get(rest)) shake(pos, 3);
      return sound.cue('mob.dies', { at: pos, variant: rest, intensity: power / 255 });
    }
    const who = [...state.entities.values()].filter((e) => e.kind === 'mob' && distance(e.shown, pos) < 2).toSorted((a, b) => distance(a.shown, pos) - distance(b.shown, pos))[0];
    switch (key) {
      case 'crash':
        shake(pos, 3);
        debris(pos, COLOR.dust, 14, 80);
        return sound.cue('combat.crash', { at: pos, intensity: power / 255 });
      case 'impact':
        debris(pos, COLOR.dust, 4, 36);
        // Something stopped it: it goes no farther on the picture either.
        shots = shots.filter((s) => s.dir !== dir || distance(s.at, pos) > 6 || (s.view.destroy(), false));
        return sound.cue('combat.impact', { at: pos });
      case 'block':
      case 'parry':
        debris(ahead(pos, dir, 0.5), COLOR.text, key === 'parry' ? 9 : 4, 70);
        if (key === 'parry') mark(three('fx.hit'), ahead({ x: pos.x, y: pos.y - 0.35 }, dir, 0.5), 200);
        shake(pos, key === 'parry' ? 2.5 : 1.5);
        return sound.cue(`combat.${key}`, { at: pos });
      case 'warn':
      case 'alarm':
        startle(pos, who?.id, key === 'alarm' ? COLOR.lamp : COLOR.text);
        return sound.cue(`mob.${key}`, { at: pos, variant: mobOf(who)?.key ?? '' });
      case 'phase':
        shake(pos, 3);
        debris(pos, COLOR.lamp, 12, 80);
        return sound.cue('boss.phase', { at: pos });
      case 'rustle':
        debris(pos, 0x5c7a5a, 6, 30);
        return sound.cue('mob.rustle', { at: pos });
      case 'leaves':
        return sound.cue('boss.leaves', { at: pos });
    }
  });

  // ---- Each image ----------------------------------------------------------------------------------------------------
  scene.onFrame((ms, view) => {
    const px = view.scale / ART;
    const place = (v: Container, at: Vec): void => {
      const { x, y } = scene.toScreen(at);
      v.position.set(Math.round(x), Math.round(y));
    };
    marks = marks.filter((m) => {
      if (m.wait > 0) return (m.wait -= ms), true;
      m.left -= ms;
      if (m.left <= 0) return m.view.destroy(), false;
      m.view.visible = true;
      m.view.texture = sprites.get(m.frames[Math.min(Math.floor((1 - m.left / m.life) * m.frames.length), m.frames.length - 1)]!);
      m.view.scale.set(px, Math.sign(m.view.scale.y) * px);
      place(m.view, m.at);
      m.view.y -= m.on === undefined ? 0 : view.scale * 0.4;
      return true;
    });

    const all = shots.length ? bodies() : [];
    shots = shots.filter((s) => {
      const go = Math.min((s.speed * ms) / 1000, s.left);
      const hit = touched(s.at, s.dir, go, all, s.by);
      const next = { ...ahead(s.at, s.dir, go), level: s.at.level };
      s.left -= go;
      // A low wall lets it pass; the server says when one stops it.
      if (hit || s.left < 0.05) return s.view.destroy(), false;
      s.at = next;
      s.view.visible = true;
      s.view.scale.set(px);
      place(s.view, { x: next.x, y: next.y - 0.4 });
      return true;
    });

    fires = fires.filter((f) => {
      f.left -= ms;
      if (f.left <= 0) return f.views.forEach((v) => v.destroy()), false;
      scene.light(f.at, f.radius * 2.4, 0.9);
      f.views.forEach((v, i) => {
        // The last ones go out one by one.
        v.visible = f.left > i * 130;
        v.texture = sprites.get(`fx.flame.${still() ? 0 : Math.floor((f.left + i * 90) / 110) % 3}`);
        v.scale.set(px);
        place(v, ahead(f.at, i * 101, i ? f.radius * (0.35 + (i % 3) * 0.22) : 0));
      });
      return true;
    });

    for (const e of state.entities.values()) {
      if (e.kind !== 'mob' && e.kind !== 'player') continue;
      const { act, mood } = e.comps;
      if (acts.has(e.id) && act && acts.get(e.id) !== act.seq && act.kind === 'swing' && e.id !== me()?.id) {
        // Claws and teeth have their own drawing.
        if (e.kind === 'player' || !['wild', 'machine'].includes(mobOf(e)?.faction ?? 'wild')) swing(e, act.dir);
        sound.cue(e.kind === 'mob' ? 'mob.attack' : 'combat.swing', { at: e.shown, variant: mobOf(e)?.key ?? '' });
      }
      acts.set(e.id, act?.seq);
      const aims = mood === 'winding' && mobOf(e)?.behavior === 'charge';
      if (aims && !charging.has(e.id)) {
        charging.add(e.id);
        warn(RUN, e.shown, e.comps.dir ?? 0, RUN_TILES, windupOf({ behavior: 'charge' } as MobDef), e.id);
        sound.cue('mob.warn', { at: e.shown, variant: mobOf(e)!.key });
      } else if (!aims) charging.delete(e.id);
    }
    if (acts.size > state.entities.size + 200) for (const id of acts.keys()) if (!state.entities.has(id)) acts.delete(id);

    warnings = warnings.filter((w) => {
      w.age += ms;
      const by = w.by === undefined ? undefined : state.entities.get(w.by);
      if (w.age > w.life + 60 || (w.by !== undefined && (!by || (by.comps.flags ?? 0) & FLAG.stunned))) return w.veil.destroy({ children: true }), w.view.destroy({ children: true }), false;
      w.steps.forEach((g, i) => (g.alpha = (w.age / w.life) * 8 >= i ? 1 : 0.45));
      w.veil.children.forEach((g, i) => (g.alpha = w.steps[i]!.alpha));
      for (const v of [w.view, w.veil]) {
        v.scale.set(view.scale);
        place(v, w.at);
      }
      return true;
    });
    strokes = strokes.filter((s) => {
      s.left -= ms;
      if (s.left <= 0) return s.view.destroy(), false;
      const e = s.on === undefined ? undefined : state.entities.get(s.on);
      place(s.view, e?.shown ?? s.at);
      s.view.y -= view.scale * (0.9 + (e ? radiusOf(e) : 0.3));
      // Two beats, then nothing.
      s.view.visible = still() || Math.floor(s.left / 140) % 3 !== 1;
      return true;
    });

    // ---- Who reels: as long as it lasts, this is the moment to strike ---------------------------------------------------
    reeling.clear();
    for (const e of state.entities.values()) {
      if (!((e.comps.flags ?? 0) & FLAG.stunned) || e.comps.hp?.now === 0) continue;
      const at = scene.toScreen(e.shown);
      const [x0, y0, r] = [Math.round(at.x), Math.round(at.y - view.scale * (1.05 + radiusOf(e))), 9 + radiusOf(e) * 10];
      for (let i = 0; i < 3; i++) {
        const a = (still() ? 0 : performance.now() / 260) + (i * 2 * Math.PI) / 3;
        const [x, y] = [Math.round(x0 + Math.cos(a) * r), Math.round(y0 + Math.sin(a) * r * 0.4)];
        reeling.rect(x - 3, y - 3, 7, 7).fill(COLOR.deep).rect(x - 1, y - 2, 3, 5).rect(x - 2, y - 1, 5, 3).fill(COLOR.lamp);
      }
    }

    // ---- How one holds: a graduated ruler under the feet, only in a fight ----------------------------------------------
    rulers.clear();
    name.visible = false;
    const t = performance.now();
    for (const id of new Set([...wounded.keys(), ...(target === undefined ? [] : [target])])) {
      const e = state.entities.get(id);
      if (!e?.comps.hp || (id !== target && t > wounded.get(id)!)) {
        wounded.delete(id);
        continue;
      }
      if (content.bosses.byId(e.def) && e.kind === 'mob') continue;
      const share = e.comps.hp.now / (e.comps.hp.max || 1);
      const at = scene.toScreen(e.shown);
      const w = Math.round(Math.max(view.scale * (0.7 + radiusOf(e)), 30));
      const [x, y] = [Math.round(at.x - w / 2), Math.round(at.y + view.scale * 0.22)];
      rulers.rect(x - 2, y - 2, w + 4, 8).fill(COLOR.deep);
      rulers.rect(x, y, Math.max(Math.round(w * share), share > 0 ? 1 : 0), 4).fill(share < 0.3 ? COLOR.hurt : COLOR.text);
      for (const n of [1, 2, 3]) rulers.rect(Math.round(x + (w * n) / 4), y, 1, 4).fill(COLOR.deep);
      if (id !== target) continue;
      const def = mobOf(e);
      const text = def ? ctx.name(def) : '';
      if (name.text !== text) name.text = text;
      name.visible = true;
      name.position.set(Math.round(at.x), y + 8);
    }
  });

  // What is thrown is seen as it is, turning in the air.
  scene.draw('projectile', {
    create: (e) => {
      const s = new Sprite(sprites.get(`items.${content.items.byId(e.def)!.key}`));
      s.anchor.set(0.5, 0.6);
      s.scale.set(0.6);
      return s;
    },
    update: (v, e, ms) => {
      const moving = Math.hypot(e.comps.velocity?.x ?? 0, e.comps.velocity?.y ?? 0) > 0.1;
      if (moving && !still()) v.rotation += ms / 90;
      else v.rotation = 0;
      // The fuse burns: that is all the warning there is.
      if (!moving && Math.random() < ms / 90) scene.burst({ x: e.shown.x + 0.1, y: e.shown.y - 0.4 }, { color: COLOR.lamp, count: 2, speed: 30, ms: 260 });
    },
  }, (e) => !!THROWN[content.items.byId(e.def)?.key ?? '']);

  return { me, swing, landed, suffered, aimAt: (id: number | undefined) => void (target = id) };
}
