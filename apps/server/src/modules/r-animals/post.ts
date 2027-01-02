import { content } from '@bml/content';
import { type ClientMessages, DAY_MS, type Pos, type ServerMessages, clampY, distance, isNight, reaches, wrapX, zoneIdAt } from '@bml/shared';
import { type AnimalState, KEEPS, flightMs, lossRisk } from '@bml/shared/rules/r-animals/index';
import type { Entity, Player, Zone } from '../../core/api.ts';
import { type Farm, VOICE } from './farm.ts';
import type { Hands } from './hands.ts';
import { type Life, landOf } from './life.ts';

/** Close enough to a loft to say one has been there, and to lift a letter from it. */
const VISIT = 4;
const PAGE = 50;
/** Where a bird comes down, from the corner of its loft: in front of it, or wherever there is room. */
const PERCHES = [[1.5, 2], [0.5, 2], [-1, 1], [2.5, 1], [0.5, -1], [-1, 2], [-1, -1]] as const;
type Bird = { def: number; hp: number; name?: string; lost: boolean; nest: NonNullable<AnimalState['nest']>; state: AnimalState };
type Letter = { id: number; from: number; fromName: string; loft: number; loftName: string; to: number; body: string; sentAt: number; dueAt: number; bird: Bird };
type Outcome = ServerMessages['letter.list']['letters'][number]['outcome'];

/**
 * Carrier pigeons: a letter leaves a place with a bird that only knows the way to the loft where it was raised. It is not radio:
 * no node, no trace, no energy. Whoever wrote it never learns whether it arrived, unless somebody writes back.
 */
