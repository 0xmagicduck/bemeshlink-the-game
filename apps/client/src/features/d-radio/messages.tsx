import type { Heard } from '@bml/shared';
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Button, Crease, Empty, Field, List } from '../../core/kit.tsx';
import { heard } from './heard.ts';
import { type Radio, named, strength } from './state.ts';
import { Follow } from './chart.tsx';
import { fr } from './texts.ts';
import { withUnit } from './dial.tsx';
import { type Line, type Target, isLost, isRefused, wayOf } from './threads.ts';

export const read = (r: Radio, l: Line): Heard => heard(l.text, r.ctx.text, l.id, l.signal?.snr ?? Infinity);
export const Said = ({ r, text }: { r: Radio; text: Heard }) => (
  <p>
    {text.map((part, i) => (
      // A lost word keeps its place: one sees how much is missing.
      <span key={i}>{part.t === 'said' ? `${part.v} ` : <><span class="lost" role="img" aria-label={r.ctx.t('radio.lost', { n: part.words })} style={{ width: `${Math.min(part.words, 4) * 2.25}em` }} />{' '}</>}</span>
    ))}
  </p>
);
/** From his set to the end of the route: a full line as far as it went, and what to do when it stopped. */
export function WayLine({ r, line, id }: { r: Radio; line: Line; /** Conversation */ id: string }) {
  const { done, total, state } = wayOf(line.steps);
  return (
    <div class={`way way-${state}`}>
      <div class="way-line" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <i key={i} class={i < done ? 'way-done' : ''} />)}
        <b />
      </div>
      <small>{wayText(r, line, id)}</small>
    </div>
  );
}
/** Something to draw: a relay that had it, or the one that did not. */
const hasWay = (l: Line): boolean => {
  const { through, last } = wayOf(l.steps);
  return through.some((s) => s.cell !== undefined) || last?.cell !== undefined;
};
/** What to do about a failure depends on the waves: nothing relays a voice, and short waves follow the sun. */
function advice(r: Radio, line: Line, why: string): string {
  const own = `radio.why.${why}.${line.band === 'hf' && (r.storm.value?.storm ?? 0) > 40 ? 'storm' : line.band}`;
  return r.ctx.t(own in fr ? own : `radio.why.${why}`);
}
export function wayText(r: Radio, line: Line, id: string): string {
  const { t } = r.ctx;
  const { done, state, last, through } = wayOf(line.steps);
  const far = through.at(-1);
  const final = state === 'delivered' || state === 'failed';
  // Read only while it is under way: a finished one does not change any more.
  if (!final && (void r.beat.value, isLost(id, line, r.ctx.state.now()))) return t('radio.noNews');
  if (isRefused(id, last)) return t('radio.refused', { name: last!.callsign! });
  if (state === 'failed') {
    const name = last?.callsign ?? far?.callsign ?? '';
    return `${t(last?.hop === 0 ? 'radio.stopped.home' : last?.callsign ? 'radio.stopped.at' : far?.callsign ? 'radio.stopped.after' : 'radio.stopped', { name })} ${advice(r, line, last?.why ?? 'nobody')}`;
  }
  if (state === 'relayed') return t(done === 1 ? 'radio.relayed.one' : 'radio.relayed', { n: done, name: far?.callsign ?? '', quality: t(`radio.quality.${strength(far?.signal?.snr ?? 0)}`) });
  if (state === 'delivered') {
    const got = typeof last?.of === 'number' ? t(done > 2 ? 'radio.acknowledged.far' : done === 2 ? 'radio.acknowledged.one' : 'radio.acknowledged', { n: done - 1 }) : t('radio.delivered');
    return line.band === 'lora' ? `${got}, ${t('radio.in', { time: seconds(r, last!.at - line.at) })}` : got;
  }
  if (last?.why) return t(last.callsign ? 'radio.again.at' : 'radio.again', { n: line.tries ?? 2, of: line.most ?? 2, name: last.callsign ?? '', why: t(`radio.short.${last.why}`) });
  return t(`radio.${state}`);
}
const seconds = (r: Radio, ms: number): string => `${(Math.max(ms, 0) / 1000).toLocaleString(r.ctx.lang.value, { maximumFractionDigits: ms < 10_000 ? 1 : 0 })} s`;
/** The same way as on the map, read: each relay, when it had it, and how well it heard. */
function Hops({ r, line }: { r: Radio; line: Line }) {
  const { t } = r.ctx;
  const { through } = wayOf(line.steps);
  return (
    <ol class="way-hops">
      {through.map((s) => (
        <li key={s.hop}>
          <span>{s.callsign ? named(t, s.callsign) : t('radio.station')}</span>
          <small>{s.signal && `${t(`radio.signal.${strength(s.signal.snr)}`)}, `}{t('radio.in', { time: seconds(r, s.at - line.at) })}</small>
        </li>
      ))}
    </ol>
  );
}
/** Any signal of the band he listens to, a jammer or a message he cannot read included: all of them come from somewhere. */
export function LastSignal({ r }: { r: Radio }) {
  const { t } = r.ctx;
  const node = r.node.value!;
  void r.beat.value;
  if (!r.has('direction-finder')) return null;
  const ago = (c: { at: number }): number => r.ctx.state.now() - c.at;
  const last = r.caught.value.filter((c) => c.band === node.band && (c.band === 'lora' || Math.abs(c.freq - node.freq) <= 50) && ago(c) < 10 * 60_000).toSorted((a, b) => b.at - a.at)[0];
  return (
    <div class="radio-last">
      <span>{last ? t('radio.last', { kind: t(`radio.kind.${last.kind}`), freq: withUnit(last.freq, r.ctx.lang.value), time: ago(last) < 60_000 ? seconds(r, Math.floor(ago(last) / 1000) * 1000) : `${Math.floor(ago(last) / 60_000)} min` }) : t('radio.last.none')}</span>
      {last && <button type="button" class="radio-side" onClick={() => r.ctx.send('radio.bearing', { node: node.id, heard: last.id })}>{t('radio.bearing.take')}</button>}
    </div>
  );
}
function Received({ r, l, text }: { r: Radio; l: Line; text: Heard }) {
  const { t } = r.ctx;
  const lost = text.reduce((n, p) => n + (p.t === 'lost' ? p.words : 0), 0);
  if (!l.signal) return null;
  const mesh = l.hops !== undefined && l.hops > 0;
  return (
    <div class="radio-received">
      <small>{mesh ? t(l.hops === 1 ? 'radio.hop' : 'radio.hops', { n: l.hops! }) : lost ? t(lost === 1 ? 'radio.weakOne' : 'radio.weak', { n: lost }) : t(l.signal.snr > 20 ? 'radio.clear' : 'radio.fair')}</small>
      {l.heard !== undefined && r.node.value && r.has('direction-finder') && (
        <button type="button" class="radio-side" onClick={() => r.ctx.send('radio.bearing', { node: r.node.value!.id, heard: l.heard! })}>
          {t('radio.bearing.take')}
        </button>
      )}
    </div>
  );
}

