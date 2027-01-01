import { type Vec, ZONE_TILES, deltaX, zoneOrigin } from '@bml/shared';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { drawContours } from '../../core/contours.ts';
import { Button, List } from '../../core/kit.tsx';
import { planSite } from './site.ts';
import { type Radio, strength } from './state.ts';
import { wayOf } from './threads.ts';

/** Tiles across the sheet. */
const SPANS = [16_384, 32_768, 65_536, 131_072, 262_144];
const HEIGHT = 300;
const PLAN_SIDE = 41;
/** How long a hop takes to be drawn, once it is known. */
const HOP_MS = 420;
const middle = (cell: number): Vec => {
  const o = zoneOrigin(cell);
  return { x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2 };
};
const compass = (from: Vec, to: Vec): number => ((Math.round((Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / Math.PI) * 4) % 8) + 8) % 8;

/** The network as he has earned it: repeaters he heard, links between them, bearings taken, and his message on its way. */
export function Network({ r }: { r: Radio }) {
  const { ctx } = r;
  const { t } = ctx;
  const canvas = useRef<HTMLCanvasElement>(null);
  const zoom = useSignal(1);
  const me = ctx.state.me.value?.shown;
  useEffect(() => ctx.send('radio.map', {}), []);
  useEffect(() => {
    if (!me) return;
    const c = canvas.current!;
    const sheet = document.createElement('canvas');
    const span = SPANS[zoom.value]!;
    const ratio = Math.min(devicePixelRatio, 2);
    const began = performance.now();
    let width = 0;
    const draw = (): void => {
      // The sheet may close between two drawings.
      if (!c.clientWidth) return;
      const at = ctx.state.me.peek()?.shown ?? me;
      if (c.clientWidth !== width) {
        width = c.clientWidth;
        [c.width, c.height] = [sheet.width, sheet.height] = [width * ratio, HEIGHT * ratio];
        const s = sheet.getContext('2d')!;
        s.scale(ratio, ratio);
        // A square sheet, of which a strip is shown.
        s.translate(0, (HEIGHT - width) / 2);
        drawContours(s, { x: me.x - span / 2, y: me.y - span / 2 }, span, width, { cell: span / 64, step: span > 100_000 ? 100 : 50, color: '#2f5f63', strong: '#4f8f88' });
      }
      paintNetwork(c.getContext('2d')!, r, { me: at, span, width, ratio, sheet, since: performance.now() - began });
    };
    draw();
    const timer = setInterval(draw, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1000 : 80);
    return () => clearInterval(timer);
  }, [zoom.value, me === undefined, me && Math.floor(me.x / 256), me && Math.floor(me.y / 256), r.map.value, r.plan.value, r.bearings.value]);
  if (!me) return null;

  const plan = r.plan.value;
  const km = (cell: number): number => Math.round(metresBetween(me, middle(cell)) / 1000);
  const rows = r.map.value.repeaters.toSorted((a, b) => km(a.cell) - km(b.cell)).map((x) => {
    const p = plan?.repeaters.find((y) => y.id === x.id);
    return {
      id: x.id, title: x.callsign,
      detail: `${km(x.cell) < 2 ? t('radio.map.here') : t('radio.map.at', { km: km(x.cell), side: t(`radio.side.${compass(me, middle(x.cell))}`) })}${r.time(x.lastHeard) ? `, ${t('radio.map.heard', { time: r.time(x.lastHeard)! })}` : ''}`,
      ...(p && { end: <small>{p.snr === undefined ? t(`radio.plan.${p.why}`) : t(`radio.quality.${strength(p.snr)}`)}</small> }),
    };
  });
  const covered = plan && plan.cells.reduce((n, v) => n + Math.min(v, 1), 0);
  return (
    <>
      <div class="chart">
        <canvas ref={canvas} height={HEIGHT} role="img" aria-label={t('radio.map.label', { n: rows.length })} />
        <div class="chart-zoom">
          <button type="button" aria-label={t('radio.map.closer')} disabled={zoom.value === 0} onClick={() => zoom.value--}>+</button>
          <button type="button" aria-label={t('radio.map.wider')} disabled={zoom.value === SPANS.length - 1} onClick={() => zoom.value++}>−</button>
        </div>
      </div>
      <div class="radio-plan">
        <p aria-live="polite">{plan ? `${t(`radio.site.${plan.site}`)} ${t('radio.plan.covered', { km: Math.round(Math.sqrt((covered! * (metresBetween({ x: me.x, y: me.y }, { x: me.x + ZONE_TILES, y: me.y }) / 1000) ** 2) / Math.PI)) })}` : t('radio.plan.explain')}</p>
        <Button
          onClick={() => {
            const pos = { ...ctx.state.me.peek()!.shown };
            r.plan.value = { ...planSite('repeater', pos, r.clutter(), ctx.state.weather.peek(), r.map.value.repeaters, PLAN_SIDE, ctx.state.now()), from: pos };
            zoom.value = Math.max(zoom.value, 1);
          }}
        >
          {t(plan ? 'radio.plan.again' : 'radio.plan.go')}
        </Button>
        {plan && <Button tone="quiet" onClick={() => (r.plan.value = undefined)}>{t('radio.plan.clear')}</Button>}
      </div>
      <List label={t('radio.map.repeaters')} rows={rows} empty={<p class="radio-quiet">{t('radio.map.none')}</p>} />
    </>
  );
}

