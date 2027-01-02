import { content } from '@bml/content';
import { INSTRUMENTS, LAMPS } from '@bml/content/p-mines/rocks';
import type { ItemStack, ServerMessages } from '@bml/shared';
import { AIR } from '@bml/shared/rules/p-mines/index';
import { signal } from '@preact/signals';
import type { ClientContext } from '../../core/api.ts';

export type Carried = { container: number; slot: number; stack: ItemStack; key: string; held: boolean };
export type Mine = ReturnType<typeof mine>;
/** From there on, a worn bit is worth a kit. */
export const BLUNT = 50;
const FRESH: ServerMessages['mine.air'] = { oxygen: 100, gas: 0, water: 0, ventilated: true };

/** What one knows of the mine: what the body feels, what the instruments say, what the hands do. */
export function mine(ctx: ClientContext) {
  const air = signal(FRESH);
  const echo = signal<(ServerMessages['prospect.result'] & { until: number; from: { x: number; y: number } }) | undefined>(undefined);
  const digging = signal<ServerMessages['gather.state'] | undefined>(undefined);
  const drills = new Map<number, ServerMessages['mine.drill']>();
  ctx.on('mine.air', (m) => void (air.value = m));
  ctx.on('gather.state', (m) => void (digging.value = m.active ? m : undefined));
  ctx.on('mine.drill', (m) => void drills.set(m.entity, m));
  const carried = (): Carried[] => [...ctx.state.containers.value.values()].filter((c) => c.entity === undefined && (c.kind === 'hotbar' || c.kind === 'bag')).flatMap((c) =>
    c.slots.flatMap((stack, slot) => (stack ? [{ container: c.id, slot, stack, key: content.items.byId(stack.item)?.key ?? '', held: c.kind === 'hotbar' && slot === ctx.state.hold.value }] : [])));
  /** The same lamp as the server burns: the one in hand, or the best of the bags. */
  const lamp = (): (typeof LAMPS)[string] | undefined => {
    const lit = carried().filter((c) => LAMPS[c.key] && (c.stack.wear ?? 0) < content.items.byId(c.stack.item)!.tool!.durability - 1);
    return LAMPS[(lit.find((c) => c.held) ?? lit.toSorted((a, b) => LAMPS[b.key]!.tiles - LAMPS[a.key]!.tiles)[0])?.key ?? ''];
  };
  return {
    ctx, air, echo, digging, drills, carried, lamp,
    /** What the plate of the nearest drill says: painted beside it, and read aloud from the page. */
    plate: signal<string | undefined>(undefined),
    plateOf: ({ state, stored, capacity, ore, wear }: ServerMessages['mine.drill']): string => [
      ctx.t(`mines.drill.${state}`),
      `${stored} / ${capacity}${ore ? `  ${ctx.name(content.items.byId(ore))}` : ''}`,
      ...(state !== 'worn' && wear >= BLUNT ? [ctx.t(wear >= 80 ? 'mines.drill.nearlyWorn' : 'mines.drill.blunt')] : []),
    ].join('\n'),
    level: (): number => ctx.state.me.value?.comps.pos?.level ?? 0,
    instrument: (): Carried | undefined => { const all = carried().filter((c) => c.key in INSTRUMENTS); return all.find((c) => c.held) ?? all[0]; },
    /** In words, as the body says it. */
    feeling: (): 'none' | 'thin' | 'head' | 'heavy' | undefined => {
      const { oxygen, gas } = air.value;
      return oxygen < AIR.unbreathable ? 'none' : oxygen < AIR.thin ? 'thin' : gas >= 25 ? 'head' : oxygen < 75 ? 'heavy' : undefined;
    },
  };
}
