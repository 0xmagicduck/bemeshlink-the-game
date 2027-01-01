import { content } from '@bml/content';
import { MAX_LEVEL, SKILL_BASE, levelAt } from '@bml/content/e-content/balance';
import type { Player } from '../../core/api.ts';
import type { Survival } from './state.ts';

export type Skills = ReturnType<typeof skills>;
/** Skills grow by use, and recipes come with them. */
export function skills(s: Survival) {
  const { ctx } = s;
  const level = (p: Player, skill: string): number => levelAt(s.mine(p).xp[skill] ?? 0);
  const bonus = (p: Player, skill: string, what: string): number => level(p, skill) * (content.skills.get(skill)?.perLevel[what] ?? 0);
  const unlocked = (p: Player): Set<string> => new Set(content.skills.list.flatMap((d) => Object.entries(d.unlocks ?? {}).flatMap(([at, keys]) => (level(p, d.key) >= Number(at) ? keys : []))));
  const known = (p: Player): string[] => {
    const own = unlocked(p);
    for (const k of s.mine(p).learned) own.add(k);
    return content.recipes.list.filter((r) => r.known || own.has(r.key)).map((r) => r.key);
  };
  function tell(p: Player): void {
    const { xp } = s.mine(p);
    ctx.send(p.id, 'skills', {
      list: content.skills.list.map((d) => {
        const [has, n] = [xp[d.key] ?? 0, level(p, d.key)];
        const [from, to] = [SKILL_BASE * n * n, SKILL_BASE * (n + 1) ** 2];
        return { skill: d.id, level: n, progress: n >= MAX_LEVEL ? 100 : Math.floor(((has - from) / (to - from)) * 100) };
      }),
    });
  }
  const tellRecipes = (p: Player): void => void ctx.send(p.id, 'recipes', { known: known(p).map((k) => content.recipes.need(k).id) });
  function learn(p: Player, skill: string, amount: number): void {
    const def = content.skills.get(skill);
    if (!def || !(amount > 0)) return;
    const data = s.mine(p);
    const before = level(p, skill);
    data.xp[skill] = Math.min((data.xp[skill] ?? 0) + amount, SKILL_BASE * MAX_LEVEL ** 2);
    ctx.touch(p);
    tell(p);
    const after = level(p, skill);
    if (after === before) return;
    tellRecipes(p);
    const fresh = Object.entries(def.unlocks ?? {}).filter(([at]) => Number(at) > before && Number(at) <= after).reduce((n, [, keys]) => n + keys.length, 0);
    ctx.toast(p.id, 'info', fresh ? 'skill.recipes' : 'skill.up', { skill: { t: 'skill', v: def.id }, level: after, ...(fresh && { n: fresh }) });
  }
  /** False when he knew all of it. */
  function teach(p: Player, recipes: readonly string[]): boolean {
    const data = s.mine(p);
    const fresh = recipes.filter((r) => !data.learned.includes(r));
    if (!fresh.length) return false;
    data.learned.push(...fresh);
    ctx.touch(p);
    tellRecipes(p);
    return true;
  }
  ctx.onEffect('xp', (target, { skill, amount }) => {
    const p = ctx.players.get(target.id);
    if (p) learn(p, skill, amount);
  });
  ctx.answer('skill', ({ player, skill }) => {
    const p = ctx.players.get(player);
    return p ? level(p, skill) : 0;
  });
  ctx.events.on('player.connected', ({ player }) => {
    const p = ctx.players.get(player);
    if (!p) return;
    tell(p);
    tellRecipes(p);
  });
  return { level, bonus, learn, teach, knows: (p: Player, recipe: string): boolean => known(p).includes(recipe) };
}
