import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Small interface kit. Lot C extends it; the classes are in `style.css`. */
type ButtonProps = Omit<JSX.IntrinsicElements['button'], 'icon'> & { tone?: 'plain' | 'primary' | 'quiet' };
export const Button = ({ tone = 'plain', class: className = '', ...rest }: ButtonProps) => <button type="button" {...rest} class={`btn btn-${tone} ${className as string}`} />;

export const Icon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

/** Title, content, close button. Takes the focus when it opens; Escape closes it. */
export function Panel({ title, closeLabel, onClose, children }: { title: string; closeLabel: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus();
    return () => before instanceof HTMLElement && before.isConnected && before.focus();
  }, []);
  return (
    <section
      ref={ref}
      class="panel"
      tabIndex={-1}
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <header class="panel-head">
        <h2>{title}</h2>
        <button type="button" class="btn btn-quiet btn-icon" aria-label={closeLabel} onClick={onClose}>
          <Icon path="M6 6l12 12M18 6L6 18" />
        </button>
      </header>
      <div class="panel-body">{children}</div>
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <label class="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
