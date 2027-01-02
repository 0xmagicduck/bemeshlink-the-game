import { content } from '@bml/content';
import { lonLatToTile } from '@bml/shared';
import pg from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Core } from '../../core/core.ts';
import { type Game, TestClient, startGame } from '../../core/testing.ts';
import { PERSONAL, NOBODY, exportOf } from './personal.ts';

const AT = { ...lonLatToTile({ lon: 3.7, lat: 51 }), level: 0 };
const GOOD = 'une lampe au grenier';
let game: Game;
let core: Core;
const clients: TestClient[] = [];
const keep = <T extends TestClient>(c: T): T => (clients.push(c), c);
const join = async (name?: string, dx = 0, process = 0): Promise<TestClient> => keep(await TestClient.guest(game.ports[process]!, { ...AT, x: AT.x + dx }, name));
const visitor = async (process = 0): Promise<TestClient> => {
  const c = keep(new TestClient(game.ports[process]!));
  await c.hello();
  return c;
};
const refusal = async (c: TestClient): Promise<string> => (await c.next('error')).code;
/** Becomes an account with a password, and gives back its recovery code. */
async function convert(c: TestClient, name: string, password = GOOD): Promise<string> {
  c.send('session.convert', { name, password });
  const { code } = await c.next('session.recovery');
  expect(await c.next('session.ok')).toMatchObject({ name, guest: false });
  return code;
}
const sql = async <T extends object>(text: string, values: unknown[] = []): Promise<T[]> => (await core.db.query<T>(text, values)).rows;
const gone = async (c: TestClient): Promise<string> => (await c.next('session.ended')).reason;

beforeAll(async () => {
  game = await startGame('accounts', 2);
  core = game.cores[0]!;
});
afterAll(async () => {
  for (const c of clients) c.ws.terminate();
  await game.stop();
});

test('a guest becomes an account, keeps his character, and comes back from another device', async () => {
  const c = await join();
  const neighbour = await join(undefined, 2);
  await neighbour.until('sees him', () => neighbour.entities.has(c.id));
  const code = await convert(c, 'Ada Bruges');
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{24}$/);
  // The name changes above his head, without a reconnection.
  await neighbour.until('new name', () => neighbour.entities.get(c.id)?.comps.name === 'Ada Bruges');
  c.send('session.convert', { name: 'Other', password: GOOD });
  expect(await refusal(c)).toBe('error.alreadyKept');

  const phone = await visitor(1);
  phone.send('session.login', { name: 'ada  BRUGES', password: GOOD });
  expect((await phone.next('session.ok')).token).toBeTruthy();
  await phone.ready();
  expect(phone.id).toBe(c.id);
});

test('a wrong name and a wrong password get the same answer; nothing readable is stored', async () => {
  const c = await join();
  const code = await convert(c, 'Basile');
  for (const [name, password] of [['Basile', 'not the password'], ['Nobody here', GOOD]] as const) {
    const v = await visitor();
    v.send('session.login', { name, password });
    expect(await refusal(v)).toBe('error.badLogin');
  }
  const [row] = await sql<{ password_hash: string; recovery_hash: string }>("SELECT password_hash, recovery_hash FROM accounts WHERE name = 'Basile'");
  expect(row!.password_hash).toMatch(/^argon2id\$19456\$2\$1\$/);
  expect(JSON.stringify(row)).not.toContain(GOOD);
  expect(JSON.stringify(row)).not.toContain(code);
});

test('names and passwords are judged by the server', async () => {
  const c = await join();
  await convert(await join(), 'Célestin');
  for (const [name, password, key] of [
    ['x', GOOD, 'error.nameLength'], ['Admin-2', GOOD, 'error.nameRefused'], ['Lo<b>', GOOD, 'error.nameSigns'], ['celestin', GOOD, 'error.nameTaken'], ['Enculé', GOOD, 'error.nameRefused'],
    ['Dorine', 'short', 'error.passwordShort'], ['Dorine', 'password123', 'error.passwordKnown'],
  ] as const) {
    c.send('session.convert', { name, password });
    expect(await refusal(c), `${name} / ${password}`).toBe(key);
  }
  const v = await visitor();
  v.send('session.guest', { name: 'Moderator' });
  expect(await refusal(v)).toBe('error.nameRefused');
});

