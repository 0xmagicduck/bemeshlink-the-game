import { content } from '@bml/content';
import { type ServerMessages, type Vec, ZONE_TILES, deltaX, zoneOrigin } from '@bml/shared';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { nights } from '@bml/shared/rules/j-director/index';
import type { Signal } from '@preact/signals';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { drawContours } from '../../core/contours.ts';
import { Button, Crease, Empty } from '../../core/kit.tsx';

type City = ServerMessages['city.list']['cities'][number];
export type Board = { cities: City[]; entries: ServerMessages['chronicle']['entries']; more: boolean };
type Props = { ctx: ClientContext; board: Signal<Board> };

const HEIGHT = 224;
/** Towns that must be on the sheet; the others are if they happen to fit. */
const SHOWN = 4;
const middle = (cell: number): Vec => {
  const o = zoneOrigin(cell);
  return { x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2 };
};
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
  const away = cities.slice(1, SHOWN + 1).map((c) => ({ x: Math.abs(deltaX(centre.x, middle(c.cell).x)), y: Math.abs(middle(c.cell).y - centre.y) }));
  // Room is kept on the sides for the names.
  const span = Math.max(8192, ...away.map((a) => Math.max(a.x / 0.34, (a.y * (width || 360)) / HEIGHT / 0.4)));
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
  const taken: [left: number, top: number, right: number, bottom: number][] = [];
  const marks = cities.flatMap((c) => {
    const at = middle(c.cell);
    const [x, y] = [width / 2 + (deltaX(centre.x, at.x) / span) * width, HEIGHT / 2 + ((at.y - centre.y) / span) * width];
    if (x < 8 || x > width - 8 || y < 14 || y > HEIGHT - 14) return [];
    const state = stateOf(c, here);
    taken.push([x - 7, y - 7, x + 7, y + 7]);
    return [{ c, x, y, state }];
  });
  // Each name takes the first free side of its mark, without its state where there is no room for both: the mark tells it too.
  const names = marks.flatMap((m) => {
    const state = m.state === 'here' || m.state === 'unknown' ? '' : ctx.t(`city.map.${m.state}`);
    for (const second of state ? [state, ''] : ['']) {
      const w = Math.max(m.c.name.length * (m.state === 'here' ? 10 : 8), second.length * 7) + 4;
      const h = (m.state === 'here' ? 24 : 18) + (second ? 15 : 0);
      const sides = [[m.x + 10, m.y - h / 2], [m.x - 10 - w, m.y - h / 2], [m.x - w / 2, m.y - 9 - h], [m.x - w / 2, m.y + 9]] as const;
      const at = sides.find(([x, y]) => x > 2 && x + w < width - 2 && y > 2 && y + h < HEIGHT - 2 && !taken.some(([l, t, r, b]) => x < r && x + w > l && y < b && y + h > t));
      if (!at) continue;
      taken.push([at[0], at[1], at[0] + w, at[1] + h]);
      return [{ ...m, second, left: at[0], top: at[1], w, end: at === sides[1], mid: at === sides[2] || at === sides[3] }];
    }
    return [];
  });
  return (
    <div class="station-map" style={{ height: `${HEIGHT}px` }} role="img" aria-label={`${ctx.t('city.map', { city: here.name })}. ${marks.slice(1).map((m) => `${m.c.name}, ${ctx.t(`city.map.${m.state}`)}`).join('. ')}`}>
      <canvas ref={canvas} />
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {marks.filter((m) => m.state === 'linked').map((m) => <line key={m.c.id} x1={width / 2} y1={HEIGHT / 2} x2={m.x} y2={m.y} class="station-link" />)}
        {marks.map((m) =>
          m.state === 'here' ? <path key={m.c.id} d={`M${m.x - 6} ${m.y + 6}h12v-12h-12z`} class="station-here" />
          : m.state === 'linked' ? <path key={m.c.id} d={`M${m.x} ${m.y - 7}l7 7l-7 7l-7 -7z`} class="station-linked" />
          : <circle key={m.c.id} cx={m.x} cy={m.y} r="4" class={`station-${m.state}`} />)}
      </svg>
      {names.map((n) => (
        <span key={n.c.id} class={`station-name station-name-${n.state}`} style={{ left: `${n.left}px`, top: `${n.top}px`, width: `${n.w}px`, textAlign: n.mid ? 'center' : n.end ? 'right' : 'left' }} aria-hidden="true">
          {n.c.name}
          {n.second && <small>{n.second}</small>}
        </span>
      ))}
    </div>
  );
}

function Needs({ ctx, here }: { ctx: ClientContext; here: City }) {
  void ctx.state.revision.value;
  const bags = [...ctx.state.containers.value.values()].filter((c) => c.entity === undefined);
  return (
    <ul class="station-needs">
      {here.needs.map(({ item, done, total }) => {
        const def = content.items.byId(item)!;
        const where = bags.flatMap((c) => c.slots.flatMap((s, slot) => (s?.item === item ? [{ container: c.id, slot, qty: s.qty }] : [])));
        const held = where.reduce((n, s) => n + s.qty, 0);
        const give = (): void => {
          let left = total - done;
          for (const s of where) {
            if (left <= 0) return;
            const qty = Math.min(left, s.qty);
            ctx.send('city.contribute', { city: here.id, container: s.container, slot: s.slot, qty });
            left -= qty;
          }
        };
        const enough = done >= total;
        return (
          <li key={item} class={enough ? 'station-enough' : ''}>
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
  if (!here) return <p class="station-state">{ctx.t('city.away')}</p>;
  const next = others[0];
  const state = here.connected ? ctx.t('city.linked')
    : here.progress < 100 ? ctx.t('city.silent')
    : next ? ctx.t('city.alone', { other: next.name, km: Math.round(metresBetween(middle(here.cell), middle(next.cell)) / 1000), way: ctx.t(`city.way.${way(middle(here.cell), middle(next.cell))}`) }) : '';
  return (
    <div class="station">
      <Around ctx={ctx} cities={board.value.cities} />
      <p class="station-state" aria-live="polite">{state}</p>
      {here.needs.length > 0 && <Needs ctx={ctx} here={here} />}
      <Crease>
        <h2>{ctx.t('city.news')}</h2>
        <News ctx={ctx} board={board} />
      </Crease>
    </div>
  );
}