export function Thread({ r, id }: { r: Radio; id: string }) {
  const { t } = r.ctx;
  const end = useRef<HTMLLIElement>(null);
  const lines = r.threads.value[id] ?? [];
  useLayoutEffect(() => end.current?.scrollIntoView({ block: 'nearest' }), [lines.length, lines.at(-1)?.steps?.length, id]);
  const node = r.node.value!;
  const target = (): Target => (id === 'air' ? { t: 'clear' } : id.startsWith('c:') ? { t: 'channel', channel: Number(id.slice(2)) } : id.startsWith('p:') ? { t: 'contact', contact: Number(id.slice(2)) } : { t: 'room', room: Number(id.slice(2)) });
  const room = id.startsWith('r:');
  /** The last message he sent here: the map follows it. */
  const mine = lines.findLast((l) => l.ref !== undefined);
  const following = r.followed.value?.ref === mine?.ref;
  return (
    <>
      <ol class="radio-log" aria-live="polite" aria-label={r.titleOf(id)}>
        {lines.length === 0 && <li class="radio-quiet">{t(room ? (r.entered.value[Number(id.slice(2))] ? 'radio.room.empty' : 'radio.room.door') : id === 'air' ? 'radio.quiet' : 'radio.silent')}</li>}
        {lines.map((l) => {
          const text = read(r, l);
          return (
            <li key={l.id}>
              <header>
                <b>{l.from ? named(t, l.from) : (l.signal ? t('radio.station') : t('radio.you'))}</b>
                {r.time(l.at) && <time>{r.time(l.at)}</time>}
              </header>
              <Said r={r} text={text} />
              {l.signal || l.from ? <Received r={r} l={l} text={text} /> : <WayLine r={r} line={l} id={id} />}
              {l === mine && hasWay(l) && (
                <details class="radio-more" open={following}>
                  <summary>{t('radio.onMap')}</summary>
                  <Follow r={r} line={l} />
                  <Hops r={r} line={l} />
                </details>
              )}
            </li>
          );
        })}
        <li ref={end} aria-hidden="true" />
      </ol>
      {room && <Door r={r} room={Number(id.slice(2))} known={r.entered.value[Number(id.slice(2))] ?? false} />}
      {node.txPower > 0 ? (
        <Crease class="radio-foot">
          <form
            class="radio-send"
            onSubmit={(e) => {
              e.preventDefault();
              const field = e.currentTarget.elements.namedItem('text') as HTMLInputElement;
              const text = field.value.trim();
              if (!text) return;
              field.value = '';
              r.send(target(), text);
            }}
          >
            <Field label={id === 'air' ? t('radio.text', { freq: withUnit(node.freq, r.ctx.lang.value) }) : t('radio.textTo', { name: r.titleOf(id) })}>
              <input name="text" maxLength={160} autoComplete="off" enterKeyHint="send" />
            </Field>
            <Button type="submit" class="radio-button" disabled={!node.on}>
              {t('radio.transmit')}
            </Button>
          </form>
        </Crease>
      ) : (
        <p class="radio-quiet">{t('radio.listenOnly')}</p>
      )}
    </>
  );
}
/** One enters with a password, then the room hands over what was missed. Its owner may change it: inside, the form comes when it is asked for. */
function Door({ r, room, known }: { r: Radio; room: number; known: boolean }) {
  const { t, send } = r.ctx;
  const again = useSignal(false);
  const asks = !known || again.value;
  const box = useRef<HTMLFormElement & HTMLDivElement>(null);
  // The form and its buttons replace each other: the focus that was in one goes to the other.
  const held = box.current?.contains(document.activeElement);
  useLayoutEffect(() => void ((held || again.value) && box.current?.querySelector<HTMLElement>(asks ? 'input' : 'button:last-child')?.focus()), [asks]);
  const node = r.node.value!;
  const asked = (): void => r.ctx.ui.toast('info', 'radio.room.asked');
  if (asks) {
    return (
      <form
        class="radio-send"
        ref={box}
        onSubmit={(e) => {
          e.preventDefault();
          send('radio.room.login', { node: node.id, room, password: (e.currentTarget.elements.namedItem('password') as HTMLInputElement).value });
          again.value = false;
          asked();
        }}
      >
        <Field label={t('radio.room.password')} hint={t('radio.room.hint')}>
          <input name="password" type="password" maxLength={32} autoComplete="off" />
        </Field>
        <Button type="submit">{t('radio.room.enter')}</Button>
      </form>
    );
  }
  return (
    <div class="radio-choice" ref={box}>
      <Button
        onClick={() => {
          send('radio.room.history', { node: node.id, room, after: r.threads.value[`r:${room}`]?.findLast((l) => l.from)?.id ?? 0 });
          asked();
        }}
      >
        {t('radio.room.more')}
      </Button>
      <Button tone="quiet" onClick={() => (again.value = true)}>{t('radio.room.again')}</Button>
    </div>
  );
}

