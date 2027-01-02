import { content } from '@bml/content';
import { FLAG, type Vec, deltaX } from '@bml/shared';
import { Container, Sprite } from 'pixi.js';
import type { Renderer, Scene } from './scene.ts';
import type { Sprites } from './sprites.ts';
import type { ClientWorld } from './world.ts';

/** Tiles walked between two drawings of the walk: the feet do not slide. */
const STRIDE = 0.42;
/** From the middle of a hand cart to who pulls it, on the grid of the drawings. */
const AHEAD_PX = 30;
/** Grounds that keep a print, by material, and the colour of it. */
const PRINTS: Record<string, number> = { sand: 0x3f4f45, dirt: 0x1f3532, mud: 0x1a2c2a, snow: 0x7f9ba6 };
type Walk = { at: Vec; way: 'down' | 'up' | 'side'; flip: boolean; gone: number; frame: number; idle: number; /** Last act seen, and how long he still looks where it goes */ seq: number | undefined; busy: number; /** Which way the cart he pulls looks: 1 right, -1 left */ pulls: number };
const BUSY_MS = 350;
/** Half a turn is 128: 0 looks east, 64 south. */
const facing = (turn = 64): Pick<Walk, 'way' | 'flip'> => ({ way: turn > 32 && turn < 96 ? 'down' : turn > 160 && turn < 224 ? 'up' : 'side', flip: turn >= 96 && turn <= 160 });

/** Four directions, four drawings each, and what a step does to the ground. Lot F replaces the drawings, or all of it with `scene.draw`. */
export function playerRenderer(scene: Scene, world: ClientWorld, sprites: Sprites): Renderer {
  const walks = new WeakMap<Container, Walk>();
  return {
    create: (e) => {
      const body = new Sprite(sprites.get('player.down.0'));
      body.anchor.set(0.5, 0.9);
      const c = new Container({ children: [body] });
      walks.set(c, { at: { ...e.shown }, ...facing(e.comps.dir), gone: 0, frame: 0, idle: 0, seq: e.comps.act?.seq, busy: 0, pulls: 1 });
      return c;
    },
    update: (view, e, ms) => {
      const w = walks.get(view)!;
      const body = view.children[0] as Sprite;
      const [dx, dy] = [deltaX(w.at.x, e.shown.x), e.shown.y - w.at.y];
      const far = Math.hypot(dx, dy);
      w.at = { ...e.shown };
      const carrier = e.comps.ride && world.entities.get(e.comps.ride.carrier);
      // One walks between the shafts of a hand cart, ahead of it.
      const pulling = carrier?.kind === 'vehicle' && !!content.vehicles.byId(carrier.def)?.hands;
      const riding = !!e.comps.ride && !pulling;
      const mount = riding && carrier?.kind === 'animal' ? carrier : undefined;
      if (pulling && Math.abs(dx) > 0.001) w.pulls = Math.sign(dx);
      // Farther than that in one frame, he was carried.
      if (far > 0.0005 && far < 1 && (!riding || mount)) {
        w.idle = 0;
        // A diagonal keeps the side it had: no flicker between two drawings.
        if (Math.abs(dx) > Math.abs(dy) * 1.2) [w.way, w.flip] = ['side', dx < 0];
        else if (Math.abs(dy) > Math.abs(dx) * 1.2) w.way = dy < 0 ? 'up' : 'down';
        if (!riding) w.gone += far;
        const frame = Math.floor(w.gone / STRIDE) % 4;
        if (frame !== w.frame && frame % 2 === 1) step(w, e.shown, frame === 1);
        w.frame = frame;
      } else if ((w.idle += ms) > 90) [w.frame, w.gone] = [0, 0];
      // One looks at what one strikes, even walking backwards.
      const { act } = e.comps;
      if (act && act.seq !== w.seq) [w.seq, w.busy] = [act.seq, BUSY_MS];
      if (act && (w.busy -= ms) > 0) Object.assign(w, facing(act.dir));
      // In the saddle, one looks where the mount looks. A vehicle is only drawn from the side.
      if (mount) Object.assign(w, w.idle > 90 ? facing(mount.comps.dir) : undefined);
      else if (riding) [w.way, w.flip] = ['side', Math.abs(dx) > 0.001 ? dx < 0 : w.flip];
      const way = w.way === 'side' ? (w.flip ? 'left' : 'right') : w.way;
      const dressed = sprites.dressed?.(e, way, w.frame, ms);
      const texture = dressed ?? sprites.get(`player.${w.way}.${w.frame}`);
      if (body.texture !== texture) body.texture = texture;
      // Two drawings for the two sides: the light stays where it is.
      body.scale.x = !dressed && way === 'left' ? -1 : 1;
      body.anchor.set(0.5, dressed ? 1 - 6 / texture.height : 0.9);
      body.position.set(pulling ? w.pulls * AHEAD_PX : 0, !riding ? 0 : w.way === 'side' ? -10 : -18);
      const flags = e.comps.flags ?? 0;
      view.alpha = flags & FLAG.offline ? 0.5 : 1;
      body.rotation = flags & FLAG.dead ? Math.PI / 2 : 0;
    },
  };
  function step(w: Walk, at: Vec, left: boolean): void {
    const def = content.grounds.byId(world.tile(Math.floor(at.x), Math.floor(at.y))?.ground ?? 0);
    const material = def?.step ?? '';
    const side = left ? 0.11 : -0.11;
    const foot = w.way === 'side' ? { x: at.x, y: at.y + side * 0.6 } : { x: at.x + side, y: at.y };
    const print = PRINTS[material];
    if (print !== undefined) scene.print(foot, w.way !== 'side', print);
    if (def?.water) scene.burst(foot, { color: 0x8fc4cc, count: 5, speed: 30, look: 'fx.splash' });
    else if (['rain', 'storm'].includes(world.weather.peek()?.kind ?? '') && world.predicted.level >= 0 && !def?.cover) scene.burst(foot, { color: 0x8fc4cc, count: 2, speed: 22, ms: 260, size: 1, look: 'fx.splash' });
    else if (material === 'sand' || material === 'dirt') scene.burst(foot, { color: def!.color, count: 2, speed: 14, ms: 320 });
    scene.onStep(at, material);
  }
}
