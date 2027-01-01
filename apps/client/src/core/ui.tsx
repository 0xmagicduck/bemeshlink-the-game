import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Readout, Vec } from '@bml/shared';
import type { Action, ClientContext, HudSlot } from './api.ts';
import { type Input, STICK_PX } from './input.ts';
import { lang, t } from './i18n.ts';
import { Button, Confirm, Icon, Panel, type Question, rove } from './kit.tsx';
import { still } from './motion.ts';

type PanelEntry = Parameters<ClientContext['ui']['panel']>[0];
type ScreenEntry = Parameters<ClientContext['ui']['screen']>[0];
type Toast = { id: number; level: string; text: string };
const TOAST_MS = 5000;
/** A sheet folds back faster than it unfolds. */
const FOLD_MS = 120;
/** A cut shorter than this is not worth a word. */
const QUIET_MS = 1500;
/** Then the player may want to try by himself. */
const LONG_MS = 12_000;

/** What the features registered, and what is open. */
export class Ui {
  hud = signal<Record<HudSlot, { order: number; component: ComponentType; needs?: Readout }[]>>({ topLeft: [], topRight: [], bottomLeft: [], bottomRight: [], centre: [], dock: [] });
  panels = signal<PanelEntry[]>([]);
  screens = signal<ScreenEntry[]>([]);
  opened = signal<string | undefined>(undefined);
  toasts = signal<Toast[]>([]);
  /** `at`: where the finger was, in the page. */
  menu = signal<{ label: string; actions: Action[]; at: Vec } | undefined>(undefined);
  /** What the main button does now, and to what. */
  main = signal<{ label: string; name: string | undefined; danger: boolean | undefined; /** It can do something else too */ more: boolean } | undefined>(undefined);
  act: () => void = () => undefined;
  /** Opens the menu of what the main button acts on. */
  more: () => void = () => undefined;
  question = signal<(Question & { answer(yes: boolean): void }) | undefined>(undefined);
  /** The panel that folds back. */
  leaving = signal<string | undefined>(undefined);
  /** Told how much of the screen a sheet takes, on the left and at the bottom. */
  covered: (left: number, bottom: number) => void = () => undefined;
  screen = computed(() => this.screens.value.find((s) => s.when.value));
  #next = 1;

  constructor() {
    let last: string | undefined;
    this.opened.subscribe((id) => {
      const before = last;
      last = id;
      this.leaving.value = id || still() ? undefined : before;
      if (this.leaving.peek()) setTimeout(() => last === undefined && (this.leaving.value = undefined), FOLD_MS);
    });
    // On the window: the focus may have left the panel, with a button that was disabled for example.
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (this.menu.value) this.menu.value = undefined;
      else this.opened.value = undefined;
    });
  }
  toast(level: string, text: string): void {
    const toast = { id: this.#next++, level, text };
    // The same words twice in a row are one piece of news.
    this.toasts.value = [...this.toasts.value.filter((x) => x.text !== text).slice(-2), toast];
    setTimeout(() => (this.toasts.value = this.toasts.value.filter((x) => x.id !== toast.id)), TOAST_MS);
  }
  confirm(question: Question): Promise<boolean> {
    this.question.peek()?.answer(false);
    return new Promise((resolve) => {
      this.question.value = {
        ...question,
        answer: (yes) => {
          this.question.value = undefined;
          resolve(yes);
        },
      };
    });
  }
  toggle(id: string): void {
    this.opened.value = this.opened.value === id ? undefined : id;
  }
}

/** Where the thumb steers from, while it does. */
function Stick({ input }: { input: Input }) {
  const thumb = input.thumb.value;
  if (!thumb) return null;
  return (
    <div class={thumb.run ? 'stick stick-run' : 'stick'} aria-hidden="true" style={{ left: `${thumb.x}px`, top: `${thumb.y}px`, width: `${STICK_PX * 2}px`, height: `${STICK_PX * 2}px` }}>
      <div style={{ transform: `translate(${thumb.dx}px, ${thumb.dy}px)` }} />
    </div>
  );
}

