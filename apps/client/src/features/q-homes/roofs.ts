import { content } from '@bml/content';
import { Container, Graphics, Sprite } from 'pixi.js';
import { deltaX, roomAround } from '@bml/shared';
import type { ClientContext } from '../../core/api.ts';
import { still } from '../../core/motion.ts';
import { roofSlope } from '../../core/roofs.ts';
import { type Model, corner, defOf, spot } from './model.ts';

const ART = 32;
const LOOK_MS = 120;
const LIFT_MS = 180;
const mix = (a: number, b: number, k: number): number => [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s), 0);
/** The edge of a roof is of what it is made of, whatever the blue of the slates in the drawing. */
const TRIM = (color: number): number => mix(color, 0xffffff, 0.25);
const light = (color: number): number => mix(color, 0xffe2b0, 0.35);
type Tile = { x: number; y: number; view: Container; lifted: boolean };

/** Roofs of the houses people build: same slopes as those of the map, in straw, shingles or tiles, and gone as soon as one steps in. */
export function roofs(ctx: ClientContext, m: Model): void {
  const layer = ctx.scene.layer(250);
  const all = new Container();
  layer.addChild(all);
  // The roof is not a thing standing in the room.
  ctx.scene.draw('structure', { create: () => new Container() }, (e) => !!defOf(e)?.roof);
  let tiles: Tile[] = [];
  let origin = { x: 0, y: 0 };
  let known = '';
  let looked = 0;
  let moving = false;
  /** Built again: the scene has to hear of it. */
  let fresh = false;

  function build(): void {
    const by = new Map<string, { x: number; y: number; key: string }>();
    for (const e of ctx.state.entities.values()) {
      const def = defOf(e);
      if (def?.roof) by.set(spot(corner(e).x, corner(e).y), { ...corner(e), key: def.key });
    }
    const key = [...by].map(([k, r]) => `${k}${r.key}`).join() + [...by.values()].map((r) => +m.probe.encloses(r.x, r.y)).join('');
    if (key === known) return;
    known = key;
    fresh = true;
    const before = new Set(tiles.filter((t) => t.lifted).map((t) => spot(t.x, t.y)));
    for (const t of tiles) t.view.destroy({ children: true });
    tiles = [];
    const first = by.values().next().value;
    if (!first) return;
    origin = { x: first.x, y: first.y };
    const has = (x: number, y: number): boolean => by.has(spot(x, y));
    // The front wall shows its face, as in the towns.
    const front = (x: number, y: number): boolean => m.probe.encloses(x, y) && !has(x, y + 1) && !m.probe.encloses(x, y + 1);
    const over = (x: number, y: number): boolean => has(x, y) && !front(x, y);
    const slope = roofSlope((x, y) => over(x, y) || over(x, y - 1));
    for (const r of by.values()) {
      if (!over(r.x, r.y)) continue;
      const view = new Container();
      // Two slopes read from far: their light is pushed a little, for planks have less relief than slates.
      const v = Math.round(Math.min(1, 0.82 + (slope.light(r.x, r.y) - 0.8) * 1.8) * 255);
      const trim = TRIM(content.structures.need(r.key).color);
      const put = (sprite: string, dy = 0, tint = 0xffffff, mirror = false): void => {
        const s = new Sprite({ texture: ctx.sprites.get(sprite), tint });
        s.position.set(mirror ? ART : 0, dy);
        if (mirror) s.scale.x = -1;
        view.addChild(s);
      };
      put(`structures.${r.key}`, 0, (v << 16) | (v << 8) | v);
      if (slope.ridge(r.x, r.y)) view.addChild(new Graphics().rect(0, ART / 2 - 3, ART, 2).fill(light(trim)).rect(0, ART / 2 - 1, ART, 3).fill(trim).rect(0, ART / 2 + 2, ART, 2).fill({ color: 0x08212a, alpha: 0.45 }));
      if (!over(r.x, r.y + 1)) put('fx.roof-eave', ART, trim);
      if (!over(r.x - 1, r.y)) put('fx.roof-edge', 0, trim);
      if (!over(r.x + 1, r.y)) put('fx.roof-edge', 0, trim, true);
      const lifted = before.has(spot(r.x, r.y));
      view.alpha = lifted ? 0 : 1;
      view.visible = !lifted;
      all.addChild(view);
      tiles.push({ x: r.x, y: r.y, view, lifted });
    }
    moving = true;
  }
  /** Over the room where one is, over those where one sees somebody, and over the porch one stands under. */
  function lift(): void {
    const open = new Set<string>();
    const me = m.here();
    const look = (x: number, y: number): void => {
      if (open.has(spot(x, y))) return;
      for (const t of roomAround(x, y, m.probe) ?? []) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) open.add(spot(t.x + dx, t.y + dy));
    };
    for (const e of ctx.state.entities.values()) if (e.kind === 'player' || e.kind === 'npc' || e.kind === 'mob' || e.kind === 'animal') look(Math.floor(e.shown.x), Math.floor(e.shown.y));
    if (me) {
      const [x, y] = [Math.floor(me.x), Math.floor(me.y)];
      if (m.probe.encloses(x, y)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) look(x + dx, y + dy);
      // Not a room yet: all that holds together over one's head.
      if (!open.has(spot(x, y))) {
        const roof = new Set(tiles.map((t) => spot(t.x, t.y)));
        const todo = roof.has(spot(x, y)) ? [[x, y] as const] : [];
        for (const [tx, ty] of todo) {
          if (open.has(spot(tx, ty)) || !roof.has(spot(tx, ty))) continue;
          open.add(spot(tx, ty));
          todo.push([tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]);
        }
      }
    }
    let changed = false;
    for (const t of tiles) {
      // A room one is not in keeps its roof: bare floor would say that nothing stands there, and only the server knows.
      const now = m.arranging.peek() === 'walls' || open.has(spot(t.x, t.y));
      if (now !== t.lifted) changed = true;
      t.lifted = now;
    }
    if (!changed && !fresh) return;
    fresh = false;
    moving = true;
    m.shut.tiles = new Set(tiles.flatMap((t) => (t.lifted ? [] : [spot(t.x, t.y)])));
    ctx.scene.roofed(m.shut.tiles, tiles.filter((t) => t.lifted));
  }
  m.arranging.subscribe(() => void (looked = 0, moving = true));
  ctx.scene.onFrame((ms, view) => {
    const now = performance.now();
    if (now - looked > LOOK_MS) {
      looked = now;
      build();
      lift();
    }
    all.visible = tiles.length > 0;
    if (!tiles.length) return;
    const at = ctx.scene.toScreen(origin);
    all.position.set(Math.round(at.x), Math.round(at.y));
    all.scale.set(view.scale / ART);
    for (const t of tiles) t.view.position.set(deltaX(origin.x, t.x) * ART, (t.y - origin.y) * ART);
    if (!moving) return;
    moving = false;
    const step = still() ? 1 : ms / LIFT_MS;
    // Who works on the walls still guesses the roof.
    const up = m.arranging.peek() === 'walls' ? 0.35 : 0;
    for (const t of tiles) {
      const goal = t.lifted ? up : 1;
      if (t.view.alpha === goal) continue;
      t.view.alpha = t.view.alpha > goal ? Math.max(t.view.alpha - step, goal) : Math.min(t.view.alpha + step, goal);
      t.view.visible = t.view.alpha > 0;
      moving = true;
    }
  });
}
