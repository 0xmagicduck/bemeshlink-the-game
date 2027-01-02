import { content } from '@bml/content';
import { type ServerMessages, type Vec, deltaX } from '@bml/shared';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { nights } from '@bml/shared/rules/j-director/index';
import type { Signal } from '@preact/signals';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { drawContours } from '../../core/contours.ts';
import { Button, Crease, Empty } from '../../core/kit.tsx';
import { HEIGHT, layout, middle } from './around.ts';

type City = ServerMessages['city.list']['cities'][number];
export type Board = { cities: City[]; entries: ServerMessages['chronicle']['entries']; more: boolean };
type Props = { ctx: ClientContext; board: Signal<Board> };

/** Eighths of a turn from the east, clockwise. */
const way = (from: Vec, to: Vec): number => ((Math.round((Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / Math.PI) * 4) % 8) + 8) % 8;
type State = 'here' | 'linked' | 'speaks' | 'silent' | 'unknown';
const stateOf = (c: City, here: City): State => (c === here ? 'here' : !here.connected ? 'unknown' : c.connected ? 'linked' : c.progress === 100 ? 'speaks' : 'silent');

/** The country around the station, with its real relief: where the relays will have to stand is read there. */
function Around({ ctx, cities }: { ctx: ClientContext; cities: City[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const here = cities[0]!;
  const centre = middle(here.cell);
  const { span, marks, names } = layout(cities.map((c) => {
    const state = stateOf(c, here);
    return { ...c, state, second: state === 'here' || state === 'unknown' ? '' : ctx.t(`city.map.${state}`) };
  }), width);
  useLayoutEffect(() => {
    const c = canvas.current!;
    const size = (): void => setWidth(c.clientWidth);
    size();
    const watch = new ResizeObserver(size);
    watch.observe(c);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    const c = canvas.current!;
    if (!width) return;
    const ratio = Math.min(devicePixelRatio, 2);
    [c.width, c.height] = [width * ratio, HEIGHT * ratio];
    const g = c.getContext('2d')!;
    g.scale(ratio, ratio);
    g.translate(0, (HEIGHT - width) / 2);
    drawContours(g, { x: centre.x - span / 2, y: centre.y - span / 2 }, span, width, { cell: span / 64, step: span > 60_000 ? 100 : 50, color: '#1f4c52', strong: '#2f6a6a' });
  }, [width, span, here.cell]);
  return (
    <div class="station-map" style={{ height: `${HEIGHT}px` }} role="img" aria-label={`${ctx.t('city.map', { city: here.name })}. ${marks.slice(1).map((m) => `${m.name}, ${ctx.t(`city.map.${m.state}`)}`).join('. ')}`}>
      <canvas ref={canvas} />
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {marks.filter((m) => m.state === 'linked').map((m) => <line key={m.id} x1={width / 2} y1={HEIGHT / 2} x2={m.x} y2={m.y} class="station-link" />)}
        {marks.map((m) =>
          m.state === 'here' ? <path key={m.id} d={`M${m.x - 6} ${m.y + 6}h12v-12h-12z`} class="station-here" />
          : m.state === 'linked' ? <path key={m.id} d={`M${m.x} ${m.y - 7}l7 7l-7 7l-7 -7z`} class="station-linked" />
          : <circle key={m.id} cx={m.x} cy={m.y} r="4" class={`station-${m.state}`} />)}
      </svg>
      {names.map((n) => (
        <span key={n.id} class={`station-name station-name-${n.state}`} style={{ left: `${n.left}px`, top: `${n.top}px`, width: `${n.w}px`, textAlign: n.mid ? 'center' : n.end ? 'right' : 'left' }} aria-hidden="true">
          {n.name}
          {n.second && <small>{n.second}</small>}
        </span>
      ))}
    </div>
  );
}

/** A gift that the station never counted: the line was cut, or he had walked away. */
const LOST_MS = 10_000;
/** What is given counts at once. The station takes a few seconds to say so: it writes before it answers. */
function Needs({ ctx, here }: { ctx: ClientContext; here: City }) {
  void ctx.state.revision.value;
  const list = useRef<HTMLUListElement>(null);
  const [given, setGiven] = useState<ReadonlyMap<number, number>>(new Map());
  const [said, say] = useState('');
  const timer = useRef(0);
  useLayoutEffect(() => () => clearTimeout(timer.current), []);
  const bags = [...ctx.state.containers.value.values()].filter((c) => c.entity === undefined);
  return (
    <>
      <p class="station-said" aria-live="polite">{said}</p>
      <ul class="station-needs" ref={list} tabIndex={-1}>
        {here.needs.map(({ item, done: told, total }) => {
          const def = content.items.byId(item)!;
          const done = Math.min(Math.max(told, given.get(item) ?? 0), total);
          const where = bags.flatMap((c) => c.slots.flatMap((s, slot) => (s?.item === item ? [{ container: c.id, slot, qty: s.qty }] : [])));
          const held = where.reduce((n, s) => n + s.qty, 0);
          const give = (e: MouseEvent): void => {
            let left = total - done;
            for (const s of where) {
              if (left <= 0) break;
              const qty = Math.min(left, s.qty);
              ctx.send('city.contribute', { city: here.id, container: s.container, slot: s.slot, qty });
              left -= qty;
            }
            ctx.sound.cue('city.give', {});
            setGiven(new Map(given).set(item, total - left));
            say(ctx.t('city.given', { name: ctx.name(def), done: total - left, total }));
            clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setGiven(new Map()), LOST_MS);
            // This button goes away with what he carried.
            const buttons = [...list.current!.querySelectorAll('button')];
            const n = buttons.indexOf(e.currentTarget as HTMLButtonElement);
            (buttons[n + 1] ?? buttons[n - 1] ?? list.current!).focus();
          };
          const enough = done >= total;
          return (
            <li key={item} class={`${enough ? 'station-enough' : ''} ${done > told ? 'station-given' : ''}`}>
              <canvas aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, `items.${def.key}`))} />
              <span>
                <b>{ctx.name(def)}</b>
                <small>{ctx.t('city.need', { done, total })}{held > 0 && !enough ? `, ${ctx.t('city.have', { n: held })}` : ''}</small>
              </span>
              {enough ? <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 13l5 5L19 7" /></svg> : held > 0 && <Button aria-label={ctx.t('city.give.label', { name: ctx.name(def) })} onClick={give}>{ctx.t('city.give')}</Button>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function News({ ctx, board }: Props) {
  const { entries, more } = board.value;
  const days = Map.groupBy(entries, (e) => nights(e.at, ctx.state.now(), middle(board.value.cities[0]!.cell).x));
  if (!entries.length) return <Empty title={ctx.t('city.news.none')} text={ctx.t('city.news.none.text')} />;
  return (
    <>
      {[...days].map(([n, list]) => (
        <section key={n} class="station-day">
          <h3>{n < 1 ? ctx.t('city.day.0') : n === 1 ? ctx.t('city.day.1') : ctx.t('city.day.n', { n })}</h3>
          {list.map((e) => <p key={e.id}>{ctx.text(e.text)}</p>)}
        </section>
      ))}
      {more && <Button onClick={() => ctx.send('chronicle.read', { before: entries.at(-1)!.id })}>{ctx.t('city.news.older')}</Button>}
    </>
  );
}

export function Station({ ctx, board }: Props) {
  const [here, ...others] = board.value.cities;
  const told = useRef<HTMLParagraphElement>(null);
  const silent = !!here && here.needs.length > 0;
  const was = useRef(silent);
  useLayoutEffect(() => {
    // The list went away under his finger: what replaces it is read from here.
    if (was.current && !silent && document.activeElement === document.body) told.current?.focus();
    was.current = silent;
  }, [silent]);
  if (!here) return <p class="station-state">{ctx.t('city.away')}</p>;
  const next = others[0];
  const state = here.connected ? ctx.t('city.linked')
    : here.progress < 100 ? ctx.t('city.silent')
    : next ? ctx.t('city.alone', { other: next.name, km: Math.round(metresBetween(middle(here.cell), middle(next.cell)) / 1000), way: ctx.t(`city.way.${way(middle(here.cell), middle(next.cell))}`) }) : '';
  return (
    <div class="station">
      <Around ctx={ctx} cities={board.value.cities} />
      <p class="station-state" aria-live="polite" tabIndex={-1} ref={told}>{state}</p>
      {silent && <Needs ctx={ctx} here={here} />}
      <Crease>
        <h2>{ctx.t('city.news')}</h2>
        <News ctx={ctx} board={board} />
      </Crease>
    </div>
  );
}
