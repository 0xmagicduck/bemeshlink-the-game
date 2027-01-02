import { content } from '@bml/content';
import { ZONE_TILES, lonLatToTile } from '@bml/shared';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, clearRow, startGame } from '../../core/testing.ts';

const AT = { ...lonLatToTile({ lon: 3.7, lat: 51 }), level: 0 };
let game: Game;
let core: Core;
const clients: TestClient[] = [];
const join = async (dx = 0, process = 0): Promise<TestClient> => {
  const c = await TestClient.guest(game.ports[process]!, { ...AT, x: AT.x + dx });
  clients.push(c);
  return c;
};
const wait = (ms = 500): Promise<void> => new Promise((r) => setTimeout(r, ms));
const sql = async <T extends object>(text: string, values: unknown[] = []): Promise<T[]> => (await core.db.query<T>(text, values)).rows;
const accountOf = async (c: TestClient): Promise<number> => (await sql<{ a: number }>('SELECT account_id AS a FROM players WHERE id = $1', [c.id]))[0]!.a;
const warned = async (c: TestClient, key: string): Promise<unknown> => c.next('toast', (t) => t.text.key === key);
const heard = (c: TestClient, text: string): boolean => c.log.some((m) => m.name === 'talk' && (m.data as { text: string }).text === text);
/** Comes back with another role: the socket keeps the one it came with. */
async function named(role: 'moderator' | 'admin', dx = 0): Promise<TestClient> {
  const c = await join(dx);
  await sql('UPDATE accounts SET role = $2 WHERE id = $1', [await accountOf(c), role]);
  await c.close();
  const back = await TestClient.resume(game.ports[0]!, c.token);
  clients.push(back);
  return back;
}

beforeAll(async () => {
  game = await startGame('moderation', 2);
  core = game.cores[0]!;
});
afterAll(async () => {
  for (const c of clients) c.ws.terminate();
  await game.stop();
});

test('who is blocked is heard no more, by him alone, and is again once unblocked', async () => {
  const [ada, bob, cat] = [await join(), await join(2), await join(4)];
  await ada.until('Bob', () => ada.entities.has(bob.id));
  const name = ada.entities.get(bob.id)!.comps.name!;
  expect((await ada.next('block.list')).list).toEqual([]);
  ada.send('block.set', { who: { t: 'near', player: bob.id }, on: true });
  expect((await ada.next('block.list')).list).toEqual([{ who: { t: 'near', player: bob.id }, name }]);
  await wait();
  bob.send('talk', { text: 'un' });
  await cat.next('talk', (t) => t.text === 'un');
  await wait(200);
  expect(heard(ada, 'un')).toBe(false);
  // It holds after a reconnection.
  await ada.close();
  const again = await TestClient.resume(game.ports[1]!, ada.token);
  clients.push(again);
  expect((await again.next('block.list')).list).toHaveLength(1);
  again.send('block.set', { who: { t: 'near', player: bob.id }, on: false });
  await again.next('block.list', (b) => b.list.length === 0);
  await wait();
  bob.send('talk', { text: 'deux' });
  await again.next('talk', (t) => t.text === 'deux');
});

test('one names only who is in view or was heard a moment ago', async () => {
  const [ada, far, deep] = [await join(), await join(900), await join(3)];
  for (const id of [far.id, 999_999_999_999]) {
    ada.send('block.set', { who: { t: 'near', player: id }, on: true });
    await warned(ada, 'error.notPerson');
    ada.send('report.send', { who: { t: 'near', player: id }, reason: 'insult', text: '' });
    await warned(ada, 'error.notPerson');
  }
  ada.send('block.set', { who: { t: 'near', player: ada.id }, on: true });
  await warned(ada, 'error.notPerson');
  // Insults, then runs away.
  deep.send('talk', { text: 'vilaine' });
  await ada.next('talk', (t) => t.text === 'vilaine');
  await deep.command('tp', AT.x + 2000, AT.y);
  await ada.until('he is gone', () => !ada.entities.has(deep.id));
  ada.send('report.send', { who: { t: 'near', player: deep.id }, reason: 'insult', text: ' Il m’a insultée. ' });
  await warned(ada, 'report.sent');
  const [r] = await sql<{ body: string; evidence: { said: { text: string }[] } }>('SELECT body, evidence FROM reports WHERE target_id = $1', [deep.id]);
  expect(r).toMatchObject({ body: 'Il m’a insultée.', evidence: { said: [{ text: 'vilaine' }] } });
});

