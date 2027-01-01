import { content } from '@bml/content';
import { LOTS, type Lot, chunkIdAt, dayFraction, daylight } from '@bml/shared';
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

  const actionsOf = (entity: ClientEntity): Action[] => providers.flatMap((p) => p(entity));
  scene.onTap(0, (_at, entity) => {
    const actions = entity ? actionsOf(entity) : [];
    ui.menu.value = entity && actions.length ? { entity, actions } : undefined;
  });
  net.on('toast', (m) => ui.toast(m.level, text(m.text)));
  net.on('error', ({ code, reload }) => !reload && code !== 'error.sessionExpired' && ui.toast('error', t(code)));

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
        if (panel.key) input.bind(panel.key, panel.title, () => world.playing.peek() && ui.toggle(panel.id));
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
    onTap: (priority, handler) => scene.onTap(priority, handler),
    keys: { bind: (code, label, down, up) => input.bind(code, label, down, up), list: input.labels },
    scene: { layer: (z) => scene.layer(z), onFrame: (run) => scene.onFrame(run), toScreen: scene.toScreen, draw: (kind, renderer) => scene.draw(kind, renderer) },
    sprites: { get: (key) => sprites.get(key), provide: (find) => sprites.provide(find) },
    sound,
  });

  for (const lot of LOTS) {
    const path = Object.keys(modules).find((p) => p.includes(`/${lot}/`));
    if (!path) continue;
    const { feature } = modules[path]!;
    addTexts(feature.i18n);
    feature.setup(context(lot));
  }
  // The nearest thing one can act on.
  input.bind('KeyE', 'keys.act', () => {
    const me = world.me.peek();
    if (!me) return;
    const near = [...world.entities.values()].filter((e) => e.id !== me.id).toSorted((a, b) => Math.hypot(a.shown.x - me.shown.x, a.shown.y - me.shown.y) - Math.hypot(b.shown.x - me.shown.x, b.shown.y - me.shown.y));
    for (const e of near) {
      const [first] = actionsOf(e);
      if (first) return first.run();
    }
  });

  scene.onFrame((_ms, { centre }) => {
    const [light, now] = [daylight(world.now(), centre.x), dayFraction(world.now(), centre.x)];
    const biome = content.biomes.byId(world.chunks.get(chunkIdAt(centre.x, centre.y))?.biome ?? -1)?.key ?? '';
    sound.describe({ time: light === 1 ? 'day' : light === 0 ? 'night' : now < 0.5 ? 'dawn' : 'dusk', biome });
  });

  render(<App ui={ui} input={input} playing={world.playing} connection={net.connection} />, document.querySelector('#ui')!);
  await scene.start(document.querySelector('#world')!, () => (ui.screen.peek() ? { dx: 0, dy: 0, run: false } : input.read()));
  net.connect();
  // Handle for the end-to-end tests, only against a server in test mode.
  net.test.subscribe((test) => test && Object.assign(globalThis, { bml: { world, net, scene, send: net.send.bind(net) } }));
}
