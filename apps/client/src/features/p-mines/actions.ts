import { content } from '@bml/content';
import { deltaX } from '@bml/shared';
import type { Action, ClientEntity } from '../../core/api.ts';
import type { Mine } from './state.ts';

/** Farther than the arm of the server by nothing: what is offered is what is accepted. */
const REACH = 3;
/** From the middle of a tile: pushed against its wall. */
const LEANS = 0.12;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** The same four, in turns of 256. */
const TURNS = [0, 128, 64, 192];
const FALLEN = content.grounds.need('fallen-rock').id;
const KITS = ['repair-kit', 'machine-kit'];
const defOf = (e: ClientEntity) => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined);
const rockAt = (ground: number) => content.grounds.byId(ground)?.rock;

/** What the hands can do down there. */
export function handle(m: Mine): void {
  const { ctx, digging } = m;
  const { state, send } = ctx;
  const here = () => state.me.value?.shown;
  /** One press digs on in the same direction, as far as the arm goes. */
  let on: { dx: number; dy: number; x: number; y: number } | undefined;
  const dig = (x: number, y: number): void => {
    const me = here();
    if (!me) return;
    const [dx, dy] = [deltaX(me.x, x + 0.5), y + 0.5 - me.y];
    on = Math.abs(dx) > Math.abs(dy) ? { dx: Math.sign(dx), dy: 0, x, y } : { dx: 0, dy: Math.sign(dy), x, y };
    send('dig.start', { x, y, way: 'side' });
  };
  const stop = (): void => {
    on = undefined;
    send('dig.stop', {});
  };
  ctx.on('gather.state', (s) => {
    if (s.active || !on) return;
    // The tile comes in the next message: whether it gave way is known then.
    setTimeout(() => {
      const me = here();
      if (!on || digging.peek() || !me) return;
      if (rockAt(state.tile(on.x, on.y)?.ground ?? 0)) return void (on = undefined);
      const next = { ...on, x: on.x + on.dx, y: on.y + on.dy };
      const near = Math.hypot(deltaX(me.x, next.x + 0.5), next.y + 0.5 - me.y) <= REACH;
      if (near && rockAt(state.tile(next.x, next.y)?.ground ?? 0)) dig(next.x, next.y);
      else on = undefined;
    }, 150);
  });

  const prospect = (): Action[] => (m.instrument() ? [{ label: 'mines.prospect', run: () => (ctx.sound.cue('mine.tap', { at: here()! }), send('prospect', {})) }] : []);
  /** Under one's own feet, pick in hand. */
  const shaft = (): Action[] => {
    const me = here();
    const tile = me && state.tile(Math.floor(me.x), Math.floor(me.y));
    const ground = content.grounds.byId(tile?.ground ?? 0);
    const held = m.carried().find((c) => c.held);
    if (!me || !tile || tile.object || !ground || ground.water || (me.level === 0 && (ground.unbuildable || ground.cover)) || content.items.byId(held?.stack.item ?? 0)?.tool?.kind !== 'pickaxe') return [];
    const at = { x: Math.floor(me.x), y: Math.floor(me.y) };
    const go = (way: 'down' | 'up') => () => ((on = undefined), send('dig.start', { ...at, way }));
    return [{ label: 'mines.down', run: go('down') }, ...(me.level < 0 ? [{ label: 'mines.up', run: go('up') }] : [])];
  };
  ctx.tileActions(({ x, y, level }, { ground, object }) => {
    const me = here();
    if (!me) return [];
    const mine = Math.floor(me.x) === x && Math.floor(me.y) === y;
    const busy = digging.value;
    if (busy && ((busy.x === x && busy.y === y) || mine)) return [{ label: 'mines.stop', run: stop }];
    if (level < 0 && rockAt(ground)) {
      if (Math.hypot(deltaX(me.x, x + 0.5), y + 0.5 - me.y) > REACH) return [];
      const label = ground === FALLEN ? 'mines.clear' : object ? 'mines.extract' : 'mines.dig';
      const sound = m.instrument()?.held ? prospect() : [];
      return [...sound, { label, run: () => dig(x, y) }, ...(sound.length ? [] : prospect()), ...shaft()];
    }
    if (!mine) return [];
    // On a ladder, one climbs; leaning on the rock, one digs it.
    if (content.objects.byId(object)?.leads) {
      const [ox, oy] = [me.x - x - 0.5, me.y - y - 0.5];
      if (level >= 0 || Math.max(Math.abs(ox), Math.abs(oy)) < LEANS) return [];
      const [tx, ty] = Math.abs(ox) > Math.abs(oy) ? [x + Math.sign(ox), y] : [x, y + Math.sign(oy)];
      return rockAt(state.tile(tx, ty)?.ground ?? 0) ? [{ label: 'mines.dig', run: () => dig(tx, ty) }] : [];
    }
    // With rock at hand, the shaft is in the menu of the wall: otherwise the floor would always come first.
    const walled = level < 0 && AROUND.some(([dx, dy]) => rockAt(state.tile(x + dx, y + dy)?.ground ?? 0));
    return walled ? [] : [...(m.instrument()?.held ? prospect() : []), ...shaft()];
  });
  ctx.keys.bind('KeyG', 'mines.prospect', () => state.playing.peek() && m.instrument() && prospect()[0]!.run());

  ctx.actions((e) => {
    const me = here();
    if (!me) return [];
    if (e.kind === 'vehicle' && content.vehicles.byId(e.def)?.rail) {
      const [dx, dy] = [deltaX(me.x, e.shown.x), e.shown.y - me.y];
      const facing = ((state.me.value?.comps.dir ?? 0) / 128) * Math.PI;
      // Along the track, away from who pushes; the way he faces when he stands against it.
      const weigh = (i: number): number => AROUND[i]![0] * (dx + Math.cos(facing) * 0.4) + AROUND[i]![1] * (dy + Math.sin(facing) * 0.4);
      const dir = TURNS[waysOf(e).toSorted((a, b) => weigh(b) - weigh(a))[0] ?? 0]!;
      return [{ label: 'mines.push', run: () => send('cart.push', { entity: e.id, dir }) }, { label: 'mines.load', run: () => (send('container.open', { entity: e.id }), ctx.ui.open('bag')) }];
    }
    const def = defOf(e);
    if (!def) return [];
    const out: Action[] = [];
    if (def.rail) {
      const kit = m.carried().find((c) => c.key === 'mine-cart-kit');
      if (def.key === 'rail-switch') out.push({ label: 'mines.switch', run: () => send('rail.switch', { entity: e.id, dir: turnAfter(e) }) });
      if (kit) out.push({ label: 'mines.assemble', run: () => send('inv.useAt', { container: kit.container, slot: kit.slot, x: Math.floor(e.shown.x), y: Math.floor(e.shown.y) }) });
    }
    if (def.lift) {
      const go = (level: number) => () => send('lift.go', { entity: e.id, level });
      const level = me.level;
      // The gear is at the top: only a landing knows that there is something above.
      if (!e.comps.stage && e.comps.stage !== undefined) out.push({ label: 'mines.call', run: go(level) });
      else {
        out.push({ label: 'mines.sink', run: go(level - 1) });
        if (level < 0) out.push({ label: 'mines.rise', run: go(level + 1) });
        if (def.lift.depth > 1) out.push({ label: 'mines.bottom', run: go(-100) }, ...(level < 0 ? [{ label: 'mines.top', run: go(0) }] : []));
      }
    }
    if (def.category === 'mine' && def.power && !def.lift) {
      const running = e.comps.power?.on ?? true;
      out.push({ label: running ? 'mines.halt' : 'mines.start', run: () => send('build.toggle', { entity: e.id, on: !running }) });
      const kit = def.drill && m.carried().find((c) => KITS.includes(c.key));
      if (kit) out.push({ label: 'mines.mend', run: () => send('inv.useOn', { container: kit.container, slot: kit.slot, entity: e.id }) });
    }
    return out;
  });
  /** Sides of a tile where a rail goes on: indices of `AROUND`. */
  const waysOf = (e: ClientEntity): number[] => {
    const rails = new Set([...state.entities.values()].filter((o) => defOf(o)?.rail).map((o) => `${Math.floor(o.shown.x)},${Math.floor(o.shown.y)}`));
    return AROUND.flatMap(([dx, dy], i) => (rails.has(`${Math.floor(e.shown.x) + dx},${Math.floor(e.shown.y) + dy}`) ? [i] : []));
  };
  const turnAfter = (e: ClientEntity): number => {
    const ways = waysOf(e);
    return TURNS[ways[(ways.indexOf(e.comps.stage ?? -1) + 1) % (ways.length || 1)] ?? 0]!;
  };
}
