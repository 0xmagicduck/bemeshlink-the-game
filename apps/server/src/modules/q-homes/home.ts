import { content } from '@bml/content';
import { CLAN_PERMISSION, HOME_RIGHT, type ItemDef, type Pos, type StructureDef, footprint, reaches, seasonAt, tileKey, wrapX, zoneIdAt } from '@bml/shared';
import { placement } from '@bml/shared/rules/g-survival/index';
import { type Site, ofHouse, placing } from '@bml/shared/rules/q-homes/placing';
import type { Entity, Player, ServerContext, TextParams, Zone } from '../../core/api.ts';
import './contracts.ts';

const BREATHES = new Set(['player', 'mob', 'npc', 'animal', 'vehicle']);
/** Tiles between someone and what he moves, paints or hangs. */
export const EDIT_REACH = 7;
/** What he can see from where he stands, on the smallest screen. Further, even in the open, a thing is not told apart from nothing. */
const SEEN = 16;

/** What this lot keeps of a zone. Keys are those of `tileKey`. */
export type Ground = {
  /** Floors over the roofs of players */
  upper: Record<string, 1>;
  /** Coverings laid by hand: what was under, the item to give back */
  laid: Record<string, { under: number; item: number; /** Who laid it */ by: number }>;
};
/** Kept on each structure. */
export type Piece = { /** Planter: when it was sown or picked */ since?: number };
/** Kept on each player. */
export type Memory = { bosses: number[]; /** Zones walked, the last ones */ sheets: number[] };

export const defOf = (e: Entity): StructureDef | undefined => (e.kind === 'structure' ? content.structures.byId(e.def) : undefined);
export const tilesOf = (e: Entity): { x: number; y: number }[] => footprint(Math.floor(e.pos.x), Math.floor(e.pos.y), defOf(e)?.size ?? { w: 1, h: 1 }, e.comps.build?.rot ?? 0);
export const centreOf = (def: StructureDef, at: Pos, rot: number): Pos => ({ x: at.x + (rot % 2 ? def.size.h : def.size.w) / 2, y: at.y + (rot % 2 ? def.size.w : def.size.h) / 2, level: at.level });
const PLANKS = content.grounds.need('plank-floor').id;

