import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Readout } from '@bml/shared';
import type { Action, ClientContext, HudSlot } from './api.ts';
import { type Input, STICK_PX } from './input.ts';
import { lang, t } from './i18n.ts';
import { Button, Icon, Panel } from './kit.tsx';

type PanelEntry = Parameters<ClientContext['ui']['panel']>[0];
type ScreenEntry = Parameters<ClientContext['ui']['screen']>[0];
type Toast = { id: number; level: string; text: string };
const TOAST_MS = 5000;

/** What the features registered, and what is open. */
export class Ui {
  hud = signal<Record<HudSlot, { order: number; component: ComponentType; needs?: Readout }[]>>({ topLeft: [], topRight: [], bottomLeft: [], bottomRight: [], centre: [], dock: [] });
  panels = signal<PanelEntry[]>([]);
  screens = signal<ScreenEntry[]>([]);
  opened = signal<string | undefined>(undefined);
  toasts = signal<Toast[]>([]);
  menu = signal<{ label: string; actions: Action[] } | undefined>(undefined);
  /** What the main button does now. */
  main = signal<Action | undefined>(undefined);
  /** Told how much of the screen a sheet takes, on the left and at the bottom. */
  covered: (left: number, bottom: number) => void = () => undefined;
  screen = computed(() => this.screens.value.find((s) => s.when.value));
  #next = 1;

  constructor() {
    // On the window: the focus may have left the panel, with a button that was disabled for example.
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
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
  toggle(id: string): void {
    this.opened.value = this.opened.value === id ? undefined : id;
  }
}

/** Where the thumb steers from, while it does. */
function Stick({ input }: { input: Input }) {
  const thumb = input.thumb.value;
  if (!thumb) return null;
  return (
    <div class="stick" aria-hidden="true" style={{ left: `${thumb.x}px`, top: `${thumb.y}px`, width: `${STICK_PX * 2}px`, height: `${STICK_PX * 2}px` }}>
      <div style={{ transform: `translate(${thumb.dx}px, ${thumb.dy}px)` }} />
    </div>
  );
}

type Readouts = ReadonlySignal<ReadonlySet<Readout>>;
const granted = (readouts: Readouts, { needs }: { needs?: Readout }): boolean => !needs || readouts.value.has(needs);
const Slot = ({ ui, slot, readouts }: { ui: Ui; slot: HudSlot; readouts: Readouts }) => (
  <div class={`hud-slot hud-${slot}`}>
    {ui.hud.value[slot].map((entry, i) => granted(readouts, entry) && <entry.component key={i} />)}
  </div>
);

function Menu({ ui }: { ui: Ui }) {
  const menu = ui.menu.value;
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => first.current?.querySelector('button')?.focus(), [menu]);
  if (!menu) return null;
  const close = (): void => void (ui.menu.value = undefined);
  return (
    <div class="menu" ref={first} role="menu" aria-label={menu.label}>
      {menu.actions.map((a) => (
        <Button
          key={a.label}
          role="menuitem"
          onClick={() => {
            close();
            a.run();
          }}
        >
          {t(a.label)}
        </Button>
      ))}
      <Button tone="quiet" role="menuitem" onClick={close}>
        {t('ui.close')}
      </Button>
    </div>
  );
}

export function App({ ui, input, playing, connection, readouts }: { ui: Ui; input: Input; playing: ReadonlySignal<boolean>; connection: ReadonlySignal<string>; readouts: Readouts }) {
  const Screen = ui.screen.value;
  const panels = ui.panels.value.filter((p) => granted(readouts, p));
  const panel = panels.find((p) => p.id === ui.opened.value);
  const offline = connection.value !== 'online' && connection.value !== 'ended';
  const main = ui.main.value;
  const hud = useRef<HTMLDivElement>(null);
  void lang.value;
  useLayoutEffect(() => {
    const measure = (): void => {
      const sheet = hud.current?.querySelector('.sheet')?.getBoundingClientRect();
      const dock = hud.current?.querySelector('.hud-dock')?.getBoundingClientRect();
      const wide = !!sheet && sheet.width < innerWidth;
      ui.covered(wide ? sheet.width : 0, sheet && !wide ? innerHeight - sheet.top : (dock?.height ?? 0));
    };
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  });
  return (
    <>
      {playing.value && !Screen && (
        <div class={`hud ${panel ? 'hud-open' : ''}`} ref={hud}>
          <Slot ui={ui} slot="topLeft" readouts={readouts} />
          <Slot ui={ui} slot="topRight" readouts={readouts} />
          <Slot ui={ui} slot="centre" readouts={readouts} />
          <Stick input={input} />
          <div class="hud-bottom">
            <div class="hud-play">
              <Slot ui={ui} slot="bottomLeft" readouts={readouts} />
              {!input.walked.value && !panel && <p class="hint">{t(input.touch.value ? 'hint.touch' : 'hint.keys')}</p>}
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
                {main && (
                  <button type="button" class="main-action" onClick={main.run}>
                    {t(main.label)}
                  </button>
                )}
              </div>
            </div>
            {panel && (
              <Panel key={panel.id} title={t(panel.title)} closeLabel={t('ui.close')} onClose={() => (ui.opened.value = undefined)}>
                <panel.component />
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
      {offline && playing.value && (
        <p class="offline" role="status">
          {t(connection.value === 'outdated' ? 'net.outdated' : 'net.offline')}
        </p>
      )}
      <div class="toasts" role="status" aria-live="polite">
        {ui.toasts.value.map((x) => (
          <p key={x.id} class={`toast toast-${x.level}`}>
            {x.text}
          </p>
        ))}
      </div>
    </>
  );
}
