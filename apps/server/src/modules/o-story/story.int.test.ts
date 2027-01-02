import { content } from '@bml/content';
import { type I18nText, type Pos, type ServerMessages, type Vec, ZONE_TILES, dayFraction, distance, lonLatToTile, zoneIdAt } from '@bml/shared';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { CITIES } from '../j-director/service.ts';
import type { Life } from './engine.ts';

let game: Game;
let ctx: [ServerContext, ServerContext];
const item = (key: string): number => content.items.need(key).id;
const id = (key: string): number => content.stories.need(key).id;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const middle = (zx: number, zy = 5500): Vec => ({ x: zx * ZONE_TILES + 200.5, y: zy * ZONE_TILES + 200.5 });
const life = (c: TestClient): Life => {
  for (const x of ctx) {
    const p = x.players.get(c.id);
    if (p) return x.data<Life>(p, () => ({ run: {}, done: {}, standing: {}, memory: [], fragments: [], again: {} }));
  }
  throw new Error('nobody has him');
};
const notes = (c: TestClient): I18nText[] => c.log.filter((m) => m.name === 'notebook.entry').map((m) => (m.data as ServerMessages['notebook.entry']).text);
const noted = (c: TestClient, key: string, ms?: number): Promise<I18nText> => c.until(key, () => notes(c).find((t) => t.key === key), ms);
const last = <K extends keyof ServerMessages>(c: TestClient, name: K): ServerMessages[K] | undefined => c.log.findLast((m) => m.name === name)?.data as ServerMessages[K] | undefined;
const asks = (c: TestClient, story: string, step: string): Promise<unknown> => c.until(`${story} asks`, () => last(c, 'story.choices')?.list.some((s) => s.story === id(story) && s.step === step));
const offered = (c: TestClient, story: string): string[] => last(c, 'story.choices')?.list.find((s) => s.story === id(story))?.choices.map((x) => x.key) ?? [];
/** What he sees of this structure: the client of the tests does not keep what things are. */
const sees = (c: TestClient, structure: string): number | undefined => [...c.entities.keys()].find((i) => ctx.some((x) => x.entities.get(i)?.def === content.structures.need(structure).id));
const choose = (c: TestClient, story: string, step: string, choice: string): void => c.send('story.choose', { story: id(story), step, choice });
/** Things are given and the notebook is told at once: one turn of the server is enough. */
const settled = async (c: TestClient): Promise<void> => {
  await c.command('weather', 'clear', 0);
  await wait(300);
};
const goTo = async (c: TestClient, at: Vec): Promise<void> => {
  await c.command('tp', at.x, at.y);
  await c.until('there', () => distance(c.pos, at) < 30 && c.entities.has(c.id), 30_000);
};
const placed = (c: TestClient, story: string): Promise<Pos> => c.until('a place', () => (life(c).run[story]?.placed === life(c).run[story]?.step ? life(c).run[story]?.at : undefined), 30_000);

/** The first receiver as the notebook tells it: a workbench, and what the poles and the stones of the roadside give. */
async function makeReceiver(c: TestClient): Promise<void> {
  const cost = Object.entries({ wood: 9, stone: 4, cord: 3, stick: 1, 'flint-knife': 1, 'old-cable': 5, handset: 1, galena: 1, 'scrap-iron': 1 });
  for (const [key, qty] of cost) await c.command('give', item(key), qty);
  await c.until('the materials', () => cost.every(([key, qty]) => c.count(item(key)) >= qty));
  const craft = async (key: string, made: string, times = 1, station?: number): Promise<void> => {
    const had = c.count(item(made));
    c.send('craft.queue', { recipe: content.recipes.need(key).id, times, ...(station !== undefined && { station }) });
    if (station !== undefined) {
      await c.until('made at the bench', () => last(c, 'craft.state')?.station === station && last(c, 'craft.state')!.done.length > 0);
      c.send('craft.collect', { station });
    }
    await c.until(made, () => c.count(item(made)) > had && (station !== undefined || !last(c, 'craft.state')?.jobs.length));
  };
  await c.command('clock', 30);
  await craft('copper-wire', 'copper-wire', 5);
  for (const [key, made] of [['earphone', 'earphone'], ['wooden-coil', 'tuning-coil'], ['crystal-detector', 'crystal-detector'], ['long-wire-antenna', 'long-wire-antenna'], ['split-planks', 'plank']] as const) await craft(key, made);
  const bench = content.structures.need('workbench').id;
  const placed = (): number | undefined => sees(c, 'workbench');
  for (const [dx, dy] of [[2, 0], [-3, 0], [0, 2], [0, -2]] as const) {
    if (placed() !== undefined) break;
    c.send('build.place', { structure: bench, x: Math.floor(c.pos.x) + dx, y: Math.floor(c.pos.y) + dy, rot: 0 });
    await wait(1000);
  }
  const station = await c.until('the workbench', placed);
  c.send('container.open', { entity: station });
  await craft('crystal-receiver', 'crystal-receiver', 1, station);
  await c.command('clock', 1);
}

beforeAll(async () => {
  game = await startGame('story', 2, { BML_ZONE_IDLE_MS: '2000' });
  ctx = [createContext(game.cores[0]!, 'o-story'), createContext(game.cores[1]!, 'o-story')];
}, 60_000);
afterAll(async () => {
  await game.stop();
});

