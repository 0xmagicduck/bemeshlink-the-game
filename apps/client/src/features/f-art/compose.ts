import { content } from '@bml/content';
import { type Look, LOOKS, RAMPS, SET_CLOTH, TINTS } from '@bml/shared/rules/f-art/index';
import { FOOT, type PoseName, type Way, joints, phase } from './figure.ts';

/** One part of a person: a drawing of the atlas, moved, with one colour for another. */
export type Layer = { key: string; x: number; y: number; swap?: readonly [from: readonly number[], to: readonly number[]][] };
export type Traits = { /** Sets without sleeves */ bare: readonly string[]; /** Headgear that hides the hair */ whole: readonly string[]; /** Hair seen under a hat */ under: readonly string[]; /** Tools that hang from the hand */ low: readonly string[] };
export type Dress = { look: Look; gear: readonly ({ item: number; tint: number } | undefined)[]; held: number };

/** Which set a piece belongs to, and where it is worn. */
const SETS = new Map(content.armorSets.list.flatMap((s) => s.pieces.map((piece) => [content.items.get(piece)?.id ?? 0, s.key] as const)));
const dye = (set: string, tint: number): Layer['swap'] => (TINTS[tint]?.ramp && SET_CLOTH[set] ? [[RAMPS[SET_CLOTH[set]], RAMPS[TINTS[tint].ramp]]] : undefined);

/** From the back to the front. */
export function layers({ look, gear, held }: Dress, way: Way, pose: PoseName, traits: Traits, tools: (key: string) => boolean): Layer[] {
  const out: Layer[] = [];
  const build = look.body ? 1 : 0;
  const j = joints(way, pose, !!build);
  const at = (slot: number): { set: string; swap: Layer['swap'] } | undefined => {
    const set = gear[slot]?.item ? SETS.get(gear[slot].item) : undefined;
    return set ? { set, swap: dye(set, gear[slot]!.tint) } : undefined;
  };
  const put = (key: string, swap?: Layer['swap'], x = 0, y = 0): void => void out.push({ key, x, y, ...(swap && { swap }) });
  const frame = `${way}.${pose}`;
  const skin: Layer['swap'] = look.skin ? [[RAMPS.skin, LOOKS.skin[look.skin]!.tones]] : undefined;
  const hair: Layer['swap'] = look.hairTint ? [[RAMPS.hair, LOOKS.hairTint[look.hairTint]!.tones]] : undefined;
  const [head, body, hands, legs, feet] = [0, 1, 2, 3, 4].map(at);
  const back = content.items.byId(gear[5]?.item ?? 0)?.key;
  const aside = way === 'left' || way === 'right';
  const grip = held ? content.items.byId(held)?.key : undefined;
  const carry = (): void => {
    if (!grip) return;
    const [x, y] = j.hand[0];
    const turned = way === 'left' ? -x : x;
    if (tools(grip)) put(`held.${grip}.${way}.${traits.low.includes(grip) ? 0 : phase(pose)}`, undefined, FOOT.x + Math.round(turned) - 32, FOOT.y + Math.round(y) - 32);
    else put(`small.${grip}`, undefined, FOOT.x + Math.round(turned) - 10, FOOT.y + Math.round(y) - 14);
  };

  if (pose !== 'sit') put('p.shadow');
  if (way === 'down' && back) put(`p.back.${back}.down`, undefined, 0, j.bob);
  if (way === 'up') carry();
  if (aside) put(`p.far.${hands?.set ?? 'none'}.${build}.${frame}`, hands ? hands.swap : skin);
  const bottom = LOOKS.bottom[look.bottom]!;
  const top = LOOKS.top[look.top]!;
  if (legs) put(`p.legs.${legs.set}.${frame}`, legs.swap);
  else put(`p.bottom.${bottom.cut}.${frame}`, [[RAMPS.steel, RAMPS[bottom.ramp]]]);
  put(`p.feet.${feet?.set ?? 'none'}.${frame}`, feet?.swap);
  if (!body || traits.bare.includes(body.set)) put(`p.top.${top.cut}.${build}.${frame}`, [[RAMPS.lamp, RAMPS[top.ramp]]]);
  if (!body && !legs && bottom.cut === 'dungarees') put(`p.bib.${frame}`, [[RAMPS.steel, RAMPS[bottom.ramp]]]);
  if (body) put(`p.body.${body.set}.${build}.${frame}`, body.swap);
  if (back && back !== 'satchel' && way !== 'up') put(`p.straps.${way}`, undefined, 0, j.bob);
  if (gear[6]?.item) put(`p.radio.${way}`, undefined, 0, j.bob);
  put(`p.face.${way}`, skin, 0, j.bob);
  const style = LOOKS.hair[look.hair]!.key;
  if (!head) put(`p.hair.${style}.${way}`, hair ?? undefined, 0, j.bob);
  if (!head && style === 'bald' && skin) out.at(-1)!.swap = skin;
  if (head) {
    if (!traits.whole.includes(head.set) && traits.under.includes(style)) put(`p.hair.${style}.under.${way}`, hair, 0, j.bob);
    put(`p.head.${head.set}.${way}`, head.swap, 0, j.bob);
  }
  if (back && way !== 'down') put(`p.back.${back}.${way}`, undefined, 0, j.bob);
  if (way !== 'up') carry();
  put(`p.hands.${hands?.set ?? 'none'}.${build}.${frame}`, hands ? [...(hands.swap ?? []), ...(skin ?? [])] : skin);
  return out;
}
