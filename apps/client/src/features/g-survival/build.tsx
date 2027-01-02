import { content } from '@bml/content';
import { type Pos, type StructureDef, type VehicleDef, type Vec, distance, footprint, seasonAt, tileKey, wrapX } from '@bml/shared';
import { BUILD_REACH, type Refusal, placement } from '@bml/shared/rules/g-survival/index';
import { ofHouse, placing } from '@bml/shared/rules/q-homes/placing';
import { signal } from '@preact/signals';
import { Container, Graphics, Sprite } from 'pixi.js';
import type { ClientContext, ClientEntity } from '../../core/api.ts';
import { Button } from '../../core/kit.tsx';
import { lang } from '../../core/i18n.ts';
import type { Catalogue, Group } from './catalogue.tsx';
import type { Model } from './model.ts';

const ART = 32;
const TAKEN = new Set(['build.no.taken', 'home.no.taken']);
const GOOD = 0xe0eee6;
const BAD = 0xe9805a;
const LIMIT = 0xf2b65c;
/** With the mouse still for so long, one aims by walking. */
const STILL_MS = 2000;
const FAMILIES: [key: string, of: readonly string[]][] = [
  ['work', ['workshop']], ['shelter', ['wall', 'door', 'window', 'roof', 'stair']], ['ground', ['claim']], ['home', ['storage', 'bed', 'light', 'decor', 'furniture']],
  ['radio', ['radio']], ['energy', ['power']], ['farm', ['farm']], ['defence', ['trap']],
];
/** To one of the four sides: slantwise, the shape would be out of reach of the hand that just put it down. */
const straight = ({ x, y }: Vec): Vec => (Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) || 1 });
const BREATHES = new Set(['player', 'mob', 'npc', 'animal', 'vehicle']);
/** Like the server: a vehicle is put down on one free tile. */
const CART = { category: 'decor', size: { w: 1, h: 1 }, solid: true } as StructureDef;