test('the first hour: a night, a set, the Carrier, a voice, a box, an answer', async () => {
  const ada = await TestClient.guest(game.ports[0]!, middle(8400), 'Ada');
  await ada.command('weather', 'clear', 0);
  // Nobody begins with a receiver.
  await ada.until('the bag', () => ada.count(item('wood')) > 0);
  expect([...ada.containers.values()].flatMap((c) => c.slots).filter((s) => s && content.items.byId(s.item)?.readouts?.includes('dial'))).toEqual([]);
  // Morning, whatever the hour the world began.
  await ada.command('clock', 1, Math.ceil(((1.4 - dayFraction(ctx[0].clock.now(), ada.pos.x)) % 1) * 120));
  await wait(500);
  await ada.command('story', 'forget', 'first-night');
  expect((await noted(ada, 'story.first-night.dusk')).params).toEqual([]);
  // Half a day later, night; another half, morning.
  await ada.command('clock', 1, 60);
  await noted(ada, 'story.first-night.night');
  await ada.command('clock', 1, 60);
  await noted(ada, 'story.first-night.wire');
  await makeReceiver(ada);
  await noted(ada, 'story.first-night.carrier');
  const set = async (band: string, speaks = false): Promise<number> => (await ada.until('the set', () => last(ada, 'radio.nodes')?.nodes.find((n) => n.band === band && n.txPower > 0 === speaks))).id;
  const crystal = await set('crystal');
  ada.send('radio.tune', { node: crystal, band: 'crystal', freq: 150 });
  await noted(ada, 'story.first-night.voice', 60_000);
  ada.send('radio.tune', { node: crystal, band: 'crystal', freq: 1010 });
  const relay = await noted(ada, 'story.first-night.relay', 90_000);
  // A side of the sky and a length of walk, and nothing that could be drawn on a map.
  expect(relay.params.map((p) => [p.key, p.value.t])).toEqual([['dir', 'key'], ['far', 'key']]);
  const at = await placed(ada, 'first-night');
  expect(distance(at, ada.pos)).toBeGreaterThan(50);
  await goTo(ada, at);
  await asks(ada, 'first-night', 'answer');
  const box = await ada.until('the box', () => sees(ada, 'watch-relay'));
  expect(box).toBeTruthy();
  choose(ada, 'first-night', 'answer', 'knock');
  await ada.until('the quartz', () => ada.count(item('quartz-oscillator')) === 1);
  // The same answer once more, and another one: nothing.
  choose(ada, 'first-night', 'answer', 'knock');
  choose(ada, 'first-night', 'answer', 'name');
  await settled(ada);
  expect(ada.count(item('quartz-oscillator'))).toBe(1);
  expect(life(ada).standing).toMatchObject({ tuners: 5 });
  expect(life(ada).standing.watchers).toBeUndefined();
  await ada.command('give', item('vhf-handheld'), 1);
  const vhf = await set('vhf', true);
  ada.send('radio.tune', { node: vhf, band: 'vhf', freq: 145_220 });
  await wait(1500);
  ada.send('radio.send', { node: vhf, ref: 1, to: { t: 'clear' }, text: 'Petite Ourse, je vous reçois' });
  await noted(ada, 'story.first-night.end', 30_000);
  expect(life(ada).done['first-night']).toEqual(['knock']);
  await ada.close();
}, 400_000);

test('nothing is given on the word of the client, nor twice, nor from afar', async () => {
  const bob = await TestClient.guest(game.ports[0]!, middle(8420), 'Bob');
  await bob.command('story', 'done', 'first-night', 'knock');
  // Not asked, not begun, not a step, not a choice.
  for (const [s, step, c] of [['tusker', 's1', 'ask'], ['oven', 's3', 'sell'], ['first-night', 'answer', 'name']] as const) choose(bob, s, step, c);
  await settled(bob);
  expect(life(bob).standing).toEqual({});
  await bob.command('story', 'start', 'bus-stop');
  await noted(bob, 'story.bus-stop.s1');
  choose(bob, 'bus-stop', 's3', 'sign');
  await bob.command('give', item('plank'), 3);
  await bob.command('give', item('nails'), 4);
  const at = await placed(bob, 'bus-stop');
  await goTo(bob, at);
  await asks(bob, 'bus-stop', 's3');
  // He leaves with the planks: what is laid down there is laid down there.
  await goTo(bob, { x: at.x + 60, y: at.y });
  choose(bob, 'bus-stop', 's3', 'bench');
  await bob.next('toast', (t) => t.text.key === 'story.notThere');
  expect(bob.count(item('plank'))).toBe(3);
  await goTo(bob, at);
  const eve = await TestClient.guest(game.ports[1]!, { x: at.x + 3, y: at.y + 3 }, 'Eve');
  choose(bob, 'bus-stop', 's3', 'bench');
  choose(bob, 'bus-stop', 's3', 'bench');
  await noted(bob, 'story.bus-stop.bench.end');
  // What one decides, the other sees.
  await eve.until('the bench', () => sees(eve, 'road-bench') !== undefined && sees(eve, 'sign-route') === undefined);
  await settled(bob);
  expect(bob.count(item('plank'))).toBe(0);
  expect(life(bob).standing.gleaners).toBe(6);
  await Promise.all([bob.close(), eve.close()]);
}, 120_000);

