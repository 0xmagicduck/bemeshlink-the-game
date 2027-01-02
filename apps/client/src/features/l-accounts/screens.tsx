import { type LonLat, type Vec, ZONE_TILES, blurPosition, lonLatToTile, tileToLonLat, zoneIdAt, zoneOrigin } from '@bml/shared';
import { codeGroups, nameKey, passwordProblem } from '@bml/shared/rules/l-accounts/index';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { drawContours } from '../../core/contours.ts';
import { Button, Field } from '../../core/kit.tsx';
import type { Account } from './account.ts';
import { CITIES } from './cities.ts';
import { Chart } from './map.tsx';

/** Longer than that is for good: a date in ten years would be a mockery. */
const FOR_GOOD_MS = 365 * 24 * 3_600_000;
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

/**
 * The title of what takes the place of something else. It takes the focus, which went away with the button that was pressed, and gives
 * it back on the way out: to the control marked `data-leads`, or to the row of that name, or else to the tab.
 */
export function Start({ from, level: H = 'h3', id, children }: { from: string; level?: 'h1' | 'h3'; id?: string; children: ComponentChildren }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    ref.current!.focus();
    return () =>
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const row = [...document.querySelectorAll<HTMLElement>('button.list-row')].find((b) => b.querySelector('b')?.textContent === from);
        (document.querySelector<HTMLElement>(`[data-leads="${CSS.escape(from)}"]`) ?? row ?? document.querySelector<HTMLElement>('.sheet [role=tab][aria-selected=true]'))?.focus();
      });
  }, []);
  return (
    <H ref={ref} id={id} class={H === 'h3' ? 'named start' : 'start'} tabIndex={-1}>
      {children}
    </H>
  );
}

/** What a form holds, by the name of its fields. */
export const read = (form: HTMLFormElement): Record<string, string> => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));

/** One types it in the dark, on a phone: it can be shown. */
export function Secret({ ctx, label, name, fresh = false, hint, error }: { ctx: ClientContext; label: string; name: string; /** A new one, that the browser may propose */ fresh?: boolean; hint?: string; error?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div class="secret">
      <Field label={label} hint={hint} error={error}>
        <input name={name} {...(shown ? { type: 'text' } : { type: 'password' })} required maxLength={128} autocomplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="none" spellcheck={false} />
      </Field>
      <Button tone="quiet" aria-pressed={shown} onClick={() => setShown(!shown)}>
        {ctx.t('account.show')}
      </Button>
    </div>
  );
}

/** Above the button, where the eye is when one has just pressed it. */
export const Refused = ({ ctx, code }: { ctx: ClientContext; code: string }) => (code ? <p class="problem" role="alert">{ctx.t(code)}</p> : null);

/** From the sheet, or from the title while he is suspended. */
export function Erase({ ctx, account: { busy, ask, useRefusal }, name, guest, class: look, done }: { ctx: ClientContext; account: Account; name: string; guest: boolean; class: string; done: () => void }) {
  const { t } = ctx;
  const refused = useRefusal();
  const typed = useSignal('');
  return (
    <form
      class={look}
      onSubmit={(e) => {
        e.preventDefault();
        const { confirm = '', password } = read(e.currentTarget);
        ask('account.delete', { confirm, ...(password !== undefined && { password }) });
      }}
    >
      <Start from="erase">{t('erase.title')}</Start>
      <p>{t('erase.text')}</p>
      <Field label={t('erase.confirm', { name })}>
        <input name="confirm" required maxLength={20} autocomplete="off" spellcheck={false} onInput={(e) => (typed.value = e.currentTarget.value)} />
      </Field>
      {!guest && <Secret ctx={ctx} label={t('account.password')} name="password" />}
      <Refused ctx={ctx} code={refused} />
      <div class="row">
        <Button tone="danger" type="submit" disabled={busy.value || nameKey(typed.value) !== nameKey(name)}>
          {t('erase.go')}
        </Button>
        <Button tone="quiet" onClick={done}>
          {t('account.back')}
        </Button>
      </div>
    </form>
  );
}