test('somebody who was only seen can be named once he is gone: one may follow without a word', async () => {
  const [ada, mute] = [await join(-80), await join(-77)];
  await ada.until('him', () => ada.entities.has(mute.id));
  await wait(4000);
  await mute.command('tp', AT.x + 2000, AT.y);
  await ada.until('he is gone', () => !ada.entities.has(mute.id));
  ada.send('report.send', { who: { t: 'near', player: mute.id }, reason: 'harassment', text: 'Il me\u0000suit.' });
  await warned(ada, 'report.sent');
  const [r] = await sql<{ body: string; evidence: { said: unknown[] } }>('SELECT body, evidence FROM reports WHERE target_id = $1', [mute.id]);
  expect(r).toMatchObject({ body: 'Il me suit.', evidence: { said: [] } });
});

test('a border between two processes erases no insult', async () => {
  // Even columns belong to one, odd ones to the other.
  const border = (Math.floor(AT.x / ZONE_TILES) + 1) * ZONE_TILES;
  const owner = (c: TestClient): number => game.cores.findIndex((g) => g.world.players.has(c.id));
  const y = clearRow((x, row) => core.world.blocked(x, row, 0), border - 8, AT.y, 6);
  const west = await join();
  await west.command('tp', border - 3, y);
  const east = await join();
  await east.command('tp', border + 3, y);
  const there = (c: TestClient, x: number): boolean => Math.abs(c.pos.x - x) < 3 && c.entities.has(west.id) && c.entities.has(east.id);
  await west.until('both', () => there(west, border - 3) && there(east, border + 3), 30_000);
  await wait();
  expect(owner(west)).not.toBe(owner(east));
  east.send('talk', { text: 'vilain' });
  await west.next('talk', (t) => t.text === 'vilain');
  // He walks over the border himself, and it comes along.
  const before = owner(west);
  await west.walk({ x: border + 2, y: y + 0.5 });
  await west.until('on the other side', () => owner(west) !== before);
  await east.command('tp', AT.x + 3000, AT.y);
  await west.until('he is gone', () => !west.entities.has(east.id));
  await wait();
  west.send('report.send', { who: { t: 'near', player: east.id }, reason: 'insult', text: '' });
  await warned(west, 'report.sent');
  const [r] = await sql<{ evidence: { said: { text: string }[] } }>('SELECT evidence FROM reports WHERE target_id = $1', [east.id]);
  expect(r!.evidence.said.map((s) => s.text)).toEqual(['vilain']);
});

test('no command without its line: what cannot be written is not done, and a name typed is not kept', async () => {
  const [boss, rude] = [await named('admin', 90), await join(92)];
  rude.send('session.convert', { name: 'Zebulon', password: 'le phare du bout' });
  await rude.next('session.recovery');
  const account = await accountOf(rude);
  const lines = (): Promise<{ action: string; target_id: number | null; detail: unknown }[]> => sql('SELECT action, target_id, detail FROM audit_log WHERE actor_id = (SELECT account_id FROM players WHERE id = $1) ORDER BY id', [boss.id]);
  await boss.command('mod.mute', 'Zebulon', 3000, 'insultes\u0000');
  await warned(rude, 'account.muted');
  rude.send('talk', { text: 'chut' });
  await warned(rude, 'error.mutedDays');
  await boss.command('mod.mute', rude.id, 0);
  await expect(boss.command('mod.player', 'Personne du tout')).rejects.toThrow('mod.nobody');
  expect(await lines()).toEqual([
    { action: 'mod.mute', target_id: account, detail: { args: ['3000', 'insultes'] } },
    { action: 'mod.mute', target_id: account, detail: { args: ['0'] } },
    { action: 'mod.player', target_id: null, detail: { args: [] } },
  ]);
  expect((await boss.command('mod.player', 'Zebulon')).slice(1).map((l) => l.split('\t').slice(1).join(' '))).toEqual(['mod.mute 0', 'mod.mute 3000 insultes']);
  await sql('ALTER TABLE audit_log RENAME TO audit_away');
  await expect(boss.command('mod.ban', account, 60, 'sans trace')).rejects.toThrow('mod.noJournal');
  await sql('ALTER TABLE audit_away RENAME TO audit_log');
  expect(await sql('SELECT banned_until FROM accounts WHERE id = $1', [account])).toEqual([{ banned_until: null }]);
});