test('a story survives a death, a border, a disconnection and a restart of the whole game', async () => {
  let cleo = await TestClient.guest(game.ports[0]!, middle(8440), 'Cléo');
  const { token } = cleo;
  await cleo.command('story', 'done', 'first-night', 'name');
  await cleo.command('story', 'start', 'goat');
  await cleo.command('give', item('hay'), 5);
  await cleo.command('give', item('rope'), 1);
  const at = await placed(cleo, 'goat');
  await cleo.command('story', 'fact', 'player.died');
  expect(life(cleo).run.goat).toMatchObject({ step: 's2', at });
  // Another process, and back.
  const from = game.cores[0]!.world.players.has(cleo.id) ? 0 : 1;
  await goTo(cleo, middle(8441));
  await cleo.until('another process', () => game.cores[1 - from]!.world.players.has(cleo.id) || game.cores[from]!.world.players.has(cleo.id));
  expect(life(cleo).run.goat).toMatchObject({ step: 's2', at });
  await cleo.close();
  await wait(1500);
  cleo = await TestClient.resume(game.ports[1]!, token);
  expect(life(cleo).run.goat).toMatchObject({ step: 's2', at });
  await goTo(cleo, at);
  await asks(cleo, 'goat', 's3');
  choose(cleo, 'goat', 's3', 'lead');
  await cleo.until('the tallow', () => cleo.count(item('tallow')) === 6);
  await ctx[0].flush();
  await ctx[1].flush();
  // One row holds the story and another the bag, written together: neither says more than the other.
  const { rows } = await game.cores[0]!.db.query<{ data: Record<string, Life> }>('SELECT data FROM players WHERE id = $1', [cleo.id]);
  expect(rows[0]!.data['o-story']!.done.goat).toEqual(['lead']);
  await cleo.close();
  await game.cores[1]!.stop();
  await game.start(1);
  ctx[1] = createContext(game.cores[1]!, 'o-story');
  cleo = await TestClient.resume(game.ports[1]!, token);
  expect(life(cleo).done.goat).toEqual(['lead']);
  expect(cleo.count(item('tallow'))).toBe(6);
  choose(cleo, 'goat', 's3', 'free');
  await settled(cleo);
  expect(cleo.count(item('tallow'))).toBe(6);
  cleo.send('notebook.read', {});
  const book = await cleo.next('notebook');
  expect(book.entries.map((e) => e.text.key).slice(0, 3)).toEqual(['story.goat.lead.end', 'story.goat.s3', 'story.goat.s2']);
  await cleo.close();
}, 120_000);

test('two people do one step together, and a page of the Register needs them both', async () => {
  const home = middle(8460);
  const dan = await TestClient.guest(game.ports[0]!, home, 'Dan');
  const emi = await TestClient.guest(game.ports[1]!, { x: home.x + 2, y: home.y }, 'Emi');
  for (const c of [dan, emi]) await c.command('story', 'done', 'first-night', 'name');
  await dan.command('story', 'start', 'school-mast');
  const at = await placed(dan, 'school-mast');
  await goTo(dan, at);
  await wait(2500);
  // Alone, nothing moves.
  expect(life(dan).run['school-mast']!.step).toBe('s1');
  await goTo(emi, { x: at.x + 1, y: at.y });
  await Promise.all([asks(dan, 'school-mast', 's2'), asks(emi, 'school-mast', 's2')]);
  choose(dan, 'school-mast', 's2', 'cut');
  choose(emi, 'school-mast', 's2', 'keep');
  await Promise.all([noted(dan, 'story.school-mast.cut.end'), noted(emi, 'story.school-mast.keep.end')]);
  expect(life(dan).standing).toMatchObject({ mutes: -1, tuners: -8 });
  expect(life(emi).standing).toMatchObject({ tuners: 9, mutes: -18 });

  const [north, south] = ['the-fall-north', 'the-fall-south'].map((k) => content.fragments.need(k).id) as [number, number];
  await dan.command('story', 'fragment', 'the-fall-north');
  await emi.command('story', 'fragment', 'the-fall-south');
  for (const [c, half] of [[dan, north], [emi, south]] as const) await c.until('half a page', () => last(c, 'fragment.list')?.list.some((f) => f.fragment === half && !f.readable));
  // One does not lay down a page one does not hold.
  dan.send('fragment.combine', { player: emi.id, mine: south, theirs: north });
  dan.send('fragment.combine', { player: emi.id, mine: north, theirs: south });
  const ask = await emi.next('fragment.asked');
  expect(ask).toMatchObject({ player: dan.id, mine: north, theirs: south });
  emi.send('fragment.answer', { player: dan.id, accept: true });
  emi.send('fragment.answer', { player: dan.id, accept: true });
  for (const c of [dan, emi]) await c.until('the whole page', () => last(c, 'fragment.list')?.list.filter((f) => f.readable).length === 2);
  await Promise.all([dan.close(), emi.close()]);
}, 120_000);

