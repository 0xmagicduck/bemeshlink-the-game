import { content } from '@bml/content';
import { FLAG, LOTS, type Lot, type Pos, type Vec, chunkIdAt, dayFraction, daylight, deltaX, distance, doorInView, lineClear, wrapX } from '@bml/shared';
import { computed, signal } from '@preact/signals';
import { render } from 'preact';
import type { Action, ClientContext, ClientEntity, ClientFeature } from './api.ts';
import { Away } from './away.tsx';
import { addTexts, lang, nameOf, t, text } from './i18n.ts';
import { Input } from './input.ts';
import { Net } from './net.ts';
import { Scene } from './scene.ts';
import { createSound } from './sound.ts';
import { Sprites } from './sprites.ts';
import { App, Ui, granted } from './ui.tsx';
import { keepShell } from './update.ts';
import { ClientWorld } from './world.ts';
import * as coreTexts from './texts.ts';

/** A little less than what the server allows. */
const HAND_TILES = 2.5;
/** In tiles: what one faces, and what was already chosen, seem that much nearer. The choice does not flicker. */
const FACING = 0.5;
const KEPT = 0.35;
/** What lies on the ground goes before the scenery beside it: turning round does not separate two things on the same side. */
const LOOSE = 0.7;
const AWAY_MS = 2500;
type Target = { /** What it is, to know it again */ key: string; at: Vec; /** Of its picture on the ground */ tiles: number; /** When it is not square */ high?: number; name: string | undefined; actions: Action[] };

const modules = import.meta.glob<{ feature: ClientFeature }>('../features/*/index.{ts,tsx}', { eager: true });

