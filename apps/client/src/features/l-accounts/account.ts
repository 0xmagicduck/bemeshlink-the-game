import type { ServerMessages } from '@bml/shared';
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';

type Who = ServerMessages['block.list']['list'][number]['who'];
/** Somebody one may name: seen, or heard. `message`: what he said on the radio, for a moderator. */
export type Someone = { key: string; who: Who; name: string; at: number; message?: number };
export const keyOf = (who: Who): string => (who.t === 'near' ? `n${who.player}` : `r${who.callsign.toLowerCase()}`);
/** As long as the server remembers who spoke. */
const HEARD = { ms: 15 * 60_000, most: 30 };

/** What the screens and the sheet share. */
export function makeAccount(ctx: ClientContext) {
  /** An answer is on its way: nothing is asked twice. */
  const busy = signal(false);
  /** Stays on the title screen: a toast would be gone before a slow device has drawn the page. */
  const suspended = signal(false);
  const ended = signal<ServerMessages['session.ended']['reason'] | undefined>(undefined);
  /** Shown until he has written it. Never stored. */
  const code = signal('');
  const blocked = signal<ServerMessages['block.list']['list']>([]);
  const heard = signal<readonly Someone[]>([]);

  /** What the server refused in the form that is open. */
  const refusal = signal('');
  let forms = 0;
  ctx.ui.refusal((code) => {
    if (forms) refusal.value = code;
    return forms > 0;
  });
  const useRefusal = (): string => {
    useEffect(() => {
      forms++;
      refusal.value = '';
      return () => void forms--;
    }, []);
    return refusal.value;
  };

  const free = (): void => void (busy.value = false);
  ctx.on('error', (e) => {
    free();
    if (e.code === 'error.banned') suspended.value = true;
  });
  ctx.on('toast', free);
  ctx.on('welcome', free);
  ctx.on('session.ok', () => {
    free();
    suspended.value = false;
  });
  ctx.on('session.recovery', (m) => void (code.value = m.code));
  ctx.on('session.ended', ({ reason }) => {
    free();
    ended.value = reason;
    // The title, as on the first day.
    if (reason === 'logout') location.reload();
  });
  ctx.on('block.list', ({ list }) => {
    free();
    blocked.value = list;
  });

  const remember = (one: Omit<Someone, 'key' | 'at'>): void => {
    const [key, at] = [keyOf(one.who), ctx.state.now()];
    heard.value = [{ ...one, key, at }, ...heard.value.filter((h) => h.key !== key && at - h.at < HEARD.ms)].slice(0, HEARD.most);
  };
  ctx.on('talk', ({ from, name }) => void (from !== ctx.state.me.peek()?.id && remember({ who: { t: 'near', player: from }, name })));
  ctx.on('radio.message', ({ id, from }) => void (from && remember({ who: { t: 'radio', callsign: from }, name: from, message: id })));

  const parts: Uint8Array<ArrayBuffer>[] = [];
  ctx.on('account.export', ({ part, last, data }) => {
    if (part === 0) parts.length = 0;
    parts.push(new Uint8Array(data));
    if (!last) return;
    free();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(parts.splice(0), { type: 'application/json' }));
    link.download = 'bemeshlink.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  });

  /** The answers of the commands come in the order of the questions, without a name. */
  let queue: Promise<unknown> = Promise.resolve();
  let answer: ((m: ServerMessages['admin.result']) => void) | undefined;
  ctx.on('admin.result', (m) => {
    answer?.(m);
    answer = undefined;
  });
  /** Lines of cells. Undefined when it was refused, and the reason has been told. */
  const command = (name: string, ...args: (string | number)[]): Promise<string[][] | undefined> => {
    const run = queue.then(async () => {
      ctx.send('admin.command', { name, args: args.map(String) });
      const { ok, lines } = await new Promise<ServerMessages['admin.result']>((resolve) => {
        answer = resolve;
        setTimeout(() => resolve({ ok: false, lines: ['error.unavailable'] }), 8000);
      });
      if (ok) return lines.map((l) => l.split('\t'));
      ctx.ui.toast('error', lines[0] ?? 'error.internal');
      return undefined;
    });
    queue = run;
    return run;
  };
  const ask: ClientContext['send'] = (name, data) => {
    busy.value = true;
    refusal.value = '';
    ctx.send(name, data);
    // The line may be cut before the answer.
    setTimeout(free, 10_000);
  };
  return { busy, suspended, ended, code, blocked, heard, ask, command, useRefusal };
}
export type Account = ReturnType<typeof makeAccount>;