test('a voice on the radio is blocked and reported without telling whose it is', async () => {
  const set = (c: TestClient): number | undefined => (c.log.findLast((m) => m.name === 'radio.nodes')?.data as { nodes: { id: number; role: string }[] } | undefined)?.nodes.find((n) => n.role === 'companion')?.id;
  const [ada, bob] = [await join(-40), await join(-34)];
  for (const c of [ada, bob]) {
    await c.command('give', content.items.need('mesh-companion').id, 1);
    await c.until('a set', () => set(c));
  }
  await wait(2500);
  const say = (text: string, ref: number): void => bob.send('radio.send', { node: set(bob)!, ref, to: { t: 'channel', channel: 1 }, text });
  say('allo', 1);
  const message = await ada.next('radio.message');
  ada.send('report.send', { who: { t: 'radio', callsign: message.from }, reason: 'harassment', text: '', message: message.id });
  await warned(ada, 'report.sent');
  expect(await sql('SELECT 1 FROM reports WHERE target_id = $1', [bob.id])).toHaveLength(1);

  ada.send('block.set', { who: { t: 'radio', callsign: message.from }, on: true });
  const { list } = await ada.next('block.list', (b) => b.list.length > 0);
  expect(list).toEqual([{ who: { t: 'radio', callsign: message.from }, name: message.from }]);
  expect(JSON.stringify(list)).not.toContain(String(bob.id));
  await wait();
  say('encore', 2);
  await bob.until('on the air', () => bob.log.some((m) => m.name === 'radio.progress' && (m.data as { ref: number }).ref === 2));
  await wait(2500);
  expect(ada.log.filter((m) => m.name === 'radio.message')).toEqual([]);
  ada.send('block.set', { who: { t: 'radio', callsign: message.from.toUpperCase() }, on: false });
  await ada.next('block.list', (b) => b.list.length === 0);
});

