import { type Vec, dayFraction } from '@bml/shared';
import { signal } from '@preact/signals';
import { Container, Graphics, Text } from 'pixi.js';
import type { ClientFeature } from '../../core/api.ts';
import { Button, Field } from '../../core/kit.tsx';
import './style.css';

const TALK_ICON = 'M4 5h16v11H11l-5 4v-4H4z';
const BUBBLE_MS = 7000;

/** Provisional: voice range talk, time and weather. Lot K arranges the whole. */
export const feature: ClientFeature = {
  i18n: {
    fr: {
      'talk.title': 'Parler', 'talk.text': 'À portée de voix', 'talk.say': 'Dire', 'talk.quiet': 'Seuls ceux qui sont tout près vous entendent. Pour aller plus loin, il faut une radio.',
      'sky.label': 'Heure et météo', 'sky.clear': 'Ciel clair', 'sky.cloudy': 'Nuageux', 'sky.rain': 'Pluie', 'sky.storm': 'Orage', 'sky.snow': 'Neige', 'sky.fog': 'Brouillard',
    },
    en: {
      'talk.title': 'Talk', 'talk.text': 'Within voice range', 'talk.say': 'Say', 'talk.quiet': 'Only those close to you can hear. To go farther, you need a radio.',
      'sky.label': 'Time and weather', 'sky.clear': 'Clear sky', 'sky.cloudy': 'Cloudy', 'sky.rain': 'Rain', 'sky.storm': 'Storm', 'sky.snow': 'Snow', 'sky.fog': 'Fog',
    },
  },
  setup(ctx) {
    const { t } = ctx;
    const clock = signal('');
    const heard = signal<{ id: number; name: string; text: string }[]>([]);
    const bubbles = new Map<number, { view: Container; until: number }>();
    let next = 0;

    ctx.on('talk', ({ from, name, text }) => {
      heard.value = [...heard.value, { id: next++, name, text }].slice(-50);
      bubbles.get(from)?.view.destroy({ children: true });
      const label = new Text({ text, resolution: 2, style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: '#dbe9e4', wordWrap: true, wordWrapWidth: 200, breakWords: true } });
      const [w, h] = [label.width + 16, label.height + 10];
      const view = new Container();
      view.addChild(new Graphics().roundRect(-w / 2, -h, w, h, 4).fill({ color: 0x0d2229, alpha: 0.95 }).stroke({ color: 0x2f6069, width: 1 }), label);
      label.position.set(-w / 2 + 8, -h + 5);
      ctx.scene.layer(400).addChild(view);
      bubbles.set(from, { view, until: performance.now() + BUBBLE_MS });
      ctx.sound.cue('talk.hear', {});
    });
    let place: Vec | undefined;
    ctx.scene.onFrame((_ms, view) => {
      place = view.centre;
      for (const [id, { view: bubble, until }] of bubbles) {
        const speaker = ctx.state.entities.get(id);
        if (!speaker || performance.now() > until) {
          bubble.destroy({ children: true });
          bubbles.delete(id);
          continue;
        }
        const at = ctx.scene.toScreen(speaker.shown);
        bubble.position.set(at.x, at.y - view.scale * 1.6);
      }
    });
    setInterval(() => {
      if (!place || !ctx.state.playing.peek()) return;
      const minutes = Math.floor((dayFraction(ctx.state.now(), place.x) * 1440) / 10) * 10;
      clock.value = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    }, 500);

    const Sky = () => {
      const w = ctx.state.weather.value;
      return (
        <p class="sky" aria-label={t('sky.label')}>
          <b>{clock.value}</b>
          {w && (
            <span>
              {t(`sky.${w.kind}`)}, {w.celsius} °C
            </span>
          )}
        </p>
      );
    };
    ctx.ui.hud('topLeft', { order: 10, component: Sky });

    const Talk = () => (
      <>
        {heard.value.length === 0 && <p class="talk-hint">{t('talk.quiet')}</p>}
        <ol class="talk-log">
          {heard.value.map((m) => (
            <li key={m.id}>
              <b>{m.name}</b> {m.text}
            </li>
          ))}
        </ol>
        <form
          class="talk-form"
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.elements.namedItem('text') as HTMLInputElement;
            const text = field.value.trim();
            if (text) ctx.send('talk', { text });
            field.value = '';
          }}
        >
          <Field label={t('talk.text')}>
            <input name="text" maxLength={200} autoComplete="off" enterKeyHint="send" />
          </Field>
          <Button tone="primary" type="submit">
            {t('talk.say')}
          </Button>
        </form>
      </>
    );
    ctx.ui.panel({ id: 'talk', title: 'talk.title', component: Talk, icon: TALK_ICON, order: 30, key: 'KeyT' });
  },
};