test('the other half arrives by the mesh, and somebody who leaves the game leaves no note behind', async () => {
  const home = middle(8470);
  const lea = await TestClient.guest(game.ports[0]!, home, 'Léa');
  const max = await TestClient.guest(game.ports[0]!, { x: home.x + 200, y: home.y }, 'Max');
  const sets: number[] = [];
  for (const c of [lea, max]) {
    await c.command('give', item('mesh-companion'), 1);
    sets.push((await c.until('the set', () => last(c, 'radio.nodes')?.nodes.find((n) => n.role === 'companion'))).id);
  }
  await lea.command('story', 'fragment', 'the-fall-north');
  await max.command('story', 'fragment', 'the-fall-south');
  const north = content.fragments.need('the-fall-north').id;
  await wait(1500);
  max.send('radio.advert', { node: sets[1]!, flood: false });
  const contact = await lea.until('the contact', () => last(lea, 'radio.contacts')?.list.find((c) => c.role === 'companion'), 30_000);
  // Nobody of that name, then a page one does not hold: nothing leaves.
  lea.send('fragment.share', { fragment: north, to: { t: 'radio', node: 0, callsign: 'Personne' } });
  lea.send('fragment.share', { fragment: content.fragments.need('soap').id, to: { t: 'radio', node: 0, callsign: contact.callsign } });
  lea.send('fragment.share', { fragment: north, to: { t: 'radio', node: 0, callsign: contact.callsign } });
  await max.until('a whole page', () => last(max, 'fragment.list')?.list.filter((f) => f.readable).length === 2, 60_000);
  expect(life(max).fragments.toSorted()).toEqual(['the-fall-north', 'the-fall-south']);
  expect(life(lea).fragments).toEqual(['the-fall-north']);
  await ctx[0].flush();
  await ctx[1].flush();
  const kept = async (c: TestClient): Promise<number> => (await game.cores[0]!.db.query('SELECT 1 FROM story_notes WHERE player_id = $1', [c.id])).rowCount!;
  expect(await kept(max)).toBeGreaterThan(0);
  await ctx[0].service('story').call('forget', { player: max.id });
  expect([await kept(max), (await kept(lea)) > 0]).toEqual([0, true]);
  await Promise.all([lea.close(), max.close()]);
}, 120_000);

test('a region leaves one half of a page, and its neighbour the other', async () => {
  const fay = await TestClient.guest(game.ports[0]!, middle(8488, 5496), 'Fay');
  const gus = await TestClient.guest(game.ports[0]!, middle(8488 + 16, 5496), 'Gus');
  for (const c of [fay, gus]) {
    await c.command('story', 'done', 'first-night', 'name');
    await c.command('story', 'start', 'two-halves');
    await goTo(c, await placed(c, 'two-halves'));
    await c.until('a half', () => life(c).fragments.length === 1);
  }
  expect([...life(fay).fragments, ...life(gus).fragments].toSorted()).toEqual(['the-fall-north', 'the-fall-south']);
  await Promise.all([fay.close(), gus.close()]);
}, 120_000);

// Before anybody calls Marthe elsewhere by hand: she is in one place only.
test('the way is said again as he walks, something marks the place, and an answer opens with what it asks for', async () => {
  const zoe = await TestClient.guest(game.ports[0]!, middle(8600), 'Zoé');
  await zoe.command('story', 'done', 'first-night', 'name');
  await zoe.command('story', 'start', 'goat');
  await zoe.command('give', item('hay'), 5);
  await placed(zoe, 'goat');
  const from = { ...zoe.pos };
  await zoe.command('story', 'at', 'goat', 150, 0);
  const way = (): string[] => last(zoe, 'story.choices')?.list.flatMap((s) => s.choices.filter((c) => c.key === 'way').flatMap((c) => c.text.params.map((p) => String(p.value.v)))) ?? [];
  await zoe.until('the way', () => way().join() === 'story.dir.e,story.far.2,sign.goat');
  // A little further, the words still hold; half-way, they no longer do.
  await goTo(zoe, { x: from.x + 110, y: from.y + 10 });
  await zoe.until('nearer', () => way()[1] === 'story.far.1');
  const seen = (): number | undefined => sees(zoe, 'sign-goat');
  await zoe.until('the goat', () => seen() !== undefined);
  // Gone past it: he asks, and it is behind him.
  await goTo(zoe, { x: from.x + 185, y: from.y });
  choose(zoe, 'goat', 's2', 'way');
  await zoe.until('behind', () => way()[0] === 'story.dir.w');
  await goTo(zoe, { x: from.x + 150, y: from.y + 4 });
  await asks(zoe, 'goat', 's3');
  expect(offered(zoe, 'goat')).toEqual(['free', 'tell']);
  choose(zoe, 'goat', 's3', 'lead');
  expect((await zoe.next('toast', (t) => t.text.key === 'story.missing')).text.params).toEqual([{ key: 'item', value: { t: 'item', v: item('rope') } }]);
  await zoe.command('give', item('rope'), 1);
  await zoe.until('he may lead her', () => offered(zoe, 'goat').includes('lead'));
  const at = ctx.find((c) => c.entities.get(seen()!) && !c.entities.get(seen()!)!.ghost)!;
  const me = { id: zoe.id, player: zoe.id };
  expect(at.allowed('attack', me, at.entities.get(seen()!)!)).toBe('story.notYours');
  choose(zoe, 'goat', 's3', 'lead');
  await noted(zoe, 'story.goat.lead.end');
  await zoe.until('she is gone', () => seen() === undefined);
  await zoe.close();
}, 90_000);