test('a moderator reads, silences and suspends; he touches neither himself, nor his peers, nor the role of anybody', async () => {
  const [boss, mod, peer, rude, witness] = [await named('admin', 60), await named('moderator', 62), await named('moderator', 64), await join(66), await join(68)];
  const account = await accountOf(rude);
  await expect(rude.command('mod.reports')).rejects.toThrow('unknown command');
  witness.send('report.send', { who: { t: 'near', player: rude.id }, reason: 'harassment', text: 'Il me suit.' });
  await warned(witness, 'report.sent');
  const row = (await mod.command('mod.reports')).map((l) => l.split('\t')).find((r) => r[4] === String(account))!;
  expect(row[2]).toBe('harassment');
  expect(await mod.command('mod.report', row[0]!)).toContain('text\tIl me suit.');

  await mod.command('mod.mute', account, 30, 'harcèlement');
  await warned(rude, 'account.muted');
  await wait();
  rude.send('talk', { text: 'chut' });
  await warned(rude, 'error.muted');
  expect(heard(witness, 'chut')).toBe(false);
  await mod.command('mod.mute', account, 0);
  await warned(rude, 'account.unmuted');
  await wait();
  rude.send('talk', { text: 'merci' });
  await witness.next('talk', (t) => t.text === 'merci');

  // He took the number of somebody else for a name: a number is an account first.
  const sly = await join(70);
  await sql('UPDATE accounts SET name = $2, name_key = $2 WHERE id = $1', [await accountOf(sly), String(account)]);
  expect((await mod.command('mod.player', account))[0]!.split('\t')[0]).toBe(String(account));
  await sql('UPDATE accounts SET name = $2, name_key = $2 WHERE id = $1', [await accountOf(sly), String(await accountOf(peer))]);
  expect((await mod.command('mod.player', await accountOf(peer)))[0]!.split('\t')[0]).toBe(String(await accountOf(peer)));

  for (const who of [mod, peer, boss]) await expect(mod.command('mod.ban', await accountOf(who), 60)).rejects.toThrow('mod.notAllowed');
  await expect(mod.command('mod.role', account, 'moderator')).rejects.toThrow('unknown command');
  await expect(mod.command('mod.mute', account, '-5')).rejects.toThrow('mod.duration');
  await mod.command('mod.close', row[0]!, 'sanctioned');
  await expect(mod.command('mod.close', row[0]!, 'sanctioned')).rejects.toThrow('mod.noReport');

  await mod.command('mod.ban', account, 60, 'récidive');
  expect((await rude.next('session.ended')).reason).toBe('banned');
  const back = new TestClient(game.ports[1]!);
  clients.push(back);
  await back.hello();
  back.send('session.resume', { token: rude.token });
  expect((await back.next('error')).code).toBe('error.banned');
  back.send('session.guest', {});
  expect((await back.next('error')).code).toBe('error.banned');
  const sheet = await mod.command('mod.player', account);
  expect(sheet.some((l) => l.includes('mod.ban\t60\trécidive'))).toBe(true);
  await boss.command('mod.ban', account, 0);
  expect((await TestClient.resume(game.ports[1]!, rude.token)).id).toBe(rude.id);

  // All of it is written, what was refused to a moderator too, with who and about whom.
  await wait();
  const journal = (await boss.command('mod.journal')).map((l) => l.split('\t'));
  expect(journal.map((l) => l[3])).toEqual(expect.arrayContaining(['mod.mute', 'mod.ban', 'mod.report', 'mod.close', 'mod.player']));
  await expect(mod.command('mod.journal')).rejects.toThrow('unknown command');
  // A guest has no password: he cannot hold keys.
  await expect(boss.command('mod.role', account, 'moderator')).rejects.toThrow('mod.guest');
});

test('the first administrator is named from the machine, and it is written', async () => {
  const c = await join(80);
  const run = (...args: string[]): Promise<{ stdout: string }> => promisify(execFile)(process.execPath, ['apps/server/src/modules/l-accounts/role.ts', ...args], { env: { ...process.env, DATABASE_URL: core.config.databaseUrl } });
  await expect(run('Hortense', 'admin')).rejects.toThrow();
  c.send('session.convert', { name: 'Hortense', password: 'le phare du bout' });
  await c.next('session.recovery');
  expect((await run('hortense', 'admin')).stdout).toContain('admin');
  expect(await sql("SELECT role FROM accounts WHERE name = 'Hortense'")).toEqual([{ role: 'admin' }]);
  expect(await sql("SELECT 1 FROM audit_log WHERE action = 'console.role'")).toHaveLength(1);
  // What was done is read the same, whether its target is still there or not.
  const boss = await named('admin', 82);
  const last = async (): Promise<string[]> => (await boss.command('mod.journal')).map((l) => l.split('\t')).find((l) => l[3] === 'console.role')!;
  expect((await last()).slice(3)).toEqual(['console.role', 'Hortense', 'admin']);
  await sql("UPDATE audit_log SET target_id = 1 WHERE action = 'console.role'");
  expect((await last()).slice(3)).toEqual(['console.role', '', 'admin']);
});
