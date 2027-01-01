import { content } from '@bml/content';
import { type Heard, type ServerMessages, type Spoken, rng } from '@bml/shared';
import { hearVoice } from '@bml/shared/rules/d-radio/index';
import { computed, effect, signal } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { Button, Crease, Field } from '../../core/kit.tsx';
import { clockText } from '../../core/time.ts';
import { Dial, type Peak, alive, mhz } from './dial.tsx';
import './style.css';
import * as i18n from './texts.ts';

/** 0 to 1, from the noise floor to a perfect copy. */
const quality = (snr: number): number => Math.min(Math.max((snr + 10) / 40, 0), 1);

type Hop = Pick<ServerMessages['radio.progress'], 'hop' | 'of' | 'result' | 'why'>;
type Line = { id: number; at: number; from?: string; text: Spoken; signal?: { snr: number; rssi: number }; ref?: number; hops: Hop[] };

/** Provisional set: one public channel, what was heard, and the way of what was said. Lot D replaces it. */
export const feature: ClientFeature = {
  i18n,
  setup(ctx) {
    const { t } = ctx;
    const lines = signal<Line[]>([]);
    const unread = signal(0);
    const nodes = signal<ServerMessages['radio.nodes']['nodes']>([]);
    const channels = signal<ServerMessages['radio.channels']['list']>([]);
    const peaks = signal<Peak[]>([]);
    let ref = 0;
    const add = (line: Line): void => void (lines.value = [...lines.value, line].slice(-100));
    const peak = (freq: number, snr: number): void => void (peaks.value = [...alive(peaks.value).filter((p) => p.freq !== freq), { freq, quality: quality(snr), at: performance.now() }]);

    ctx.on('radio.nodes', (m) => (nodes.value = m.nodes));
    ctx.on('radio.channels', (m) => (channels.value = m.list));
    ctx.on('radio.heard', (m) => peak(m.freq, m.signal.snr));
    ctx.on('radio.message', (m) => {
      add({ id: m.id, at: m.at, from: m.from, text: m.text, signal: m.signal, hops: [] });
      const node = nodes.value[0];
      if (node) peak(node.freq, m.signal.snr);
      if (ctx.ui.opened.peek() !== 'radio') unread.value++;
      ctx.sound.cue('radio.receive', { signal: quality(m.signal.snr) });
      ctx.sound.describe({ radioContact: true });
      setTimeout(() => ctx.sound.describe({ radioContact: false }), 30_000);
    });
    ctx.on('radio.progress', (m) => {
      lines.value = lines.value.map((l) => (l.ref === m.ref ? { ...l, hops: [...l.hops, m] } : l));
      ctx.sound.cue(`radio.${m.result}`, { variant: m.hop });
    });
    effect(() => {
      if (ctx.ui.opened.value === 'radio') unread.value = 0;
    });

    /** A character speaks the language of the interface; the gaps stay where they are at each drawing. */
    const heard = ({ id, text, signal: s }: Line): Heard => text.flatMap((p) => (p.t === 'line' ? hearVoice(ctx.text(p.text), s?.snr ?? Infinity, rng(id).next) : [p]));
    const Said = ({ text }: { text: Heard }) => (
      <p>
        {text.map((part, i) => (
          // A lost word keeps its place: one sees how much is missing.
          <span key={i}>{part.t === 'said' ? `${part.v} ` : <><span class="lost" role="img" aria-label={t('radio.lost', { n: part.words })} style={{ width: `${Math.min(part.words, 4) * 2.25}em` }} />{' '}</>}</span>
        ))}
      </p>
    );
    /** From his set to the end of the route: a full line as far as it went. */
    const Way = ({ hops }: { hops: Hop[] }) => {
      const last = hops.at(-1);
      const reached = hops.filter((h) => h.hop > 0 && h.result !== 'failed').length;
      const total = Math.max(last?.of ?? 1, last?.hop ?? 1);
      const step = !last ? 'waiting' : last.result === 'failed' ? `why.${last.why ?? 'nobody'}` : last.result;
      return (
        <div class={last?.result === 'failed' ? 'way way-failed' : 'way'}>
          <div class="way-line" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => <i key={i} class={i < reached ? 'way-done' : ''} />)}
            <b />
          </div>
          <small>{t(`radio.${step}`, { n: reached })}</small>
        </div>
      );
    };
    const Time = ({ at }: { at: number }) => (ctx.state.readouts.value.has('clock') ? <time>{clockText(at, ctx.state.me.value?.shown.x ?? 0, ctx.lang.value)}</time> : null);

    const Radio = () => {
      const node = nodes.value[0];
      const channel = channels.value[0];
      if (!node || !channel) return <p>{t('radio.none')}</p>;
      return (
        <>
          <ol class="radio-log" aria-live="polite">
            {lines.value.length === 0 && <li class="radio-quiet">{t('radio.quiet')}</li>}
            {lines.value.map((l) => {
              const text = heard(l);
              const lost = text.reduce((n, p) => n + (p.t === 'lost' ? p.words : 0), 0);
              return (
                <li key={l.id}>
                  <header>
                    <b>{l.from ?? t('radio.you')}</b>
                    <Time at={l.at} />
                  </header>
                  <Said text={text} />
                  {l.signal ? <small>{lost ? t(lost === 1 ? 'radio.weakOne' : 'radio.weak', { n: lost }) : t(l.signal.snr > 20 ? 'radio.clear' : 'radio.fair')}</small> : <Way hops={l.hops} />}
                </li>
              );
            })}
          </ol>
          {node.txPower > 0 ? (
            <Crease>
              <form
                class="radio-send"
                onSubmit={(e) => {
                  e.preventDefault();
                  const field = e.currentTarget.elements.namedItem('text') as HTMLInputElement;
                  const text = field.value.trim();
                  if (!text) return;
                  field.value = '';
                  ref++;
                  add({ id: -ref, ref, at: ctx.state.now(), text: [{ t: 'said', v: text }], hops: [] });
                  ctx.send('radio.send', { node: node.id, ref, to: { t: 'channel', channel: channel.id }, text });
                }}
              >
                <Field label={t('radio.text', { freq: mhz(node.freq, ctx.lang.value) })}>
                  <input name="text" maxLength={160} autoComplete="off" enterKeyHint="send" />
                </Field>
                <Button type="submit" class="radio-button">
                  {t('radio.transmit')}
                </Button>
              </form>
            </Crease>
          ) : (
            <p class="radio-quiet">{t('radio.listenOnly')}</p>
          )}
        </>
      );
    };
    ctx.ui.panel({ id: 'radio', title: 'radio.title', component: Radio, order: 20, key: 'KeyR', needs: 'dial' });

    const Ruler = () => {
      const node = nodes.value[0];
      const range = content.items.list.find((i) => i.radio && i.radio.band === node?.band)?.radio?.freq;
      if (!node || !range) return null;
      const toggle = (): void => (ctx.ui.opened.value === 'radio' ? ctx.ui.close() : ctx.ui.open('radio'));
      return <Dial ctx={ctx} freq={node.freq} range={range} peaks={peaks} onOpen={toggle} onTune={(freq) => ctx.send('radio.tune', { node: node.id, band: node.band, freq })} />;
    };
    ctx.ui.hud('dock', { order: 10, component: Ruler, needs: 'dial' });

    // The last thing heard, for those who keep the set closed.
    const latest = computed(() => (unread.value ? lines.value.findLast((l) => l.signal) : undefined));
    const Heard = () =>
      latest.value ? (
        <button type="button" class="radio-heard" onClick={() => ctx.ui.open('radio')}>
          <b>{latest.value.from}</b>
          <Said text={heard(latest.value)} />
        </button>
      ) : null;
    ctx.ui.hud('topLeft', { order: 50, component: Heard });
  },
};