export type Home = ReturnType<typeof home>;
/** What the parts of the lot share. */
export function home(ctx: ServerContext) {
  const zones = new Map<number, Zone>();
  const ground = (at: { x: number; y: number }): Ground | undefined => {
    const id = zoneIdAt(at.x, at.y);
    let zone = zones.get(id);
    if (!zone) {
      for (const z of ctx.zones.list()) if (z.id === id) zones.set(id, (zone = z));
    }
    return zone && ctx.zones.data<Ground>(zone, () => ({ upper: {}, laid: {} }));
  };
  ctx.zones.onUnload((zone) => void zones.delete(zone.id));
  ctx.onReset(() => zones.clear());

  const h = {
    ctx,
    ground,
    touch: (at: { x: number; y: number }): void => {
      ground(at);
      ctx.touch(zones.get(zoneIdAt(at.x, at.y))!);
    },
    warn: (p: Player, key: string, params?: TextParams): void => ctx.toast(p.id, 'warning', key, params),
    /** `without`: the piece that is being moved. */
    site: (level: number, without?: Entity): Site => ({
      tile: (x, y, l) => {
        const t = ctx.tiles.get(wrapX(x), y, l);
        if (t) return { ground: content.grounds.byId(t.ground), object: content.objects.byId(t.object) };
        // That floor is not awake: what we built there is known all the same.
        return ground({ x: wrapX(x), y })?.upper[tileKey(wrapX(x), y, l)] ? { ground: content.grounds.byId(PLANKS), object: undefined } : undefined;
      },
      structures: (x, y, l) => ctx.entities.structuresAt(wrapX(x), y, l).flatMap((e) => (e === without ? [] : (defOf(e) ?? []))),
      occupied: (x, y) => ctx.entities.near({ x: x + 0.5, y: y + 0.5, level }, 1.2).some((e) => BREATHES.has(e.kind) && Math.abs(e.pos.x - x - 0.5) < 0.8 && Math.abs(e.pos.y - y - 0.5) < 0.8),
    }),
    /**
     * May he be told what stands there? What he perceives, his own land, and the house under his own roof, on any of its floors. A
     * refusal says what is on a tile: for the closed room of somebody else there is only one answer.
     */
    sees(p: Player, at: Pos): boolean {
      const his = (level: number): boolean => ctx.entities.structuresAt(Math.floor(at.x), Math.floor(at.y), level).some((e) => defOf(e)?.roof && e.comps.build?.owner === p.id);
      return ctx.canPerceive(p, at) || h.decorates(p, at) || his(at.level) || his(at.level - 1);
    },
    /** Why it may not stand there: whoever owns the ground first, then the house, or the rule of lot G for the rest. */
    refusal(p: Player, def: StructureDef, at: Pos, rot: number, without?: Entity): string | undefined {
      const tiles = footprint(at.x, at.y, def.size, rot);
      if (!tiles.every((t) => ground(t))) return 'error.acrossBorder';
      for (const t of tiles) {
        const centre = { x: t.x + 0.5, y: t.y + 0.5, level: at.level };
        // A roof only looks at walls and roofs, which everybody sees.
        const veto = !def.roof && !h.sees(p, centre) ? 'home.no.unseen' : ctx.allowed('tile.change', p, centre);
        if (veto) return veto;
      }
      const { level } = at;
      const site = h.site(level, without);
      if (ofHouse(def)) return placing(def, at.x, at.y, rot, level, site);
      return placement(def, at.x, at.y, rot, { tile: (x, y) => site.tile(x, y, level), structures: (x, y) => site.structures(x, y, level), occupied: site.occupied, level, season: seasonAt(ctx.clock.now(), at.y) })?.key;
    },
    claimAt: (at: Pos) => ctx.ask('claim', at),
    /** He may change what stands there although somebody else put it: his house, or he was given the right. */
    decorates(p: Player, at: Pos): boolean {
      const claim = h.claimAt(at);
      if (!claim) return false;
      if (claim.owner === p.id || ((ctx.ask('homeRights', { player: p.id, at }) ?? 0) & HOME_RIGHT.decorate) !== 0) return true;
      const member = ctx.replica('member').get(p.id);
      return claim.clan !== undefined && member?.clan === claim.clan && (member.permissions & CLAN_PERMISSION.build) !== 0;
    },
    inView: (p: Player, e: Entity): boolean => reaches(p.pos, e.pos, SEEN) && ctx.canPerceive(p, e),
    /** A structure within his reach that he may change, or the word that says why not. */
    mine(p: Player, id: number, reach = EDIT_REACH): Entity | undefined {
      const e = ctx.entities.get(id);
      // What he cannot see is answered like what does not exist.
      const why = !e || e.kind !== 'structure' || !h.inView(p, e) ? 'error.gone'
        : e.ghost ? 'error.acrossBorder'
        : !reaches(p.pos, e.pos, reach) ? 'error.tooFar'
        : e.comps.build?.owner === undefined ? 'home.no.map'
        : e.comps.build.owner !== p.id && !h.decorates(p, e.pos) ? 'home.no.right' : undefined;
      if (why) return h.warn(p, why), undefined;
      return e;
    },
    /** In the bag, or at his feet. */
    hand(p: Player, item: number, qty: number): void {
      const left = ctx.inventory.give(p, { item, qty });
      if (left) ctx.inventory.drop(p.pos, [{ item, qty: left }]);
    },
    short: (p: Player, item: ItemDef, n: number): void => h.warn(p, 'home.no.short', { item: { t: 'item', v: item.id }, n }),
  };
  ctx.answer('placing', ({ player, structure, at, rot }) => {
    const [p, def] = [ctx.players.get(player), content.structures.byId(structure)];
    if (!p || !def || !ofHouse(def)) return undefined;
    const why = h.refusal(p, def, at, rot);
    return why ? { why } : {};
  });
  return h;
}
