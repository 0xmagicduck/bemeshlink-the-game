import type { ItemStack } from '@bml/shared';
import { type ReadonlySignal, type Signal, signal } from '@preact/signals';
import type { ComponentChildren, JSX, TargetedKeyboardEvent, TargetedPointerEvent } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from './i18n.ts';

/**
 * Interface kit. `KIT.md` says how a lot uses it, `/kit` shows it in development. The look is in `style.css`, the rules in
 * `docs/DESIGN.md`. Texts are given already translated.
 */
type ButtonProps = Omit<JSX.IntrinsicElements['button'], 'icon'> & { /** One `primary` per screen; `danger` destroys something */ tone?: 'plain' | 'primary' | 'quiet' | 'danger' };
export const Button = ({ tone = 'plain', class: className = '', ...rest }: ButtonProps) => <button type="button" {...rest} class={`btn btn-${tone} ${className as string}`} />;

export const Icon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="miter" aria-hidden="true">
    <path d={path} />
  </svg>
);
const CROSS = 'M6 6l12 12M18 6L6 18';

/** Shared by the sheets, for one often replaces another: how many are open, and what had the focus before the first. */
let sheets = 0;
let opener: Element | null = null;
const giveBack = (): void => {
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  opener = null;
};

/** An unfolded map sheet: title, content, close button. Takes the focus when it opens; the shell closes it on Escape. */
export function Panel({ title, closeLabel, onClose, leaving = false, children }: { title: string; closeLabel: string; onClose: () => void; /** It folds back: seen, but gone */ leaving?: boolean; children: ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  // Before the page is painted: on a phone the sheet hides the button that opened it, which then loses the focus.
  useLayoutEffect(() => {
    if (leaving) return giveBack();
    const from = document.activeElement;
    // In the place of another sheet, whose focus went with it: what opened the first one still waits.
    if (!sheets || (from !== document.body && !from?.closest('.sheet'))) opener = from;
    sheets++;
    ref.current?.focus();
    // Gone without folding: reduced motion, or the object that gave it is lost. Once the page is up to date, unless something else took the focus.
    return () => queueMicrotask(() => void (--sheets || document.activeElement !== document.body || giveBack()));
  }, [leaving]);
  return (
    <section ref={ref} class={leaving ? 'sheet sheet-leaving' : 'sheet'} tabIndex={-1} role="dialog" aria-label={title} inert={leaving}>
      <header class="sheet-head">
        <h2>{title}</h2>
        <button type="button" class="btn btn-quiet btn-icon" aria-label={closeLabel} onClick={onClose}>
          <Icon path={CROSS} />
        </button>
      </header>
      <div class="sheet-body">{children}</div>
    </section>
  );
}

/** A small sheet over everything else, for one decision. The rest waits: the browser keeps the focus inside and closes it on Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class="modal"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div class="modal-body">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export type Question = { title: string; /** What is lost, and whether it comes back */ text?: string; /** The verb of the action, not "OK" */ confirm: string; cancel?: string; danger?: boolean };
/** Use `ctx.ui.confirm`, which shows this one and gives the answer. */
export const Confirm = ({ title, text, confirm, cancel, danger, answer }: Question & { answer(yes: boolean): void }) => (
  <Sheet title={title} onClose={() => answer(false)}>
    {text && <p class="modal-text">{text}</p>}
    <div class="modal-choice">
      {/* The safe answer has the focus. */}
      <Button autoFocus onClick={() => answer(false)}>
        {cancel ?? t('ui.cancel')}
      </Button>
      <Button tone={danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
        {confirm}
      </Button>
    </div>
  </Sheet>
);

/** Part of a sheet, after a fold. */
export const Crease = ({ children, class: className = '' }: { children: ComponentChildren; class?: string }) => <div class={`crease ${className}`}>{children}</div>;

/** The one control inside is named by `label`. `error` says what to do, and takes the place of `hint`. */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ComponentChildren }) {
  const ref = useRef<HTMLLabelElement>(null);
  const id = useId();
  const note = error ?? hint;
  useLayoutEffect(() => {
    const control = ref.current!.querySelector('input, select, textarea');
    if (note) control?.setAttribute('aria-describedby', id);
    else control?.removeAttribute('aria-describedby');
    if (error) control?.setAttribute('aria-invalid', 'true');
    else control?.removeAttribute('aria-invalid');
  }, [note, error]);
  return (
    <div class="field">
      <label ref={ref}>
        <span>{label}</span>
        {children}
      </label>
      {note && (
        <p id={id} class={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

/** Moves the focus with the arrows among the `[data-rove]` of an element, which is one stop of the Tab key. */
export function rove(e: TargetedKeyboardEvent<HTMLElement>, grid = false): HTMLElement | undefined {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-rove]:not(:disabled)')];
  // As many as the page shows in the first row: fewer with a large text.
  const columns = grid ? all.filter((one) => one.offsetTop === all[0]!.offsetTop).length : 1;
  const now = all.indexOf(document.activeElement as HTMLElement);
  const to = { ArrowRight: now + 1, ArrowLeft: now - 1, ArrowDown: now + columns, ArrowUp: now - columns, Home: 0, End: all.length - 1 }[e.key];
  if (to === undefined || now < 0) return undefined;
  // Also at the end of the list: the arrow must not make the player walk.
  e.preventDefault();
  const next = all[to];
  if (!next) return undefined;
  for (const one of all) one.tabIndex = one === next ? 0 : -1;
  next.focus();
  return next;
}

/** Sections of a sheet. The arrows change tab; the content of the others does not exist. */
export function Tabs({ label, tabs, value }: { label: string; tabs: { id: string; title: string; content: () => ComponentChildren }[]; value: Signal<string> }) {
  const id = useId();
  const now = tabs.find((x) => x.id === value.value) ?? tabs[0]!;
  return (
    <>
      <div class="tabs" role="tablist" aria-label={label} onKeyDown={(e) => rove(e)?.click()}>
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" id={`${id}-${x.id}`} data-rove aria-selected={x === now} aria-controls={`${id}-panel`} tabIndex={x === now ? 0 : -1} onClick={() => (value.value = x.id)}>
            {x.title}
          </button>
        ))}
      </div>
      <div class="tab-content" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${now.id}`}>
        {now.content()}
      </div>
    </>
  );
}

export type ListRow = { id: string | number; title: string; /** Second line */ detail?: string; /** On the right: number, time, state */ end?: ComponentChildren; /** On the left */ picture?: ComponentChildren; /** Makes a button of the row */ onSelect?: () => void; selected?: boolean };
/** Rows with `onSelect` are one stop of the Tab key; the arrows go from one to the next. */
export function List({ label, rows, empty }: { label: string; rows: ListRow[]; empty?: ComponentChildren }) {
  const [last, setLast] = useState<ListRow['id']>();
  const choices = rows.filter((r) => r.onSelect);
  const stop = (choices.find((r) => r.id === last) ?? choices.find((r) => r.selected) ?? choices[0])?.id;
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <ul class="list" aria-label={label} onKeyDown={(e) => rove(e)}>
      {rows.map(({ id, title, detail, end, picture, onSelect, selected }) => {
        const inside = (
          <>
            {picture && <span class="list-picture">{picture}</span>}
            <span class="list-text">
              <b>{title}</b>
              {detail && <small>{detail}</small>}
            </span>
            {end !== undefined && <span class="list-end">{end}</span>}
          </>
        );
        return (
          <li key={id}>
            {onSelect ? (
              <button type="button" class="list-row" data-rove tabIndex={id === stop ? 0 : -1} aria-pressed={selected} onFocus={() => setLast(id)} onClick={onSelect}>
                {inside}
              </button>
            ) : (
              <div class="list-row">{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Nothing here yet: say why, then what to do. */
export const Empty = ({ title, text, children }: { title: string; text?: string; /** At most one button */ children?: ComponentChildren }) => (
  <div class="empty">
    <h3>{title}</h3>
    {text && <p>{text}</p>}
    {children}
  </div>
);

/** How much is done, or left. `reading` is what one reads: "3 sur 12", "encore 40 s". */
export const Progress = ({ label, value, max = 1, reading, low = false }: { label: string; value: number; max?: number; reading?: string; /** Runs short */ low?: boolean }) => (
  <div class={low ? 'progress progress-low' : 'progress'}>
    <div class="progress-text">
      <span>{label}</span>
      {reading && <span>{reading}</span>}
    </div>
    <div class="progress-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={reading}>
      <i style={{ width: `${Math.min(Math.max(value / max, 0), 1) * 100}%` }} />
    </div>
  </div>
);

// ---- Slots ---------------------------------------------------------------------------------------------------------

export type SlotRef = { container: number; slot: number };
type SlotOptions = {
  /** Draws what a stack is: `ctx.sprites.paint`. */
  paint(canvas: HTMLCanvasElement, stack: ItemStack): void;
  name(stack: ItemStack): string;
  /** The server decides: this only asks. */
  move(from: SlotRef, to: SlotRef, stack: ItemStack): void;
};
const DRAG_PX = 5;
/** A finger that stays takes the thing; one that slides scrolls the sheet. */
const HOLD_MS = 220;

/**
 * Grids of slots that exchange their content, in one panel: bag, belt, chest. Three ways, the same everywhere: drag; tap
 * one then the other; arrows and Enter, Escape to put back. `held` is what is being moved, or looked at.
 */
export function createSlots({ paint, name, move }: SlotOptions): { Slots(props: { container: number; label: string; slots: readonly (ItemStack | undefined)[]; columns?: number }): JSX.Element; held: Signal<(SlotRef & { stack: ItemStack }) | undefined>; over: ReadonlySignal<SlotRef | undefined> } {
  const held = signal<(SlotRef & { stack: ItemStack }) | undefined>(undefined);
  const over = signal<SlotRef | undefined>(undefined);
  /** What a click after a drag must not do. */
  let dragged = false;

  const choose = (at: SlotRef, stack: ItemStack | undefined): void => {
    const from = held.peek();
    if (!from) held.value = stack && { ...at, stack };
    else {
      held.value = undefined;
      if (from.container !== at.container || from.slot !== at.slot) move({ container: from.container, slot: from.slot }, at, from.stack);
    }
  };
  const refAt = (x: number, y: number): SlotRef | undefined => {
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-container]');
    return cell ? { container: Number(cell.dataset.container), slot: Number(cell.dataset.slot) } : undefined;
  };
  const press = (e: TargetedPointerEvent<HTMLButtonElement>, at: SlotRef, stack: ItemStack | undefined): void => {
    dragged = false;
    if (!stack || e.button !== 0) return;
    const cell = e.currentTarget;
    const { pointerId, clientX, clientY, pointerType } = e;
    let ghost: HTMLElement | undefined;
    const lift = (x: number, y: number): void => {
      dragged = true;
      held.value = { ...at, stack };
      cell.setPointerCapture(pointerId);
      const canvas = document.createElement('canvas');
      canvas.className = 'slot-ghost';
      paint(canvas, stack);
      ghost = document.body.appendChild(canvas);
      follow(x, y);
    };
    const follow = (x: number, y: number): void => {
      ghost!.style.translate = `${x}px ${y}px`;
      over.value = refAt(x, y);
    };
    const timer = pointerType === 'mouse' ? undefined : setTimeout(() => lift(clientX, clientY), HOLD_MS);
    const moved = (m: PointerEvent): void => {
      if (m.pointerId !== pointerId) return;
      if (ghost) return follow(m.clientX, m.clientY);
      if (Math.hypot(m.clientX - clientX, m.clientY - clientY) <= DRAG_PX) return;
      if (pointerType === 'mouse') lift(m.clientX, m.clientY);
      else stop();
    };
    // The browser would scroll the sheet under the thing one carries.
    const noScroll = (m: TouchEvent): void => void (ghost && m.preventDefault());
    const stop = (u?: PointerEvent): void => {
      if (u && u.pointerId !== pointerId) return;
      clearTimeout(timer);
      removeEventListener('pointermove', moved);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
      cell.removeEventListener('touchmove', noScroll);
      if (!ghost) return;
      ghost.remove();
      const to = u?.type === 'pointerup' ? over.peek() : undefined;
      over.value = undefined;
      if (to) choose(to, undefined);
      else held.value = undefined;
    };
    addEventListener('pointermove', moved);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
    cell.addEventListener('touchmove', noScroll, { passive: false });
  };

  const Slots = ({ container, label, slots, columns = 6 }: { container: number; label: string; slots: readonly (ItemStack | undefined)[]; columns?: number }) => {
    // What is held is what the slot holds now, never what it held: the server may have changed it, or the panel was closed.
    useLayoutEffect(() => {
      const from = held.peek();
      if (from?.container !== container) return;
      const now = slots[from.slot];
      if (now?.item !== from.stack.item) held.value = undefined;
      else if (now !== from.stack) held.value = { ...from, stack: now };
    }, [slots]);
    useEffect(() => () => void (held.peek()?.container === container && (held.value = undefined)), [container]);
    return (
    <div
      class="slots-grid"
      role="group"
      aria-label={label}
      style={{ '--columns': columns }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !held.peek()) return void rove(e, true);
        // Puts back first; the next one closes the panel.
        e.preventDefault();
        e.stopPropagation();
        held.value = undefined;
      }}
    >
      {slots.map((stack, slot) => {
        const mine = held.value?.container === container && held.value.slot === slot;
        const target = over.value?.container === container && over.value.slot === slot;
        return (
          <button
            key={slot}
            type="button"
            class={target ? 'slot-cell slot-over' : 'slot-cell'}
            data-rove
            data-container={container}
            data-slot={slot}
            tabIndex={slot === 0 ? 0 : -1}
            aria-pressed={mine}
            aria-label={stack ? t('slots.full', { name: name(stack), n: stack.qty }) : t('slots.empty', { n: slot + 1 })}
            onPointerDown={(e) => press(e, { container, slot }, stack)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => (dragged ? (dragged = false) : choose({ container, slot }, stack))}
          >
            {stack && <canvas key={stack.item} aria-hidden="true" ref={(c) => void (c && paint(c, stack))} />}
            {stack && stack.qty > 1 && <b aria-hidden="true">{stack.qty}</b>}
          </button>
        );
      })}
    </div>
    );
  };
  return { Slots, held, over };
}
