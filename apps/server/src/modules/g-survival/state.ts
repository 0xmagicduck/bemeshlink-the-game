import { type Collection, content } from '@bml/content';
import type { Count, I18nText, ItemDef, ItemStack, ObjectDef, StructureDef, VehicleDef } from '@bml/shared';
import { chunkIdAt, zoneIdAt } from '@bml/shared';
import { type Job, restored } from '@bml/shared/rules/g-survival/index';
import type { Entity, Player, ServerContext, TextParams } from '../../core/api.ts';
import { SIGHT_CHUNKS } from '../../core/players.ts';
import { chunksAround } from '../../core/world.ts';

export type Buff = { key: string; until: number; level: number };
/** What this lot keeps of a player. It follows him from one process to the next. */
export type PlayerData = {
  hunger: number; thirst: number; fatigue: number; warmth: number; wet: number;
  xp: Record<string, number>;
  learned: string[];
  buffs: Buff[];
  jobs: Job[];
  /** By skill: what he learnt from things since taken down. Building them again teaches only the rest. */
  owed?: Record<string, number>;
  /** Bed or claim he chose to wake up at. */
  home?: { id: number; label: string; x: number; y: number; level: number };
  /** He has read the warning about real addresses. */
  warned?: boolean;
  death?: { cause: I18nText; x: number; y: number; level: number; respawnAt: number; bag: boolean };
};
/** What it keeps of what people build. Its presence tells that it was built, and not placed by the map or a test. */
export type Built = {
  at: number;
  by?: string;
  /** Wears out since. */
  since?: number;
  /** Nothing wears before: when it was mended, or how far the upkeep of its claim was paid at the last look. */
  kept?: number;
  /** What it was made of and is not like new: a set with its name, a used battery. */
  parts?: ItemStack[];
  links?: number[];
  chargeWh?: number;
  /** End of what burns, or of the crank being turned. */
  until?: number;
  jobs?: Job[];
  plantedAt?: number;
  rearmAt?: number;
  claim?: { upkeepUntil: number; shared: { id: number; name: string }[]; label: string; defendedAt: number };
  /** Vehicle: what is left in its tank, and where it was. */
  tankWh?: number;
};
/** What players put in a crate of the map: taking it back is not a find. */
export type Deposits = { put?: Record<string, number> };

/** `parts`: those that are not like new. */
const stacks = (list: readonly Count[], parts?: readonly ItemStack[]): ItemStack[] => restored(list.map(({ item, qty }) => ({ item: content.items.need(item).id, qty })), parts);
const defaults = (): PlayerData => ({ hunger: 100, thirst: 100, fatigue: 100, warmth: 50, wet: 0, xp: {}, learned: [], buffs: [], jobs: [] });

