import { content } from '@bml/content';
import { effect, signal } from '@preact/signals';
import { render } from 'preact';
import type { ClientFeature } from '../../core/api.ts';
import { workshop } from './bank.ts';
import { CUES } from './cues.ts';
import { RATE } from './dsp.ts';
import { Engine } from './engine.ts';
import { listen, sideOf, untilTouched } from './listen.ts';
import { Mute, SoundPanel, typing } from './panel.tsx';
import './style.css';
import * as i18n from './texts.ts';

const ICON = 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11';
const STORAGE = 'bml.captions';
const CAPTION_MS = 3500;
/** What is heard first, and must not be late the first time. */
const FIRST = ['ui.press', 'ui.open', 'ui.close', 'ui.act', 'step.grass', 'step.dirt', 'step.road', 'step.stone', 'step.wood', 'door.open', 'door.close', 'inv.pick', 'radio.receive', 'radio.squelch', 'radio.sent', 'radio.packet', 'radio.tune'];

export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    // The browser lets nothing be heard before a hand has touched the page.
    const { ear, touched } = untilTouched();
    ctx.sound.engine(listen(ctx, ear));

    // ---- What a deaf player, or one who has cut the sound, must still know
    const captions = signal(localStorage.getItem(STORAGE) === '1');
    effect(() => localStorage.setItem(STORAGE, captions.value ? '1' : '0'));
    const written = signal<readonly { what: string; until: number }[]>([]);
    const write = (key: string, at: { x: number; y: number } | undefined, variant: string): void => {
      const { caption } = CUES[key]!;
      const { muted, effects } = ctx.sound.volumes.peek();
      if (!caption || !(captions.peek() || muted || !effects)) return;
      const def = content.mobs.get(variant) ?? content.bosses.get(variant) ?? content.animals.get(variant);
      const name = ctx.t(`hear.${caption}`, { who: def ? ctx.name(def) : ctx.t('hear.beast') });
      const me = ctx.state.entities.get(ctx.state.me.peek()?.id ?? -1)?.shown;
      const side = at && me && sideOf(me, at);
      const what = side === undefined ? name : ctx.t('hear.at', { what: name, side: ctx.t(`hear.side.${side}`) });
      const now = performance.now();
      written.value = [...written.peek().filter((w) => w.until > now && w.what !== what), { what, until: now + CAPTION_MS }].slice(-3);
      setTimeout(() => (written.value = written.peek().filter((w) => w.until > performance.now())), CAPTION_MS + 20);
    };
    const lines = () => written.value.map((w) => <li key={w.what}>{w.what}</li>);
    ctx.ui.hud('centre', { order: 90, component: () => <ul class="heard" role="log">{lines()}</ul> });
    // On a phone the sheet covers the centre: they stand on its edge, in what is left of the map.
    ctx.ui.hud('dock', { order: 90, component: () => (ctx.ui.opened.value && written.value.length ? <ul class="heard heard-above" role="log">{lines()}</ul> : null) });
    ctx.ui.panel({ id: 'sound', title: 'sound.title', component: () => <SoundPanel ctx={ctx} captions={captions} />, icon: ICON, order: 90, key: 'KeyN' });

    // ---- Where there is no sheet to open: the title, the choice of a place, death
    const corner = document.createElement('div');
    document.body.prepend(corner);
    render(<Mute ctx={ctx} />, corner);
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyN' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !document.querySelector('.screen')) return;
      e.stopImmediatePropagation();
      ctx.sound.volumes.value = { ...ctx.sound.volumes.peek(), muted: !ctx.sound.volumes.peek().muted };
    }, { capture: true });

    // ---- The first touch
    let context: AudioContext | undefined;
    const wake = (): void => {
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE });
        const live = context;
        const engine = new Engine(live, workshop(), { heard: write, awake: () => live.state === 'running' });
        engine.volumes(ctx.sound.volumes.peek());
        engine.prepare(FIRST);
        touched(engine);
        // For the tests and the measurements, like the rest of the game.
        effect(() => void (ctx.test.value && Object.assign(globalThis, { bmlSound: { engine, context } })));
      } else if (context.state !== 'running' && !document.hidden) void context.resume();
    };
    for (const touch of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(touch, wake, { capture: true });
    // Nobody is there to hear, and a phone in a pocket must sleep.
    document.addEventListener('visibilitychange', () => void (document.hidden ? context?.suspend() : context?.resume()));
  },
};