export function makeScreens(ctx: ClientContext, account: Account) {
  const { t, lang } = ctx;
  const { busy, suspended, ended, code, ask, useRefusal, signIn, signingIn } = account;

  const Language = () => (
    <Button tone="quiet" class="language" lang={lang.value === 'fr' ? 'en' : 'fr'} onClick={() => (lang.value = lang.value === 'fr' ? 'en' : 'fr')}>
      {lang.value === 'fr' ? 'English' : 'Français'}
    </Button>
  );

  /** With a password, or with the code when it is lost. */
  function Return({ lost, wait, go }: { lost: boolean; wait: boolean; go: (to: 'play' | 'login' | 'recover') => void }) {
    const problem = useSignal('');
    const refused = useRefusal();
    return (
      <form
        class="title-text"
        onSubmit={(e) => {
          e.preventDefault();
          const { name = '', password = '', code: typed = '' } = read(e.currentTarget);
          if (!lost) return ask('session.login', { name, password });
          problem.value = passwordProblem(password, name) ?? '';
          if (!problem.value) ask('session.recover', { name, code: typed, password });
        }}
      >
        <Start from="login" level="h1">
          {t(lost ? 'recover.title' : 'login.title')}
        </Start>
        {lost && <p>{t('recover.text')}</p>}
        <Field label={t('account.name')}>
          <input name="name" required maxLength={20} autocomplete="username" spellcheck={false} />
        </Field>
        {lost && (
          <Field label={t('recover.code')}>
            <input name="code" required maxLength={64} autocomplete="one-time-code" autoCapitalize="characters" spellcheck={false} />
          </Field>
        )}
        {lost ? <Secret ctx={ctx} label={t('account.newPassword')} name="password" fresh hint={t('account.passwordHint')} error={problem.value && t(problem.value)} /> : <Secret ctx={ctx} label={t('account.password')} name="password" />}
        <Refused ctx={ctx} code={refused} />
        <Button tone="primary" type="submit" disabled={wait}>
          {t(wait ? 'arrival.busy' : lost ? 'recover.go' : 'login.go')}
        </Button>
        <div class="row">
          <Button tone="quiet" onClick={() => go(lost ? 'login' : 'recover')}>
            {t(lost ? 'recover.known' : 'login.lost')}
          </Button>
          <Button tone="quiet" onClick={() => go('play')}>
            {t('account.back')}
          </Button>
        </div>
      </form>
    );
  }

  function Title() {
    const online = ctx.state.connection.value === 'online';
    const resuming = ctx.state.session.value?.spawned === true;
    const view = useSignal<'play' | 'login' | 'recover' | 'erase'>(signingIn ? 'login' : 'play');
    const wait = busy.value || !online || resuming;
    const form = view.value !== 'play';
    const held = suspended.value;
    // Refused from the form: what he has to read is on the title.
    useEffect(() => void (held && (view.value = 'play')), [held]);
    const login = async (): Promise<void> => {
      // The only key of a guest is on this device, and the next one takes its place.
      if (held?.guest && !(await ctx.ui.confirm({ title: t('suspended.leave'), text: t('suspended.leaveText'), confirm: t('suspended.leaveGo'), danger: true }))) return;
      view.value = 'login';
    };
    return (
      <div class={form ? 'title title-form' : 'title'}>
        <Relief />
        <Language />
        {view.value === 'erase' && held?.name ? (
          <Erase ctx={ctx} account={account} name={held.name} guest={held.guest!} class="title-text" done={() => (view.value = 'play')} />
        ) : form ? (
          <Return key={view.value} lost={view.value === 'recover'} wait={wait} go={(to) => (view.value = to)} />
        ) : (
          <div class="title-text">
            <h1>
              <img src="/logo.svg" alt="BeMeshLink: The Game" width="652" height="128" />
            </h1>
            <p class="slogan">{t('title.slogan')}</p>
            {held ? (
              <>
                <div class="lead" role="alert">
                  <p>{held.until === undefined ? t('error.banned') : held.until > Date.now() + FOR_GOOD_MS ? t('suspended.forGood', { name: held.name! }) : t('suspended.until', { name: held.name!, date: new Date(held.until).toLocaleString(lang.value, { dateStyle: 'long', timeStyle: 'short' }) })}</p>
                  {held.why && <p>{t('suspended.why', { why: held.why })}</p>}
                </div>
                {held.name && (
                  <div class="row">
                    <Button disabled={wait} onClick={() => ask('account.export', {})}>
                      {t('data.export')}
                    </Button>
                    <Button tone="quiet" class="away-for-good" data-leads="erase" onClick={() => (view.value = 'erase')}>
                      {t('data.erase')}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p class="lead">{t('title.lead')}</p>
                <Button tone="primary" disabled={wait} onClick={() => ask('session.guest', {})}>
                  {t(resuming ? 'title.resuming' : online ? 'title.play' : 'title.connecting')}
                </Button>
                <p class="note">{t('title.guest')}</p>
              </>
            )}
            {!resuming && (
              <Button tone="quiet" class="known" data-leads="login" onClick={() => void login()}>
                {t(held ? 'suspended.other' : 'title.known')}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  /** Once, and never again: nobody here can read it back. */
  function Recovery() {
    const copied = useSignal(false);
    useLayoutEffect(() => {
      // It is shown once: Escape neither closes it, nor the sheet behind, from the first instant.
      const hold = (e: KeyboardEvent): void => void (e.key === 'Escape' && e.preventDefault());
      addEventListener('keydown', hold, true);
      return () => removeEventListener('keydown', hold, true);
    }, []);
    return (
      <div class="code" role="dialog" aria-modal="true" aria-labelledby="code-title" aria-describedby="code-text">
        <div class="code-text">
          <Start from="code" level="h1" id="code-title">
            {t('code.title')}
          </Start>
          <p id="code-text">{t('code.text')}</p>
          <ol class="code-groups" aria-label={codeGroups(code.value).join(' ')}>
            {codeGroups(code.value).map((group, i) => (
              <li key={i} aria-hidden="true">
                {group}
              </li>
            ))}
          </ol>
          <div class="row">
            <Button tone="primary" onClick={() => (code.value = '')}>
              {t('code.done')}
            </Button>
            {/* Absent without HTTPS. */}
            {'clipboard' in navigator && (
              <Button onClick={() => void navigator.clipboard.writeText(codeGroups(code.value).join(' ')).then(() => (copied.value = true), () => undefined)}>{t(copied.value ? 'code.copied' : 'code.copy')}</Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  function Arrival() {
    const [manual, setManual] = useState(false);
    const [problem, setProblem] = useState('');
    const [locating, setBusy] = useState(false);
    const waiting = locating || busy.value;
    /** The real position lives in this function only: what leaves the browser is the random point. */
    const arrive = (real: LonLat): void => {
      setBusy(false);
      ask('spawn.choose', { pos: blurPosition(real, random) });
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
    const city = CITIES.find(([n]) => n === 'Bruxelles')!;
    const centre = useSignal<Vec>(lonLatToTile({ lat: city[1], lon: city[2] }));
    const zoom = useSignal(11);
    return (
      <div class={manual ? 'arrival arrival-manual' : 'arrival'}>
        {manual ? (
          <Chart ctx={ctx} centre={centre} zoom={zoom} />
        ) : (
          <figure>
            <Relief cell />
            <figcaption>{t('arrival.figure')}</figcaption>
          </figure>
        )}
        <div class="arrival-text">
          <Language />
          <Start key={String(manual)} from="arrival" level="h1">
            {t('arrival.title')}
          </Start>
          {manual ? (
            <p>{t('arrival.aim')}</p>
          ) : (
            <>
              <p>{t('arrival.why')}</p>
              <p>{t('arrival.blur')}</p>
            </>
          )}
          {problem && (
            <p class="problem" role="alert">
              {t(problem)}
            </p>
          )}
          {!manual && (
            <div class="choices">
              <Button tone="primary" disabled={waiting} onClick={locate}>
                {t(waiting ? 'arrival.busy' : 'arrival.locate')}
              </Button>
              <Button disabled={waiting} onClick={() => setManual(true)}>
                {t('arrival.choose')}
              </Button>
            </div>
          )}
          {!manual && ctx.state.session.value?.guest && (
            <Button tone="quiet" class="known" disabled={waiting} onClick={() => void signIn()}>
              {t('title.known')}
            </Button>
          )}
          {manual && (
            <form
              class="choices"
              onSubmit={(e) => {
                e.preventDefault();
                const cell = zoneOrigin(zoneIdAt(centre.value.x, centre.value.y));
                arrive(tileToLonLat({ x: cell.x + ZONE_TILES / 2, y: cell.y + ZONE_TILES / 2 }));
              }}
            >
              <Field label={t('arrival.city')}>
                <select
                  name="city"
                  onChange={(e) => {
                    const [, lat, lon] = CITIES[Number(e.currentTarget.value)]!;
                    centre.value = lonLatToTile({ lon, lat });
                  }}
                >
                  {CITIES.map(([name], i) => (
                    <option key={name} value={i} selected={name === city[0]}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Button tone="primary" type="submit" disabled={waiting}>
                {t(waiting ? 'arrival.busy' : 'arrival.go')}
              </Button>
              <Button tone="quiet" disabled={waiting} onClick={() => setManual(false)}>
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
    const reason = ended.value;
    return (
      <div class="title">
        <Relief />
        <div class="title-text">
          <h1>{t(outdated ? 'ended.outdated' : reason === 'deleted' ? 'ended.deleted' : 'ended.title')}</h1>
          <p class="lead">{t(outdated ? 'ended.outdatedText' : reason === 'deleted' ? 'ended.deletedText' : reason === 'kicked' ? 'ended.kicked' : 'ended.text')}</p>
          <Button tone="primary" onClick={() => location.reload()}>
            {t('ended.reload')}
          </Button>
        </div>
      </div>
    );
  }
  return { Title, Arrival, Ended, Recovery };
}
