import { content, stackSize } from '@bml/content';
import { type ClientMessages, type Holder, type ItemStack, type Pos, GEAR_SLOTS, addStack, countItem, moveStack, reaches, removeItem, sameItem, takeSlot, wrapX, clampY, zoneIdAt, Writer, itemStack } from '@bml/shared';
import type { Container, Entity, Player, ServerContext, Veto } from './api.ts';
import type { Core } from './core.ts';
import { type Box, Ent, type PlayerEnt } from './world.ts';

/** Tiles between a player and what he handles. */
export const REACH = 3;
const DROP_LIFE_MS = 30 * 60_000;
/** What the protocol carries: slots of a container, items of a pile. */
const MAX_SLOTS = 128;
const MAX_PILE = 0xffff;

const fitsGear = (slot: number, item: number): boolean => {
  const def = content.items.byId(item);
  const name = GEAR_SLOTS[slot];
  return !!def && (name === 'back' ? def.bagSlots !== undefined : name === 'radio' ? def.radio !== undefined : def.armor?.slot === name);
};
const scratch = new Writer();
/** What one sees of a stack on the ground: what it holds of private stays with the server. */
const shown = ({ item, qty, tint }: ItemStack) => ({ item, qty, ...(tint && { tint }) });
/** A state the protocol cannot carry would block the inventory of whoever looks, and come back from PostgreSQL. A quantity may exceed a pile. */
export function checkStack(stack: ItemStack): void {
  if (!Number.isSafeInteger(stack.qty) || stack.qty <= 0) throw new Error(`${stack.qty} is not a quantity`);
  scratch.reset();
  itemStack.write(scratch, { ...stack, qty: 1 });
}
const accepts = (c: Box) => (c.kind === 'gear' ? fitsGear : () => true);

/** Implements `ctx.inventory`, over the pure functions of shared: nothing else writes a slot. */
export class Inventory {
  #core: Core;
  /** Slots to send at the end of the tick. */
  #changed = new Map<Box, Set<number>>();

  constructor(core: Core) {
    this.#core = core;
  }

