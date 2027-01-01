import { content } from '@bml/content';
import { type I18nText, type Pos, type ServerMessages, type Vec, ZONE_TILES, dayFraction, distance, lonLatToTile } from '@bml/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { ServerContext } from '../../core/api.ts';
import { createContext } from '../../core/context.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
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
  // The stand-in of the survival lot gives a receiver: this is somebody who has nothing.
  const [bagId, bag] = await ada.until('the bag', () => [...ada.containers].find(([, c]) => c.slots.some((s) => s?.item === item('vhf-receiver'))));
  ada.send('inv.drop', { container: bagId, slot: bag.slots.findIndex((s) => s?.item === item('vhf-receiver')), qty: 1 });
  await ada.until('nothing', () => ada.count(item('vhf-receiver')) === 0);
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
  await ada.command('give', item('crystal-receiver'), 1);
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
  const box = await ada.until('the box', () => [...ada.entities.values()].find((e) => e.kind === 'structure'));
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
  await eve.until('the bench', () => [...eve.entities.values()].filter((e) => e.kind === 'structure').length === 1);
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
  expect(life(ivy).done['silent-relay']).toBeUndefined();
  await ivy.close();
}, 90_000);

test('chapters open for everybody when cities are linked, and the last one is a vote of stations, not of accounts', async () => {
  const heard: string[][] = [[], []];
  ctx.forEach((c, i) => c.events.on('chapter.opened', ({ chapter }) => heard[i]!.push(chapter)));
  const home = middle(8540);
  const jon = await TestClient.guest(game.ports[0]!, home, 'Jon');
  await jon.until('the first chapter', () => last(jon, 'chapter.state')?.chapters[0]?.state === 'open');
  await jon.command('story', 'cities', 1);
  await noted(jon, 'story.chapter.opened');
  await jon.until('the second chapter', () => last(jon, 'chapter.state')?.chapters.slice(0, 3).map((c) => c.state).join() === 'done,open,closed');
  await jon.until('both processes', () => heard.every((h) => h.includes('carrier')));
  await jon.command('story', 'cities', 15);
  await jon.until('the fifth', () => last(jon, 'chapter.state')?.chapters[4]?.state === 'open', 30_000);
  // The last one waits for a whole day and night.
  await wait(2500);
  expect(last(jon, 'chapter.state')!.chapters[5]!.state).toBe('closed');
  await jon.command('clock', 1, 24 * 60 + 5);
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
  for (const node of [one, two]) {
    jon.send('chapter.vote', { chapter: chapter.id, option: 'keep', node });
    await jon.next('toast', (t) => t.text.key === 'story.voted');
  }
  // Two stations in one cell are one place.
  await jon.until('one voice', () => last(jon, 'chapter.state')?.chapters[5]?.vote?.stations === 1);
  expect(last(jon, 'chapter.state')!.chapters[5]!.vote).toMatchObject({ mine: 'keep', shares: [{ option: 'relight', percent: 0 }, { option: 'keep', percent: 100 }] });
  // Too few stations: the days go by and nothing is decided.
  await jon.command('clock', 1, 85 * 24 * 60);
  await wait(11_500);
  expect(last(jon, 'chapter.state')!.chapters[5]!.state).toBe('open');
  const { rows } = await game.cores[0]!.db.query<{ zone_id: string }>('SELECT zone_id FROM entities WHERE id = $1', [one]);
  const zone = Number(rows[0]!.zone_id);
  for (let i = 1; i <= 12; i++) {
    await game.cores[0]!.db.query('INSERT INTO zones SELECT (jsonb_populate_record(z, $2)).* FROM zones z WHERE id = $1', [zone, { id: zone + i * 40 }]);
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
