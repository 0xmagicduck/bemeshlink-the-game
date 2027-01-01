import { content } from '@bml/content';
import { CHUNK_TILES, type Pos, ZONE_CHUNKS, ZONE_TILES, reaches, zoneIdAt } from '@bml/shared';
import type { ServerModule } from '../../core/api.ts';

const LOOK_MS = 1000;

/** Where players are: answers `biome`, and emits `place.entered` for the biomes and the places of the generator. */
export const module: ServerModule = {
  setup(ctx) {
    /** By zone, then by level. */
    const biomes = new Map<number, Map<number, Uint8Array>>();
    ctx.zones.onLevel(({ id }, level, terrain) => void biomes.set(id, (biomes.get(id) ?? new Map()).set(level, terrain.biomes)));
    ctx.zones.onUnload(({ id }) => void biomes.delete(id));
    const biomeAt = (at: Pos): string => {
      const [cx, cy] = [Math.floor((at.x % ZONE_TILES) / CHUNK_TILES), Math.floor((at.y % ZONE_TILES) / CHUNK_TILES)];
      return content.biomes.byId(biomes.get(zoneIdAt(at.x, at.y))?.get(at.level)?.[cy * ZONE_CHUNKS + cx] ?? -1)?.key ?? '';
    };
    ctx.answer('biome', biomeAt);

    /** Places each player is in, as `kind:key`. */
    const inside = new Map<number, Set<string>>();
    let next = 0;
    ctx.onReset(() => {
      biomes.clear();
      inside.clear();
    });
    ctx.system(950, () => {
      if (performance.now() < next) return;
      next = performance.now() + LOOK_MS;
      const zones = new Map([...ctx.zones.list()].map((z) => [z.id, z]));
      for (const p of ctx.players.list()) {
        const now = new Set<string>();
        const biome = biomeAt(p.pos);
        if (biome) now.add(`biome:${biome}`);
        for (const poi of zones.get(zoneIdAt(p.pos.x, p.pos.y))?.pois ?? []) if (reaches(p.pos, poi, poi.radius)) now.add(`${poi.kind}:${poi.name ?? ''}`);
        const before = inside.get(p.id);
        inside.set(p.id, now);
        for (const place of now) {
          if (before?.has(place)) continue;
          const cut = place.indexOf(':');
          ctx.events.emit('place.entered', { player: p.id, kind: place.slice(0, cut) as 'biome', key: place.slice(cut + 1) });
        }
      }
      for (const id of inside.keys()) if (!ctx.players.get(id)) inside.delete(id);
    });
  },
};
