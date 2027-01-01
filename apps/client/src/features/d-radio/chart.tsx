import { type Vec, ZONE_TILES, deltaX, wrapX, zoneOrigin } from '@bml/shared';
import { metresBetween } from '@bml/shared/rules/d-radio/waves';
import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { drawContours } from '../../core/contours.ts';
import { Button, List } from '../../core/kit.tsx';
import { planSite } from './site.ts';
import { type Radio, strength } from './state.ts';
import { type Line, wayOf } from './threads.ts';

/** Tiles across the sheet. */
const SPANS = [16_384, 32_768, 65_536, 131_072, 262_144];
const HEIGHT = 300;
const FOLLOW_HEIGHT = 160;
const PLAN_SIDE = 41;
/** How long a hop takes to be drawn, once it is known. */
const HOP_MS = 420;
const middle = (cell: number): Vec => {
  const o = zoneOrigin(cell);
  return { x: o.x + ZONE_TILES / 2, y: o.y + ZONE_TILES / 2 };
};
const compass = (from: Vec, to: Vec): number => ((Math.round((Math.atan2(to.y - from.y, deltaX(from.x, to.x)) / Math.PI) * 4) % 8) + 8) % 8;

/** Draws the sheet again and again: waves move, and so does he. */
function Canvas({ r, center, span, height, label, line }: { r: Radio; center: Vec; span: number; height: number; label: string; /** Shows the way of this message alone */ line?: Line }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef(line);
  shown.current = line;
  useEffect(() => {
    const c = canvas.current!;
    const sheet = document.createElement('canvas');
    const ratio = Math.min(devicePixelRatio, 2);
    let width = 0;
    const draw = (): void => {
      // The sheet may close between two drawings.
      if (!c.clientWidth) return;
      if (c.clientWidth !== width) {
        width = c.clientWidth;
        [c.width, c.height] = [sheet.width, sheet.height] = [width * ratio, height * ratio];
        const s = sheet.getContext('2d')!;
        s.scale(ratio, ratio);
        // A square sheet, of which a strip is shown.
        s.translate(0, (height - width) / 2);
        drawContours(s, { x: center.x - span / 2, y: center.y - span / 2 }, span, width, { cell: span / 64, step: span > 100_000 ? 100 : 50, color: '#2f5f63', strong: '#4f8f88' });
      }
      paintNetwork(c.getContext('2d')!, r, { center, me: r.where() ?? center, span, width, height, ratio, sheet, ...(shown.current && { line: shown.current }) });
    };
    draw();
    const timer = setInterval(draw, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1000 : 80);
    return () => clearInterval(timer);
  }, [span, Math.floor(center.x / 256), Math.floor(center.y / 256), r.map.value, r.plan.value, r.bearings.value]);
  return <canvas ref={canvas} style={{ height: `${height}px` }} role="img" aria-label={label} />;
}
/** His message on its way, from relay to relay, on a map just large enough. Its steps are also written below it. */
export function Follow({ r, line }: { r: Radio; line: Line }) {
  const me = r.here.value;
  if (!me) return null;
  const places = (line.steps ?? []).flatMap((s) => (s.cell === undefined ? [] : [middle(s.cell)]));
  const [dx, ys] = [places.map((p) => deltaX(me.x, p.x)), places.map((p) => p.y)];
  const [left, right, top, bottom] = [Math.min(0, ...dx), Math.max(0, ...dx), Math.min(me.y, ...ys), Math.max(me.y, ...ys)];
  // Wide enough for the names on each side, and the strip is not as high as it is wide.
  const span = SPANS.find((x) => x > (right - left) * 2 && x > (bottom - top) * 3) ?? SPANS.at(-1)!;
  return (
    <div class="chart chart-follow">
      <Canvas r={r} center={{ x: wrapX(me.x + (left + right) / 2), y: (top + bottom) / 2 }} span={span} height={FOLLOW_HEIGHT} label={r.ctx.t('radio.onMap.label')} line={line} />
    </div>
  );
}

