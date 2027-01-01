import type { RadioBand } from '@bml/shared';
import { type Signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';

/** kHz between two marks: short waves are wide. 0: the mesh lives on one frequency, there is nothing to turn. */
const STEP: Record<RadioBand, number> = { crystal: 10, vhf: 10, hf: 50, lora: 0 };
const PX_PER_STEP = 9;
const HEIGHT = 62;
const HEARD_MS = 45_000;
const BAR = 3;

/** Something heard: where on the band, how well (0..1), and when (performance.now). */
export type Peak = { freq: number; quality: number; at: number };
export const mhz = (freq: number, lang: string): string => (freq < 2000 ? String(freq) : (freq / 1000).toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: freq % 10 ? 3 : 2 }));
export const withUnit = (freq: number, lang: string): string => `${mhz(freq, lang)} ${freq < 2000 ? 'kHz' : 'MHz'}`;
export const alive = (peaks: Peak[]): Peak[] => peaks.filter((p) => performance.now() - p.at < HEARD_MS);

/** 0..1: how high a signal stands above the breath of the band at this place of the ruler, for the eye and for the ear. */
export const riseAt = (peaks: readonly Peak[], freq: number, step: number): number =>
  Math.max(0, ...peaks.map((p) => (0.3 + 0.7 * p.quality) * Math.exp(-(((freq - p.freq) / (1.4 * step)) ** 2)) * (1 - (performance.now() - p.at) / HEARD_MS)));

/** The ruler along the bottom edge. Dragged by the thumb, moved by the arrows, read as a slider. */
export function Dial({ ctx, band, freq, range, peaks, state, onTune, onOpen }: { ctx: ClientContext; band: RadioBand; /** Battery, time left on the air */ state: string; freq: number; range: readonly [number, number]; peaks: Signal<Peak[]>; onTune(freq: number): void; onOpen(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** While the thumb turns it, before the server has answered. */
  const held = useSignal<number | undefined>(undefined);
  const drag = useRef<{ x: number; from: number } | undefined>(undefined);
  const send = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { t } = ctx;
  const lang = ctx.lang.value;
  const shown = held.value ?? freq;
  // One station may speak several times, and another set hear another band.
  const heard = new Set(alive(peaks.value).map((p) => p.freq).filter((f) => f >= range[0] && f <= range[1])).size;
  const step = STEP[band];

  const tune = (to: number): void => {
    if (!step) return;
    const next = Math.min(Math.max(Math.round(to / step) * step, range[0]), range[1]);
    if (next === (held.peek() ?? freq)) return;
    held.value = next;
    ctx.sound.cue('radio.tune', { signal: riseAt(alive(peaks.peek()), next, step) });
    clearTimeout(send.current);
    send.current = setTimeout(() => {
      send.current = undefined;
      onTune(next);
    }, 250);
  };
  // The answer of the server replaces what the thumb asked, unless the thumb has turned further since.
  useEffect(() => {
    if (send.current === undefined) held.value = undefined;
  }, [freq]);
  useEffect(() => {
    const draw = (): void => void (canvas.current && paint(canvas.current, held.peek() ?? freq, step || 1, alive(peaks.peek()), lang));
    draw();
    const timer = setInterval(draw, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1000 : 120);
    addEventListener('resize', draw);
    return () => {
      clearInterval(timer);
      removeEventListener('resize', draw);
    };
  }, [shown, freq, step, lang, peaks.value]);

  return (
    <section class="dial" aria-label={t('dial.label')}>
      <div class="dial-read">
        <button type="button" class="dial-open" onClick={onOpen}>
          <span class="dial-name">{t('radio.title')}</span> {mhz(shown, lang)}
        </button>
        <span>{state && `${state}, `}{t(heard === 0 ? 'dial.silence' : heard === 1 ? 'dial.one' : 'dial.many', { n: heard })}</span>
      </div>
      <canvas
        ref={canvas}
        height={HEIGHT}
        role="slider"
        tabIndex={0}
        aria-label={t('dial.frequency')}
        aria-valuemin={range[0]}
        aria-valuemax={range[1]}
        aria-valuenow={shown}
        aria-valuetext={withUnit(shown, lang)}
        aria-readonly={!step}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
          if (!by) return;
          e.preventDefault();
          // Keys may come faster than renders.
          tune((held.peek() ?? freq) + by * step);
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, from: shown };
        }}
        onPointerMove={(e) => drag.current && tune(drag.current.from - ((e.clientX - drag.current.x) / PX_PER_STEP) * step)}
        onPointerUp={() => (drag.current = undefined)}
        onPointerCancel={() => (drag.current = undefined)}
      />
    </section>
  );
}

function paint(canvas: HTMLCanvasElement, freq: number, step: number, peaks: Peak[], lang: string): void {
  const ratio = Math.min(devicePixelRatio, 2);
  const width = canvas.clientWidth;
  if (canvas.width !== width * ratio) [canvas.width, canvas.height] = [width * ratio, HEIGHT * ratio];
  const c = canvas.getContext('2d')!;
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, width, HEIGHT);
  const middle = Math.round(width / 2);
  const freqAt = (x: number): number => freq + ((x - middle) / PX_PER_STEP) * step;
  const base = 24;
  for (let x = middle % (BAR + 1); x < width; x += BAR + 1) {
    const at = freqAt(x);
    // Each signal rises above the breath of the band.
    const rise = riseAt(peaks, at, step);
    const strong = rise > 0.12;
    c.fillStyle = strong ? '#e11d48' : '#2f5f63';
    const h = strong ? Math.round(rise * 20) + 2 : 1 + Math.round(Math.random() * 3);
    c.fillRect(x, base - h, BAR, h);
  }
  c.font = '13px B612, sans-serif';
  c.textAlign = 'center';
  for (let f = Math.ceil(freqAt(0) / step) * step; f <= freqAt(width); f += step) {
    const x = Math.round(middle + ((f - freq) / step) * PX_PER_STEP);
    const tall = f % (10 * step) === 0 ? 16 : f % (5 * step) === 0 ? 11 : 6;
    c.fillStyle = tall > 6 ? '#9dbdb4' : '#4f8f88';
    c.fillRect(x, HEIGHT - tall, 1, tall);
    if (tall === 16) c.fillText(mhz(f, lang), x, 40);
  }
  c.fillStyle = '#e0eee6';
  c.fillRect(middle - 1, 2, 2, HEIGHT - 2);
}
