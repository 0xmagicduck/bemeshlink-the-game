import { content } from '@bml/content';
import { type Vec, deltaX, isNight } from '@bml/shared';
import { Container, Graphics, Sprite } from 'pixi.js';
import type { ClientContext, ClientEntity } from '../../core/api.ts';
import { ART } from '../../core/ground.ts';
import { still } from '../../core/motion.ts';
import { type Way, coatKey, poseKey, wayOf } from './look.ts';

/** Tiles between two drawings of a step, for legs of the length of a person's. */
const STRIDE = 0.42;
const VOICE_MS = 380;
const MEAL_MS = 1600;
/** From the back to the front; facing us, the body comes between the saddle and the harness: a neck hides what is on a back. */
const TACK = ['bags', 'saddle', 'harness'] as const;
const BEHIND = 2;
type Motion = { at: Vec; way: Way; gone: number; step: number; idle: number; age: number; seq: number | undefined; act: string; since: number };

const riddenBy = ({ comps: { carrier } }: ClientEntity): boolean => !!carrier?.riders.some(Boolean);

/** Animals from four sides, what they wear, and the cues of their voices and hooves for whoever makes them heard. */
export function drawAnimals({ scene, sprites, sound, state }: ClientContext): void {
  const motions = new WeakMap<Container, Motion>();
  const parts = new WeakMap<Container, Sprite[]>();
  scene.draw('animal', {
    create: (e) => {
      const view = new Container({ children: [new Sprite(), ...TACK.map(() => new Sprite())] });
      parts.set(view, view.children.slice() as Sprite[]);
      motions.set(view, { at: { ...e.shown }, way: wayOf(e.comps.dir ?? 0), gone: 0, step: 0, idle: 0, age: (e.id % 16) * 130, seq: e.comps.act?.seq, act: '', since: Infinity });
      return view;
    },
    update: (view, e, ms) => {
      const [m, def] = [motions.get(view)!, content.animals.byId(e.def)];
      const { animal = { coat: 0, age: 'adult', gear: [] }, act, mood, dir = 0 } = e.comps;
      if (!def) return;
      const [dx, dy] = [deltaX(m.at.x, e.shown.x), e.shown.y - m.at.y];
      const far = Math.hypot(dx, dy);
      m.at = { ...e.shown };
      m.age += ms;
      m.since += ms;
      if (act && act.seq !== m.seq) {
        [m.seq, m.act, m.since] = [act.seq, act.kind, 0];
        sound.cue(act.kind === 'eat' ? 'animal.eat' : 'animal.voice', { at: e.shown, variant: def.key, intensity: animal.age === 'young' ? 0.5 : 1 });
      }
      // Farther than that in one image, it was carried.
      if (far > 0.0005 && far < 1) {
        m.idle = 0;
        if (Math.abs(dx) > Math.abs(dy) * 1.2) m.way = dx < 0 ? 'left' : 'right';
        else if (Math.abs(dy) > Math.abs(dx) * 1.2) m.way = dy < 0 ? 'up' : 'down';
        m.gone += far;
        // A horse covers more ground with a step than a hen.
        const step = Math.floor(m.gone / (STRIDE * (def.carrier ? 1.9 : def.hp < 15 ? 0.6 : 1))) % 4;
        if (step !== m.step && step % 2 && def.carrier) sound.cue('animal.step', { at: e.shown, variant: def.key, material: content.grounds.byId(state.tile(Math.floor(e.shown.x), Math.floor(e.shown.y))?.ground ?? 0)?.step ?? 'dirt' });
        m.step = step;
      } else if ((m.idle += ms) > 90) {
        [m.step, m.gone] = [0, 0];
        // Its rider looks the same way: both ask the server once they stand.
        if (riddenBy(e)) m.way = wayOf(dir);
      }
      const eats = m.act === 'eat' && m.since < MEAL_MS;
      const low = !still() && (eats ? m.since % 400 < 220 : mood === 'sleeping' ? m.age % 3600 > 1500 : m.age % 2200 > 1400);
      const pose = m.step === 1 || m.step === 3 ? `.walk.${m.step}` : m.step === 2 ? '' : low ? '.rest' : '';
      const [body, ...tack] = parts.get(view)!;
      const put = (s: Sprite, key: string): void => {
        const texture = sprites.get(key);
        if (s.texture !== texture) s.texture = texture;
        s.anchor.set(0.5, 1 - 4 / texture.orig.height);
      };
      put(body!, poseKey(coatKey(def, animal.coat), m.way, pose));
      // A lift of the whole animal when it calls: seen even by those who have no sound.
      body!.y = m.act !== 'eat' && m.since < VOICE_MS && !still() ? -Math.round(Math.sin((m.since / VOICE_MS) * Math.PI) * 3) : 0;
      TACK.forEach((gear, i) => {
        const s = tack[i]!;
        s.visible = animal.gear.includes(gear);
        if (!s.visible) return;
        put(s, poseKey(`${def.key}.${gear}`, m.way, ''));
        s.y = body!.y - (m.step % 2);
      });
      const at = m.way === 'down' ? BEHIND : 0;
      if (view.getChildIndex(body!) !== at) view.setChildIndex(body!, at);
      view.scale.set(animal.age === 'young' ? 0.7 : 1);
      // Coming towards us, its head hides the knees of its rider. The scene gives whole numbers, and only when they change.
      const front = m.way === 'down' && riddenBy(e);
      if (front === Number.isInteger(view.zIndex)) view.zIndex += front ? 1.5 : -1.5;
    },
  });

  // ---- Ropes, and the ones that shine ---------------------------------------------------------------------------------------
  const ropes = new Graphics();
  scene.layer(199).addChild(ropes);
  scene.onFrame((_ms, { scale }) => {
    ropes.clear();
    const dark = isNight(state.now(), state.me.peek()?.shown.x ?? 0);
    for (const e of state.entities.values()) {
      if (e.kind !== 'animal') continue;
      if (content.animals.byId(e.def)?.key === 'nightlight' && (dark || e.shown.level < 0)) scene.light({ x: e.shown.x, y: e.shown.y - 0.4 }, 3.5, 0.75);
      const leader = e.comps.animal?.led && state.entities.get(e.comps.animal.led);
      if (!leader) continue;
      const [a, b] = [scene.toScreen(leader.shown), scene.toScreen(e.shown)];
      const px = scale / ART;
      const [x1, y1, x2, y2] = [a.x, a.y - 14 * px, b.x + Math.sign(a.x - b.x) * 10 * px, b.y - 18 * px];
      const sag = Math.max(0, 2.6 - Math.hypot(x2 - x1, y2 - y1) / scale) * 9 * px;
      for (const [width, color] of [[4, 0x1d1a10], [2, 0xb08a58]] as const) ropes.moveTo(x1, y1).quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + sag, x2, y2).stroke({ width: width * px * 0.7, color });
    }
  });
}