type Sheet = { me: Vec; span: number; width: number; ratio: number; sheet: HTMLCanvasElement; since: number };
function paintNetwork(c: CanvasRenderingContext2D, r: Radio, { me, span, width, ratio, sheet }: Sheet): void {
  const scale = width / span;
  const at = (p: Vec): [number, number] => [Math.round(width / 2 + deltaX(me.x, p.x) * scale), Math.round(HEIGHT / 2 + (p.y - me.y) * scale)];
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#0c2b33';
  c.fillRect(0, 0, sheet.width, sheet.height);
  c.drawImage(sheet, 0, 0);
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  const plan = r.plan.peek();
  if (plan) {
    // Hatching, as on a printed map: tighter where it is heard better.
    const half = Math.floor(plan.side / 2);
    c.fillStyle = '#e11d48';
    plan.cells.forEach((v, i) => {
      if (!v) return;
      const [x, y] = at({ x: plan.from.x + ((i % plan.side) - half) * ZONE_TILES, y: plan.from.y + (Math.floor(i / plan.side) - half) * ZONE_TILES });
      const size = Math.max(ZONE_TILES * scale, 2);
      const step = v === 3 ? 3 : v === 2 ? 5 : 8;
      for (let dx = (x % step) * -1; dx < size; dx += step) for (let dy = (y % step) * -1; dy < size; dy += step) if (dx >= 0 && dy >= 0) c.fillRect(x - size / 2 + dx, y - size / 2 + dy, 1, 1);
    });
  }
  for (const b of r.bearings.peek()) {
    if (b.spread >= 128) continue;
    const [x, y] = at(b.from);
    c.fillStyle = 'rgb(225 29 72 / 22%)';
    c.beginPath();
    c.moveTo(x, y);
    for (const side of [-1, 1]) {
      const angle = ((b.dir + side * b.spread) / 128) * Math.PI;
      c.lineTo(x + Math.cos(angle) * width, y + Math.sin(angle) * width);
    }
    c.fill();
  }
  const { repeaters, links } = r.map.peek();
  const places = new Map(repeaters.map((x) => [x.id, at(middle(x.cell))]));
  c.lineWidth = 1;
  for (const l of links) {
    const [a, b] = [places.get(l.a), places.get(l.b)];
    if (!a || !b) continue;
    c.strokeStyle = l.kind === 'cable' ? '#e0eee6' : '#9dbdb4';
    c.setLineDash(l.kind === 'cable' ? [] : [2, 4]);
    c.beginPath();
    c.moveTo(...a);
    c.lineTo(...b);
    c.stroke();
  }
  c.setLineDash([]);
  const followed = r.followed.peek();
  const line = followed && r.threads.peek()[followed.thread]?.find((l) => l.ref === followed.ref);
  if (line) {
    const way = wayOf(line.steps);
    const stops = way.through.filter((s) => s.cell !== undefined).map((s) => ({ place: at(middle(s.cell!)), at: s.at }));
    let from = at(me);
    for (const s of stops) {
      // Drawn at the pace it was learned, in steps: the only animation of the game that takes its time.
      const age = r.ctx.state.now() - s.at;
      const t = Math.min(Math.floor((Math.max(age, 0) / HOP_MS) * 6) / 6, 1);
      arc(c, from, s.place, t, []);
      from = s.place;
    }
    if (way.state === 'failed' && way.last?.cell !== undefined) arc(c, from, at(middle(way.last.cell)), 1, [3, 6]);
  }
  c.font = '13px B612, sans-serif';
  c.textBaseline = 'middle';
  const taken: [number, number][] = [];
  const [x, y] = at(me);
  for (const { id, callsign } of repeaters) {
    const [px, py] = places.get(id)!;
    if (px < -20 || px > width + 20 || py < -20 || py > HEIGHT + 20) continue;
    c.fillStyle = '#e0eee6';
    c.beginPath();
    for (const [i, [dx, dy]] of ([[0, -6], [6, 0], [0, 6], [-6, 0]] as const).entries()) c[i ? 'lineTo' : 'moveTo'](px + dx, py + dy);
    c.fill();
    if (taken.some(([a, b]) => Math.abs(a - px) < 90 && Math.abs(b - py) < 16)) continue;
    taken.push([px, py]);
    const left = px > width - 110 || (x > px && x < px + 110 && Math.abs(y - py) < 14);
    c.textAlign = left ? 'right' : 'left';
    c.strokeStyle = '#08212a';
    c.lineWidth = 3;
    c.strokeText(callsign, px + (left ? -11 : 11), py);
    c.fillText(callsign, px + (left ? -11 : 11), py);
  }
  c.fillStyle = '#08212a';
  c.fillRect(x - 6, y - 6, 12, 12);
  c.fillStyle = '#f2b65c';
  c.fillRect(x - 4, y - 4, 8, 8);
}
function arc(c: CanvasRenderingContext2D, [ax, ay]: [number, number], [bx, by]: [number, number], share: number, dash: number[]): void {
  const [cx, cy] = [(ax + bx) / 2, (ay + by) / 2 - Math.hypot(bx - ax, by - ay) * 0.18];
  c.strokeStyle = '#e11d48';
  c.lineWidth = 3;
  c.setLineDash(dash);
  c.beginPath();
  c.moveTo(ax, ay);
  for (let i = 1; i <= 16 * share; i++) {
    const t = i / 16;
    c.lineTo((1 - t) ** 2 * ax + 2 * (1 - t) * t * cx + t * t * bx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * cy + t * t * by);
  }
  c.stroke();
  c.setLineDash([]);
}
