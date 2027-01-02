import { expect, test } from 'vitest';
import type { ClientContext } from '../../core/api.ts';
import { makeAccount } from './account.ts';

test('the buttons come back with the answer, whatever its kind', () => {
  const handlers: Record<string, (m: unknown) => void> = {};
  const ctx = { on: (name: string, handler: (m: unknown) => void) => void (handlers[name] = handler), send: () => undefined, ui: { refusal: () => undefined } } as unknown as ClientContext;
  const { ask, busy } = makeAccount(ctx);
  for (const [name, answer] of [['block.list', { list: [] }], ['toast', {}], ['error', { code: 'error.slowDown' }], ['session.ok', {}], ['welcome', {}]] as const) {
    ask('block.set', { who: { t: 'near', player: 1 }, on: true });
    expect(busy.value).toBe(true);
    handlers[name]!(answer);
    expect(busy.value, name).toBe(false);
  }
});