type Readouts = ReadonlySignal<ReadonlySet<Readout>>;
export const granted = (readouts: Readouts, { needs, or }: { needs?: Readout; or?: ReadonlySignal<boolean> }): boolean => !needs || readouts.value.has(needs) || !!or?.value;
const Slot = ({ ui, slot, readouts }: { ui: Ui; slot: HudSlot; readouts: Readouts }) => (
  <div class={`hud-slot hud-${slot}`}>
    {ui.hud.value[slot].map((entry, i) => granted(readouts, entry) && <entry.component key={i} />)}
  </div>
);

/** Next to what was touched, on the side where there is room. */
function Menu({ ui }: { ui: Ui }) {
  const menu = ui.menu.value;
  const ref = useRef<HTMLDivElement>(null);
  // At once: a key pressed before the next image is already for the menu.
  useLayoutEffect(() => {
    if (!menu) return;
    const before = document.activeElement;
    ref.current?.querySelector('button')?.focus();
    return () => queueMicrotask(() => document.activeElement === document.body && before instanceof HTMLElement && before.focus());
  }, [menu]);
  if (!menu) return null;
  const close = (): void => void (ui.menu.value = undefined);
  const low = menu.at.y > innerHeight * 0.45;
  return (
    <>
      <div class="menu-away" onPointerDown={close} />
      <div class="menu" ref={ref} role="menu" aria-label={menu.label} onKeyDown={(e) => rove(e)} style={{ '--x': `${menu.at.x}px`, ...(low ? { bottom: `${innerHeight - menu.at.y + 28}px` } : { top: `${menu.at.y + 28}px` }) }}>
        <p class="menu-name">{menu.label}</p>
        {menu.actions.map((a) => (
          <Button
            key={a.label}
            role="menuitem"
            data-rove
            tone={a.danger ? 'danger' : 'plain'}
            onClick={() => {
              close();
              a.run();
            }}
          >
            {t(a.label)}
          </Button>
        ))}
        <Button tone="quiet" role="menuitem" data-rove onClick={close}>
          {t('ui.close')}
        </Button>
      </div>
    </>
  );
}

/** One lamp-coloured button: it says what it does, and to what. */
function Main({ ui, touch }: { ui: Ui; touch: boolean }) {
  const main = ui.main.value;
  // With the thumb on the stick, a phone sends no click for the other finger: the press is the order.
  const pressed = useRef(false);
  if (!main) return null;
  return (
    <>
    {main.more && (
      <button type="button" class="more" aria-haspopup="menu" onClick={ui.more}>
        {t('act.more')}
        {!touch && <kbd>F</kbd>}
      </button>
    )}
    <button
      type="button"
      class={main.danger ? 'main-action main-danger' : 'main-action'}
      aria-label={t(main.label)}
      aria-description={main.name}
      onPointerDown={(e) => {
        pressed.current = e.pointerType === 'touch';
        if (pressed.current) ui.act();
      }}
      onClick={() => (pressed.current ? (pressed.current = false) : ui.act())}
    >
      <span>{t(main.label)}</span>
      {main.name && <small>{main.name}</small>}
      {!touch && <kbd>E</kbd>}
    </button>
    </>
  );
}

/** The line is cut: said quietly, the map stays in view. */
function Line({ state, retry }: { state: string; retry: () => void }) {
  const [since, setSince] = useState(0);
  const cut = state !== 'online' && state !== 'ended';
  useEffect(() => {
    if (!cut) return setSince(0);
    const began = performance.now();
    const timer = setInterval(() => setSince(performance.now() - began), 500);
    return () => clearInterval(timer);
  }, [cut]);
  if (!cut || since < QUIET_MS) return null;
  return (
    <div class="line-cut" role="status">
      <i aria-hidden="true" />
      <p>{t(navigator.onLine ? 'net.offline' : 'net.noNetwork')}</p>
      {since > LONG_MS && (
        <Button tone="quiet" onClick={retry}>
          {t('net.retry')}
        </Button>
      )}
    </div>
  );
}