  // ---- Lookup ----------------------------------------------------------------------------------------------------
  /** The writable container, or an error if it belongs to another process or to someone who is leaving. */
  #box(c: Container): Box {
    const owner = this.#core.world.entities.get(c.owner);
    const box = owner?.containers.find((b) => b.id === c.id);
    if (!owner || owner.ghost || !box || owner.frozen) throw new Error('container not available');
    return box;
  }
  /** At hand, and not behind a wall. */
  #reaches = (p: PlayerEnt, e: Ent): boolean => reaches(p.pos, e.pos, REACH) && this.#core.world.canPerceive(p, e);
  /** One that the player may handle now: his own, or one that he has opened. */
  reachable(p: PlayerEnt, id: number): Box | undefined {
    const own = p.containers.find((c) => c.id === id);
    if (own) return own;
    const entity = this.#core.world.entities.get(p.open.get(id) ?? -1);
    if (!entity || entity.ghost || !this.#reaches(p, entity)) return undefined;
    return entity.containers.find((c) => c.id === id);
  }
  container = (id: number): Box | undefined => {
    // shortcut: linear; an index by container id when modules call it every tick.
    for (const e of this.#core.world.entities.values()) for (const c of e.containers) if (c.id === id) return c;
    return undefined;
  };
  #carried = (entity: Entity): Box[] => (entity as Ent).containers.filter((c) => c.kind !== 'gear');

  // ---- Changes ---------------------------------------------------------------------------------------------------
  #touch(c: Box, slots: Iterable<number>): void {
    this.#save(c);
    let set = this.#changed.get(c);
    if (!set) this.#changed.set(c, (set = new Set()));
    for (const s of slots) set.add(s);
    const owner = this.#core.world.entities.get(c.owner);
    if (owner?.kind !== 'player') return;
    if (c.kind === 'gear') this.#core.world.set(owner, { gear: c.slots.map((s) => ({ item: s?.item ?? 0, tint: s?.tint ?? 0 })) });
    if (c.kind === 'hotbar') this.#showHeld(owner as PlayerEnt);
  }
  /** What a mob carries goes with it: nothing would ever read or delete its row. */
  #save(c: Box): void {
    const { world } = this.#core;
    const owner = world.entities.get(c.owner);
    if (!owner || !world.saves(owner)) return;
    world.dirtyContainers.add(c);
    // A container has no epoch: the one of its player must be checked with it.
    if (owner.kind === 'player') world.save(owner);
  }
  #showHeld(p: PlayerEnt): void {
    const held = this.held(p)?.stack.item ?? 0;
    if (p.comps.held !== held) this.#core.world.set(p, { held });
  }

  readonly api: ServerContext['inventory'] = {
    container: (id) => this.container(id),
    of: (entity, kind) => entity.containers.find((c) => c.kind === kind),
    count: (entity, item) => this.#carried(entity).reduce((n, c) => n + countItem(c.slots, item), 0),
    give: (entity, stack) => {
      checkStack(stack);
      return this.#carried(entity).reduce((left, c) => (left > 0 ? this.api.add(c, { ...stack, qty: left }) : 0), stack.qty);
    },
    take: (entity, items) => {
      const need = new Map<number, number>();
      for (const { item, qty } of items) need.set(item, (need.get(item) ?? 0) + qty);
      for (const [item, qty] of need) if (!Number.isInteger(qty) || qty <= 0 || this.api.count(entity, item) < qty) return false;
      const boxes = this.#carried(entity).map((c) => this.#box(c));
      for (const [item, qty] of need) {
        let left = qty;
        for (const c of boxes) {
          const here = Math.min(left, countItem(c.slots, item));
          if (here > 0) this.#touch(c, removeItem(c.slots, item, here)!);
          left -= here;
        }
      }
      return true;
    },
    takeSlot: (container, slot, qty) => {
      const c = this.#box(container);
      const taken = takeSlot(c.slots, slot, qty);
      if (taken) this.#touch(c, [slot]);
      return taken;
    },
    patch: (container, slot, change) => {
      const c = this.#box(container);
      const stack = c.slots[slot];
      if (!stack) throw new Error('empty slot');
      const changed = { ...stack, ...change };
      checkStack(changed);
      c.slots[slot] = changed;
      this.#touch(c, [slot]);
    },
    add: (container, stack) => {
      checkStack(stack);
      const c = this.#box(container);
      const { left, touched } = addStack(c.slots, stack, stackSize, accepts(c));
      if (touched.length) this.#touch(c, touched);
      return left;
    },
    move: (from, fromSlot, to, toSlot, qty) => {
      const [a, b] = [this.#box(from), this.#box(to)];
      if (!moveStack(a.slots, fromSlot, b.slots, toSlot, qty, stackSize, { from: accepts(a), to: accepts(b) })) return false;
      this.#touch(a, [fromSlot]);
      this.#touch(b, [toSlot]);
      return true;
    },
    held: (player) => this.held(player),
    resize: (entity, kind, slots) => this.resize(entity as Ent, kind, slots),
    drop: (pos, stacks) => this.drop(pos, stacks),
    open: (player, entity) => this.open(player as PlayerEnt, entity as Ent),
    viewers: (container) => this.viewers(container),
  };

  held(player: Player): { container: Box; slot: number; stack: ItemStack } | undefined {
    const p = player as PlayerEnt;
    const container = p.containers.find((c) => c.kind === 'hotbar');
    const slot = (p.data.core as { hold?: number } | undefined)?.hold ?? 0;
    const stack = container?.slots[slot];
    return container && stack ? { container, slot, stack } : undefined;
  }
  resize(entity: Ent, kind: Box['kind'], size: number): Box {
    if (!this.#core.world.has(entity) || entity.ghost || entity.frozen) throw new Error('container not available');
    if (!Number.isInteger(size) || size < 0 || size > MAX_SLOTS) throw new Error(`${size} is not a number of slots`);
    let c = entity.containers.find((b) => b.kind === kind);
    if (!c) {
      c = { id: this.#core.ids.next(), kind, owner: entity.id, slots: [] };
      entity.containers.push(c);
    }
    while (c.slots.length > size && c.slots.at(-1) === undefined) c.slots.pop();
    while (c.slots.length < size) c.slots.push(undefined);
    this.#save(c);
    if (entity.kind === 'player') this.#core.send(entity.id, 'inv.container', { container: c });
    return c;
  }

  drop(pos: Pos, stacks: ItemStack[]): void {
    const { world, rng, clock } = this.#core;
    for (const stack of stacks) checkStack(stack);
    const piles = stacks.flatMap((s) => Array.from({ length: Math.ceil(s.qty / MAX_PILE) }, (_, i) => ({ ...s, qty: Math.min(s.qty - i * MAX_PILE, MAX_PILE) })));
    for (const stack of piles) {
      let at = pos;
      for (let i = 0; i < 8; i++) {
        const near = { x: wrapX(pos.x + rng.next() * 1.6 - 0.8), y: clampY(pos.y + rng.next() * 1.6 - 0.8), level: pos.level };
        if (world.zones.has(zoneIdAt(near.x, near.y)) && !world.blocked(Math.floor(near.x), Math.floor(near.y), pos.level) && world.roomOf(near) === world.roomOf(pos)) {
          at = near;
          break;
        }
      }
      const e = this.#core.spawn({ kind: 'item', def: stack.item, pos: at, comps: { stack: shown(stack) }, persistent: true }, 'core', { stack, until: clock.now() + DROP_LIFE_MS });
      if (!e) throw new Error('nowhere to drop');
    }
  }

  // ---- Viewers ---------------------------------------------------------------------------------------------------
  viewers(c: Container): number[] {
    const out: number[] = [];
    for (const p of this.#core.world.players.values()) if (p.id === c.owner || p.open.has(c.id)) out.push(p.id);
    return out;
  }
  open(p: PlayerEnt, entity: Ent): Veto {
    if (entity.ghost) return 'error.acrossBorder';
    if (!entity.containers.length || entity.kind === 'player') return 'error.nothingInside';
    if (!this.#reaches(p, entity)) return 'error.tooFar';
    const veto = this.#core.allowed('container.open', p, entity);
    if (veto) return veto;
    for (const c of entity.containers) {
      p.open.set(c.id, entity.id);
      this.#core.send(p.id, 'inv.container', { container: c, entity: entity.id });
    }
    return undefined;
  }
  close(p: PlayerEnt, id: number): void {
    if (p.open.delete(id)) this.#core.send(p.id, 'inv.close', { container: id });
  }
  sendAll(p: PlayerEnt): void {
    for (const c of p.containers) {
      this.#changed.delete(c);
      this.#core.send(p.id, 'inv.container', { container: c });
    }
    this.#core.send(p.id, 'hold', { slot: (p.data.core as { hold?: number } | undefined)?.hold ?? 0 });
  }
  /** End of tick. */
  publish(): void {
    const { world } = this.#core;
    for (const p of world.players.values()) {
      for (const [id, entityId] of p.open) {
        const e = world.entities.get(entityId);
        if (!e || e.ghost || !this.#reaches(p, e)) this.close(p, id);
      }
    }
    for (const [c, slots] of this.#changed) {
      const data = { container: c.id, slots: [...slots].map((slot) => ({ slot, ...(c.slots[slot] && { stack: c.slots[slot] }) })) };
      this.#core.guarded('inventory', () => {
        for (const id of this.viewers(c)) this.#core.send(id, 'inv.slots', data);
      });
    }
    this.#changed.clear();
  }
  /** Items left on the ground do not stay for ever. */
  expire(now: number): void {
    const { world } = this.#core;
    for (const e of world.entities.values()) if (e.kind === 'item' && !e.ghost && now > ((e.data.core as { until?: number } | undefined)?.until ?? Infinity)) world.remove(e);
  }

  // ---- Intents ---------------------------------------------------------------------------------------------------
  move(p: PlayerEnt, { from, to, qty }: ClientMessages['inv.move']): void {
    const [a, b] = [this.reachable(p, from.container), this.reachable(p, to.container)];
    const [stack, other] = [a?.slots[from.slot], b?.slots[to.slot]];
    if (!a || !b || !stack) return this.#core.toast(p.id, 'warning', 'error.cannotMove');
    const back = other && !sameItem(other, stack) ? other : undefined;
    const veto = this.#mayMove(p, a, b, { ...stack, qty }) ?? (back && this.#mayMove(p, b, a, back));
    if (veto || !this.api.move(a, from.slot, b, to.slot, qty)) return this.#core.toast(p.id, 'warning', veto ?? 'error.cannotMove');
    this.#moved(p, a, b, { ...stack, qty: back ? stack.qty : b.slots[to.slot]!.qty - (other?.qty ?? 0) });
    if (back) this.#moved(p, b, a, back);
  }
  /** What a player shifts in his own bag, or inside one container, concerns nobody; what he wears does. */
  #private = (p: PlayerEnt, from: Box, to: Box | undefined): boolean => from === to || [from, to].every((c) => c?.owner === p.id && c.kind !== 'gear');
  #mayMove(p: PlayerEnt, from: Box, to: Box | undefined, stack: ItemStack): Veto {
    return this.#private(p, from, to) ? undefined : this.#core.allowed('item.move', p, from, to, stack);
  }
  #moved(p: PlayerEnt, from: Box, to: Box | undefined, { item, qty }: ItemStack): void {
    const key = content.items.byId(item)?.key;
    if (!key || this.#private(p, from, to)) return;
    const holder = (c: Box): Holder => ({ entity: c.owner, kind: c.kind });
    this.#core.emit('item.moved', { player: p.id, from: holder(from), ...(to && { to: holder(to) }), item: key, qty });
  }
  dropSlot(p: PlayerEnt, { container, slot, qty }: ClientMessages['inv.drop']): void {
    const c = this.reachable(p, container);
    const wanted = c?.slots[slot];
    const veto = wanted && this.#mayMove(p, c!, undefined, { ...wanted, qty });
    if (veto) return this.#core.toast(p.id, 'warning', veto);
    const stack = c && this.api.takeSlot(c, slot, qty);
    if (!stack) return;
    this.drop(p.pos, [stack]);
    this.#moved(p, c!, undefined, stack);
  }
  pickup(p: PlayerEnt, id: number): void {
    const { world, players } = this.#core;
    const e = players.seen(p, id);
    if (e?.kind !== 'item') return this.#core.toast(p.id, 'warning', 'error.gone');
    if (e.ghost) return this.#core.toast(p.id, 'warning', 'error.acrossBorder');
    if (!this.#reaches(p, e)) return this.#core.toast(p.id, 'warning', 'error.tooFar');
    const veto = this.#core.allowed('item.pickup', p, e);
    if (veto) return this.#core.toast(p.id, 'warning', veto);
    const own = e.data.core as { stack: ItemStack; until: number };
    const left = this.api.give(p, own.stack);
    const got = own.stack.qty - left;
    if (!got) return this.#core.toast(p.id, 'warning', 'error.bagFull');
    if (left) {
      own.stack = { ...own.stack, qty: left };
      world.set(e, { stack: shown(own.stack) });
    } else world.remove(e);
    const item = content.items.byId(own.stack.item)?.key;
    if (item) this.#core.emit('item.gained', { player: p.id, item, qty: got, how: 'pickup' });
  }
  hold(p: PlayerEnt, slot: number): void {
    const hotbar = p.containers.find((c) => c.kind === 'hotbar');
    if (!hotbar || slot >= hotbar.slots.length) return;
    p.data.core = { ...p.data.core, hold: slot };
    this.#core.world.save(p);
    this.#core.send(p.id, 'hold', { slot });
    this.#showHeld(p);
  }
  forget(): void {
    this.#changed.clear();
  }
}
