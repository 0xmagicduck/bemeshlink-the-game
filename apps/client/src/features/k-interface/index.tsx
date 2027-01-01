import { signal } from '@preact/signals';
import { Container, Graphics, Text } from 'pixi.js';
import type { ClientFeature } from '../../core/api.ts';
import { Button, Crease, Field } from '../../core/kit.tsx';
import { clockText } from '../../core/time.ts';
import './style.css';

const TALK_ICON = 'M4 5h16v11H11l-5 4v-4H4z';
const BUBBLE_MS = 7000;

/** Provisional: voice range talk, time and weather. Lot K arranges the whole. */
export const feature: ClientFeature = {
  i18n: {
    fr: {
      'talk.title': 'Parler', 'talk.text': 'À portée de voix', 'talk.say': 'Dire', 'talk.quiet': 'Seuls ceux qui sont tout près vous entendent. Pour aller plus loin, il faut une radio.',
      'sky.clock': 'Heure', 'sky.clear': 'ciel clair', 'sky.cloudy': 'nuages', 'sky.rain': 'pluie', 'sky.storm': 'orage', 'sky.snow': 'neige', 'sky.fog': 'brouillard', 'sky.below': 'sous terre',
    },
    en: {
      'talk.title': 'Talk', 'talk.text': 'Within voice range', 'talk.say': 'Say', 'talk.quiet': 'Only those close to you can hear. To go farther, you need a radio.',
      'sky.clock': 'Time', 'sky.clear': 'clear sky', 'sky.cloudy': 'clouds', 'sky.rain': 'rain', 'sky.storm': 'storm', 'sky.snow': 'snow', 'sky.fog': 'fog', 'sky.below': 'underground',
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
      const label = new Text({ text, resolution: 2, style: { fontFamily: 'B612, sans-serif', fontSize: 14, fill: '#e0eee6', wordWrap: true, wordWrapWidth: 200, breakWords: true } });
      const [w, h] = [label.width + 16, label.height + 10];
      const view = new Container();
      view.addChild(new Graphics().rect(-w / 2, -h, w, h).fill({ color: 0x0c2b33, alpha: 0.95 }), label);
      label.position.set(-w / 2 + 8, -h + 5);
      ctx.scene.layer(400).addChild(view);
      bubbles.set(from, { view, until: performance.now() + BUBBLE_MS });
      ctx.sound.cue('talk.hear', {});
    });
    let place: number | undefined;
    ctx.scene.onFrame((_ms, view) => {
      place = view.centre.x;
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
      if (place !== undefined && ctx.state.playing.peek()) clock.value = clockText(ctx.state.now(), place, ctx.lang.value, 10);
    }, 500);

    const Clock = () => (
      <p class="sky-clock" aria-label={t('sky.clock')}>
        {clock.value}
      </p>
    );
    /** The sky is seen; the figure takes a thermometer. */
    const Sky = () => {
      const w = ctx.state.weather.value;
      if (!w) return null;
      const seen = t(`sky.${(ctx.state.me.value?.comps.pos?.level ?? 0) < 0 ? 'below' : w.kind}`);
      return <p class="sky">{ctx.state.readouts.value.has('temperature') ? `${seen}, ${w.celsius} °C` : seen}</p>;
    };
    ctx.ui.hud('topRight', { order: 10, component: Clock, needs: 'clock' });
    ctx.ui.hud('topRight', { order: 20, component: Sky });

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
        <Crease>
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
        </Crease>
      </>
    );
    ctx.ui.panel({ id: 'talk', title: 'talk.title', component: Talk, icon: TALK_ICON, order: 30, key: 'KeyT' });
  },
};
