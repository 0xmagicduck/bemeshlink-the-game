import { content } from '@bml/content';
import { type Look, LOOKS, RAMPS, SET_CLOTH, TINTS } from '@bml/shared/rules/f-art/index';
import { FOOT, type PoseName, type Way, joints, phase } from './figure.ts';

/** One part of a person: a drawing of the atlas, moved, with one colour for another. */
export type Layer = { key: string; x: number; y: number; /** Quarter turns of a square drawing */ turn?: 1 | -1; swap?: readonly [from: readonly number[], to: readonly number[]][] };
export type Traits = { /** Sets without sleeves */ bare: readonly string[]; /** Headgear that hides the hair */ whole: readonly string[]; /** Hair seen under a hat */ under: readonly string[]; /** Tools that hang from the hand */ low: readonly string[] };
export type Dress = { look: Look; gear: readonly ({ item: number; tint: number } | undefined)[]; held: number };
/** What he does with his body whatever the step: bent down, or what he holds raised across him. */
export type Stance = { low?: boolean; guard?: boolean };
/** Pixels a back bends. */
const BENT = 6;

/** Which set a piece belongs to, and where it is worn. */
const SETS = new Map(content.armorSets.list.flatMap((s) => s.pieces.map((piece) => [content.items.get(piece)?.id ?? 0, s.key] as const)));
const dye = (set: string, tint: number): Layer['swap'] => (TINTS[tint]?.ramp && SET_CLOTH[set] ? [[RAMPS[SET_CLOTH[set]], RAMPS[TINTS[tint].ramp]]] : undefined);

/** From the back to the front. */
export function layers({ look, gear, held }: Dress, way: Way, pose: PoseName, traits: Traits, tools: (key: string) => boolean, { low, guard }: Stance = {}): Layer[] {
  const out: Layer[] = [];
  const build = look.body ? 1 : 0;
  const aside = way === 'left' || way === 'right';
  // Both hands in front of him, or the arm up: these drawings exist for the saddle and for the blow.
  const arms = guard ? (aside ? 'sit' : 'raise') : pose;
  const j = { ...joints(way, arms, !!build), bob: joints(way, pose, !!build).bob };
  const at = (slot: number): { set: string; swap: Layer['swap'] } | undefined => {
    const set = gear[slot]?.item ? SETS.get(gear[slot].item) : undefined;
    return set ? { set, swap: dye(set, gear[slot]!.tint) } : undefined;
  };
  const put = (key: string, swap?: Layer['swap'], x = 0, y = 0): void => void out.push({ key, x, y, ...(swap && { swap }) });
  const frame = `${way}.${pose}`;
  const upper = `${way}.${arms}`;
  const skin: Layer['swap'] = look.skin ? [[RAMPS.skin, LOOKS.skin[look.skin]!.tones]] : undefined;
  const hair: Layer['swap'] = look.hairTint ? [[RAMPS.hair, LOOKS.hairTint[look.hairTint]!.tones]] : undefined;
  const [head, body, hands, legs, feet] = [0, 1, 2, 3, 4].map(at);
  const back = content.items.byId(gear[5]?.item ?? 0)?.key;
  const grip = held ? content.items.byId(held)?.key : undefined;
  const carry = (): void => {
    if (!grip) return;
    const [x, y] = j.hand[0];
    const turned = way === 'left' ? -x : x;
    if (tools(grip)) {
      const hangs = traits.low.includes(grip);
      put(`held.${grip}.${way}.${hangs ? 0 : guard ? 1 : phase(pose)}`, undefined, FOOT.x + Math.round(turned) - 32, FOOT.y + Math.round(y) - 32);
      if (guard && !aside && !hangs) out.at(-1)!.turn = way === 'down' ? 1 : -1;
    }
    else put(`small.${grip}`, undefined, FOOT.x + Math.round(turned) - 10, FOOT.y + Math.round(y) - 14);
  };

  if (pose !== 'sit') put('p.shadow');
  if (way === 'down' && back) put(`p.back.${back}.down`, undefined, 0, j.bob);
  if (way === 'up') carry();
  if (aside) put(`p.far.${hands?.set ?? 'none'}.${build}.${upper}`, hands ? hands.swap : skin);
  const bottom = LOOKS.bottom[look.bottom]!;
  const top = LOOKS.top[look.top]!;
  if (legs) put(`p.legs.${legs.set}.${frame}`, legs.swap);
  else put(`p.bottom.${bottom.cut}.${frame}`, [[RAMPS.steel, RAMPS[bottom.ramp]]]);
  put(`p.feet.${feet?.set ?? 'none'}.${frame}`, feet?.swap);
  if (!body || traits.bare.includes(body.set)) put(`p.top.${top.cut}.${build}.${upper}`, [[RAMPS.lamp, RAMPS[top.ramp]]]);
  if (!body && !legs && bottom.cut === 'dungarees') put(`p.bib.${frame}`, [[RAMPS.steel, RAMPS[bottom.ramp]]]);
  if (body) put(`p.body.${body.set}.${build}.${upper}`, body.swap);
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
  put(`p.hands.${hands?.set ?? 'none'}.${build}.${upper}`, hands ? [...(hands.swap ?? []), ...(skin ?? [])] : skin);
  // Seen from the side, the back leans and the head goes first.
  const lean = (key: string): number => (aside ? (way === 'left' ? -1 : 1) * (/^p\.(face|hair|head)/.test(key) ? 3 : 1) : 0);
  return low && pose !== 'sit' ? out.map((l) => (/^p\.(shadow|legs|bottom|feet)/.test(l.key) ? l : { ...l, x: l.x + lean(l.key), y: l.y + BENT })) : out;
}