export async function boot(): Promise<void> {
  const net = new Net();
  const world = new ClientWorld(net);
  const sprites = new Sprites();
  const scene = new Scene(world, sprites);
  const input = new Input();
  const ui = new Ui();
  const sound = createSound();
  const providers: ((entity: ClientEntity) => Action[])[] = [];
  addTexts(coreTexts);

  const tileProviders: ((at: Pos, tile: { ground: number; object: number }) => Action[])[] = [];

  const actionsOf = (entity: ClientEntity): Action[] => providers.flatMap((p) => p(entity)).toSorted((a, b) => Number(a.aside ?? false) - Number(b.aside ?? false));
  const tileActionsOf = (x: number, y: number): Action[] => {
    const tile = world.tile(x, y);
    return tile ? tileProviders.flatMap((p) => p({ x, y, level: world.predicted.level }, tile)) : [];
  };
  const defOf = ({ kind, def }: ClientEntity) => ({ structure: content.structures, item: content.items, mob: content.mobs, npc: content.characters, vehicle: content.vehicles, animal: content.animals } as Partial<Record<string, { byId(id: number): { name: { fr: string; en: string } } | undefined }>>)[kind]?.byId(def);
  const entityTarget = (e: ClientEntity): Target => {
    const def = defOf(e);
    const size = e.kind === 'structure' ? content.structures.byId(e.def)?.size : undefined;
    const [tiles, high] = !size ? [1, 1] : (e.comps.build?.rot ?? 0) % 2 ? [size.h, size.w] : [size.w, size.h];
    return { key: `e${e.id}`, at: size ? { x: e.shown.x + (tiles - 1) / 2, y: e.shown.y + (high - 1) / 2 } : { x: e.shown.x, y: e.shown.y - 0.35 }, tiles, high, name: e.comps.name ?? e.comps.animal?.name ?? (def && nameOf(def)), actions: actionsOf(e) };
  };
  const tileTarget = (x: number, y: number): Target => {
    const def = content.objects.byId(world.tile(x, y)?.object ?? 0);
    return { key: `t${x},${y}`, at: { x: x + 0.5, y: y + 0.5 }, tiles: 1, /* "Open" is enough in front of a door. */ name: def && !def.toggles && !def.leads ? nameOf(def) : undefined, actions: tileActionsOf(x, y) };
  };
  scene.onTap(0, (at, entity) => {
    const on = entity && entityTarget(entity);
    const tile = tileTarget(Math.floor(at.x), Math.floor(at.y));
    const actions = [...(on?.actions ?? []), ...tile.actions];
    const alone = actions.length === 1 && !actions[0]!.aside;
    if (alone) actions[0]!.run();
    const place = scene.toPage(at);
    ui.menu.value = actions.length && !alone ? { label: (on?.actions.length ? on : tile).name ?? t('ui.actions'), actions, at: place } : undefined;
  });
  /** As the server judges it: the door of the next house is not offered through a wall. */
  const withinReach = (x: number, y: number): boolean => {
    const at = { x: x + 0.5, y: y + 0.5, level: world.centre.level };
    return content.objects.byId(world.tile(x, y)?.object ?? 0)?.toggles ? doorInView(world.centre, at, world.opaque) : lineClear(world.centre, at, world.blocked);
  };
  const byHand = (e: ClientEntity | undefined): boolean => e?.kind === 'vehicle' && !!content.vehicles.byId(e.def)?.hands;
  /** A wide structure is at hand from any of its sides, not from its first tile alone. */
  const nearestSide = (e: ClientEntity, from: Vec): Vec => {
    const size = e.kind === 'structure' ? content.structures.byId(e.def)?.size : undefined;
    if (!size || size.w * size.h === 1) return e.shown;
    const [w, h] = (e.comps.build?.rot ?? 0) % 2 ? [size.h, size.w] : [size.w, size.h];
    return { x: wrapX(e.shown.x + Math.min(Math.max(deltaX(e.shown.x, from.x), 0), w - 1)), y: e.shown.y + Math.min(Math.max(from.y - e.shown.y, 0), h - 1) };
  };
  /** The nearest thing one can act on: the lamp-coloured button, and the action key. */
  let chosen = '';
  const nearest = (): Target | undefined => {
    const me = world.me.peek();
    if (!me || (me.comps.flags ?? 0) & FLAG.dead) return undefined;
    if (me.comps.ride) return { key: 'ride', at: world.centre, tiles: 0, name: undefined, actions: [{ label: byHand(world.entities.get(me.comps.ride.carrier)) ? 'act.release' : 'act.dismount', run: () => net.send('ride.dismount', {}) }] };
    const here = world.centre;
    const { heading } = world;
    const weigh = (at: Vec, key: string, loose: boolean): number => {
      const away = distance(here, at);
      if (away >= HAND_TILES) return Infinity;
      const ahead = away > 0.2 ? (deltaX(here.x, at.x) * heading.x + (at.y - here.y) * heading.y) / away : 0;
      return away - ahead * FACING - (key === chosen ? KEPT : 0) - (loose ? LOOSE : 0);
    };
    let best: Target | undefined;
    let gap = Infinity;
    const offer = (at: Vec, key: string, make: () => Target | undefined, loose = false): void => {
      const weight = weigh(at, key, loose);
      if (weight >= gap) return;
      const target = make();
      if (target?.actions[0] && !target.actions[0].aside) [best, gap] = [target, weight];
    };
    for (const e of world.entities.values()) if (e.id !== me.id) offer(e.kind === 'structure' && content.structures.byId(e.def)?.encloses ? { x: e.shown.x, y: e.shown.y - 0.01 } : nearestSide(e, here), `e${e.id}`, () => entityTarget(e), e.kind === 'item');
    for (let y = Math.floor(here.y - HAND_TILES); y <= here.y + HAND_TILES; y++) for (let x = Math.floor(here.x - HAND_TILES); x <= here.x + HAND_TILES; x++) offer({ x: x + 0.5, y: y + 0.5 }, `t${x},${y}`, () => (withinReach(x, y) ? tileTarget(x, y) : undefined));
    chosen = best?.key ?? '';
    return best;
  };
  // What the core handles itself on the server.
  providers.push((e) => {
    // Who may ride an animal depends on its keeper: lot R offers it.
    const seats = e.kind === 'vehicle' ? content.vehicles.byId(e.def)?.seats : 0;
    return seats ? [{ label: byHand(e) ? 'act.pull' : 'act.ride', run: () => net.send('ride.mount', { entity: e.id }) }] : [];
  });
  net.on('toast', (m) => ui.toast(m.level, text(m.text)));
  const takers: ((code: string) => boolean)[] = [];
  net.on('error', ({ code, reload }) => !reload && code !== 'error.sessionExpired' && code !== 'error.banned' && !takers.some((take) => take(code)) && ui.toast('error', t(code)));

  const context = (lot: Lot): ClientContext => ({
    lot,
    test: net.test,
    send: (name, data) => net.send(name, data),
    on: (name, handler) => net.on(name, handler),
    t,
    text,
    name: nameOf,
    lang,
    state: {
      connection: net.connection,
      session: net.session,
      playing: world.playing,
      me: world.me,
      entities: world.entities,
      revision: world.revision,
      containers: world.containers,
      hold: world.hold,
      weather: world.weather,
      readouts: world.readouts,
      now: world.now,
      tile: world.tile,
      blocked: world.blocked,
    },
    ui: {
      hud(slot, entry) {
        const all = ui.hud.peek();
        ui.hud.value = { ...all, [slot]: [...all[slot], entry].toSorted((a, b) => a.order - b.order) };
      },
      panel(panel) {
        ui.panels.value = [...ui.panels.peek(), panel].toSorted((a, b) => (a.order ?? 0) - (b.order ?? 0));
        if (panel.key) input.bind(panel.key, panel.title, () => world.playing.peek() && granted(world.readouts, panel) && ui.toggle(panel.id));
      },
      open: (id) => void (ui.opened.value = id),
      close: () => void (ui.opened.value = undefined),
      opened: ui.opened,
      screen(screen) {
        ui.screens.value = [...ui.screens.peek(), screen].toSorted((a, b) => b.priority - a.priority);
      },
      confirm: (question) => ui.confirm(question),
      toast: (level, key, params) => ui.toast(level, t(key, params)),
      refusal: (take) => void takers.push(take),
    },
    actions: (provider) => void providers.push(provider),
    tileActions: (provider) => void tileProviders.push(provider),
    onTap: (priority, handler) => scene.onTap(priority, handler),
    keys: { bind: (code, label, down, up) => input.bind(code, label, down, up), list: input.labels },
    scene: { layer: (z) => scene.layer(z), onFrame: (run) => scene.onFrame(run), toScreen: scene.toScreen, toWorld: scene.toWorld, pointer: () => scene.pointer, light: (at, tiles, strength) => scene.light(at, tiles, strength), lamp: (of) => scene.lamp(of), roofed: (shut, under) => scene.roofed(shut, under), burst: (at, burst) => scene.burst(at, burst), push: (x, y) => scene.push(x, y), strike: (id, ms) => scene.strike(id, Math.min(ms, 120)), draw: (kind, renderer, when) => scene.draw(kind, renderer, when) },
    sprites: { get: (key) => sprites.get(key), provide: (find) => sprites.provide(find), people: (draw) => void (sprites.dressed = draw), grounds: (color) => void (sprites.ground = color), paint: (canvas, key) => sprites.paint(canvas, key) },
    sound,
  });

  for (const lot of LOTS) {
    const path = Object.keys(modules).find((p) => p.includes(`/${lot}/`));
    if (!path) continue;
    const { feature } = modules[path]!;
    addTexts(feature.i18n);
    feature.setup(context(lot));
  }
  // After those of the lots: at the bottom of a shaft, whoever leans on the wall means the wall.
  tileProviders.push(({ x, y }, { object }) => {
    const def = content.objects.byId(object);
    if (def?.leads) return [{ label: `act.${def.leads}`, run: () => net.send('climb', { x, y }) }];
    return def?.toggles ? [{ label: def.solid ? 'act.open' : 'act.close', run: () => net.send('door.toggle', { x, y }) }] : [];
  });
  const act = (): void => {
    const target = nearest();
    if (!target) return;
    scene.confirm();
    sound.cue('ui.act', { at: target.at });
    target.actions[0]!.run();
  };
  ui.act = act;
  const more = (): void => {
    const target = nearest();
    if (target && target.actions.length > 1) ui.menu.value = { label: target.name ?? t('ui.actions'), actions: target.actions, at: scene.toPage(target.at) };
  };
  ui.more = more;
  // The title says that it connects; after that, the truth.
  const away = signal(false);
  let silence: ReturnType<typeof setTimeout> | undefined;
  net.connection.subscribe((state) => {
    if (state === 'offline' || state === 'connecting') return void (silence ??= setTimeout(() => (away.value = true), AWAY_MS));
    clearTimeout(silence);
    silence = undefined;
    away.value = false;
  });
  ui.screens.value = [{ id: 'away', priority: 90, when: computed(() => away.value && !world.playing.value), component: () => <Away retry={() => net.retry()} /> }, ...ui.screens.peek()].toSorted((a, b) => b.priority - a.priority);
  input.bind('KeyE', 'keys.act', act);
  input.bind('KeyF', 'keys.more', more);
  let looked = 0;
  scene.onFrame(() => {
    if (performance.now() - looked < 100) return;
    looked = performance.now();
    // While one builds or arranges, the hands are full.
    const busy = document.documentElement.matches('.is-building, .is-homing');
    const target = busy ? undefined : nearest();
    const action = target?.actions[0];
    const before = ui.main.peek();
    const more = !!target && target.actions.length > 1;
    if (before?.label !== action?.label || before?.name !== target?.name || !!before?.more !== more) ui.main.value = action && { label: action.label, danger: action.danger, name: target!.name, more };
    scene.mark = target?.tiles ? target : undefined;
    // The mouse shows what it would do before one clicks.
    const at = busy || input.touch.peek() ? undefined : scene.pointer;
    const entity = at && scene.under(at);
    const over = at && [entity && entityTarget(entity), tileTarget(Math.floor(at.x), Math.floor(at.y))].find((o) => o?.actions.length);
    scene.hovered = over && over.key !== target?.key ? over : undefined;
    scene.app.canvas.style.cursor = over ? 'pointer' : '';
  });
  scene.onFlash = () => sound.cue('sky.thunder');
  scene.onStep = (at, material) => sound.cue(`step.${material || 'dirt'}`, { at });
  input.touchOn(document.querySelector('#world')!);

  scene.onFrame((_ms, { centre }) => {
    const [light, now] = [daylight(world.now(), centre.x), dayFraction(world.now(), centre.x)];
    const biome = content.biomes.byId(world.chunks.get(chunkIdAt(centre.x, centre.y, centre.level))?.biome ?? -1)?.key ?? '';
    sound.describe({ time: light === 1 ? 'day' : light === 0 ? 'night' : now < 0.5 ? 'dawn' : 'dusk', biome });
  });

  render(<App ui={ui} input={input} playing={world.playing} connection={net.connection} retry={() => net.retry()} readouts={world.readouts} />, document.querySelector('#ui')!);
  // Pixi draws a text once: with the fallback font if its own comes later.
  await Promise.allSettled(['700 15px B612', '15px B612', 'italic 17px Alegreya', '25px Alegreya'].map((f) => document.fonts.load(f)));
  ui.covered = (left, bottom) => scene.cover(left, bottom);
  await scene.start(document.querySelector('#world')!, () => (ui.screen.peek() ? { dx: 0, dy: 0, run: false } : input.read()));
  keepShell(net.connection, () => !!ui.opened.peek() || !!ui.question.peek() || !!document.activeElement?.matches('input, textarea, select'));
  net.connect();
  // Handle for the end-to-end tests, only against a server in test mode.
  net.test.subscribe((test) => test && Object.assign(globalThis, { bml: { world, net, scene, send: net.send.bind(net), actions: (provider: (typeof providers)[number]) => providers.push(provider) } }));
}