test('what is done across a border counts, and begins a story where it was done', async () => {
  const kai = await TestClient.guest(game.ports[0]!, middle(8620), 'Kaï');
  await kai.command('story', 'done', 'first-night', 'name');
  await settled(kai);
  const away = ctx.find((c) => !c.players.get(kai.id))!;
  const at = { ...middle(8621), level: 0 };
  away.events.emit('mob.killed', { mob: 'old-tusker', boss: true, killer: kai.id, at });
  await asks(kai, 'tusker', 's1');
  expect(life(kai).run.tusker!.at).toEqual(at);
  // What he lays down there is there, and not at home.
  choose(kai, 'tusker', 's1', 'bury');
  await kai.next('toast', (t) => t.text.key === 'story.notThere');
  const foe = content.mobs.list.find((m) => m.faction && content.factions.get(m.faction));
  if (foe) {
    const before = life(kai).standing[foe.faction!] ?? content.factions.need(foe.faction!).start;
    away.events.emit('mob.killed', { mob: foe.key, boss: false, killer: kai.id, at });
    await kai.until('they have heard', () => life(kai).standing[foe.faction!] === before - 3);
  }
  await kai.close();
}, 60_000);

test('the notebook is read in the order of the days, whatever the process that wrote it', async () => {
  const noa = await TestClient.guest(game.ports[0]!, middle(8640), 'Noa');
  await settled(noa);
  // The later the note, the lower its number.
  for (let i = 0; i < 70; i++) await game.cores[0]!.db.query('INSERT INTO story_notes (id, player_id, at, text) VALUES ($1, $2, $3, $4)', [9_000_000_000 - i, noa.id, 1_000_000 + Math.floor(i / 2), { key: `n${i}`, params: [] }]);
  await game.cores[0]!.db.query("DELETE FROM story_notes WHERE player_id = $1 AND text->>'key' LIKE 'story%'", [noa.id]);
  noa.send('notebook.read', {});
  const first = await noa.next('notebook');
  noa.send('notebook.read', { before: first.entries.at(-1)!.id });
  const second = await noa.next('notebook');
  const all = [...first.entries, ...second.entries].filter((e) => e.text.key.startsWith('n'));
  expect(all.map((e) => e.at)).toEqual(all.map((e) => e.at).toSorted((a, b) => b - a));
  expect(new Set(all.map((e) => e.id)).size).toBe(70);
  expect([first.more, second.more]).toEqual([true, false]);
  await noa.close();
}, 60_000);

test('on his own land, one clears what a story left; a passer-by does not', async () => {
  const uma = await TestClient.guest(game.ports[0]!, middle(8660), 'Uma');
  const vic = await TestClient.guest(game.ports[0]!, { x: uma.pos.x + 1, y: uma.pos.y + 2 }, 'Vic');
  await settled(uma);
  const at = ctx.find((c) => c.players.get(uma.id))!;
  const p = at.players.get(uma.id)!;
  const spot = { ...p.pos, x: p.pos.x + 3 };
  const cairn = at.entities.spawn({ kind: 'structure', def: content.structures.need('cairn').id, pos: spot, comps: { hp: { now: 200, max: 200 }, build: { rot: 0, tier: 1, decay: 0, access: 'everyone' } } })!;
  const box = at.entities.spawn({ kind: 'structure', def: content.structures.need('watch-relay').id, pos: { ...spot, y: spot.y + 2 }, comps: { hp: { now: 200, max: 200 } } })!;
  expect(at.allowed('structure.remove', p, cairn)).toBe('story.notYours');
  const refused = async (c: TestClient, entity: number, why: string): Promise<void> => {
    c.log = c.log.filter((m) => m.name !== 'toast');
    c.send('build.remove', { entity });
    expect((await c.next('toast')).text.key).toBe(why);
    expect(at.entities.get(entity)).toBeDefined();
  };
  await refused(uma, cairn.id, 'build.notYours');
  const post = at.entities.spawn({ kind: 'structure', def: content.structures.need('claim-post').id, pos: { ...p.pos, x: p.pos.x - 3 }, comps: { hp: { now: 200, max: 200 }, build: { rot: 0, tier: 1, decay: 0, access: 'owner', owner: vic.id } } })!;
  await uma.until('the claim', () => at.ask('claim', cairn.pos)?.owner === vic.id);
  await refused(uma, cairn.id, 'build.notYours');
  at.entities.set(post, { build: { ...post.comps.build!, owner: uma.id } });
  await refused(vic, cairn.id, 'build.notYours');
  await refused(uma, box.id, 'story.notYours');
  // Nobody paid for it: it gives nothing back.
  const before = uma.count(item('stone'));
  uma.send('build.remove', { entity: cairn.id });
  await uma.until('cleared', () => at.entities.get(cairn.id) === undefined);
  expect(uma.count(item('stone'))).toBe(before);
  await Promise.all([uma.close(), vic.close()]);
}, 60_000);

test('a character lives in his town from the day somebody comes near it', async () => {
  const pia = await TestClient.guest(game.ports[0]!, lonLatToTile({ lon: 4.87, lat: 50.46 }), 'Pia');
  const home = await pia.until('the home of Marthe', () => ctx[0].replica('storyHome').get('marthe'), 30_000);
  expect(ctx[1].replica('storyHome').get('yuna')).toBeUndefined();
  await goTo(pia, home.at);
  await pia.until('Marthe', () => [...pia.entities.values()].some((e) => e.kind === 'npc' && e.comps.name === 'Marthe'), 30_000);
  await pia.close();
}, 90_000);