test('the recovery code serves once, puts every device out and gives a new one', async () => {
  const c = await join();
  const code = await convert(c, 'Edgard');
  const lost = c.token;
  const v = await visitor(1);
  v.send('session.recover', { name: 'Edgard', code: 'AAAA BBBB CCCC DDDD EEEE FFFF', password: 'un autre grenier' });
  expect(await refusal(v)).toBe('error.badCode');
  v.send('session.recover', { name: 'edgard', code: code.toLowerCase().replaceAll(/(.{4})/g, '$1-'), password: 'un autre grenier' });
  const next = (await v.next('session.recovery')).code;
  expect(next).not.toBe(code);
  await v.ready();
  expect(v.id).toBe(c.id);
  const old = await visitor();
  old.send('session.resume', { token: lost });
  expect(await refusal(old)).toBe('error.sessionExpired');
  const again = await visitor();
  again.send('session.recover', { name: 'Edgard', code, password: 'encore un grenier' });
  expect(await refusal(again)).toBe('error.badCode');
  again.send('session.login', { name: 'Edgard', password: 'un autre grenier' });
  await again.next('session.ok');
});

test('a new password puts the other devices out, and logging out kills the token', async () => {
  const c = await join();
  const code = await convert(c, 'Félicie');
  const other = await visitor();
  other.send('session.login', { name: 'Félicie', password: GOOD });
  const second = (await other.next('session.ok')).token!;
  await other.ready();
  other.send('session.password', { old: 'not this one', password: 'la cave du voisin' });
  expect(await refusal(other)).toBe('error.badPassword');
  other.send('session.password', { old: GOOD, password: 'la cave du voisin' });
  await other.next('toast', (t) => t.text.key === 'account.passwordChanged');
  // The paper may be what was lost, or what somebody else has read.
  expect((await other.next('session.recovery')).code).not.toBe(code);
  const thief = await visitor();
  thief.send('session.recover', { name: 'Félicie', code, password: 'encore un grenier' });
  expect(await refusal(thief)).toBe('error.badCode');
  const first = await visitor();
  first.send('session.resume', { token: c.token });
  expect(await refusal(first)).toBe('error.sessionExpired');
  other.send('session.logout', { everywhere: false });
  expect(await gone(other)).toBe('logout');
  const back = await visitor();
  back.send('session.resume', { token: second });
  expect(await refusal(back)).toBe('error.sessionExpired');
});

test('playing pushes the end of the session away', async () => {
  const c = await join();
  await sql("UPDATE sessions SET expires_at = now() + interval '1 day' WHERE account_id = (SELECT account_id FROM players WHERE id = $1)", [c.id]);
  await c.close();
  keep(await TestClient.resume(game.ports[0]!, c.token));
  const [s] = await sql<{ days: number }>('SELECT extract(day FROM expires_at - now())::int AS days FROM sessions WHERE account_id = (SELECT account_id FROM players WHERE id = $1)', [c.id]);
  expect(s!.days).toBeGreaterThan(80);
});

test('checking passwords does not hold the simulation up', async () => {
  const c = await join();
  const crowd = await Promise.all(Array.from({ length: 24 }, () => visitor()));
  let worst = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    worst = Math.max(worst, performance.now() - last - 10);
    last = performance.now();
  }, 10);
  for (const v of crowd) v.send('session.login', { name: 'Nobody', password: GOOD });
  await Promise.all(crowd.map(refusal));
  clearInterval(timer);
  await c.alive();
  // A tick is 50 ms; 24 hashes on the event loop would be half a second.
  expect(worst).toBeLessThan(150);
});

test('every column that may name somebody is known', async () => {
  const columns = await sql<{ t: string; c: string; type: string }>(
    `SELECT c.table_name AS t, c.column_name AS c, c.udt_name AS type FROM information_schema.columns c JOIN information_schema.tables USING (table_schema, table_name)
     WHERE c.table_schema = 'public' AND table_type = 'BASE TABLE' AND c.table_name NOT LIKE '%migrations%'`);
  const unknown = columns
    .filter(({ type }) => type === 'int8' || type === '_int8')
    .filter(({ c }) => !/^(?:id|epoch|player_id|account_id)$|(?:^|_)(?:at|until)$/.test(c) && !NOBODY.has(c))
    .filter(({ t, c }) => !NOBODY.has(`${t}.${c}`) && !PERSONAL.some((p) => p.table === t && p.column === c));
  expect(unknown.map(({ t, c }) => `${t}.${c}`), 'write these in PERSONAL or NOBODY, personal.ts').toEqual([]);
  expect(PERSONAL.filter((p) => !columns.some((c) => c.t === p.table && c.c === p.column))).toEqual([]);
  // Nothing of this kind has a reason to be kept.
  expect(columns.filter(({ c }) => /(?:^|_)(?:lat|lon|lng|latitude|longitude|gps|ip|email|mail|address|accuracy)$/.test(c)).map(({ t, c }) => `${t}.${c}`)).toEqual([]);
});

