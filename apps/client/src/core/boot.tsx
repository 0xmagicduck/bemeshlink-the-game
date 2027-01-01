import { content } from '@bml/content';
import { FLAG, LOTS, type Lot, type Pos, chunkIdAt, dayFraction, daylight, distance } from '@bml/shared';
import { render } from 'preact';
import type { Action, ClientContext, ClientEntity, ClientFeature } from './api.ts';
import { addTexts, lang, nameOf, t, text } from './i18n.ts';
import { Input } from './input.ts';
import { Net } from './net.ts';
import { Scene } from './scene.ts';
import { createSound } from './sound.ts';
import { Sprites } from './sprites.ts';
import { App, Ui } from './ui.tsx';
import { ClientWorld } from './world.ts';
import * as coreTexts from './texts.ts';

/** A little less than what the server allows. */
const HAND_TILES = 2.5;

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

  const actionsOf = (entity: ClientEntity): Action[] => providers.flatMap((p) => p(entity));
  const tileActionsOf = (x: number, y: number): Action[] => {
    const tile = world.tile(x, y);
    return tile ? tileProviders.flatMap((p) => p({ x, y, level: world.predicted.level }, tile)) : [];
  };
  scene.onTap(0, (at, entity) => {
    const actions = [...(entity ? actionsOf(entity) : []), ...tileActionsOf(Math.floor(at.x), Math.floor(at.y))];
    if (actions.length === 1) actions[0]!.run();
    ui.menu.value = actions.length > 1 ? { label: entity?.comps.name ?? t('ui.actions'), actions } : undefined;
  });
  /** The nearest thing one can act on: the lamp-coloured button, and the action key. */
  const nearest = (): Action | undefined => {
    const me = world.me.peek();
    if (!me || (me.comps.flags ?? 0) & FLAG.dead) return undefined;
    if (me.comps.ride) return { label: 'act.dismount', run: () => net.send('ride.dismount', {}) };
    const here = world.centre;
    let best: Action | undefined;
    let gap = HAND_TILES;
    for (const e of world.entities.values()) {
      const away = e.id === me.id ? Infinity : distance(here, e.shown);
      const action = away < gap ? actionsOf(e)[0] : undefined;
      if (action) [best, gap] = [action, away];
    }
    for (let y = Math.floor(here.y - HAND_TILES); y <= here.y + HAND_TILES; y++) {
      for (let x = Math.floor(here.x - HAND_TILES); x <= here.x + HAND_TILES; x++) {
        const away = distance(here, { x: x + 0.5, y: y + 0.5 });
        const action = away < gap ? tileActionsOf(x, y)[0] : undefined;
        if (action) [best, gap] = [action, away];
      }
    }
    return best;
  };
  // What the core handles itself on the server.
  providers.push((e) => {
    const seats = e.kind === 'vehicle' ? content.vehicles.byId(e.def)?.seats : e.kind === 'animal' ? content.animals.byId(e.def)?.carrier?.seats : 0;
    return seats ? [{ label: 'act.ride', run: () => net.send('ride.mount', { entity: e.id }) }] : [];
  });
  tileProviders.push(({ x, y }, { object }) => {
    const def = content.objects.byId(object);
    if (def?.leads) return [{ label: `act.${def.leads}`, run: () => net.send('climb', { x, y }) }];
    return def?.toggles ? [{ label: def.solid ? 'act.open' : 'act.close', run: () => net.send('door.toggle', { x, y }) }] : [];
  });
  net.on('toast', (m) => ui.toast(m.level, text(m.text)));
  net.on('error', ({ code, reload }) => !reload && code !== 'error.sessionExpired' && code !== 'error.banned' && ui.toast('error', t(code)));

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
        if (panel.key) input.bind(panel.key, panel.title, () => world.playing.peek() && (!panel.needs || world.readouts.peek().has(panel.needs)) && ui.toggle(panel.id));
      },
      open: (id) => void (ui.opened.value = id),
      close: () => void (ui.opened.value = undefined),
      opened: ui.opened,
      screen(screen) {
        ui.screens.value = [...ui.screens.peek(), screen].toSorted((a, b) => b.priority - a.priority);
      },
      toast: (level, key, params) => ui.toast(level, t(key, params)),
    },
    actions: (provider) => void providers.push(provider),
    tileActions: (provider) => void tileProviders.push(provider),
    onTap: (priority, handler) => scene.onTap(priority, handler),
    keys: { bind: (code, label, down, up) => input.bind(code, label, down, up), list: input.labels },
    scene: { layer: (z) => scene.layer(z), onFrame: (run) => scene.onFrame(run), toScreen: scene.toScreen, toWorld: scene.toWorld, pointer: () => scene.pointer, draw: (kind, renderer, when) => scene.draw(kind, renderer, when) },
    sprites: { get: (key) => sprites.get(key), provide: (find) => sprites.provide(find), paint: (canvas, key) => sprites.paint(canvas, key) },
    sound,
  });

  for (const lot of LOTS) {
    const path = Object.keys(modules).find((p) => p.includes(`/${lot}/`));
    if (!path) continue;
    const { feature } = modules[path]!;
    addTexts(feature.i18n);
    feature.setup(context(lot));
  }
  input.bind('KeyE', 'keys.act', () => nearest()?.run());
  let looked = 0;
  scene.onFrame(() => {
    if (performance.now() - looked < 120) return;
    looked = performance.now();
    ui.main.value = nearest();
  });
  input.touchOn(document.querySelector('#world')!);

  scene.onFrame((_ms, { centre }) => {
    const [light, now] = [daylight(world.now(), centre.x), dayFraction(world.now(), centre.x)];
    const biome = content.biomes.byId(world.chunks.get(chunkIdAt(centre.x, centre.y, centre.level))?.biome ?? -1)?.key ?? '';
    sound.describe({ time: light === 1 ? 'day' : light === 0 ? 'night' : now < 0.5 ? 'dawn' : 'dusk', biome });
  });

  render(<App ui={ui} input={input} playing={world.playing} connection={net.connection} readouts={world.readouts} />, document.querySelector('#ui')!);
  // Pixi draws a text once: with the fallback font if its own comes later.
  await Promise.allSettled(['700 15px B612', '15px B612', 'italic 17px Alegreya', '25px Alegreya'].map((f) => document.fonts.load(f)));
  ui.covered = (left, bottom) => scene.cover(left, bottom);
  await scene.start(document.querySelector('#world')!, () => (ui.screen.peek() ? { dx: 0, dy: 0, run: false } : input.read()));
  net.connect();
  // Handle for the end-to-end tests, only against a server in test mode.
  net.test.subscribe((test) => test && Object.assign(globalThis, { bml: { world, net, scene, send: net.send.bind(net) } }));
}