test('somebody in the flesh: he opens up, remembers, is paid once, and shuts the door on his enemies', async () => {
  const hal = await TestClient.guest(game.ports[0]!, middle(8500), 'Hal');
  await hal.command('story', 'done', 'first-night', 'name');
  await hal.command('story', 'npc', 'marthe');
  const [npc] = await hal.until('Marthe', () => [...hal.entities].find(([, e]) => e.kind === 'npc'));
  hal.send('dialogue.open', { npc });
  expect(await hal.next('dialogue.line')).toMatchObject({ line: 'hello', text: { key: 'who.marthe.hello' } });
  hal.send('dialogue.choose', { npc, line: 'hello', choice: 'give-flour' });
  await settled(hal);
  expect(life(hal).memory).toEqual(['marthe:met']);
  hal.send('dialogue.choose', { npc, line: 'hello', choice: 'sister' });
  await hal.next('dialogue.line', (l) => l.text.key === 'who.marthe.sister');
  await hal.command('give', item('flour'), 12);
  hal.send('dialogue.open', { npc });
  const again = await hal.next('dialogue.line', (l) => l.line === 'again');
  expect(again.choices.find((c) => c.key === 'give-flour')?.text.params).toEqual([{ key: 'item', value: { t: 'item', v: item('flour') } }, { key: 'qty', value: { t: 'number', v: 6 } }]);
  hal.send('dialogue.choose', { npc, line: 'again', choice: 'give-flour' });
  hal.send('dialogue.choose', { npc, line: 'again', choice: 'give-flour' });
  await hal.next('dialogue.line', (l) => l.text.key === 'who.marthe.thanks');
  await hal.until('the flour', () => hal.count(item('flour')) === 6);
  // She has something to ask, to his face.
  hal.send('dialogue.choose', { npc, line: 'thanks', choice: 'offer' });
  await noted(hal, 'story.oven.s1');
  await hal.command('story', 'standing', 'tuners', -100);
  hal.send('dialogue.open', { npc });
  await hal.next('dialogue.line', (l) => l.line === 'cold');
  // Nobody hurts her.
  const core = game.cores.find((c) => c.world.players.has(hal.id))!;
  const at = createContext(core, 'o-story');
  expect(at.allowed('attack', { id: hal.id, player: hal.id }, at.entities.get(npc)!)).toBe('story.spared');
  expect(at.ask('standing', { player: hal.id, faction: 'tuners' })).toBeLessThan(-90);
  await hal.close();
}, 60_000);

test('requests say what is true, and stop when it is not', async () => {
  const ivy = await TestClient.guest(game.ports[0]!, middle(8520), 'Ivy');
  await ivy.command('story', 'done', 'first-night', 'name');
  await ivy.command('give', item('vhf-handheld'), 1);
  const relay = await ivy.until('a relay', () => [...ctx[0].replica('storyRelay').values()].find((r) => distance(r.at, ivy.pos) < 1500), 30_000);
  expect(relay.dry).toBe(false);
  await ivy.command('story', 'start', 'silent-relay');
  // Nothing of the kind: it is dropped.
  await noted(ivy, 'story.request.over');
  await ivy.command('story', 'dry');
  await ivy.until('dry', () => ctx[0].replica('storyRelay').get(relay.zone)?.dry);
  await ivy.command('story', 'start', 'silent-relay');
  await ivy.command('give', item('voltaic-pile'), 2);
  await goTo(ivy, await placed(ivy, 'silent-relay'));
  await asks(ivy, 'silent-relay', 's3');
  choose(ivy, 'silent-relay', 's3', 'tend');
  await ivy.until('alive again', () => ctx[0].replica('storyRelay').get(relay.zone)?.dry === false);
  // Another one, five cells away, while this one is well: he is sent there, and no new box is planted under his feet.
  const before = [...ctx[0].replica('storyRelay').values()].length;
  const far = middle(8525);
  await ctx[0].service('story').call('relay', { zone: zoneIdAt(far.x, far.y), at: far });
  const other = zoneIdAt(far.x, far.y);
  ctx[1].mail({ service: 'story' }, 'story.tend', { at: far, dry: true });
  await ivy.until('the other is dry', () => ctx[0].replica('storyRelay').get(other)?.dry);
  // What becomes of the box is in the database with everything else.
  const written = async (): Promise<number> => {
    await Promise.all(game.cores.map((c) => c.persistence.flush()));
    return Number((await game.cores[0]!.db.query<{ tended_at: string }>('SELECT tended_at FROM story_relays WHERE zone_id = $1', [other])).rows[0]!.tended_at);
  };
  expect(await written()).toBeLessThan(ctx[0].clock.now() - 60 * 60_000);
  await ivy.command('give', item('voltaic-pile'), 2);
  await ivy.command('story', 'forget', 'silent-relay');
  await ivy.command('story', 'start', 'silent-relay');
  const there = await placed(ivy, 'silent-relay');
  expect(distance(there, far)).toBeLessThan(5);
  await goTo(ivy, there);
  await asks(ivy, 'silent-relay', 's3');
  choose(ivy, 'silent-relay', 's3', 'tend');
  await ivy.until('both alive', () => ctx[0].replica('storyRelay').get(other)?.dry === false);
  expect([...ctx[0].replica('storyRelay').values()]).toHaveLength(before + 1);
  expect(await written()).toBeGreaterThan(ctx[0].clock.now() - 60 * 60_000);
  expect(life(ivy).done['silent-relay']).toBeUndefined();
  await ivy.close();
}, 90_000);