export function App({ ui, input, playing, connection, retry, readouts }: { ui: Ui; input: Input; playing: ReadonlySignal<boolean>; connection: ReadonlySignal<string>; retry: () => void; readouts: Readouts }) {
  const Screen = ui.screen.value;
  const panels = ui.panels.value.filter((p) => granted(readouts, p));
  const panel = panels.find((p) => p.id === ui.opened.value);
  const sheet = panel ?? panels.find((p) => p.id === ui.leaving.value);
  const hud = useRef<HTMLDivElement>(null);
  const toasts = useRef<HTMLDivElement>(null);
  const shown = playing.value && !Screen;
  void lang.value;
  useLayoutEffect(() => {
    const measure = (): void => {
      const sheet = hud.current?.querySelector('.sheet:not(.sheet-leaving)')?.getBoundingClientRect();
      const dock = hud.current?.querySelector('.hud-dock')?.getBoundingClientRect();
      const wide = !!sheet && sheet.width < innerWidth;
      ui.covered(wide ? sheet.width : 0, sheet && !wide ? innerHeight - sheet.top : (dock?.height ?? 0));
    };
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  });
  // The sheet grows and shrinks with what it holds: toasts keep above it.
  useLayoutEffect(() => {
    const bottom = hud.current?.querySelector<HTMLElement>('.hud-bottom');
    if (!bottom) return;
    const sizes = new ResizeObserver(() => toasts.current?.style.setProperty('--covered', `${bottom.offsetHeight}px`));
    sizes.observe(bottom);
    return () => sizes.disconnect();
  }, [shown]);
  return (
    <>
      {shown && (
        <div class={`hud ${panel ? 'hud-open' : ''}`} ref={hud}>
          <Slot ui={ui} slot="topLeft" readouts={readouts} />
          <Slot ui={ui} slot="topRight" readouts={readouts} />
          <Slot ui={ui} slot="centre" readouts={readouts} />
          <Stick input={input} />
          <div class="hud-bottom">
            <div class="hud-play">
              <Slot ui={ui} slot="bottomLeft" readouts={readouts} />
              {!input.walked.value && !panel && connection.value === 'online' && <p class="hint">{t(input.touch.value ? 'hint.touch' : 'hint.keys')}</p>}
              <div class="hud-hand">
                <Slot ui={ui} slot="bottomRight" readouts={readouts} />
                <nav class="bar" aria-label={t('ui.panels')}>
                  {panels
                    .filter((p) => p.icon)
                    .map((p) => (
                      <button key={p.id} type="button" class="bar-button" aria-expanded={panel === p} onClick={() => ui.toggle(p.id)}>
                        <Icon path={p.icon!} />
                        <span>{t(p.title)}</span>
                        {!!p.badge?.value && <b class="badge">{p.badge.value}</b>}
                      </button>
                    ))}
                </nav>
                <Main ui={ui} touch={input.touch.value} />
              </div>
            </div>
            {sheet && (
              <Panel key={sheet.id} title={t(sheet.title)} closeLabel={t('ui.close')} leaving={!panel} onClose={() => (ui.opened.value = undefined)}>
                <sheet.component />
              </Panel>
            )}
            <Slot ui={ui} slot="dock" readouts={readouts} />
          </div>
          <Menu ui={ui} />
        </div>
      )}
      {Screen && (
        <main class="screen" key={Screen.id}>
          <Screen.component />
        </main>
      )}
      {shown && <Line state={connection.value} retry={retry} />}
      {ui.question.value && <Confirm key={ui.question.value.title} {...ui.question.value} />}
      <div class="toasts" ref={toasts} role="status" aria-live="polite">
        {ui.toasts.value.map((x) => (
          <p key={x.id} class={`toast toast-${x.level}`}>
            {x.text}
          </p>
        ))}
      </div>
    </>
  );
}