export type Survival = ReturnType<typeof survival>;
/** What the parts of the lot share. */
export function survival(ctx: ServerContext) {
  const acts = new Map<number, number>();
  const s = {
    ctx,
    now: (): number => ctx.clock.now(),
    mine: (p: Entity): PlayerData => ctx.data<PlayerData>(p, defaults),
    /** Undefined for what nobody built. */
    built: (e: Entity): (Built & Deposits) | undefined => {
      if (e.ghost || (e.kind !== 'structure' && e.kind !== 'vehicle')) return undefined;
      const data = ctx.data<Partial<Built>>(e, () => ({}));
      return data.at === undefined ? undefined : (data as Built);
    },
    defOf: (e: Entity): StructureDef | undefined => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined),
    vehicleOf: (e: Entity): VehicleDef | undefined => (e.kind === 'vehicle' ? content.vehicles.byId(e.def) : undefined),
    warn: (p: Player, key: string, params?: TextParams): void => ctx.toast(p.id, 'warning', key, params),
    /** Plays a gesture once. */
    act(e: Entity, kind: 'gather' | 'craft' | 'build' | 'eat' | 'use'): void {
      const seq = ((e.comps.act?.seq ?? 0) + 1) % 256;
      ctx.entities.set(e, { act: { kind, seq, dir: e.comps.dir ?? 64 } });
    },
    stacks,
    /** The first thing missing in his pockets, and how many. */
    missing(p: Player, cost: readonly Count[]): { item: ItemDef; n: number } | undefined {
      for (const { item, qty } of cost) {
        const def = content.items.need(item);
        const n = qty - ctx.inventory.count(p, def.id);
        if (n > 0) return { item: def, n };
      }
      return undefined;
    },
    /** Takes all of it, or says what is missing. Gives what was not like new among it: to be kept if it may come back. */
    pay(p: Player, cost: readonly Count[]): ItemStack[] | undefined {
      const lack = s.missing(p, cost);
      if (lack) return s.warn(p, 'need.item', { item: { t: 'item', v: lack.item.id }, n: lack.n }), undefined;
      const used: ItemStack[] = [];
      for (const { item, qty } of stacks(cost)) {
        let left = qty;
        // From the end, like the core: the front of a bag is what the player arranged.
        for (const box of p.containers) for (let slot = box.slots.length - 1; box.kind !== 'gear' && left && slot >= 0; slot--) {
          const here = box.slots[slot];
          if (here?.item !== item) continue;
          const taken = ctx.inventory.takeSlot(box, slot, Math.min(left, here.qty))!;
          left -= taken.qty;
          if ([taken.wear, taken.load, taken.ref, taken.tint].some((x) => x !== undefined)) used.push(taken);
        }
      }
      return used;
    },
    /** What an intent names, if he may know of it: anything else answers like a number that does not exist. */
    seen(p: Player, id: number): Entity | undefined {
      const e = ctx.entities.get(id);
      return e && chunksAround(p.pos, SIGHT_CHUNKS).includes(chunkIdAt(e.pos.x, e.pos.y, e.pos.level)) && ctx.canPerceive(p, e) ? e : undefined;
    },
    /** In his bag, or at his feet. */
    hand(p: Player, list: readonly ItemStack[]): void {
      for (const stack of list) {
        const left = ctx.inventory.give(p, stack);
        if (left) ctx.inventory.drop(p.pos, [{ ...stack, qty: left }]);
      }
    },
    /** True when this process simulates the place. */
    here(x: number, y: number): boolean {
      const id = zoneIdAt(x, y);
      for (const z of ctx.zones.list()) if (z.id === id) return true;
      return false;
    },
    /** At most once every so many ms, by player. */
    once(p: Player, ms: number): boolean {
      const t = performance.now();
      if (t < (acts.get(p.id) ?? 0)) return false;
      acts.set(p.id, t + ms);
      return true;
    },
  };
  ctx.events.on('player.left', ({ player }) => void acts.delete(player));
  ctx.onReset(() => acts.clear());
  return s;
}
/** Best tool of a kind he carries: the one in hand, then the best. */
export function toolOf(ctx: ServerContext, p: Player, kind: string): { container: NonNullable<ReturnType<ServerContext['inventory']['container']>>; slot: number; stack: ItemStack; def: ItemDef } | undefined {
  const fits = (stack: ItemStack | undefined): ItemDef | undefined => {
    const def = stack && content.items.byId(stack.item);
    return def?.tool?.kind === kind ? def : undefined;
  };
  const held = ctx.inventory.held(p);
  const inHand = held && fits(held.stack);
  if (held && inHand) return { ...held, def: inHand };
  return p.containers.filter((c) => c.kind !== 'gear').flatMap((container) => container.slots.flatMap((stack, slot) => {
    const def = fits(stack);
    return def ? [{ container, slot, stack: stack!, def }] : [];
  })).toSorted((a, b) => (b.def.tier ?? 1) - (a.def.tier ?? 1))[0];
}
/** What serves as it is, in the hand or in the mouth. The rest is goods: it goes by road, and falls with its bearer. */
export const ofUse = (item: number): boolean => {
  const d = content.items.byId(item);
  return !!(d?.tool ?? d?.weapon ?? d?.ammo ?? d?.consume ?? d?.radio ?? d?.armor ?? d?.readouts);
};
/** Uses of a tool, then it breaks. True when it did. */
export function wearTool(s: Survival, p: Player, tool: NonNullable<ReturnType<typeof toolOf>>, uses: number): boolean {
  const { ctx } = s;
  const left = (tool.stack.wear ?? tool.def.tool!.durability) - uses;
  if (left > 0) return ctx.inventory.patch(tool.container, tool.slot, { wear: left }), false;
  ctx.inventory.takeSlot(tool.container, tool.slot, 1);
  ctx.toast(p.id, 'warning', 'tool.broke', { item: { t: 'item', v: tool.def.id } });
  return true;
}
export const keyed = <T extends { key: string }>(list: Collection<T>, id: number): string => list.byId(id)?.key ?? '';
export const objectOf = (id: number): ObjectDef | undefined => content.objects.byId(id);
export const runsOnBatteries = (def: VehicleDef): boolean => def.cost.some((c) => c.item === 'electric-motor');
const holds = (x: ItemStack): number => content.items.byId(x.item)?.battery?.capacityWh ?? 0;
/** Wh in the batteries of a list. */
export const energyIn = (list: readonly ItemStack[]): number => list.reduce((wh, x) => wh + (holds(x) && (x.qty * (x.load ?? holds(x) * 10)) / 10), 0);
/** The same list, its batteries sharing so much between them. */
export function charged(list: readonly ItemStack[], wh: number): ItemStack[] {
  const share = wh / (list.reduce((sum, x) => sum + x.qty * holds(x), 0) || 1);
  return list.map((x) => {
    if (!holds(x)) return x;
    const { load: _, ...like } = x;
    return share < 1 ? { ...like, load: Math.floor(share * holds(x) * 10) } : like;
  });
}