test('thirty boxes that wake up together learn to speak one after the other', async () => {
  const said: { zone: number; at: number }[] = [];
  const spies = game.cores.map((c) => {
    const real = c.bus.broadcast.bind(c.bus);
    return vi.spyOn(c.bus, 'broadcast').mockImplementation((kind, data) => {
      if (kind === 'lot:story.said') said.push({ zone: (data as { zone: number }).zone, at: performance.now() });
      real(kind, data);
    });
  });
  const spots = Array.from({ length: 30 }, (_, i) => middle(8690 + (i % 6) * 3, 5490 + Math.floor(i / 6) * 3));
  const boxes = new Set<number>();
  for (const at of spots) {
    await ctx[0].service('story').call('relay', { zone: zoneIdAt(at.x, at.y), at });
    boxes.add(zoneIdAt(at.x, at.y));
  }
  const ear = middle(8697, 5496);
  const began = performance.now();
  for (let i = 0; i < 8; i++) {
    ctx[0].service('story').cast('listen', { zone: zoneIdAt(ear.x, ear.y), player: 1, wanted: [] });
    await wait(1000);
  }
  for (const s of spies) s.mockRestore();
  const heard = said.filter((x) => boxes.has(x.zone) && x.at > began);
  expect(new Set(heard.map((x) => x.zone)).size).toBeGreaterThanOrEqual(5);
  for (const { at } of heard) expect(heard.filter((x) => x.at >= at && x.at < at + 900).length).toBeLessThanOrEqual(1);
}, 60_000);

