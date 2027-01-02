import { content } from '@bml/content';
import { FILLS } from '@bml/content/e-content/sources';
import { ORES } from '@bml/content/p-mines/rocks';
import type { ObjectDef, RecipeDef, SkillDef } from '@bml/shared';

type Source = { objects: ObjectDef[]; beasts: { id: number }[]; kept: { id: number }[]; grown: boolean };
let sources: Map<string, Source> | undefined;
function index(): Map<string, Source> {
  const out = new Map<string, Source>();
  const at = (key: string): Source => out.get(key) ?? out.set(key, { objects: [], beasts: [], kept: [], grown: false }).get(key)!;
  const inside = (loot: string | undefined): string[] => (content.loot.get(loot ?? '')?.entries ?? []).flatMap((e) => e.item ?? []);
  for (const o of content.objects.list) for (const key of inside(o.gather?.loot)) at(key).objects.push(o);
  // A seam is not gathered but dug, with a pick of its tier.
  for (const o of ORES) at(o.item).objects.push({ ...content.objects.need(o.seam), gather: { tool: 'pickaxe', tier: o.tier, seconds: 0, hits: 1, loot: '', skill: 'mining' } });
  for (const m of [...content.mobs.list, ...content.animals.list]) for (const key of inside((m as { loot?: string }).loot)) at(key).beasts.push(m);
  for (const a of content.animals.list) for (const h of a.harvest ?? []) at(h.item).kept.push(a);
  for (const s of content.structures.list) for (const key of inside(s.crop?.loot)) at(key).grown = true;
  return out;
}

export type Way =
  | { by: 'craft'; recipe: RecipeDef }
  /** `tool`: what one does not have yet to take it. */
  | { by: 'gather'; from: { def: ObjectDef; tool?: string }[] }
  | { by: 'fill' | 'grow' | 'plan' }
  | { by: 'hunt' | 'keep'; beasts: { id: number }[] }
  | { by: 'learn'; skill: SkillDef; level: number };

/** The next step towards something: what one can do now first, then what one would have to have, or to learn. */
export function wayTo(item: string, knows: (r: RecipeDef) => boolean, has: (tool: string, tier: number) => boolean): Way | undefined {
  const recipes = content.recipes.list.filter((r) => r.output[0]?.item === item);
  const recipe = recipes.find(knows);
  if (recipe) return { by: 'craft', recipe };
  const from = (sources ??= index()).get(item);
  if (from?.objects.length) {
    const rank = ({ gather }: ObjectDef): number => (!gather!.tool ? 0 : has(gather!.tool, gather!.tier ?? 1) ? 1 : 2);
    return { by: 'gather', from: from.objects.toSorted((a, b) => rank(a) - rank(b)).map((def) => ({ def, ...(rank(def) === 2 && { tool: def.gather!.tool! }) })) };
  }
  if (from?.kept.length) return { by: 'keep', beasts: from.kept };
  if (from?.beasts.length) return { by: 'hunt', beasts: from.beasts };
  if (from?.grown) return { by: 'grow' };
  if (Object.values(FILLS).includes(item)) return { by: 'fill' };
  for (const skill of content.skills.list) for (const [level, keys] of Object.entries(skill.unlocks ?? {})) if (recipes.some((r) => keys.includes(r.key))) return { by: 'learn', skill, level: Number(level) };
  return content.items.list.some((i) => i.teaches?.some((key) => recipes.some((r) => r.key === key))) ? { by: 'plan' } : undefined;
}
