import { content, stackSize } from '@bml/content';
import { type ItemStack, type Pos, type Rng, WORLD_ZONES, ZONE_TILES, type ZoneTerrain, indexInZone, lonLatToTile, zoneIdAt, zoneOf, zoneOrigin, wrapX } from '@bml/shared';
import { statSync } from 'node:fs';
import type { ServerModule, Zone } from '../../core/api.ts';
import type { Surface } from './generate.ts';
import { type Hidden, drawHidden, levelOf } from './hidden.ts';
import { MAP_FILES } from './map.ts';
import { MAX_ZOOM } from './overview.ts';
import { Generator } from './pool.ts';

/** Surfaces kept, 0.8 MB each: every level of a zone starts from its surface. */
const KEPT = 12;
const KEPT_PICTURES = 400;
const ATTRIBUTION = { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' };

type Source = { surface: Surface; hidden: Hidden };
type Filled = { /** Levels whose crates and furniture have been put there */ levels: number[] };

/** The world: what the map and the seed show, what the draw hides, and the overview map. */
export const module: ServerModule = {
  setup(ctx) {
    const files = MAP_FILES(ctx.config.env);
    const generator = new Generator({ files, seed: ctx.config.seed }, (message, fields) => ctx.log('warn', message, fields));
    ctx.gauge('terrain_ms', () => generator.lastMs);

    // ---- Zones ----------------------------------------------------------------------------------------------------
    const sources = new Map<number, Promise<Source>>();
    const hiddenOf = async (zone: number, surface: Surface): Promise<Hidden> => {
      const read = async (): Promise<Hidden | undefined> => (await ctx.db.query<{ hidden: Hidden }>('SELECT hidden FROM world_hidden WHERE zone_id = $1', [zone])).rows[0]?.hidden;
      const known = await read();
      if (known) return known;
      // A neighbour may be drawing the same zone: the first one saved is the world.
      await ctx.db.query('INSERT INTO world_hidden (zone_id, hidden) VALUES ($1, $2) ON CONFLICT (zone_id) DO NOTHING', [zone, drawHidden(ctx.rng, zone, surface)]);
      return (await read())!;
    };
    const source = (zone: number): Promise<Source> => {
      const found = sources.get(zone) ?? generator.zone(zone).then(async (surface) => ({ surface, hidden: await hiddenOf(zone, surface) }));
      sources.delete(zone);
      sources.set(zone, found);
      if (sources.size > KEPT) sources.delete(sources.keys().next().value!);
      found.catch(() => sources.delete(zone));
      return found;
    };
    ctx.terrain.provide(async (zone, level) => {
      const { surface, hidden } = await source(zone);
      return levelOf(zone, level, surface, hidden);
    });

    // Crates, and the furniture that is a structure: once in the life of the zone.
    const fill = async (zone: Zone, level: number, terrain: ZoneTerrain): Promise<void> => {
      // Ground of another generator: a test.
      if (!sources.has(zone.id)) return;
      if (ctx.zones.data<Filled>(zone, () => ({ levels: [] })).levels.includes(level)) return;
      const { surface, hidden } = await source(zone.id);
      // It may have gone, or been dropped and read again, during the wait.
      if (![...ctx.zones.list()].includes(zone)) return;
      const filled = ctx.zones.data<Filled>(zone, () => ({ levels: [] }));
      if (filled.levels.includes(level)) return;
      filled.levels.push(level);
      ctx.touch(zone);
      const origin = zoneOrigin(zone.id);
      const put = (key: string, x: number, y: number, rot: number, loot: string | undefined): void => {
        const def = content.structures.get(key);
        // The map may have changed since the draw.
        if (!def || ctx.tiles.blocked(origin.x + x, origin.y + y, level) || terrain.ground[indexInZone(x, y)] === 0) return;
        const slots = def.slots ? rollLoot(loot, def.slots, ctx.rng) : undefined;
        ctx.entities.spawn({ kind: 'structure', def: def.id, pos: { x: origin.x + x + 0.5, y: origin.y + y + 0.5, level }, comps: { hp: { now: def.hp, max: def.hp }, build: { rot, tier: def.tier ?? 1, decay: 0, access: 'everyone' } }, ...(slots && { containers: [{ kind: 'chest', slots }] }) });
      };
      for (const [l, x, y, loot] of hidden.crates) if (l === level) put('forgotten-crate', x, y, 0, loot);
      for (const f of surface.furniture) if (f.level === level) put(f.key, f.x, f.y, f.rot, f.loot);
    };
    ctx.zones.onLevel((zone, level, terrain) => void fill(zone, level, terrain).catch((e: Error) => ctx.log('warn', 'zone not furnished', { error: e.message })));

    // ---- Arrival --------------------------------------------------------------------------------------------------
    // A cell may be all sea, or so dense that the core found no free tile near the point drawn.
    ctx.events.on('player.entered', ({ player, firstTime }) => {
      const p = ctx.players.get(player);
      if (!firstTime || !p || !ctx.tiles.blocked(Math.floor(p.pos.x), Math.floor(p.pos.y), p.pos.level)) return;
      void nearestGround(p.pos)
        .then((to) => ctx.players.get(player) && ctx.players.teleport(p, to))
        .catch((e: Error) => ctx.log('warn', 'no ground to stand on', { error: e.message }));
    });
    /** Closest zone with open ground, then its open tile closest to the middle. */
    const nearestGround = async (from: Pos): Promise<Pos> => {
      const { x, y } = zoneOf(zoneIdAt(from.x, from.y));
      for (let r = 0; r <= FAR; r += r < 4 ? 1 : 3) {
        const ring = r === 0 ? [[0, 0]] : [[-r, 0], [r, 0], [0, -r], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]];
        for (const [dx, dy] of ring) {
          const row = y + dy!;
          if (row < 0 || row >= WORLD_ZONES) continue;
          const zone = zoneIdAt((x + dx!) * ZONE_TILES, row * ZONE_TILES);
          const spot = openTile(await ctx.terrain.read(zone, 0));
          if (spot) return { x: zoneOrigin(zone).x + spot.x + 0.5, y: zoneOrigin(zone).y + spot.y + 0.5, level: 0 };
        }
      }
      // The middle of an ocean: where the game starts.
      return { ...lonLatToTile({ lon: 4.3517, lat: 50.8466 }), level: 0 };
    };

    // ---- Overview map -----------------------------------------------------------------------------------------------
    const version = files.flatMap((f) => statSync(f, { throwIfNoEntry: false }) ?? []).map((s) => `${s.size}-${Math.floor(s.mtimeMs)}`).join('-') || 'none';
    const pictures = new Map<string, Uint8Array>();
    ctx.route('GET', '/api/a-world/map', (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' }).end(JSON.stringify({ tiles: '/api/a-world/map/{z}/{x}/{y}.png', tileSize: 256, minzoom: 0, maxzoom: MAX_ZOOM, attribution: ATTRIBUTION }));
    });
    ctx.route('GET', '/api/a-world/map/', async (req, res, url) => {
      const [, z, x, y] = (/\/map\/(\d{1,2})\/(\d{1,5})\/(\d{1,5})\.png$/.exec(url.pathname) ?? []).map(Number);
      if (z === undefined || x === undefined || y === undefined || z > MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return void res.writeHead(404).end();
      const key = `${z}/${x}/${y}`;
      const etag = `"${version}/${key}"`;
      const headers = { 'cache-control': 'public, max-age=604800', etag };
      if (req.headers['if-none-match'] === etag) return void res.writeHead(304, headers).end();
      const drawing = pictures.get(key) ?? generator.picture(z, x, y);
      if (!drawing) return void res.writeHead(503, { 'retry-after': '2' }).end();
      const png = await drawing;
      pictures.delete(key);
      pictures.set(key, png);
      if (pictures.size > KEPT_PICTURES) pictures.delete(pictures.keys().next().value!);
      res.writeHead(200, { ...headers, 'content-type': 'image/png', 'content-length': png.length }).end(png);
    });

    // ---- Tests -------------------------------------------------------------------------------------------------------
    // What the generator hides cannot be computed by a test: it asks where the nearest one is, zone after zone to the east.
    ctx.command('find', { test: true }, async (_session, [kind, level, x, y]) => {
      for (let k = 0; k < 60; k++) {
        const zone = zoneIdAt(wrapX(Number(x) + k * ZONE_TILES), Number(y));
        const poi = (await source(zone)).hidden.pois.find((p) => p.kind === kind && p.level === Number(level));
        if (poi) return [zoneOrigin(zone).x + poi.x, zoneOrigin(zone).y + poi.y].map(String);
      }
      throw new Error(`no ${kind} around`);
    });
  },
};

/** Rings of zones looked at before giving up, some 300 km in Belgium. */
const FAR = 200;

/** Free tile closest to the middle, with room around it and no roof above. */
export function openTile({ ground, objects }: ZoneTerrain): { x: number; y: number } | undefined {
  const middle = ZONE_TILES / 2;
  const free = (x: number, y: number): boolean => {
    const g = content.grounds.byId(ground[y * ZONE_TILES + x]!)!;
    return !g.solid && !g.water && !g.cover && !objects[y * ZONE_TILES + x];
  };
  for (let r = 0; r < middle - 1; r++) {
    for (let k = -r; k <= r; k++) {
      for (const [x, y] of [[middle + k, middle - r], [middle + k, middle + r], [middle - r, middle + k], [middle + r, middle + k]] as const) {
        if ([-1, 0, 1].every((d) => free(x + d, y) && free(x, y + d))) return { x, y };
      }
    }
  }
  return undefined;
}

/** Draws a loot table in as many slots. A table or an item that does not exist gives nothing. */
export function rollLoot(key: string | undefined, slots: number, rng: Rng, depth = 0): (ItemStack | undefined)[] {
  const out: (ItemStack | undefined)[] = [];
  const table = key ? content.loot.get(key) : undefined;
  for (let n = table ? rng.int(...table.rolls) : 0; n > 0; n--) {
    const at = rng.weighted(Object.fromEntries(table!.entries.map((e, i) => [i, e.weight])));
    const entry = table!.entries[Number(at)];
    if (entry?.table && depth < 3) out.push(...rollLoot(entry.table, slots, rng, depth + 1).filter((s) => s !== undefined));
    const item = entry?.item ? content.items.get(entry.item) : undefined;
    if (item) out.push({ item: item.id, qty: Math.min(rng.int(...entry!.qty), stackSize(item.id)) });
  }
  return Array.from({ length: slots }, (_, i) => out[i]);
}
