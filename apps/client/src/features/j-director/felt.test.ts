import { content } from '@bml/content';
import type { ServerMessageName } from '@bml/shared';
import { expect, test } from 'vitest';
import { felt } from './felt.ts';

test('an event left behind is felt no more, and the same one is announced once', () => {
  const on = new Map<ServerMessageName, (data: never) => void>();
  const said: string[] = [];
  const events = felt({ on: (name: ServerMessageName, then: (data: never) => void) => void on.set(name, then), name: () => '', lang: { value: 'fr' }, ui: { toast: (_level: string, key: string) => void said.push(key) } } as unknown as Parameters<typeof felt>[0]);
  const tell = (name: ServerMessageName, data: object): void => on.get(name)!(data as never);
  const veil = { id: 7, event: content.events.need('blackout').id, startsAt: 0, endsAt: 1, power: 200, radius: 1 };
  tell('world.event', veil);
  expect(events.size).toBe(1);
  // Line cut, or a journey.
  tell('welcome', {});
  expect(events.size).toBe(0);
  tell('world.event', veil);
  tell('world.event.end', { id: 7 });
  expect(events.size).toBe(0);
  expect(said).toEqual(['event.start', 'event.end']);
});
