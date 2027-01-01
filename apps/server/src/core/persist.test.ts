import type { Pool } from 'pg';
import { expect, test } from 'vitest';
import { Fenced, Persistence, inSnapshot } from './persist.ts';
import { World } from './world.ts';

/** PostgreSQL reduced to what a flush asks of it. */
function fake(run: (sql: string) => Promise<void> | void): Pool {
  const tx = { query: async (sql: string, [tokens] = [] as unknown as [string[]]) => (await run(sql), { rows: sql.startsWith('INSERT INTO flushes') ? tokens.map((token) => ({ token, id: 1, fresh: true })) : [], rowCount: 0 }), release: () => undefined };
  return { connect: async () => tx } as unknown as Pool;
}
const make = (run: (sql: string) => Promise<void> | void): { p: Persistence; written: string[]; dropped: string[]; save(value: string): void } => {
  const written: string[] = [];
  const dropped: string[] = [];
  const p = new Persistence(fake(run), new World(), () => undefined, () => 0);
  let dirty: string | undefined;
  p.hooks.push({ hook: { copy: () => { const v = dirty; dirty = undefined; return v; }, write: async (tx, v: string) => { await tx.query(v); written.push(v); } }, active: () => true });
  p.onFenced = (e) => void dropped.push(e.message);
  return { p, written, dropped, save: (v) => void (dirty = v) };
};

test('what is saved after a drop is written, even if an older write was still running', async () => {
  let commit = (): void => undefined;
  const { p, written, save } = make((sql) => (sql === 'COMMIT' && !written.includes('new') ? new Promise((r) => (commit = r)) : undefined));
  save('old');
  const first = p.flush();
  await new Promise((r) => setTimeout(r, 10));
  p.forget();
  save('new');
  const second = p.flush();
  commit();
  await Promise.all([first, second]);
  expect(written).toEqual(['old', 'new']);
});

test('a refused value drops the state once instead of blocking every later save', async () => {
  const { p, written, dropped, save } = make((sql) => {
    if (sql === 'bad') throw Object.assign(new Error('invalid'), { code: '22P05' });
  });
  save('bad');
  await expect(p.commit()).rejects.toBeInstanceOf(Fenced);
  save('good');
  await p.flush();
  expect([written, dropped.length]).toEqual([['good'], 1]);
});

test('a lost connection or a passing refusal keeps the copy and writes it again', async () => {
  for (const code of ['40001', undefined]) {
    let failures = 2;
    const { p, written, dropped, save } = make((sql) => {
      // Without a code, the network: the ROLLBACK fails as well.
      if ((sql === 'x' || (!code && sql === 'ROLLBACK')) && failures-- > 0) throw Object.assign(new Error('no'), code && { code });
    });
    save('x');
    await expect(p.flush()).rejects.toThrow('no');
    failures = 0;
    await p.flush();
    expect([written, dropped]).toEqual([['x'], []]);
  }
});

test('a value that cannot be copied drops the state, without throwing in the tick', async () => {
  const { p, dropped } = make(() => undefined);
  p.hooks.push({ hook: { copy: () => structuredClone(() => 1), write: async () => undefined }, active: () => true });
  await expect(p.flush()).rejects.toBeInstanceOf(Fenced);
  expect(dropped).toHaveLength(1);
});

test('a snapshot of PostgreSQL holds what was committed before it, not what was still running', () => {
  expect([9, 10, 11, 12, 13, 20].map((tx) => inSnapshot(tx, '10:13:10,12'))).toEqual([true, false, true, false, false, false]);
  expect([9, 10].map((tx) => inSnapshot(tx, '10:10:'))).toEqual([true, false]);
});
