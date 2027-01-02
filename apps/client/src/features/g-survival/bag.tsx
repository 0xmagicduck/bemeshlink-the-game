import { content } from '@bml/content';
import { REPAIR_KITS } from '@bml/content/e-content/balance';
import { GEAR_SLOTS, type ItemStack } from '@bml/shared';
import { useLayoutEffect } from 'preact/hooks';
import type { ClientContainer, ClientContext } from '../../core/api.ts';
import { Button, Crease, createSlots } from '../../core/kit.tsx';
import type { Build } from './build.tsx';
import type { Catalogue } from './catalogue.tsx';
import type { Model } from './model.ts';

/** The bag, the belt, and what one does with a thing. */
export function bag(ctx: ClientContext, m: Model, { Title }: Catalogue, build: Build) {
  const { t } = ctx;
  const { Slots, held } = createSlots({
    paint: (canvas, stack) => ctx.sprites.paint(canvas, m.picture(stack)),
    name: (stack) => ctx.name(content.items.byId(stack.item)),
    move: (from, to, stack) => {
      ctx.send('inv.move', { from, to, qty: stack.qty });
      ctx.sound.cue('ui.move');
    },
  });
  const Box = ({ box, title, columns = 6 }: { box: ClientContainer | undefined; title: string; columns?: number }) => box && (
    <section>
      <h3>{title}</h3>
      <Slots container={box.id} label={title} slots={box.slots} columns={columns} />
    </section>
  );
  const Mine = () => (
    <>
      <div class="belt-row"><Box box={m.own('hotbar')} title={t('bag.hotbar')} columns={8} /></div>
      <Box box={m.own('bag')} title={t('bag.bag')} />
    </>
  );

  /** What one would do with it first. */
  function use(at: { container: number; slot: number }, stack: ItemStack): { label: string; run(): void } | undefined {
    const def = content.items.byId(stack.item);
    const spot = { container: at.container, slot: at.slot };
    const send = (): void => {
      ctx.send('inv.use', spot);
      ctx.sound.cue('item.use', { material: def!.key });
    };
    const c = def?.consume;
    if (c) return { label: (c.hunger ?? 0) > 0 ? 'bag.eat' : (c.thirst ?? 0) > 0 ? 'bag.drink' : 'bag.apply', run: send };
    if (def?.teaches) return { label: 'bag.read', run: send };
    if (def && REPAIR_KITS[def.key]) return { label: 'bag.mend', run: send };
    const site = def?.plants ?? def?.places;
    const what = site ? (content.structures.get(site) ?? content.vehicles.get(site)) : undefined;
    if (what) return { label: def!.plants ? 'bag.sow' : 'bag.put', run: () => build.start(what.id) };
    const slot = def?.armor?.slot ?? (def?.bagSlots ? 'back' : undefined);
    const gear = m.own('gear');
    if (slot && gear && at.container !== gear.id) return { label: 'bag.wear', run: () => ctx.send('inv.move', { from: spot, to: { container: gear.id, slot: GEAR_SLOTS.indexOf(slot) }, qty: 1 }) };
    return undefined;
  }
  const percent = (stack: ItemStack): string | undefined => {
    const def = content.items.byId(stack.item);
    const full = def?.tool?.durability ?? def?.weapon?.durability ?? def?.armor?.durability;
    const holds = def?.battery?.capacityWh ?? def?.radio?.batteryWh;
    if (full && stack.wear !== undefined) return t('bag.wornOut', { n: Math.min(Math.round((stack.wear / full) * 100), 100) });
    return holds && stack.load !== undefined ? t('bag.load', { n: Math.round((stack.load / (holds * 10)) * 100) }) : undefined;
  };
  /** Into the first place that fits, in a copy of the slots: several may go before the server has answered. */
  function put(from: { container: number; slot: number }, stack: ItemStack, to: ClientContainer, slots = [...to.slots]): boolean {
    const most = content.items.byId(stack.item)!.stack;
    const same = slots.findIndex((x) => x?.item === stack.item && x.wear === undefined && x.load === undefined && x.ref === undefined && x.qty + stack.qty <= most);
    const at = same >= 0 ? same : slots.findIndex((x) => !x);
    if (at < 0) return false;
    slots[at] = { ...stack, qty: stack.qty + (slots[at]?.qty ?? 0) };
    ctx.send('inv.move', { from: { container: from.container, slot: from.slot }, to: { container: to.id, slot: at }, qty: stack.qty });
    return true;
  }
  /** What is held: its name, what it is for, and what to do with it. `box`: the chest that is open beside the pockets, where one only takes and stores. */
  const Held = ({ box: chest }: { box?: ClientContainer }) => {
    const now = held.value;
    // Its bar comes up from below: what one has just touched must not go under it.
    useLayoutEffect(() => {
      if (now) document.querySelector(`.sheet [data-container="${now.container}"][data-slot="${now.slot}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [now?.container, now?.slot]);
    const def = now && content.items.byId(now.stack.item);
    if (!now || !def) return <Crease class="detail"><p class="quiet">{t('bag.hint')}</p></Crease>;
    const own = ctx.state.containers.value.get(now.container)?.entity === undefined;
    const first = own ? use(now, now.stack) : undefined;
    const box = ctx.state.containers.value.get(now.container);
    const free = box?.slots.findIndex((x) => !x) ?? -1;
    const spot = { container: now.container, slot: now.slot };
    const done = (run: () => void) => () => {
      held.value = undefined;
      run();
    };
    return (
      <Crease class="detail detail-held">
        <Title sprite={m.picture(now.stack)} name={ctx.name(def)} text={chest ? undefined : def.desc?.[ctx.lang.value]} note={percent(now.stack)} />
        {chest && (
          <Button
            tone="primary"
            onClick={done(() => {
              const to = own ? chest : m.own('bag');
              if (to && !put(spot, now.stack, to)) ctx.ui.toast('warning', own ? 'error.chestFull' : 'error.bagFull');
            })}
          >
            {t(own ? 'bag.store' : 'bag.take')}
          </Button>
        )}
        {own && !chest && (
          <div class="held-choices">
            {first && <Button tone="primary" onClick={done(first.run)}>{t(first.label)}</Button>}
            {now.stack.qty > 1 && free >= 0 && <Button onClick={done(() => ctx.send('inv.move', { from: spot, to: { container: now.container, slot: free }, qty: Math.floor(now.stack.qty / 2) }))}>{t('bag.split')}</Button>}
            <Button onClick={done(() => ctx.send('inv.drop', { ...spot, qty: now.stack.qty }))}>{t('bag.drop')}</Button>
          </div>
        )}
      </Crease>
    );
  };
  const Bag = () => (
    <>
      <Mine />
      <Held />
    </>
  );

  /** Everything that fits, from one box to one's pockets. */
  function takeAll(box: ClientContainer): void {
    const to = m.own('bag');
    if (!to) return;
    const slots = [...to.slots];
    for (const [slot, stack] of box.slots.entries()) if (stack && !put({ container: box.id, slot }, stack, to, slots)) return ctx.ui.toast('warning', 'error.bagFull');
  }
  const Chest = ({ box }: { box: ClientContainer }) => (
    <>
      <Box box={box} title={t('thing.chest')} />
      {box.slots.some(Boolean) ? <Button tone={held.value ? 'plain' : 'primary'} onClick={() => takeAll(box)}>{t('bag.takeAll')}</Button> : <p class="quiet">{t('bag.none')}</p>}
      <Crease class="pockets"><Mine /></Crease>
      {held.value && <Held box={box} />}
    </>
  );

  // ---- At hand ----------------------------------------------------------------------------------------------------------
  const inHand = (slot = ctx.state.hold.peek()): void => {
    const belt = m.own('hotbar');
    const stack = belt?.slots[slot];
    if (stack) use({ container: belt!.id, slot }, stack)?.run();
  };
  /** A second touch uses it. */
  const reach = (slot: number): void => {
    if (ctx.state.hold.peek() === slot) inHand(slot);
    else ctx.send('hold', { slot });
  };
  const Belt = () => {
    const belt = m.own('hotbar');
    return (
      <div class="belt" role="group" aria-label={t('bag.hotbar')}>
        {belt?.slots.map((s, i) => s && (
          <button key={i} type="button" class="slot-cell" aria-pressed={ctx.state.hold.value === i} aria-label={t('slots.full', { name: ctx.name(content.items.byId(s.item)), n: s.qty })} onClick={() => reach(i)}>
            <canvas key={`${s.item}.${s.tint}`} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, m.picture(s)))} />
            {s.qty > 1 && <b aria-hidden="true">{s.qty}</b>}
          </button>
        ))}
      </div>
    );
  };
  return { Bag, Chest, Belt, Box, Held, inHand, reach };
}
export type BagParts = ReturnType<typeof bag>;
