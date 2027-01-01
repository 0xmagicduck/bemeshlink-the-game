import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Action, ClientEntity, ClientContext, HudSlot } from './api.ts';
import type { Input } from './input.ts';
import { lang, t } from './i18n.ts';
import { Button, Icon, Panel } from './kit.tsx';

type PanelEntry = Parameters<ClientContext['ui']['panel']>[0];
type ScreenEntry = Parameters<ClientContext['ui']['screen']>[0];
type Toast = { id: number; level: string; text: string };
const TOAST_MS = 5000;

/** What the features registered, and what is open. */
export class Ui {
  hud = signal<Record<HudSlot, { order: number; component: ComponentType }[]>>({ topLeft: [], topRight: [], bottomLeft: [], bottomRight: [], centre: [] });
  panels = signal<PanelEntry[]>([]);
  screens = signal<ScreenEntry[]>([]);
  opened = signal<string | undefined>(undefined);
  toasts = signal<Toast[]>([]);
  menu = signal<{ entity: ClientEntity; actions: Action[] } | undefined>(undefined);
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

function Stick({ input }: { input: Input }) {
  const knob = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent): void => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const radius = box.width / 2;
    let [x, y] = [(e.clientX - box.left - radius) / radius, (e.clientY - box.top - radius) / radius];
    const length = Math.hypot(x, y);
    if (length > 1) [x, y] = [x / length, y / length];
    input.stick = length < 0.15 ? { x: 0, y: 0 } : { x, y };
    knob.current!.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
  };
  const end = (): void => {
    input.stick = { x: 0, y: 0 };
    knob.current!.style.transform = '';
  };
  useEffect(() => end, []);
  return (
    <div
      class="stick"
      aria-hidden="true"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div class="stick-knob" ref={knob} />
    </div>
  );
}

const Slot = ({ ui, slot }: { ui: Ui; slot: HudSlot }) => (
  <div class={`hud-slot hud-${slot}`}>
    {ui.hud.value[slot].map(({ component: Entry }, i) => (
      <Entry key={i} />
    ))}
  </div>
);

function Menu({ ui }: { ui: Ui }) {
  const menu = ui.menu.value;
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => first.current?.querySelector('button')?.focus(), [menu]);
  if (!menu) return null;
  const close = (): void => void (ui.menu.value = undefined);
  return (
    <div class="menu" ref={first} role="menu" aria-label={menu.entity.comps.name ?? t('ui.actions')}>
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

export function App({ ui, input, playing, connection }: { ui: Ui; input: Input; playing: ReadonlySignal<boolean>; connection: ReadonlySignal<string> }) {
  const Screen = ui.screen.value;
  const panel = ui.panels.value.find((p) => p.id === ui.opened.value);
  const offline = connection.value !== 'online' && connection.value !== 'ended';
  void lang.value;
  return (
    <>
      {playing.value && !Screen && (
        <div class="hud">
          <Slot ui={ui} slot="topLeft" />
          <Slot ui={ui} slot="topRight" />
          <Slot ui={ui} slot="centre" />
          <div class="hud-bottom">
            <div class="hud-slot hud-bottomLeft">
              {ui.hud.value.bottomLeft.map(({ component: Entry }, i) => (
                <Entry key={i} />
              ))}
              {input.touch.value && <Stick input={input} />}
            </div>
            <Slot ui={ui} slot="bottomRight" />
            <nav class="bar" aria-label={t('ui.panels')}>
              {ui.panels.value
                .filter((p) => p.icon)
                .map((p) => (
                  <button key={p.id} type="button" class="bar-button" aria-expanded={ui.opened.value === p.id} onClick={() => ui.toggle(p.id)}>
                    <Icon path={p.icon!} />
                    <span>{t(p.title)}</span>
                    {!!p.badge?.value && <b class="badge">{p.badge.value}</b>}
                  </button>
                ))}
            </nav>
          </div>
          <Menu ui={ui} />
          {panel && (
            <Panel key={panel.id} title={t(panel.title)} closeLabel={t('ui.close')} onClose={() => (ui.opened.value = undefined)}>
              <panel.component />
            </Panel>
          )}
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
