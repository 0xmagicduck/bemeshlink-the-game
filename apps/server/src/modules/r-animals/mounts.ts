import { content } from '@bml/content';
import { distance, reaches } from '@bml/shared';
import { WINDED, mountFactor, tired } from '@bml/shared/rules/r-animals/index';
import type { Entity } from '../../core/api.ts';
import type { Farm } from './farm.ts';
import type { Walk } from './walk.ts';

/** Between two looks at a mount it cannot have gone further than this, in tiles: beyond, it was carried. */
const LEAP = 40;
const FIRE_TILES = 4;

/** Legs: who may sit, how fast they go, and when they have had enough. */
export function createMounts(farm: Farm, walk: Walk) {
  const { ctx, stateOf, defOf, brainOf } = farm;
  ctx.guard('ride.mount', (p, e) => {
    const s = stateOf(e);
    const { carrier } = e.kind === 'animal' ? defOf(e) : {};
    if (!s || !carrier) return undefined;
    if (s.keeper === undefined) return 'animals.wild';
    if (!farm.mayHandle(p.id, s)) return 'animals.notYours';
    if (!farm.adult(e, s)) return 'animals.tooYoung';
    return s.trust < carrier.trust ? 'animals.notReady' : undefined;
  });

  const look = (e: Entity, now: number): void => {
    const s = stateOf(e);
    const def = defOf(e);
    if (!s || !def.carrier) return;
    const b = brainOf(e);
    const c = e.comps.carrier;
    const ridden = !!c?.riders.some(Boolean);
    const tiles = b.last && ridden ? distance(b.last, e.pos) : 0;
    b.last = { x: e.pos.x, y: e.pos.y };
    if (!ridden && s.stamina >= 100 && c) return;
    const before = s.stamina;
    s.stamina = tired(def, s, tiles < LEAP ? tiles : 0, now);
    s.restedAt = now;
    ctx.touch(e);
    const energy = Math.ceil(s.stamina / 5) * 5;
    // The gauge exists before the first ride, so that one may know a tired horse by its look.
    if (!c) ctx.entities.set(e, { carrier: { riders: [], energy } });
    else if (c.energy !== energy) ctx.entities.set(e, { carrier: { ...c, energy } });
    const driver = c?.riders[0];
    const spent = [[0, 'animals.exhausted'], [WINDED, 'animals.winded']].find(([at]) => before > (at as number) && s.stamina <= (at as number));
    if (driver && spent) farm.tell(driver, spent[1] as string, { who: farm.nameOf(e) }, 'warning');
    if (!ridden) return;
    if (e.comps.animal?.led) farm.show(e, { led: undefined });
    s.home = { ...e.pos };
    const fire = s.traits.temper + s.trust < 150 && ctx.entities.near(e.pos, FIRE_TILES, 'structure').some((f) => {
      const d = content.structures.byId(f.def);
      return !!d?.light && !!d.warmth && reaches(f.pos, e.pos, FIRE_TILES);
    });
    ctx.entities.speed(e, 'legs', mountFactor(s, e.comps.animal?.gear ?? [], true, !!c?.tows) * (fire ? 0.6 : 1) * Math.min(1, (walk.caravan(c?.riders[0] ?? 0) * 0.9) / def.carrier.speed));
  };
  return { look };
}
