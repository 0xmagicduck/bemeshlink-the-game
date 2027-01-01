import { afterEach, expect, test, vi } from 'vitest';
import { serverProtocol } from '@bml/shared';

class Socket extends EventTarget {
  static OPEN = 1;
  static CLOSED = 3;
  readyState = 1;
  constructor() {
    super();
    opened.push(this);
  }
  send(): void {}
  close(): void {
    this.readyState = 3;
  }
  says(data: Uint8Array): void {
    this.dispatchEvent(Object.assign(new Event('message'), { data }));
  }
}
const opened: Socket[] = [];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a page that could not listen for a while does not take its line for dead; a silent line is', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  vi.stubGlobal('navigator', { language: 'fr' });
  vi.stubGlobal('location', { protocol: 'http:', host: 'game.test' });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible', documentElement: {} }));
  vi.stubGlobal('addEventListener', () => undefined);
  const { Net } = await import('./net.ts');
  const net = new Net();
  net.connect();
  opened[0]!.says(serverProtocol.encode('hello', { test: false, version: 1 }));
  expect(net.connection.value).toBe('online');

  // Drawing holds the page for twelve seconds: its timers are late, what the server said waits behind them.
  const now = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => now() + 12_000);
  vi.advanceTimersByTime(1000);
  expect(net.connection.value).toBe('online');

  vi.advanceTimersByTime(12_000);
  expect(net.connection.value).not.toBe('online');
  expect(opened[0]!.readyState).toBe(3);
});