/** Mesh: everybody one can write to. On voice, there is only the air. */
export function Conversations({ r }: { r: Radio }) {
  const { t, send } = r.ctx;
  const adding = useSignal(false);
  const wrongKey = useSignal(false);
  const node = r.node.value!;
  const people = r.contacts.value.filter((c) => c.role === 'companion' || c.role === 'room');
  const row = (key: string, title: string, fallback: string) => {
    const l = r.threads.value[key]?.at(-1);
    const n = r.unread.value[key] ?? 0;
    return { id: key, title, detail: l ? read(r, l).map((p) => (p.t === 'said' ? p.v : '…')).join(' ').slice(0, 70) : fallback, ...(n > 0 && { end: <b class="radio-unread" aria-label={t('radio.unread', { n })}>{n}</b> }), onSelect: () => void (r.open.value = key) };
  };
  return (
    <>
      <List
        label={t('radio.conversations')}
        rows={[
          ...r.channels.value.map((c) => row(`c:${c.id}`, c.name, t(`radio.channel.${c.kind}`))),
          ...people.map((c) => row(c.role === 'room' ? `r:${c.id}` : `p:${c.id}`, c.callsign, `${t(`radio.role.${c.role}`)}, ${c.hops === undefined ? t('radio.route.none') : t(c.hops === 1 ? 'radio.route.direct' : 'radio.route.hops', { n: c.hops - 1 })}`)),
        ]}
      />
      {people.length === 0 && <Empty title={t('radio.alone.title')} text={t('radio.alone.text')} />}
      <div class="radio-choice">
        {node.txPower > 0 && <Button onClick={() => { send('radio.advert', { node: node.id, flood: false }); r.ctx.ui.toast('info', 'radio.advert.near'); }}>{t('radio.advert.who')}</Button>}
        {node.txPower > 0 && <Button onClick={() => { send('radio.advert', { node: node.id, flood: true }); r.ctx.ui.toast('info', 'radio.advert.far'); }}>{t('radio.advert.all')}</Button>}
        <Button tone="quiet" aria-expanded={adding.value} onClick={() => (adding.value = !adding.value)}>{t('radio.channel.add')}</Button>
      </div>
      {adding.value && (
        <form
          class="radio-form"
          onSubmit={(e) => {
            e.preventDefault();
            const field = (name: string): string => (e.currentTarget.elements.namedItem(name) as HTMLInputElement).value.trim();
            // It is shown and dictated by groups of four.
            const [name, key] = [field('name'), field('key').replace(/\s/g, '')];
            wrongKey.value = key !== '' && !/^[0-9a-f]{32}$/i.test(key);
            if (!name || wrongKey.value) return;
            if (key) send('radio.channel.join', { name, key });
            else send('radio.channel.create', { name });
            adding.value = false;
          }}
        >
          <Field label={t('radio.channel.label')} hint={t('radio.channel.again')}>
            <input name="name" maxLength={24} autoComplete="off" required />
          </Field>
          <Field label={t('radio.channel.keyLabel')} hint={t('radio.channel.keyHint')} {...(wrongKey.value && { error: t('radio.channel.key') })}>
            <input name="key" autoComplete="off" spellcheck={false} />
          </Field>
          <Button type="submit">{t('radio.channel.go')}</Button>
        </form>
      )}
    </>
  );
}
/** What belongs to a conversation besides its messages. */
export function ThreadTools({ r, id }: { r: Radio; id: string }) {
  const { t, send } = r.ctx;
  const n = Number(id.slice(2));
  const channel = id.startsWith('c:') ? r.channels.value.find((c) => c.id === n) : undefined;
  const contact = id.startsWith('c:') || id === 'air' ? undefined : r.contacts.value.find((c) => c.id === n);
  if (channel?.key) {
    return (
      <details class="radio-more">
        <summary>{t('radio.channel.share')}</summary>
        <p>{t('radio.channel.warning')}</p>
        <code>{channel.key.match(/.{4}/g)!.join(' ')}</code>
        <Button tone="danger" onClick={() => { send('radio.channel.leave', { channel: n }); r.open.value = undefined; }}>{t('radio.channel.leave')}</Button>
      </details>
    );
  }
  if (!contact) return null;
  return (
    <details class="radio-more">
      <summary>{contact.hops === undefined ? t('radio.route.none') : t(contact.hops === 1 ? 'radio.route.direct' : 'radio.route.hops', { n: contact.hops - 1 })}</summary>
      <p>{t('radio.route.explain')}</p>
      <div class="radio-choice">
        {contact.hops !== undefined && <Button onClick={() => send('radio.route.reset', { contact: n })}>{t('radio.route.reset')}</Button>}
        <Button tone="danger" onClick={() => { send('radio.contact.forget', { contact: n }); r.open.value = undefined; }}>{t('radio.contact.forget')}</Button>
      </div>
    </details>
  );
}