/** One row of each table about somebody, whatever its other columns hold. */
async function fillEverything(player: number, account: number): Promise<string[]> {
  const filled: string[] = [];
  // Without the constraints between tables: one row in each, alone.
  const db = new pg.Client({ connectionString: core.config.databaseUrl });
  await db.connect();
  await db.query('SET session_replication_role = replica');
  for (const p of PERSONAL) {
    if (p.table === 'players' || p.table === 'accounts' || p.table === 'sessions') continue;
    const columns = await sql<{ c: string; type: string; nullable: string; def: string | null }>(
      "SELECT column_name AS c, udt_name AS type, is_nullable AS nullable, column_default AS def FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND is_generated = 'NEVER'", [p.table]);
    const checks = await sql<{ def: string }>("SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE contype = 'c' AND conrelid = $1::regclass", [p.table]);
    const forced = Object.fromEntries([...checks.flatMap(({ def }) => [...def.matchAll(/(\w+) = ANY \(\(?ARRAY\['(\w+)'/g)]), ...(p.and ?? '').matchAll(/(\w+) = '(\w+)'/g)].map((m) => [m[1], m[2]]));
    const values: Record<string, unknown> = {};
    for (const { c, type, nullable, def } of columns) {
      if (c === p.column) values[c] = type === '_int8' ? [player] : p.of ? account : p.text ? String(player) : player;
      else if (forced[c]) values[c] = forced[c];
      else if (nullable === 'NO' && def === null) values[c] = type === 'jsonb' ? '{}' : type === 'text' ? `x${core.ids.next()}` : type === 'timestamptz' ? new Date() : type === 'bool' ? false : type === 'bytea' ? Buffer.from([1]) : type === 'int8' ? core.ids.next() : 1;
    }
    const names = Object.keys(values);
    await db.query(`INSERT INTO "${p.table}" (${names.map((n) => `"${n}"`).join()}) VALUES (${names.map((_, i) => `$${i + 1}`).join()}) ON CONFLICT DO NOTHING`, Object.values(values));
    filled.push(`${p.table}.${p.column}`);
  }
  await db.end();
  return filled;
}

test('who leaves takes his data with him, then nothing about him is left', async () => {
  const c = await join();
  const neighbour = await join(undefined, 2);
  await convert(c, 'Gaspard');
  // Nobody begins with a receiver, and a callsign comes with the first one.
  await c.command('give', content.items.need('crystal-receiver').id, 1);
  const [{ account } = { account: 0 }] = await sql<{ account: number }>('SELECT account_id AS account FROM players WHERE id = $1', [c.id]);
  // What the radio writes about him comes first: a line of ours in its place would make its process drop its state.
  await expect.poll(() => sql('SELECT 1 FROM radio_callsigns WHERE player_id = $1', [c.id]), { timeout: 10_000 }).toHaveLength(1);
  const filled = await fillEverything(c.id, account);
  expect(filled.length).toBe(PERSONAL.length - 3);

  c.send('account.export', {});
  const parts: Buffer[] = [];
  for (;;) {
    const p = await c.next('account.export');
    parts.push(Buffer.from(p.data));
    if (p.last) break;
  }
  const file = Buffer.concat(parts).toString();
  const data = JSON.parse(file) as Record<string, unknown>;
  for (const p of PERSONAL) if (p.take) expect(Object.keys(data).some((k) => k === p.table || k === `${p.table}.${p.column}`), p.table).toBe(true);
  expect(file).not.toContain('argon2id');
  expect(file).not.toContain('token_hash');

  const told: number[] = [];
  game.cores[1]!.hooks.events.set('player.deleted', [(({ player }: { player: number }) => void told.push(player)) as never]);
  c.send('account.delete', { confirm: 'Gaspar', password: GOOD });
  expect(await refusal(c)).toBe('error.nameMismatch');
  c.send('account.delete', { confirm: 'Gaspard', password: 'wrong wrong wrong' });
  expect(await refusal(c)).toBe('error.badPassword');
  c.send('account.delete', { confirm: 'gaspard', password: GOOD });
  expect(await gone(c)).toBe('deleted');
  await neighbour.until('avatar gone', () => !neighbour.entities.has(c.id));
  await expect.poll(() => sql('SELECT id FROM accounts WHERE id = $1', [account]), { timeout: 20_000 }).toEqual([]);
  expect(told).toEqual([c.id]);
  for (const p of PERSONAL) {
    if (p.gone !== 'delete') continue;
    const rows = await sql(`SELECT 1 FROM "${p.table}" WHERE "${p.column}"::text = $1`, [String(p.of ? account : c.id)]);
    expect(rows, `${p.table}.${p.column}`).toEqual([]);
  }
  // What stays is a decision, and holds no word of his: an id that leads to nobody.
  expect(PERSONAL.filter((p) => p.gone === 'keep').map((p) => `${p.table}.${p.column}`)).toEqual([
    'audit_log.actor_id', 'claims.owner_id', 'clan_territories.owner_id', 'radio_nodes.owner_id', 'clans.leader_id', 'contracts.author_id', 'contracts.signer_id', 'transfers.from_id', 'transfers.to_id', 'story_votes.player_id', 'animals.keeper_id',
  ]);
  // The set of our filling is not one: the radio could not read it at its next start.
  await sql("DELETE FROM radio_nodes WHERE spec = '{}'");
  const back = await visitor();
  back.send('session.login', { name: 'Gaspard', password: GOOD });
  expect(await refusal(back)).toBe('error.badLogin');
  // Nobody else was touched, and the process still writes.
  await neighbour.alive();
});

/** Holds the row of an account while something is on its way, changes it, and lets go: what a moderator or another device does in those 20 ms. */
async function meanwhile(account: number, start: () => void, change: string): Promise<void> {
  const other = await core.db.connect();
  await other.query('BEGIN');
  await other.query('SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE', [account]);
  start();
  await new Promise((r) => setTimeout(r, 400));
  await other.query(change, [account]);
  await other.query('COMMIT');
  other.release();
}
const accountOf = async (c: TestClient): Promise<number> => (await sql<{ a: number }>('SELECT account_id AS a FROM players WHERE id = $1', [c.id]))[0]!.a;

test('what is decided while a password is checked counts: suspended, demoted, changed or deleted, he does not get in', async () => {
  const c = await join(undefined, 40);
  await convert(c, 'Ulysse');
  const account = await accountOf(c);
  for (const [change, answer] of [
    ["UPDATE accounts SET banned_until = now() + interval '1 hour' WHERE id = $1", 'banned'],
    ["UPDATE accounts SET role = 'moderator' WHERE id = $1", 'replaced'],
    ["UPDATE accounts SET password_hash = 'another' WHERE id = $1", 'error.badLogin'],
  ] as const) {
    await sql('UPDATE accounts SET banned_until = NULL WHERE id = $1', [account]);
    const v = await visitor();
    await meanwhile(account, () => v.send('session.login', { name: 'Ulysse', password: GOOD }), change);
    const m = await v.until('an answer', () => v.log.find((x) => x.name === 'session.ok' || x.name === 'session.ended' || x.name === 'error'));
    expect({ ...(m.data as { reason?: string; code?: string }) }, change).toMatchObject(answer.startsWith('error') ? { code: answer } : { reason: answer });
  }
  const v = await visitor();
  await meanwhile(account, () => v.send('session.resume', { token: c.token }), 'UPDATE accounts SET deleted_at = now() WHERE id = $1');
  expect(await refusal(v)).toBe('error.sessionExpired');
  await sql('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [account]);
});

test('whoever gets in during an erasure is put out before his rows go, and his neighbours notice nothing', async () => {
  const [c, neighbour] = [await join(undefined, 60), await join(undefined, 62)];
  const account = await accountOf(c);
  const dropped = vi.spyOn(core, 'log');
  // A socket that had passed every check, and whose avatar is loaded once the first search is over.
  const v = await visitor();
  const late = [...core.gateway.sessions.values()].at(-1)!;
  let came = false;
  core.hooks.events.set('player.deleted', [...(core.hooks.events.get('player.deleted') ?? []), (({ player }: { player: number }) => {
    if (player !== c.id) return;
    late.account = account;
    void core.gateway.enter(late, player).then(() => (came = true));
  }) as never]);
  c.send('account.delete', { confirm: (await sql<{ name: string }>('SELECT name FROM accounts WHERE id = $1', [account]))[0]!.name });
  expect(await gone(c)).toBe('deleted');
  await expect.poll(() => sql('SELECT id FROM accounts WHERE id = $1', [account]), { timeout: 30_000 }).toEqual([]);
  expect(came).toBe(true);
  for (const { world } of game.cores) expect(world.players.has(c.id)).toBe(false);
  expect(await gone(v)).toBe('deleted');
  await neighbour.alive();
  await core.persistence.flush();
  expect(dropped.mock.calls.filter(([level, message]) => level === 'error' || message.includes('dropped'))).toEqual([]);
  expect(neighbour.log.filter((m) => m.name === 'welcome')).toEqual([]);
  dropped.mockRestore();
});

test('a name chosen while one changes process is the one the others read', async () => {
  const [c, neighbour] = [await join(undefined, 80), await join(undefined, 82)];
  await neighbour.until('sees him', () => neighbour.entities.has(c.id));
  const p = [...game.cores].map((g) => g.world.players.get(c.id)).find(Boolean)!;
  p.frozen = true;
  await convert(c, 'Clotilde');
  await new Promise((r) => setTimeout(r, 400));
  p.frozen = false;
  await neighbour.until('new name', () => neighbour.entities.get(c.id)?.comps.name === 'Clotilde', 5000);
});

test('a suspended player is told until when and why, and may still take his data or leave', async () => {
  const c = await join(undefined, 100);
  const account = await accountOf(c);
  await c.close();
  const until = new Date(Date.now() + 90 * 60_000);
  await sql('UPDATE accounts SET banned_until = $2 WHERE id = $1', [account, until]);
  await sql(`INSERT INTO audit_log (id, actor_id, action, target_id, detail) VALUES (-1, 1, 'mod.ban', $1, '{"args":["90","Insultes répétées"]}'), (-2, 1, 'mod.ban', $1, '{"args":["-5","refusée"]}')`, [account]);
  const v = await visitor();
  v.send('session.resume', { token: c.token });
  expect(await v.next('session.suspended')).toMatchObject({ guest: true, until: until.getTime(), why: 'Insultes répétées' });
  expect(await refusal(v)).toBe('error.banned');
  v.send('spawn.choose', { pos: AT });
  expect(await refusal(v)).toBe('error.notLoggedIn');
  v.send('account.export', {});
  expect((await v.next('account.export')).last).toBe(true);
  v.send('account.delete', { confirm: (await sql<{ name: string }>('SELECT name FROM accounts WHERE id = $1', [account]))[0]!.name });
  expect(await gone(v)).toBe('deleted');
  await expect.poll(() => sql('SELECT id FROM accounts WHERE id = $1', [account]), { timeout: 30_000 }).toEqual([]);
});

test('the file holds no letter that is still flying, or that was lost', async () => {
  const c = await join(undefined, 120);
  for (const [i, outcome] of ['flying', 'arrived', 'lost'].entries()) {
    await sql("INSERT INTO letters (id, from_player, from_name, loft_id, loft_name, to_player, body, sent_at, due_at, outcome) VALUES ($1, 7, 'Ada', 1, 'Gand', $2, $3, 0, 1, $3), ($1 + 10, $2, 'Lui', 1, 'Gand', 7, 'sent', 0, 1, $3)", [9_000_000 + i, c.id, outcome]);
  }
  const file = await exportOf(core.db, await accountOf(c));
  const [a, b] = [file.letters, file['letters.to_player']] as { body: string }[][];
  expect(a!.map((l) => l.body)).toEqual(['sent', 'sent', 'sent']);
  expect(b!.map((l) => l.body)).toEqual(['arrived']);
  expect(JSON.stringify([a, b])).not.toContain('outcome');
  await sql('DELETE FROM letters');
});

test('an erasure that a stop interrupted goes on at the next start', async () => {
  const c = await join(undefined, 300);
  const [{ account } = { account: 0 }] = await sql<{ account: number }>('SELECT account_id AS account FROM players WHERE id = $1', [c.id]);
  await c.close();
  await core.db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [account]);
  const v = await visitor();
  v.send('session.resume', { token: c.token });
  expect(await refusal(v)).toBe('error.sessionExpired');
  await game.cores[1]!.stop();
  await game.start(1);
  await expect.poll(() => sql('SELECT id FROM accounts WHERE id = $1', [account]), { timeout: 25_000 }).toEqual([]);
});
