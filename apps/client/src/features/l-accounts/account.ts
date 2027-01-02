import type { ServerMessages } from '@bml/shared';
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';

type Who = ServerMessages['block.list']['list'][number]['who'];
/** Somebody one may name: seen, or heard. `message`: what he said on the radio, for a moderator. */
export type Someone = { key: string; who: Who; name: string; at: number; message?: number };
export const keyOf = (who: Who): string => (who.t === 'near' ? `n${who.player}` : `r${who.callsign.toLowerCase()}`);
/** As long as the server remembers who spoke and who was there. */
const MET = { ms: 15 * 60_000, most: 60, everyMs: 3000 };
/** The title reads it after a reload: he left a guest behind to come back as himself. */
const SIGN_IN = 'bml.signIn';

/** What the screens and the sheet share. */
export function makeAccount(ctx: ClientContext) {
  /** An answer is on its way: nothing is asked twice. */
  const busy = signal(false);
  /** Stays on the title screen: a toast would be gone before a slow device has drawn the page. Empty when the server did not say more. */
  const suspended = signal<Partial<ServerMessages['session.suspended']> | undefined>(undefined);
  let told: ServerMessages['session.suspended'] | undefined;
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
    if (e.code === 'error.banned') suspended.value = { ...told };
  });
  ctx.on('session.suspended', (m) => void (told = m));
  ctx.on('toast', ({ text }) => {
    // What the zone refuses comes as a toast, which passes: the form that waited for it keeps it.
    if (busy.peek() && forms && text.key.startsWith('error.')) refusal.value = text.key;
    free();
  });
  ctx.on('welcome', free);
  ctx.on('session.ok', () => {
    free();
    suspended.value = undefined;
  });
  ctx.on('session.recovery', (m) => void (code.value = m.code));
  ctx.on('session.ended', ({ reason }) => {
    free();
    ended.value = reason;
    // The title, as on the first day. It also says until when he is suspended.
    if (reason === 'logout' || reason === 'banned' || (reason === 'deleted' && sessionStorage.getItem(SIGN_IN))) location.reload();
  });
  ctx.on('block.list', ({ list }) => {
    free();
    blocked.value = list;
  });

  const remember = (one: Omit<Someone, 'key' | 'at'>): void => {
    const [key, at] = [keyOf(one.who), ctx.state.now()];
    heard.value = [{ ...one, key, at }, ...heard.value.filter((h) => h.key !== key && at - h.at < MET.ms)].slice(0, MET.most);
  };
  ctx.on('talk', ({ from, name }) => void (from !== ctx.state.me.peek()?.id && remember({ who: { t: 'near', player: from }, name })));
  ctx.on('radio.message', ({ id, from }) => void (from && remember({ who: { t: 'radio', callsign: from }, name: from, message: id })));

  // Who follows without a word can be named too, once he is gone.
  setInterval(() => {
    const me = ctx.state.me.peek()?.id;
    for (const e of ctx.state.entities.values()) if (me && e.kind === 'player' && e.id !== me && e.comps.name) remember({ who: { t: 'near', player: e.id }, name: e.comps.name });
  }, MET.everyMs);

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
  /** From a guest to the account he had. A guest without his token is nobody's: he is erased rather than left behind. */
  const signIn = async (): Promise<void> => {
    const { name } = ctx.state.session.peek()!;
    // Not `spawned`: it says what was true when he came in.
    if (ctx.state.playing.peek() && !(await ctx.ui.confirm({ title: ctx.t('switch.title'), text: ctx.t('switch.text'), confirm: ctx.t('switch.go'), danger: true }))) return;
    sessionStorage.setItem(SIGN_IN, '1');
    ask('account.delete', { confirm: name });
  };
  const signingIn = sessionStorage.getItem(SIGN_IN) !== null;
  sessionStorage.removeItem(SIGN_IN);
  return { signIn, signingIn, busy, suspended, ended, code, blocked, heard, ask, command, useRefusal };
}
export type Account = ReturnType<typeof makeAccount>;