export function createPost(farm: Farm, life: Life, hands: Hands) {
  const { ctx, stateOf } = farm;
  const visits = new Map<number, Set<number>>();
  let seen: [player: number, loft: number, at: number][] = [];
  let sent = new Map<number, Letter>();
  let settled = new Map<number, Outcome>();
  ctx.persist({
    copy() {
      if (!seen.length && !sent.size && !settled.size) return undefined;
      const all = { seen, sent: [...sent.values()], settled: [...settled] };
      [seen, sent, settled] = [[], new Map(), new Map()];
      return all;
    },
    async write(tx, all) {
      for (const [player, loft, at] of all.seen) await tx.query('INSERT INTO loft_visits VALUES ($1, $2, $3) ON CONFLICT (player_id, loft_id) DO UPDATE SET visited_at = $3', [player, loft, Math.round(at)]);
      for (const l of all.sent) {
        await tx.query(
          'INSERT INTO letters (id, from_player, from_name, loft_id, loft_name, to_player, body, sent_at, due_at, bird) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING',
          [l.id, l.from, l.fromName, l.loft, l.loftName, l.to, l.body, Math.round(l.sentAt), Math.round(l.dueAt), JSON.stringify(l.bird)],
        );
      }
      // The bird is back in the world in this same transaction.
      for (const [id, outcome] of all.settled) await tx.query('UPDATE letters SET outcome = $2, bird = NULL WHERE id = $1', [id, outcome]);
    },
  });
  ctx.onReset(() => {
    visits.clear();
    [seen, sent, settled] = [[], new Map(), new Map()];
    busy.clear();
  });

  // ---- Who has been where ------------------------------------------------------------------------------------------------
  const recall = async ({ player }: { player: number }): Promise<void> => {
    const known = visits.get(player) ?? new Set();
    visits.set(player, known);
    const { rows } = await ctx.db.query<{ loft_id: string }>('SELECT loft_id FROM loft_visits WHERE player_id = $1', [player]);
    for (const r of rows) known.add(Number(r.loft_id));
  };
  const later = (work: Promise<unknown>): void => void work.catch((error: Error) => ctx.log('error', 'letters', { error: error.message }));
  ctx.events.on('player.entered', (e) => later(recall(e)));
  ctx.events.on('player.arrived', (e) => later(recall(e)));
  for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => void visits.delete(player));
  const loftDef = (e: Entity): boolean => !!content.structures.byId(e.def)?.animals?.loft;
  const lofts = (at: Pos, tiles: number): Entity[] => ctx.entities.near(at, tiles, 'structure').filter(loftDef);

  // ---- A bird and its loft --------------------------------------------------------------------------------------------------
  /** A young one takes the loft it grows up in; a grown one needs a full day there. Once only. */
  const settle = (e: Entity, now: number): void => {
    const s = stateOf(e);
    if (!s || s.keeper === undefined || s.nest || farm.defOf(e).talent !== 'pigeon' || s.trust < KEEPS / 2) return;
    const loft = lofts(e.pos, 10)[0];
    if (!loft || loft.ghost) return void delete s.nestlingSince;
    s.nestlingSince ??= e.comps.animal?.age === 'young' ? 0 : now;
    ctx.touch(e);
    const raiser = ctx.players.get(s.keeper);
    if (now - s.nestlingSince < DAY_MS || !raiser) return;
    s.nest = { ...loft.pos, loft: loft.id, raiser: raiser.id, name: loft.comps.label ?? raiser.name };
    farm.store(e, s);
    farm.tell(raiser.id, 'animals.nested', { who: farm.nameOf(e) }, 'success');
  };

  // ---- Writing ---------------------------------------------------------------------------------------------------------------
  ctx.intent('letter.send', (p, { pigeon, text }: ClientMessages['letter.send']) => {
    const a = hands.own(p, pigeon);
    if (!a) return;
    const { e, s } = a;
    const no = (key: string, params?: Parameters<Farm['tell']>[2]): void => farm.tell(p.id, key, params, 'warning');
    if (farm.defOf(e).talent !== 'pigeon') return no('animals.notAPigeon');
    const body = ctx.cleanText(text);
    if (!body) return no('animals.emptyLetter');
    if (!farm.adult(e, s)) return no('animals.tooYoung');
    if (s.trust < KEEPS) return no('animals.noTrust');
    if (!s.nest) return no('animals.noNest', { who: farm.nameOf(e) });
    if (e.pos.level !== 0 || ctx.roomOf(e.pos)) return no('animals.noSky');
    if (reaches(e.pos, { ...s.nest, level: e.pos.level }, VOICE)) return no('animals.alreadyHome', { who: farm.nameOf(e) });
    if (!visits.get(p.id)?.has(s.nest.loft)) return no('animals.neverBeen', { loft: s.nest.name });
    if (!ctx.inventory.take(p, [{ item: content.items.need('paper').id, qty: 1 }])) return no('animals.noPaper');
    const now = ctx.clock.now();
    const tiles = distance(e.pos, s.nest);
    const [here, there] = [ctx.weather.at(e.pos), ctx.weather.at({ ...s.nest, level: 0 })];
    const storm = Math.max(...[here, there].map((w) => (w.kind === 'storm' ? w.intensity : w.kind === 'snow' ? w.intensity / 2 : 0))) / 255;
    const dueAt = now + flightMs(tiles, s, Math.max(here.wind, there.wind));
    const bird: Bird = { def: e.def, hp: e.comps.hp?.now ?? 1, ...(e.comps.animal?.name && { name: e.comps.animal.name }), lost: ctx.rng.chance(lossRisk(tiles, s, storm, isNight(dueAt, s.nest.x))), nest: s.nest, state: structuredClone(s) };
    const id = ctx.newId();
    sent.set(id, { id, from: p.id, fromName: p.name, loft: s.nest.loft, loftName: s.nest.name, to: s.nest.raiser, body, sentAt: now, dueAt, bird });
    ctx.mail({ zone: zoneIdAt(s.nest.x, s.nest.y) }, 'letter', { letter: id, loft: s.nest.loft, dueAt });
    farm.brains.delete(e.id);
    ctx.entities.remove(e);
    farm.tell(p.id, 'animals.flewOff', { who: bird.name ?? { t: 'animal', v: bird.def }, loft: s.nest.name }, 'success');
    later(list(p, undefined));
  });

  // ---- Arriving --------------------------------------------------------------------------------------------------------------
  const busy = new Set<number>();
  ctx.onMail('letter', (to, letter) => {
    const zone = 'zone' in to ? [...ctx.zones.list()].find((z) => z.id === to.zone) : undefined;
    if (!zone) return;
    const land = landOf(ctx, zone);
    if (land.letters.some((l) => l.letter === letter.letter)) return;
    land.letters.push(letter);
    ctx.touch(zone);
  });
  const land = async (zone: Zone, letter: number): Promise<void> => {
    const { rows } = await ctx.db.query<{ bird: Bird | null; from_name: string; outcome: Outcome }>('SELECT bird, from_name, outcome FROM letters WHERE id = $1', [letter]);
    // From here on everything is in one tick: the bird, the letter on its perch, and the zone that no longer expects it.
    // Its row may still be on its way to the database.
    if (!rows[0] || [...ctx.zones.list()].find((z) => z.id === zone.id) !== zone) return;
    const state = landOf(ctx, zone);
    const at = state.letters.findIndex((l) => l.letter === letter);
    if (at < 0) return;
    const row = rows[0];
    const done = (): void => {
      state.letters.splice(at, 1);
      ctx.touch(zone);
    };
    if (!row.bird || row.outcome !== 'flying') return done();
    const { bird } = row;
    const loft = ctx.entities.get(bird.nest.loft);
    // Half of those who lose their letter come home without it; the others met a hawk.
    const survives = !bird.lost || ctx.rng.chance(0.5);
    const t = ctx.clock.now();
    if (survives) {
      const s: AnimalState = { ...bird.state, keeper: bird.nest.raiser, home: { ...bird.nest }, at: t, food: Math.max(5, bird.state.food - 40), water: 20, trust: Math.max(bird.state.trust, KEEPS), ...(bird.lost && { health: 35 }) };
      // Never over the edge of the zone: the next one may sleep, or belong to another process.
      const { level } = bird.nest;
      const spot = PERCHES.map(([x, y]) => ({ x: wrapX(bird.nest.x + x), y: clampY(bird.nest.y + y), level })).find((to) => zoneIdAt(to.x, to.y) === zone.id && !ctx.tiles.blocked(Math.floor(to.x), Math.floor(to.y), level)) ?? { x: bird.nest.x, y: bird.nest.y, level };
      const e = farm.spawn(content.animals.byId(bird.def)!, spot, s, { name: bird.name, hp: bird.hp });
      // Still expected, and tried again: a bird is never dropped on the way.
      if (!e) return;
      farm.record(e, s);
    }
    done();
    if (bird.lost || !loft) settled.set(letter, 'lost');
    else state.waiting.push({ letter, loft: bird.nest.loft, to: bird.nest.raiser });
  };
  const perches = (zone: Zone, now: number): void => {
    const state = landOf(ctx, zone);
    for (const l of state.letters) {
      if (l.dueAt > now || busy.has(l.letter)) continue;
      busy.add(l.letter);
      later(land(zone, l.letter).finally(() => busy.delete(l.letter)));
    }
    for (const w of state.waiting) {
      const loft = ctx.entities.get(w.loft);
      const p = ctx.players.get(w.to);
      if (loft && !(p && reaches(p.pos, loft.pos, VISIT + 2) && ctx.canPerceive(p, loft))) continue;
      state.waiting = state.waiting.filter((x) => x !== w);
      ctx.touch(zone);
      settled.set(w.letter, loft ? 'arrived' : 'lost');
      if (!loft || !p) continue;
      farm.tell(p.id, 'animals.letterHere', undefined, 'success');
      later(list(p, undefined));
    }
  };

  // ---- Reading ---------------------------------------------------------------------------------------------------------------
  /** A sender only knows that the bird left. Who receives has the letter once he has taken it from the loft. */
  const list = async (p: Player, before: number | undefined): Promise<void> => {
    const fresh = [...sent.values()].filter((l) => l.from === p.id && (before === undefined || l.id < before));
    const now = new Map(settled);
    const { rows } = await ctx.db.query<{ id: string; from_player: string; to_player: string; from_name: string; loft_name: string; body: string; sent_at: string; outcome: Outcome }>(
      `SELECT id, from_player, to_player, from_name, loft_name, body, sent_at, outcome FROM letters
       WHERE (from_player = $1 OR (to_player = $1 AND (outcome = 'arrived' OR id = ANY($4)))) AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`,
      [p.id, before ?? null, PAGE + 1, [...now].filter(([, o]) => o === 'arrived').map(([id]) => id)],
    );
    const all = new Map<number, ServerMessages['letter.list']['letters'][number]>();
    for (const l of fresh) all.set(l.id, { id: l.id, at: Math.round(l.sentAt), from: l.fromName, loft: l.loftName, mine: true, text: l.body, outcome: 'flying' });
    for (const r of rows) {
      const here = Number(r.to_player) === p.id && (r.outcome === 'arrived' || now.get(Number(r.id)) === 'arrived');
      // Written to oneself and taken from the loft: it is a letter like another.
      const mine = Number(r.from_player) === p.id && !here;
      all.set(Number(r.id), { id: Number(r.id), at: Number(r.sent_at), from: r.from_name, loft: r.loft_name, mine, text: r.body, outcome: mine ? 'flying' : 'arrived' });
    }
    const letters = [...all.values()].toSorted((a, b) => b.id - a.id);
    ctx.send(p.id, 'letter.list', { letters: letters.slice(0, PAGE), more: letters.length > PAGE });
  };
  ctx.intent('letter.list', (p, { before }) => list(p, before));

  let next = 0;
  const tick = (now: number): void => {
    if (performance.now() < next) return;
    next = performance.now() + 1000;
    for (const p of ctx.players.list()) {
      const known = visits.get(p.id);
      if (known) for (const loft of lofts(p.pos, VISIT)) if (!known.has(loft.id) && ctx.canPerceive(p, loft)) {
        known.add(loft.id);
        seen.push([p.id, loft.id, now]);
      }
    }
    for (const zone of ctx.zones.list()) perches(zone, now);
  };
  return { tick, settle };
}