test('chapters open for everybody when cities are linked, and the last one is a vote of stations, not of accounts', async () => {
  const heard: string[][] = [[], []];
  ctx.forEach((c, i) => c.events.on('chapter.opened', ({ chapter }) => heard[i]!.push(chapter)));
  const home = middle(8540);
  const keeps = (): number => game.cores.findIndex((c) => c.services.running().some((s) => s.name === 'story'));
  await expect.poll(keeps, { timeout: 20_000 }).toBeGreaterThanOrEqual(0);
  const host = keeps();
  const jon = await TestClient.guest(game.ports[1 - host]!, home, 'Jon');
  await jon.until('the first chapter', () => last(jon, 'chapter.state')?.chapters[0]?.state === 'open');
  // Two towns of lot J speak again, and somebody lays a cable between them.
  const towns = ['Bruxelles', 'Namur'].map((name) => CITIES.find((c) => c.name === name)!);
  for (const { pos: at } of towns) ctx[0].service('director').cast('director.test', { what: 'repair', args: [], at });
  await jon.until('both repaired', () => towns.every((c) => ctx[0].replica('j-director.station').get(c.id)?.on));
  await ctx[0].flush();
  await ctx[1].flush();
  const cityNodes = (await game.cores[0]!.db.query<{ node_id: string }>('SELECT node_id FROM cities WHERE id = ANY($1)', [towns.map((c) => c.id)])).rows.map((r) => Number(r.node_id));
  const cable = (a: number, b: number): void => ctx[0].service('radio').cast('cable.set', { id: ctx[0].newId(), a, b });
  cable(cityNodes[0]!, cityNodes[1]!);
  await jon.until('both linked', () => towns.every((c) => ctx[0].replica('city').get(c.id)?.connected), 40_000);
  await noted(jon, 'story.chapter.opened');
  await jon.until('the second chapter', () => last(jon, 'chapter.state')?.chapters.slice(0, 3).map((c) => c.state).join() === 'done,open,closed');
  await jon.until('both processes', () => heard.every((h) => h.includes('carrier')));
  await jon.command('story', 'cities', 15);
  await jon.until('the fifth', () => last(jon, 'chapter.state')?.chapters[4]?.state === 'open', 30_000);
  // The last one waits for a whole day and night.
  await wait(2500);
  expect(last(jon, 'chapter.state')!.chapters[5]!.state).toBe('closed');
  // And for a storm of the sky of lot J.
  await jon.command('director', 'event', 'solar-storm');
  const stormy = async (): Promise<unknown> => {
    await Promise.all(game.cores.map((c) => c.persistence.flush()));
    return (await game.cores[0]!.db.query("SELECT held_storm FROM story_chapters WHERE key = 'choice'")).rows[0]?.held_storm;
  };
  await expect.poll(stormy, { timeout: 15_000 }).toBe(true);
  await jon.command('director', 'end', 'solar-storm');
  await jon.command('clock', 1, 60);
  await wait(1500);
  // Half-way through, whoever keeps the chapters changes: the night is not begun again.
  await Promise.all(game.cores.map((c) => c.persistence.flush()));
  const since = async (): Promise<unknown> => (await game.cores[0]!.db.query("SELECT held_since FROM story_chapters WHERE key = 'choice'")).rows[0]?.held_since;
  const held = await since();
  expect(Number(held)).toBeGreaterThan(0);
  await game.cores[host]!.stop();
  await game.start(host);
  ctx[host] = createContext(game.cores[host]!, 'o-story');
  await jon.command('story', 'cities', 15);
  await wait(3000);
  await Promise.all(game.cores.map((c) => c.persistence.flush()));
  expect(await since()).toBe(held);
  await jon.command('clock', 1, 65);
  await jon.until('the choice', () => last(jon, 'chapter.state')?.chapters[5]?.state === 'open', 30_000);

  const chapter = content.chapters.need('choice');
  const build = async (c: TestClient, dx: number): Promise<number> => {
    const before = new Set(c.entities.keys());
    await c.command('radio.test', 'place', 'repeater', dx, 0);
    return c.until('a repeater', () => [...c.entities].find(([i, e]) => !before.has(i) && e.kind === 'structure')?.[0]);
  };
  const [one, two] = [await build(jon, 1), await build(jon, 2)];
  const kim = await TestClient.guest(game.ports[0]!, { x: home.x, y: home.y + 2 }, 'Kim');
  // Not hers, not a station, not an option.
  kim.send('chapter.vote', { chapter: chapter.id, option: 'keep', node: one });
  await kim.next('toast', (t) => t.text.key === 'story.noStation');
  jon.send('chapter.vote', { chapter: chapter.id, option: 'burn', node: one });
  await jon.next('toast', (t) => t.text.key === 'story.voteRefused');
  // A station counts once it is part of the network of the towns.
  jon.log = jon.log.filter((m) => m.name !== 'toast');
  jon.send('chapter.vote', { chapter: chapter.id, option: 'keep', node: await build(jon, 3) });
  await jon.next('toast', (t) => t.text.key === 'story.voteRefused');
  for (const node of [one, two]) cable(node, cityNodes[0]!);
  const read = ctx.map((c) => vi.spyOn(c.db, 'query'));
  for (const node of [one, two]) {
    jon.send('chapter.vote', { chapter: chapter.id, option: 'keep', node });
    await jon.next('toast', (t) => t.text.key === 'story.voted');
  }
  // The same station ten times over: it has spoken, and nobody else pays for it.
  for (let i = 0; i < 10; i++) jon.send('chapter.vote', { chapter: chapter.id, option: i % 2 ? 'keep' : 'relight', node: one });
  await jon.next('toast', (t) => t.text.key === 'story.voteSoon');
  // Two stations in one cell are one place.
  await jon.until('one voice', () => last(jon, 'chapter.state')?.chapters[5]?.vote?.stations === 1);
  expect(read.flatMap((q) => q.mock.calls).filter(([sql]) => String(sql).includes('FROM story_votes WHERE player_id'))).toEqual([]);
  expect(last(jon, 'chapter.state')!.chapters[5]!.vote).toMatchObject({ mine: 'keep', shares: [{ option: 'relight', percent: 0 }, { option: 'keep', percent: 100 }] });
  // Too few stations: the days go by and nothing is decided.
  await jon.command('clock', 1, 85 * 24 * 60);
  await wait(11_500);
  expect(last(jon, 'chapter.state')!.chapters[5]!.state).toBe('open');
  const { rows } = await game.cores[0]!.db.query<{ zone_id: string }>('SELECT zone_id FROM entities WHERE id = $1', [one]);
  const zone = Number(rows[0]!.zone_id);
  for (let i = 1; i <= 12; i++) {
    await game.cores[0]!.db.query('INSERT INTO zones SELECT (jsonb_populate_record(z, $2)).* FROM zones z WHERE id = $1 ON CONFLICT DO NOTHING', [zone, { id: zone + i * 40 }]);
    await game.cores[0]!.db.query("INSERT INTO entities (id, zone_id, kind, def, x, y) VALUES ($1, $2, 'structure', $3, 0, 0)", [-i, zone + i * 40, content.structures.need('repeater').id]);
    await game.cores[0]!.db.query("INSERT INTO story_votes (chapter, node_id, player_id, option, at) VALUES ('choice', $1, $2, 'keep', 1)", [-i, -i]);
  }
  await jon.until('decided', () => last(jon, 'chapter.state')?.chapters[5]?.state === 'done', 30_000);
  for (const c of ctx) expect(c.replica('chapter').get('choice')?.outcome).toBe('keep');
  // For good: a repeater in every green box, for the messages of everybody.
  const box = [...ctx[0].replica('storyRelay').values()][0]!;
  await wait(1000);
  await Promise.all(game.cores.map((c) => c.persistence.flush()));
  const sets = await game.cores[0]!.db.query<{ row: unknown }>("SELECT to_jsonb(n) AS row FROM radio_nodes n JOIN story_relays r ON r.lora_node = n.id WHERE r.zone_id = $1", [box.zone]);
  expect(sets.rows).toHaveLength(1);
  await Promise.all([jon.close(), kim.close()]);
}, 200_000);

test('no note ever holds a place: only keys, names and things', async () => {
  await Promise.all(ctx.map((c) => c.flush()));
  const { rows } = await game.cores[0]!.db.query<{ text: I18nText }>('SELECT text FROM story_notes');
  expect(rows.length).toBeGreaterThan(20);
  for (const { text } of rows) for (const { value } of text.params) expect(['key', 'fragment', 'text']).toContain(value.t);
});
