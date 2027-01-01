import { type LonLat, type Vec, blurPosition } from '@bml/shared';
import type { ReadonlySignal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { drawContours } from '../../core/contours.ts';
import { Button, Field } from '../../core/kit.tsx';
import { CITIES } from './cities.ts';

const random = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
/** The maps of these screens show an invented piece of the world, never where the player is. */
const ELSEWHERE: Vec = { x: 4_310_000, y: 2_790_000 };

/** Relief behind the title, and the cell that hides the player. */
function Relief({ cell = false }: { cell?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = (): void => {
      const canvas = ref.current;
      // The observer may fire once more while the screen goes away.
      if (!canvas) return;
      const { clientWidth: w, clientHeight: h } = canvas;
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(ratio, ratio);
      const side = Math.max(w, h);
      drawContours(ctx, ELSEWHERE, 2048, side, { cell: 16, step: 12, color: 'rgba(79, 143, 136, .4)', strong: 'rgba(79, 143, 136, .8)' });
      if (!cell) return;
      const s = Math.min(w, h) * 0.56;
      const [x, y] = [(w - s) / 2, (h - s) / 2];
      ctx.fillStyle = 'rgba(242, 182, 92, .1)';
      ctx.fillRect(x, y, s, s);
      ctx.strokeStyle = '#f2b65c';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, s, s);
      ctx.fillStyle = '#f2b65c';
      for (const [dx, dy] of [[0.2, 0.3], [0.72, 0.18], [0.5, 0.62], [0.85, 0.8], [0.13, 0.82], [0.42, 0.12], [0.9, 0.45]] as const) {
        ctx.beginPath();
        ctx.arc(x + dx * s, y + dy * s, 3, 0, 7);
        ctx.fill();
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [cell]);
  return <canvas ref={ref} class="relief" aria-hidden="true" />;
}

export function makeScreens(ctx: ClientContext, suspended: ReadonlySignal<boolean>) {
  const { t, lang } = ctx;

  const Language = () => (
    <Button tone="quiet" class="language" lang={lang.value === 'fr' ? 'en' : 'fr'} onClick={() => (lang.value = lang.value === 'fr' ? 'en' : 'fr')}>
      {lang.value === 'fr' ? 'English' : 'Français'}
    </Button>
  );

  function Title() {
    const online = ctx.state.connection.value === 'online';
    const resuming = ctx.state.session.value?.spawned === true;
    return (
      <div class="title">
        <Relief />
        <Language />
        <div class="title-text">
          <h1>
            <img src="/logo.svg" alt="BeMeshLink: The Game" width="652" height="128" />
          </h1>
          <p class="slogan">{t('title.slogan')}</p>
          {suspended.value ? <p class="lead" role="alert">{t('error.banned')}</p> : <p class="lead">{t('title.lead')}</p>}
          <Button tone="primary" disabled={!online || resuming} onClick={() => ctx.send('session.guest', {})}>
            {t(resuming ? 'title.resuming' : online ? 'title.play' : 'title.connecting')}
          </Button>
          <p class="note">{t('title.guest')}</p>
        </div>
      </div>
    );
  }

  function Arrival() {
    const [manual, setManual] = useState(false);
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState(false);
    /** The real position lives in this function only: what leaves the browser is the random point. */
    const arrive = (real: LonLat): void => {
      setBusy(true);
      ctx.send('spawn.choose', { pos: blurPosition(real, random) });
    };
    const locate = (): void => {
      setBusy(true);
      setProblem('');
      const refused = (key: string): void => {
        setBusy(false);
        setManual(true);
        setProblem(key);
      };
      if (!('geolocation' in navigator)) return refused('arrival.noLocation');
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => arrive({ lon: coords.longitude, lat: coords.latitude }),
        (e) => refused(e.code === e.PERMISSION_DENIED ? 'arrival.refused' : 'arrival.noLocation'),
        { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
      );
    };
    return (
      <div class="arrival">
        <figure>
          <Relief cell />
          <figcaption>{t('arrival.figure')}</figcaption>
        </figure>
        <div class="arrival-text">
          <Language />
          <h1>{t('arrival.title')}</h1>
          <p>{t('arrival.why')}</p>
          <p>{t('arrival.blur')}</p>
          {problem && (
            <p class="problem" role="alert">
              {t(problem)}
            </p>
          )}
          {!manual && (
            <div class="choices">
              <Button tone="primary" disabled={busy} onClick={locate}>
                {t(busy ? 'arrival.busy' : 'arrival.locate')}
              </Button>
              <Button disabled={busy} onClick={() => setManual(true)}>
                {t('arrival.choose')}
              </Button>
            </div>
          )}
          {manual && (
            <form
              class="choices"
              onSubmit={(e) => {
                e.preventDefault();
                const [, lat, lon] = CITIES[Number(new FormData(e.currentTarget).get('city'))]!;
                arrive({ lon, lat });
              }}
            >
              <Field label={t('arrival.city')}>
                <select name="city" defaultValue={String(CITIES.findIndex(([n]) => n === 'Bruxelles'))}>
                  {CITIES.map(([name], i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Button tone="primary" type="submit" disabled={busy}>
                {t(busy ? 'arrival.busy' : 'arrival.go')}
              </Button>
              <Button tone="quiet" disabled={busy} onClick={() => setManual(false)}>
                {t('arrival.back')}
              </Button>
            </form>
          )}
        </div>
      </div>
    );
  }

  function Ended() {
    const outdated = ctx.state.connection.value === 'outdated';
    return (
      <div class="title">
        <Relief />
        <div class="title-text">
          <h1>{t(outdated ? 'ended.outdated' : 'ended.title')}</h1>
          <p class="lead">{t(outdated ? 'ended.outdatedText' : 'ended.text')}</p>
          <Button tone="primary" onClick={() => location.reload()}>
            {t('ended.reload')}
          </Button>
        </div>
      </div>
    );
  }
  return { Title, Arrival, Ended };
}