/** The network as he has earned it: repeaters he heard, links between them, bearings taken, and his message on its way. */
export function Network({ r }: { r: Radio }) {
  const { ctx } = r;
  const { t } = ctx;
  const zoom = useSignal(1);
  const me = r.here.value;
  // Again with each change of the directory: a repeater may answer while he looks.
  useEffect(() => ctx.send('radio.map', {}), [r.contacts.value]);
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
        <Canvas r={r} center={me} span={SPANS[zoom.value]!} height={HEIGHT} label={t('radio.map.label', { n: rows.length })} />
        <div class="chart-zoom">
          <button type="button" aria-label={t('radio.map.closer')} disabled={zoom.value === 0} onClick={() => zoom.value--}>+</button>
          <button type="button" aria-label={t('radio.map.wider')} disabled={zoom.value === SPANS.length - 1} onClick={() => zoom.value++}>−</button>
        </div>
      </div>
      <div class="radio-plan">
        <p aria-live="polite">{plan ? `${t(`radio.site.${plan.site}`)} ${t('radio.plan.covered', { km: Math.round(Math.sqrt((covered! * (metresBetween({ x: me.x, y: me.y }, { x: me.x + ZONE_TILES, y: me.y }) / 1000) ** 2) / Math.PI)) })}` : t('radio.plan.explain')}</p>
        <Button
          onClick={() => {
            const pos = { ...r.where()! };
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

type Sheet = { center: Vec; me: Vec; span: number; width: number; height: number; ratio: number; sheet: HTMLCanvasElement; line?: Line };
function paintNetwork(c: CanvasRenderingContext2D, r: Radio, { center, me, span, width, height, ratio, sheet, line: only }: Sheet): void {
  const scale = width / span;
  const at = (p: Vec): [number, number] => [Math.round(width / 2 + deltaX(center.x, p.x) * scale), Math.round(height / 2 + (p.y - center.y) * scale)];
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#0c2b33';
  c.fillRect(0, 0, sheet.width, sheet.height);
  c.drawImage(sheet, 0, 0);
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  const plan = r.plan.peek();
  if (plan && !only) {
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
  for (const b of only ? [] : r.bearings.peek()) {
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
  const crosses: { place: [number, number]; note?: string }[] = [];
  const followed = r.followed.peek();
  const line = only ?? (followed && r.threads.peek()[followed.thread]?.find((l) => l.ref === followed.ref));
  /** What is written beside a place: how well that relay heard, and when. */
  const notes = new Map<string, string>();
  const { t, lang } = r.ctx;
  /** Where its arcs come from and go to, in x: the name keeps to the other side. */
  const arcs = new Map<string, number[]>();
  if (line) {
    const way = wayOf(line.steps);
    const stops = way.through.filter((s) => s.cell !== undefined).map((s) => ({ place: at(middle(s.cell!)), at: s.at, name: s.callsign ?? '', note: `${s.signal ? `${t(`radio.quality.${strength(s.signal.snr)}`)}, ` : ''}${(Math.max(s.at - line.at, 0) / 1000).toLocaleString(lang.peek(), { maximumFractionDigits: 1 })} s` }));
    let from = at(me);
    let before: string | undefined;
    for (const s of stops) {
      // Drawn at the pace it was learned, in steps: the only animation of the game that takes its time.
      const age = r.ctx.state.now() - s.at;
      arc(c, from, s.place, Math.min(Math.floor((Math.max(age, 0) / HOP_MS) * 6) / 6, 1), []);
      notes.set(s.name, s.note);
      arcs.set(s.name, [from[0]]);
      if (before) arcs.get(before)?.push(s.place[0]);
      before = s.name;
      from = s.place;
    }
    // Where it stopped, and where it is about to try again.
    // A place is missing when it was lost after the last relay. One that bears a name without a place is a room that refuses.
    const { last } = way;
    const stop = last?.why && (last.cell !== undefined || (way.state === 'failed' && !last.callsign)) ? last : undefined;
    if (stop) {
      const place = stop.cell === undefined ? from : at(middle(stop.cell));
      if (stop.cell !== undefined) arc(c, from, place, 1, [3, 6]);
      const note = t(`radio.short.${stop.why!}`);
      const name = stop.callsign ?? stops.at(-1)?.name;
      if (name) notes.set(name, note);
      if (stop.cell !== undefined && name && name !== before) {
        arcs.set(name, [from[0]]);
        if (before) arcs.get(before)?.push(place[0]);
      }
      crosses.push({ place, ...(!name && { note }) });
    }
  }
  c.font = '13px B612, sans-serif';
  c.textBaseline = 'middle';
  const taken: [number, number][] = [];
  const [x, y] = at(me);
  for (const { id, callsign } of repeaters) {
    const [px, py] = places.get(id)!;
    if (px < -20 || px > width + 20 || py < -20 || py > height + 20) continue;
    c.fillStyle = '#e0eee6';
    c.beginPath();
    for (const [i, [dx, dy]] of ([[0, -6], [6, 0], [0, 6], [-6, 0]] as const).entries()) c[i ? 'lineTo' : 'moveTo'](px + dx, py + dy);
    c.fill();
    if (taken.some(([a, b]) => Math.abs(a - px) < 90 && Math.abs(b - py) < 16)) continue;
    taken.push([px, py]);
    const note = notes.get(callsign);
    const long = Math.max(c.measureText(callsign).width, note ? c.measureText(note).width : 0) + 15;
    const ends = arcs.get(callsign) ?? (x > px && x < px + 110 && Math.abs(y - py) < 14 ? [x] : []);
    const [free, onLeft] = [ends.every((e) => e <= px) && px + long < width, ends.every((e) => e >= px) && px > long];
    // Arcs on both sides, or no room: they bulge upwards, so below it is free.
    const [side, drop] = free ? [11, 0] : onLeft ? [-11, 0] : [0, 18];
    c.textAlign = free ? 'left' : onLeft ? 'right' : 'center';
    const tx = side ? px + side : Math.min(Math.max(px, long / 2), width - long / 2);
    c.strokeStyle = '#08212a';
    c.lineWidth = 3;
    for (const [i, text] of [callsign, note].entries()) {
      if (!text) continue;
      c.strokeText(text, tx, py + drop + i * 16);
      c.fillText(text, tx, py + drop + i * 16);
    }
  }
  c.fillStyle = '#08212a';
  c.fillRect(x - 6, y - 6, 12, 12);
  c.fillStyle = '#f2b65c';
  c.fillRect(x - 4, y - 4, 8, 8);
  for (const { place: [px, py], note } of crosses) {
    for (const [color, size] of [['#08212a', 6], ['#e11d48', 2]] as const) {
      c.strokeStyle = color;
      c.lineWidth = size;
      c.beginPath();
      for (const s of [1, -1]) {
        c.moveTo(px - 9, py - 9 * s);
        c.lineTo(px + 9, py + 9 * s);
      }
      c.stroke();
    }
    if (!note) continue;
    c.textAlign = px > width - 110 ? 'right' : 'left';
    c.strokeStyle = '#08212a';
    c.lineWidth = 3;
    c.fillStyle = '#e0eee6';
    c.strokeText(note, px + (px > width - 110 ? -14 : 14), py + 16);
    c.fillText(note, px + (px > width - 110 ? -14 : 14), py + 16);
  }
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
