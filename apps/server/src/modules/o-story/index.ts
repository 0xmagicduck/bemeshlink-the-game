import { content } from '@bml/content';
import { SIGN_STRUCTURES } from '@bml/content/o-story/signs';
import { type Pos, ZONE_TILES, distance, reaches, zoneIdAt, zoneOrigin } from '@bml/shared';
import type { Player, ServerModule, Zone } from '../../core/api.ts';
import { createEngine } from './engine.ts';
import './names.ts';
import { people } from './people.ts';
import { findRuins, leaveScenes } from './scenes.ts';
import { signs } from './signs.ts';
import { COUNT_MS, EARSHOT, linkedCities, storyService } from './service.ts';

/** Arm's length, for a page or for a station. */
const HAND = 4;
const LISTEN_MS = 15_000;
const ASK_MS = 60_000;
/** Words: what a fragment weighs on the air. */
const PAGE_BYTES = 120;

export const module: ServerModule = {
  setup(ctx) {
    const cities = linkedCities(ctx);
    storyService(ctx, cities);
    const engine = createEngine(ctx, cities, signs(ctx, (key, at) => spawn(content.characters.need(key), at)));
    const { spawn } = people(ctx, engine);
    const story = ctx.service('story');
    const online = (id: number): Player | undefined => {
      const p = ctx.players.get(id);
      return p?.online ? p : undefined;
    };
    ctx.terrain.refine((zone, level, terrain) => {
      if (level === 0) findRuins(zone, terrain, ctx.config.seed);
      leaveScenes(zone, level, terrain, ctx.config.seed);
    });
    ctx.answer('standing', ({ player, faction }) => {
      const p = ctx.players.get(player);
      return p ? engine.standing(engine.life(p), faction) : (content.factions.get(faction)?.start ?? 0);
    });
    // What a story leaves is for everybody: a passer-by does not take it down.
    const left = new Set(content.stories.list.flatMap((s) => s.steps.flatMap((x) => (x.choices ?? []).flatMap((c) => (c.effects ?? []).flatMap((e) => ('spawn' in e && e.spawn.structure ? [e.spawn.structure] : []))))).map((k) => content.structures.need(k).id));
    const relayDef = content.structures.need('watch-relay');
    /** The boxes, and what marks a place while somebody looks for it. */
    const kept = new Set([relayDef.id, ...SIGN_STRUCTURES.map((s) => s.id)]);
    // On his own land, he clears the ground: otherwise a story could wall somebody up at home.
    ctx.guard('structure.remove', (p, e) => (kept.has(e.def) || (left.has(e.def) && e.comps.build?.owner === undefined && ctx.ask('claim', e.pos)?.owner !== p.id) ? 'story.notYours' : undefined));
    ctx.guard('attack', (_who, target) => (target.kind === 'structure' && kept.has(target.def) ? 'story.notYours' : undefined));

    // ---- Relays, where somebody can see them ---------------------------------------------------------------------------
    const plant = (zone: Zone): void => {
      const relay = ctx.replica('storyRelay').get(zone.id);
      if (!relay) return;
      const at: Pos = { ...relay.at, level: 0 };
      let box = ctx.entities.near(at, 6, 'structure').find((e) => e.def === relayDef.id);
      box ??= engine.place(at, { structure: 'watch-relay' }, 1) ? ctx.entities.near(at, 6, 'structure').find((e) => e.def === relayDef.id) : undefined;
      if (box && box.comps.power?.on !== !relay.dry) ctx.entities.set(box, { power: { on: !relay.dry, supplied: !relay.dry } });
    };
    ctx.zones.onLoad(plant);
    ctx.zones.onLoad((zone) => story.cast('near', { zone: zone.id }));
    ctx.replica('storyRelay').onChange((_key, relay) => {
      if (relay) for (const z of ctx.zones.list()) if (z.id === relay.zone) plant(z);
    });
    engine.onAnswer(({ key }, choice, at) => {
      // By mail: the piles leave his bag and reach the box in one transaction each, or the box waits for them.
      if (key === 'silent-relay') ctx.mail({ service: 'story' }, 'story.tend', { at: { x: at.x, y: at.y }, dry: choice.key !== 'tend' });
      else ctx.service('director').call('report', { zone: zoneIdAt(at.x, at.y), counts: { [`story:${key}`]: 1 } }).catch(() => ctx.log('info', 'nobody counts what was done'));
    });

    // ---- What is heard on the air ------------------------------------------------------------------------------------------
    const said: { zone: number; character: string; story?: string; at: number }[] = [];
    ctx.bus.on('story.said', (line) => {
      said.push({ ...line, at: Date.now() });
      while (said[0] && Date.now() - said[0].at > 20_000) said.shift();
    });
    ctx.events.on('radio.received', ({ player, kind, beacon }) => {
      const p = ctx.players.get(player);
      if (!p || kind !== 'beacon') return;
      const line = said.findLast((s) => s.character === beacon && s.story && Date.now() - s.at < 10_000 && distance(zoneOrigin(s.zone), p.pos) <= (EARSHOT + 2) * ZONE_TILES);
      const heard = line?.story && content.stories.get(line.story);
      if (heard) engine.hear(p, heard);
    });

    // ---- The clock of each player ------------------------------------------------------------------------------------------------
    let ticks = 0;
    const listened = new Map<number, number>();
    const founding = new Set<number>();
    ctx.system(950, () => {
      ticks++;
      const real = Date.now();
      for (const p of ctx.players.list()) {
        if (!p.online || p.frozen || (p.id + ticks) % 10) continue;
        engine.look(p);
        if (real - (listened.get(p.id) ?? 0) < LISTEN_MS || !engine.seen(p).readout('dial')) continue;
        listened.set(p.id, real);
        const zone = zoneIdAt(p.pos.x, p.pos.y);
        story.cast('listen', { zone, player: p.id, wanted: engine.wanted(p) });
        // Somebody listens where nobody ever spoke: the Watchers had been there too.
        if (engine.nearestRelay(zone, EARSHOT) || founding.has(zone)) continue;
        founding.add(zone);
        void engine.relayFor(p.pos).catch((e: Error) => ctx.log('warn', 'no relay', { error: e.message })).finally(() => founding.delete(zone));
      }
    });
    for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => {
      listened.delete(player);
      asked.delete(player);
      voices.delete(player);
    });
    ctx.onReset(() => {
      listened.clear();
      asked.clear();
    });

    // ---- The notebook ---------------------------------------------------------------------------------------------------------------
    ctx.intent('notebook.read', (p, { before }) => engine.readNotes(p.id, before), { dead: true });
    ctx.intent('story.choose', (p, { story: id, step, choice }) => engine.choose(p, content.stories.byId(id), step, choice));
    ctx.events.on('player.connected', ({ player }) => {
      const p = ctx.players.get(player);
      if (!p) return;
      engine.tellChoices(p, true);
      engine.tellStanding(p);
      engine.tellFragments(p);
      tellChapters(player);
      void recall(player).then(() => voices.has(player) && tellChapters(player)).catch((e: Error) => ctx.log('warn', 'votes not read', { error: e.message }));
    });
    ctx.events.on('player.arrived', ({ player }) => void recall(player).catch((e: Error) => ctx.log('warn', 'votes not read', { error: e.message })));

    // ---- The Register -----------------------------------------------------------------------------------------------------------------
    const asked = new Map<number, { from: number; mine: string; theirs: string; until: number }>();
    const beside = (p: Player, id: number): boolean => {
      const other = ctx.entities.get(id);
      return other?.kind === 'player' && id !== p.id && reaches(p.pos, other.pos, HAND) && ctx.canPerceive(p, other);
    };
    ctx.intent('fragment.share', (p, { fragment, to }) => {
      const f = content.fragments.byId(fragment);
      if (!f || !engine.life(p).fragments.includes(f.key)) return;
      if (to.t === 'hand') {
        if (!beside(p, to.player)) return ctx.toast(p.id, 'info', 'story.tooFar');
        ctx.effect(to.player, 'story.fragment', { fragment: f.key, from: p.name });
      } else {
        // `node` is not checked by lot D: only the sets he carries speak for him.
        ctx.service('radio').cast('payload.send', { player: p.id, to: to.callsign, payload: { fragment: f.id }, bytes: PAGE_BYTES });
      }
      ctx.toast(p.id, 'info', to.t === 'hand' ? 'story.shown' : 'story.sent');
    });
    ctx.onEffect('story.fragment', (e, { fragment, from }) => {
      const p = ctx.players.get(e.id);
      const f = content.fragments.get(fragment);
      if (p && f) engine.gainFragment(p, f, from);
    });
    ctx.onEffect('radio.payload', (e, { from, payload }) => {
      const p = ctx.players.get(e.id);
      const f = 'fragment' in payload && content.fragments.byId(payload.fragment);
      if (p && f) engine.gainFragment(p, f, from);
    });
    ctx.intent('fragment.combine', (p, { player, mine, theirs }) => {
      const [a, b] = [content.fragments.byId(mine), content.fragments.byId(theirs)];
      if (!a || !b || !engine.life(p).fragments.includes(a.key) || !a.needs?.includes(b.key)) return;
      if (!beside(p, player)) return ctx.toast(p.id, 'info', 'story.tooFar');
      ctx.effect(player, 'story.ask', { player: p.id, name: p.name, mine: a.key, theirs: b.key });
    });
    ctx.onEffect('story.ask', (e, { player, name, mine, theirs }) => {
      const p = online(e.id);
      const [a, b] = [content.fragments.get(mine), content.fragments.get(theirs)];
      if (!p || !a || !b) return;
      if (!engine.life(p).fragments.includes(theirs)) return ctx.toast(player, 'info', 'story.noHalf');
      asked.set(p.id, { from: player, mine, theirs, until: Date.now() + ASK_MS });
      ctx.send(p.id, 'fragment.asked', { player, name, mine: a.id, theirs: b.id });
    });
    ctx.intent('fragment.answer', (p, { player, accept }) => {
      const q = asked.get(p.id);
      asked.delete(p.id);
      if (!q || q.from !== player || q.until < Date.now()) return;
      if (!accept) return ctx.toast(player, 'info', 'story.declined');
      if (!beside(p, player)) return ctx.toast(p.id, 'info', 'story.tooFar');
      ctx.effect(player, 'story.fragment', { fragment: q.theirs, from: p.name });
      engine.gainFragment(p, content.fragments.need(q.mine), ctx.entities.get(player)?.comps.name ?? '');
    });

    // ---- The chapters, for everybody ---------------------------------------------------------------------------------------------------
    const chapters = content.chapters.list.toSorted((a, b) => a.order - b.order);
    const openedHere = new Map<string, string>();
    /** What each player here has voted: read once, when he arrives, and never at each vote of somebody else. */
    const voices = new Map<number, { chapter: string; option: string }>();
    async function recall(player: number): Promise<void> {
      const { rows } = await ctx.db.query<{ chapter: string; option: string }>('SELECT chapter, option FROM story_votes WHERE player_id = $1 ORDER BY at DESC LIMIT 1', [player]);
      if (rows[0] && ctx.players.get(player)) voices.set(player, rows[0]);
    }
    function tellChapters(player: number): void {
      const vote = [...ctx.replica('storyVote').values()][0];
      const voice = voices.get(player);
      const mine = voice?.chapter === vote?.chapter ? voice?.option : undefined;
      ctx.send(player, 'chapter.state', {
        chapters: chapters.map((c) => {
          const now = ctx.replica('chapter').get(c.key);
          const asks = vote?.chapter === c.key && c.choice ? vote : undefined;
          const share = now?.state === 'done' ? 1 : asks ? asks.stations / c.choice!.quorum : now?.state === 'open' || !c.opens.citiesLinked ? 0 : cities.now() / c.opens.citiesLinked;
          return { chapter: c.id, state: now?.state ?? 'closed', progress: Math.round(Math.min(share, 1) * 100), ...(now?.outcome && { vote: { until: now.openedAt ?? 0, stations: 0, shares: [{ option: now.outcome, percent: 100 }] } }), ...(asks && { vote: { until: asks.until, stations: asks.stations, shares: asks.shares, ...(mine && { mine }) } }) };
        }),
      });
    }
    const tellAll = (): void => {
      for (const p of ctx.players.list()) if (p.online) tellChapters(p.id);
    };
    ctx.replica('chapter').onChange((key, c) => {
      const before = openedHere.get(key);
      if (c) openedHere.set(key, c.state);
      // A process that has just started learns what the others saw open.
      if (c?.state === 'open' && before !== 'open' && ctx.clock.now() - (c.openedAt ?? 0) < 60_000) {
        ctx.events.emit('chapter.opened', { chapter: key });
        for (const p of ctx.players.list()) engine.note(p, 'story.chapter.opened', undefined, [{ key: 'chapter', value: { t: 'key', v: `chapter.${key}.name` } }]);
      }
      tellAll();
    });
    let counted = 0;
    cities.onChange(() => {
      if (cities.now() !== counted) tellAll();
      counted = cities.now();
    });
    let shown = '';
    ctx.replica('storyVote').onChange((_key, v) => {
      const next = JSON.stringify(v && [v.stations, v.shares]);
      if (next !== shown) tellAll();
      shown = next;
    });
    const votedAt = new Map<number, number>();
    ctx.intent('chapter.vote', async (p, { chapter, option, node }) => {
      const c = content.chapters.byId(chapter);
      const e = ctx.entities.get(node);
      const role = e?.kind === 'structure' ? content.structures.byId(e.def)?.radio?.role : undefined;
      if (!c?.choice || !e || !role || e.comps.build?.owner !== p.id || !reaches(p.pos, e.pos, HAND) || !ctx.canPerceive(p, e)) return ctx.toast(p.id, 'info', 'story.noStation');
      if (!c.choice.options.some((o) => o.key === option)) return ctx.toast(p.id, 'info', 'story.voteRefused');
      // A station that changes its mind is heard at the next count: until then, it has spoken.
      if (Date.now() - (votedAt.get(node) ?? 0) < COUNT_MS) return ctx.toast(p.id, 'info', 'story.voteSoon');
      for (const [n, at] of votedAt) if (Date.now() - at >= COUNT_MS) votedAt.delete(n);
      votedAt.set(node, Date.now());
      // The service reads the station in the database.
      await ctx.flush();
      const done = await story.call('vote', { chapter: c.key, option, node, player: p.id });
      ctx.toast(p.id, done ? 'success' : 'info', done ? 'story.voted' : 'story.voteRefused');
      if (done) {
        voices.set(p.id, { chapter: c.key, option });
        tellChapters(p.id);
      }
    });

    // ---- Test mode --------------------------------------------------------------------------------------------------------------------------
    ctx.command('story', { test: true }, (session, args) => {
      if (args[0] === 'cities') ctx.bus.send('all', 'story.cities', { total: Number(args[1]) });
      else if (session.player !== undefined) ctx.effect(session.player, 'story.test', { args });
    });
    ctx.onEffect('story.test', (e, { args: [what = '', key = '', ...more] }) => {
      const p = ctx.players.get(e.id);
      if (!p || !ctx.config.testMode) return;
      if (what === 'dry') ctx.mail({ service: 'story' }, 'story.tend', { at: { x: p.pos.x, y: p.pos.y }, dry: true });
      if (what === 'start') engine.start(p, content.stories.need(key));
      // The ground of a test is not always the one a story would have chosen: `dx dy` puts its place there.
      if (what === 'at') engine.move(p, content.stories.need(key), { x: p.pos.x + Number(more[0]), y: p.pos.y + Number(more[1]), level: p.pos.level });
      if (what === 'done') engine.life(p).done[key] = more;
      const at = what === 'go' ? engine.life(p).run[key]?.at : undefined;
      if (at) void ctx.players.teleport(p, at);
      if (what === 'forget') {
        delete engine.life(p).run[key];
        delete engine.life(p).done[key];
      }
      if (what === 'fragment') engine.gainFragment(p, content.fragments.need(key));
      if (what === 'standing') engine.changeStanding(p, key, Number(more[0]));
      if (what === 'npc') spawn(content.characters.need(key), { ...p.pos, x: p.pos.x + 2 });
      if (what === 'fact') engine.happened(p, key, { player: p.id, ...(JSON.parse(more[0] ?? '{}') as object) });
      ctx.touch(p);
    });
  },
};
