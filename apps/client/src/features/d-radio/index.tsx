import type { ServerMessages } from '@bml/shared';
import { computed, effect, signal } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { Button, Field } from '../../core/kit.tsx';
import './style.css';
import * as i18n from './texts.ts';

const RADIO_ICON = 'M5 10h14v10H5zM8 10L16 3M9 15h.01M13 14h3M13 17h3';
/** 0 to 1, from the noise floor to a perfect copy. */
const quality = (snr: number): number => Math.min(Math.max((snr + 10) / 40, 0), 1);

type Line = { id: number; from: string; text: string; signal?: { snr: number; rssi: number }; ref?: number; state?: ServerMessages['radio.progress']['result'] };

/** Provisional set: one public channel, what was heard, and what became of what was said. Lot D replaces it. */
export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { t } = ctx;
    const lines = signal<Line[]>([]);
    const unread = signal(0);
    const nodes = signal<ServerMessages['radio.nodes']['nodes']>([]);
    const channels = signal<ServerMessages['radio.channels']['list']>([]);
    let ref = 0;
    const add = (line: Line): void => void (lines.value = [...lines.value, line].slice(-100));

    ctx.on('radio.nodes', (m) => (nodes.value = m.nodes));
    ctx.on('radio.channels', (m) => (channels.value = m.list));
    ctx.on('radio.message', (m) => {
      add({ id: m.id, from: m.from, text: m.text, signal: m.signal });
      if (ctx.ui.opened.peek() !== 'radio') unread.value++;
      ctx.sound.cue('radio.receive', { signal: quality(m.signal.snr) });
      ctx.sound.describe({ radioContact: true });
      setTimeout(() => ctx.sound.describe({ radioContact: false }), 30_000);
    });
    ctx.on('radio.progress', (m) => {
      lines.value = lines.value.map((l) => (l.ref === m.ref ? { ...l, state: m.result } : l));
      ctx.sound.cue(`radio.${m.result}`, { variant: m.hop });
    });
    effect(() => {
      if (ctx.ui.opened.value === 'radio') unread.value = 0;
    });

    const Radio = () => {
      const node = nodes.value[0];
      const channel = channels.value[0];
      if (!node || !channel) return <p>{t('radio.none')}</p>;
      const canTransmit = node.txPower > 0;
      return (
        <>
          <p class="radio-dial">
            <span>{(node.freq / 1000).toLocaleString(ctx.lang.value, { minimumFractionDigits: 3 })} MHz</span>
            <span>{channel.name}</span>
          </p>
          <ol class="radio-log" aria-live="polite">
            {lines.value.length === 0 && <li class="radio-quiet">{t('radio.quiet')}</li>}
            {lines.value.map((l) => (
              <li key={l.id}>
                <b>{l.from}</b>
                <p>{l.text}</p>
                <small>
                  {l.signal && (
                    <>
                      <meter min={0} max={1} value={quality(l.signal.snr)} aria-label={t('radio.signal')} /> {t('radio.snr', { snr: l.signal.snr })}
                    </>
                  )}
                  {l.state && t(`radio.state.${l.state}`)}
                </small>
              </li>
            ))}
          </ol>
          {canTransmit ? (
            <form
              class="radio-send"
              onSubmit={(e) => {
                e.preventDefault();
                const field = e.currentTarget.elements.namedItem('text') as HTMLInputElement;
                const text = field.value.trim();
                if (!text) return;
                field.value = '';
                ref++;
                add({ id: -ref, ref, from: node.callsign, text });
                ctx.send('radio.send', { node: node.id, ref, to: { t: 'channel', channel: channel.id }, text });
              }}
            >
              <Field label={t('radio.text')}>
                <input name="text" maxLength={160} autoComplete="off" enterKeyHint="send" />
              </Field>
              <Button tone="primary" type="submit" class="radio-button">
                {t('radio.transmit')}
              </Button>
            </form>
          ) : (
            <p class="radio-quiet">{t('radio.listenOnly')}</p>
          )}
        </>
      );
    };
    ctx.ui.panel({ id: 'radio', title: 'radio.title', component: Radio, icon: RADIO_ICON, order: 20, badge: unread, key: 'KeyR' });

    // The last thing heard, for those who keep the set closed.
    const latest = computed(() => (unread.value ? lines.value.findLast((l) => l.signal) : undefined));
    const Heard = () =>
      latest.value ? (
        <button type="button" class="radio-heard" onClick={() => ctx.ui.open('radio')}>
          <b>{latest.value.from}</b> {latest.value.text}
        </button>
      ) : null;
    ctx.ui.hud('topLeft', { order: 50, component: Heard });
  },
};