export type Build = ReturnType<typeof build>;
/** The means to build, and the mode where one does: a shape on the ground that says by itself whether it holds there. */
export function build(ctx: ClientContext, m: Model, { Legend, Title, Cost, lacking }: Catalogue) {
  const { t } = ctx;
  const chosen = signal<number | undefined>(undefined);
  const ghost = signal<{ id: number; rot: number } | undefined>(undefined);
  const refused = signal<Refusal | undefined>(undefined);
  const left = signal(0);
  let at: Vec = { x: 0, y: 0 };
  let aimed: 'walk' | 'mouse' | 'finger' = 'walk';
  let heading: Vec = { x: 0, y: 1 };
  let [moved, before] = [0, undefined as Vec | undefined];

  const pieceOf = (key: string): string | undefined => content.items.list.find((i) => i.places === key || i.plants === key)?.key;
  const costOf = (def: StructureDef | VehicleDef): { item: string; qty: number }[] => {
    const piece = pieceOf(def.key);
    return piece ? [{ item: piece, qty: 1 }] : def.cost;
  };
  const defOf = (id: number): StructureDef | VehicleDef | undefined => content.structures.byId(id) ?? content.vehicles.byId(id);
  const shapeOf = (def: StructureDef | VehicleDef): StructureDef => ('category' in def ? def : CART);
  const spriteOf = (def: StructureDef | VehicleDef): string => def.sprite ?? `${'category' in def ? 'structures' : 'vehicles'}.${def.key}`;

  // ---- The list --------------------------------------------------------------------------------------------------------
  const List = () => {
    const sign = (def: StructureDef | VehicleDef) => ({ id: def.id, sprite: spriteOf(def), name: ctx.name(def), ready: m.times(costOf(def)) > 0 });
    const usable = content.structures.list.filter((d) => costOf(d).length);
    const groups: Group[] = [
      ...FAMILIES.map(([key, of]) => ({ key, title: t(`build.${key}`), signs: usable.filter((d) => of.includes(d.category)).map(sign) })),
      { key: 'wheels', title: t('build.wheels'), signs: content.vehicles.list.filter((v) => !v.rail && costOf(v).length).map(sign) },
    ];
    const all = groups.flatMap((g) => g.signs);
    const now = all.find((x) => x.id === chosen.value) ?? all.find((x) => x.ready) ?? all[0];
    if (now && chosen.peek() !== now.id) queueMicrotask(() => void (chosen.value = now.id));
    const def = now && defOf(now.id);
    if (!def) return null;
    const why = lacking(costOf(def));
    return (
      <Legend groups={groups} chosen={chosen}>
        <Title sprite={spriteOf(def)} name={ctx.name(def)} text={def.desc?.[lang.value]} />
        <Cost cost={costOf(def)} />
        <div class="make">
          <Button tone="primary" disabled={!!why} onClick={() => start(def.id)}>{why ?? t('build.choose')}</Button>
        </div>
      </Legend>
    );
  };

  // ---- The mode --------------------------------------------------------------------------------------------------------
  function start(id: number): void {
    const def = defOf(id);
    if (!def) return;
    const go = (): void => {
      ctx.ui.close();
      aimed = 'walk';
      const dir = ((ctx.state.me.peek()?.comps.dir ?? 64) / 128) * Math.PI;
      heading = straight({ x: Math.cos(dir), y: Math.sin(dir) });
      // Aimed and judged before the button shows: a quick hand would put it at the spot of before, or nowhere.
      const me = m.here();
      const what = shapeOf(def);
      size = what.size;
      if (me) {
        ahead(me);
        refused.value = judge(what, 0, me);
      }
      ghost.value = { id, rot: 0 };
    };
    if (!('category' in def) || !def.claim) return go();
    void ctx.ui.confirm({ title: t('claim.warnTitle'), text: t('claim.warn'), confirm: t('claim.warnGo'), cancel: t('claim.warnBack') }).then((yes) => {
      if (!yes) return;
      ctx.send('claim.acknowledge', {});
      go();
    });
  }
  const stop = (): void => void (ghost.value = undefined);
  const turn = (): void => {
    const g = ghost.peek();
    if (g && turns(g.id)) ghost.value = { ...g, rot: (g.rot + 1) % 4 };
  };
  /** A square thing is the same whichever way it looks. */
  const turns = (id: number): boolean => {
    const { w, h } = shapeOf(defOf(id)!).size;
    return w !== h;
  };
  /** Where the last one was put: one has done there, until one aims elsewhere. */
  let last: { x: number; y: number; at: number } | undefined;
  const placed = signal(false);
  /** What already stands there, when it is in the way. */
  const inTheWay = (): ClientEntity | undefined => (!TAKEN.has(refused.peek()?.key ?? '') ? undefined : [...ctx.state.entities.values()].find((e) => {
    const def = e.kind === 'structure' && e.comps.build?.owner !== undefined ? content.structures.byId(e.def) : undefined;
    return def && footprint(Math.floor(e.shown.x), Math.floor(e.shown.y), def.size, e.comps.build?.rot ?? 0).some((c) => c.x === at.x && c.y === at.y);
  }));
  function put(): void {
    const g = ghost.peek();
    if (!g || placed.peek()) return;
    const there = inTheWay();
    if (there) return m.open(there, 'care');
    if (refused.peek()) return ctx.sound.cue('ui.refuse');
    ctx.send('build.place', { structure: g.id, x: wrapX(at.x), y: at.y, rot: g.rot });
    ctx.sound.cue('build.place', { at });
    [last, placed.value] = [{ ...at, at: performance.now() }, true];
    const def = defOf(g.id)!;
    // Enough for one: the hands are free again.
    if (left.peek() <= 1 || ('claim' in def && def.claim)) stop();
  }
  ghost.subscribe((g) => document.documentElement.classList.toggle('is-building', !!g));
  ctx.state.playing.subscribe((on) => void (on || stop()));
  ctx.ui.opened.subscribe((id) => void (id && stop()));
  // The keys of the hands serve the building while it lasts. Before the others: they would open the door next to it.
  addEventListener('keydown', (e) => {
    const run = ghost.peek() && { KeyE: put, KeyF: turn, Escape: stop }[e.code];
    if (!run || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) run();
  }, { capture: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && e.target instanceof HTMLCanvasElement) [aimed, moved] = ['mouse', performance.now()];
  });
  let size = { w: 1, h: 1 };
  const around = (p: Vec): Vec => ({ x: Math.floor(p.x - (size.w - 1) / 2), y: Math.floor(p.y - (size.h - 1) / 2) });
  /** Before one's feet, on the side one looks to. */
  const ahead = (here: Vec): void => {
    const far = 0.9 + Math.max(size.w, size.h) / 2;
    at = { x: Math.floor(here.x + heading.x * far - (size.w - 1) / 2), y: Math.floor(here.y + heading.y * far - (size.h - 1) / 2) };
  };
  ctx.onTap(50, (to) => {
    if (!ghost.peek()) return false;
    const spot = around(to);
    const again = aimed === 'mouse' || (spot.x === at.x && spot.y === at.y);
    at = spot;
    // Judged there at once: the last image was about another place.
    const g = ghost.peek()!;
    refused.value = judge(shapeOf(defOf(g.id)!), g.rot, m.here() ?? to);
    if (again) put();
    else aimed = 'finger';
    return true;
  });

  // ---- On the ground ---------------------------------------------------------------------------------------------------
  const layer = ctx.scene.layer(245);
  const shape = new Sprite();
  shape.anchor.set(0.5, 1);
  const frame = new Graphics();
  layer.addChild(frame, shape);
  let covers = { revision: -1, by: new Map<number, StructureDef[]>() };
  const structuresAt = (x: number, y: number, level: number): StructureDef[] => {
    const revision = ctx.state.revision.peek();
    if (covers.revision !== revision) {
      covers = { revision, by: new Map() };
      for (const e of ctx.state.entities.values()) {
        const def = e.kind === 'structure' ? content.structures.byId(e.def) : undefined;
        if (!def) continue;
        for (const tile of footprint(Math.floor(e.shown.x), Math.floor(e.shown.y), def.size, e.comps.build?.rot ?? 0)) {
          const key = tileKey(wrapX(tile.x), tile.y, e.shown.level);
          covers.by.set(key, [...(covers.by.get(key) ?? []), def]);
        }
      }
    }
    return covers.by.get(tileKey(wrapX(x), y, level)) ?? [];
  };
  function judge(def: StructureDef, rot: number, me: Pos): Refusal | undefined {
    const { level } = me;
    const middle = { x: at.x + 0.5, y: at.y + 0.5 };
    if (distance({ x: at.x + size.w / 2, y: at.y + size.h / 2 }, me) > BUILD_REACH) return { key: 'build.tooFar' };
    const land = m.claimOver(middle);
    if (land?.info && !land.info.builds) return { key: 'build.no.claim', params: { name: land.info.owner } };
    const { claim } = def;
    if (claim && claimsIn().some((c) => distance(c.at, middle) < c.radius + claim.radius)) return { key: 'claim.tooClose' };
    const site = {
      tile: (x: number, y: number, on = level) => {
        const tile = on === level ? ctx.state.tile(wrapX(x), y) : undefined;
        return tile && { ground: content.grounds.byId(tile.ground), object: content.objects.byId(tile.object) };
      },
      structures: (x: number, y: number, on = level) => structuresAt(x, y, on),
      occupied: (x: number, y: number) => [...ctx.state.entities.values()].some((e) => BREATHES.has(e.kind) && e.shown.level === level && Math.abs(e.shown.x - x - 0.5) < 0.8 && Math.abs(e.shown.y - y - 0.5) < 0.8),
    };
    // A cart is no part of a house.
    if (def === CART || !ofHouse(def)) return placement(def, at.x, at.y, rot, { ...site, level, season: seasonAt(ctx.state.now(), at.y) });
    const key = placing(def, wrapX(at.x), at.y, rot, level, site);
    return key ? { key } : undefined;
  }
  const claimsIn = (): { at: Vec; radius: number }[] => [...ctx.state.entities.values()].flatMap((e) => {
    const radius = e.kind === 'structure' ? content.structures.byId(e.def)?.claim?.radius : undefined;
    return radius ? [{ at: e.shown, radius }] : [];
  });
  // Over the night: a limit that fades with the light is none.
  const limit = new Graphics();
  ctx.scene.layer(340).addChild(limit);
  /** The limit of a territory, as maps draw borders: a dash, a dot, on a dark edge. */
  const border = (centre: Vec, radius: number, scale: number): void => {
    const on = ctx.scene.toScreen(centre);
    const n = Math.round(radius * 2 * Math.PI);
    const width = Math.max(scale / 12, 3);
    for (const [wide, color] of [[width + 2, 0x04121a], [width, LIMIT]] as const) {
      for (let i = 0; i < n; i++) for (const [from, to] of [[0, 0.56], [0.74, 0.82]] as const) {
        const [a, b] = [((i + from) / n) * Math.PI * 2, ((i + to) / n) * Math.PI * 2];
        limit.moveTo(on.x + Math.cos(a) * radius * scale, on.y + Math.sin(a) * radius * scale).lineTo(on.x + Math.cos(b) * radius * scale, on.y + Math.sin(b) * radius * scale);
      }
      limit.stroke({ width: wide, color });
    }
  };
  ctx.scene.onFrame((_ms, view) => {
    frame.clear();
    limit.clear();
    const g = ghost.peek();
    const me = ctx.state.me.peek();
    const def = g && defOf(g.id);
    shape.visible = !!def && !!me;
    const open = ctx.ui.opened.peek() === 'thing' ? ctx.state.entities.get(m.thing.peek() ?? 0) : undefined;
    const limits = g || (open && content.structures.byId(open.def)?.claim);
    if (limits) for (const c of claimsIn()) border(c.at, c.radius, view.scale);
    lines(open, view.scale);
    if (!g || !def || !me) return;
    const what = shapeOf(def);
    size = g.rot % 2 ? { w: what.size.h, h: what.size.w } : what.size;
    const here = { x: view.centre.x, y: view.centre.y };
    if (before && distance(before, here) > 0.02) {
      const far = distance(before, here);
      if (far < 2) heading = straight({ x: here.x - before.x, y: here.y - before.y });
      if (aimed === 'finger' ? distance(at, here) > BUILD_REACH : performance.now() - moved > STILL_MS) aimed = 'walk';
    }
    before = here;
    const p = aimed === 'mouse' ? ctx.scene.pointer() : undefined;
    if (p) at = around(p);
    else if (aimed === 'walk') ahead(here);
    const why = judge(what, g.rot, view.centre);
    // Until the server has answered, then as long as it stands there.
    const done = !!last && last.x === at.x && last.y === at.y && (performance.now() - last.at < 1000 || TAKEN.has(why?.key ?? ''));
    if (!done) last = undefined;
    if (placed.peek() !== done) placed.value = done;
    if (why?.key !== refused.peek()?.key) refused.value = why;
    const more = m.times(costOf(def));
    if (left.peek() !== more) left.value = more;
    if (done) return void (shape.visible = false);
    const color = why ? BAD : GOOD;
    for (const tile of footprint(at.x, at.y, what.size, g.rot)) {
      const c = ctx.scene.toScreen(tile);
      const [x, y, s] = [Math.round(c.x), Math.round(c.y), Math.round(view.scale)];
      frame.rect(x, y, s, s).fill({ color, alpha: 0.18 });
      // Crossed out: one reads it without the colour.
      if (why) frame.moveTo(x + s * 0.2, y + s * 0.2).lineTo(x + s * 0.8, y + s * 0.8).moveTo(x + s * 0.8, y + s * 0.2).lineTo(x + s * 0.2, y + s * 0.8).stroke({ width: Math.max(s / 16, 2), color });
    }
    const corner = ctx.scene.toScreen(at);
    frame.rect(Math.round(corner.x), Math.round(corner.y), Math.round(size.w * view.scale), Math.round(size.h * view.scale)).stroke({ width: 2, color });
    const rotated = g.rot % 2 && what.size.w !== what.size.h ? '.r' : '';
    const texture = ctx.sprites.get(spriteOf(def) + rotated);
    if (shape.texture !== texture) shape.texture = texture;
    const foot = ctx.scene.toScreen({ x: at.x + size.w / 2, y: at.y + size.h });
    shape.position.set(Math.round(foot.x), Math.round(foot.y));
    shape.scale.set(view.scale / ART);
    shape.alpha = why ? 0.45 : 0.85;
    shape.tint = why ? BAD : 0xffffff;
    if ('claim' in def && def.claim) border({ x: at.x + 0.5, y: at.y + 0.5 }, def.claim.radius, view.scale);
  });
  /** The cables of what one looks at. */
  function lines(from: ClientEntity | undefined, scale: number): void {
    const info = m.power.peek();
    if (!from || info?.entity !== from.id) return;
    const top = (e: ClientEntity): Vec => ctx.scene.toScreen({ x: e.shown.x, y: e.shown.y - 0.6 });
    const a = top(from);
    for (const id of info.links) {
      const other = ctx.state.entities.get(id);
      if (!other) continue;
      const b = top(other);
      frame.moveTo(a.x, a.y).quadraticCurveTo((a.x + b.x) / 2, Math.max(a.y, b.y) + scale * 0.5, b.x, b.y);
    }
    if (info.links.length) frame.stroke({ width: Math.max(scale / 16, 2), color: LIMIT });
  }

  // ---- Roofs: over everybody, and lifted when one is under ------------------------------------------------------------
  const roofs = new Map<number, Sprite>();
  const above = ctx.scene.layer(250);
  ctx.scene.draw('structure', { create: () => new Container() }, (e) => !!content.structures.byId(e.def)?.roof);
  ctx.scene.onFrame((_ms, view) => {
    const under = new Map<number, ClientEntity>();
    for (const e of ctx.state.entities.values()) if (e.kind === 'structure' && content.structures.byId(e.def)?.roof) under.set(tileKey(Math.floor(e.shown.x), Math.floor(e.shown.y), e.shown.level), e);
    const lifted = new Set<number>();
    const [cx, cy, level] = [Math.floor(view.centre.x), Math.floor(view.centre.y), view.centre.level];
    const todo = [[cx, cy]];
    while (todo.length) {
      const [x, y] = todo.pop()!;
      const e = under.get(tileKey(wrapX(x!), y!, level));
      if (!e || lifted.has(e.id)) continue;
      lifted.add(e.id);
      todo.push([x! + 1, y!], [x! - 1, y!], [x!, y! + 1], [x!, y! - 1]);
    }
    const seen = new Set<number>();
    for (const e of under.values()) {
      seen.add(e.id);
      let s = roofs.get(e.id);
      if (!s) {
        roofs.set(e.id, (s = new Sprite()));
        s.anchor.set(0.5, 1);
        above.addChild(s);
      }
      const texture = ctx.sprites.get(`structures.${content.structures.byId(e.def)!.key}`);
      if (s.texture !== texture) s.texture = texture;
      // Half a wall higher than the ground it covers.
      const on = ctx.scene.toScreen({ x: e.shown.x, y: e.shown.y + 0.5 - ROOF_UP });
      s.position.set(Math.round(on.x), Math.round(on.y));
      s.scale.set(view.scale / ART);
      s.alpha = lifted.has(e.id) ? 0.14 : 1;
    }
    for (const [id, s] of roofs) {
      if (seen.has(id)) continue;
      s.destroy();
      roofs.delete(id);
    }
  });

  // ---- At the thumb ----------------------------------------------------------------------------------------------------
  const Hand = () => {
    const g = ghost.value;
    const def = g && defOf(g.id);
    if (!g || !def) return null;
    const why = placed.value ? undefined : refused.value;
    const there = why && inTheWay();
    const touch = matchMedia('(pointer: coarse)').matches;
    return (
      <div class="builder" role="group" aria-label={t('build.title')}>
        <p class={why ? 'builder-why short' : 'builder-why'} role="status">
          <b>{ctx.name(def)}</b>
          {why ? t(why.key, why.params) : placed.value ? t('build.next', { n: left.value }) : left.value > 1 ? t('build.left', { n: left.value }) : t(touch ? 'build.here' : 'build.hereKeys')}
        </p>
        <div class="builder-hand">
          <button type="button" class="more" onClick={stop}>{t('build.stop')}</button>
          {turns(g.id) && <button type="button" class="more builder-turn" onClick={turn}>{t('build.turn')}{!touch && <kbd>F</kbd>}</button>}
          <button type="button" class="main-action builder-put" aria-disabled={placed.value || (!!why && !there)} onClick={put}><span>{t(there ? 'thing.care' : 'build.place')}</span>{!touch && <kbd>E</kbd>}</button>
        </div>
      </div>
    );
  };
  ctx.ui.hud('bottomRight', { order: 5, component: Hand });
  return { List, start, stop, ghost, spriteOf, costOf };
}
const ROOF_UP = 0.5;
