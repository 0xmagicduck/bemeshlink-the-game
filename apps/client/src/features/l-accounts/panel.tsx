import type { ServerMessages } from '@bml/shared';
import { REPORT_REASONS, nameKey, nameProblem, passwordProblem } from '@bml/shared/rules/l-accounts/index';
import { signal, useSignal } from '@preact/signals';
import type { TargetedSubmitEvent } from 'preact';
import { useEffect } from 'preact/hooks';
import type { ClientContext } from '../../core/api.ts';
import { Button, Crease, Empty, Field, List, Tabs } from '../../core/kit.tsx';
import { type Account, type Someone, keyOf } from './account.ts';
import { Refused, Secret, read } from './screens.tsx';

type Named = Pick<Someone, 'who' | 'name' | 'message'>;
type Form = TargetedSubmitEvent<HTMLFormElement>;
const DAY = 24 * 60;

export function makePanel(ctx: ClientContext, account: Account) {
  const { t, lang } = ctx;
  const { busy, blocked, heard, ask, command, useRefusal } = account;
  const tab = signal('mine');
  /** Who the sheet is about. */
  const chosen = signal<Named | undefined>(undefined);
  const show = (one: Named): void => {
    chosen.value = one;
    tab.value = 'people';
    ctx.ui.open('account');
  };

  // ---- The account -----------------------------------------------------------------------------------------------------
  const Keep = () => {
    const refused = useRefusal();
    const problem = useSignal<{ name?: string; password?: string }>({});
    const submit = (e: Form): void => {
      e.preventDefault();
      const { name = '', password = '' } = read(e.currentTarget);
      const [n, p] = [nameProblem(name.trim()), passwordProblem(password, name)];
      problem.value = { ...(n && { name: n }), ...(p && { password: p }) };
      if (!n && !p) ask('session.convert', { name: name.trim(), password });
    };
    return (
      <form class="stack" onSubmit={submit}>
        <p>{t('keep.text')}</p>
        <Field label={t('account.name')} hint={t('keep.nameHint')} error={problem.value.name && t(problem.value.name)}>
          <input name="name" required maxLength={20} autocomplete="username" spellcheck={false} />
        </Field>
        <Secret ctx={ctx} label={t('account.password')} name="password" fresh hint={t('account.passwordHint')} error={problem.value.password && t(problem.value.password)} />
        <Refused ctx={ctx} code={refused} />
        <Button tone="primary" type="submit" disabled={busy.value}>
          {t(busy.value ? 'arrival.busy' : 'keep.go')}
        </Button>
      </form>
    );
  };

  const Password = ({ done }: { done: () => void }) => {
    const refused = useRefusal();
    const problem = useSignal('');
    return (
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const { old = '', password = '' } = read(e.currentTarget);
          problem.value = passwordProblem(password, ctx.state.session.value?.name ?? '') ?? '';
          if (!problem.value) ask('session.password', { old, password });
        }}
      >
        <input type="text" name="username" autocomplete="username" value={ctx.state.session.value?.name} hidden />
        <p>{t('mine.passwordText')}</p>
        <Secret ctx={ctx} label={t('account.oldPassword')} name="old" />
        <Secret ctx={ctx} label={t('account.newPassword')} name="password" fresh hint={t('account.passwordHint')} error={problem.value && t(problem.value)} />
        <Refused ctx={ctx} code={refused} />
        <div class="row">
          <Button tone="primary" type="submit" disabled={busy.value}>
            {t('account.change')}
          </Button>
          <Button tone="quiet" onClick={done}>
            {t('account.back')}
          </Button>
        </div>
      </form>
    );
  };

  const Erase = ({ name, guest, done }: { name: string; guest: boolean; done: () => void }) => {
    const refused = useRefusal();
    const typed = useSignal('');
    return (
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const { confirm = '', password } = read(e.currentTarget);
          ask('account.delete', { confirm, ...(password !== undefined && { password }) });
        }}
      >
        <h3 class="named">{t('erase.title')}</h3>
        <p>{t('erase.text')}</p>
        <Field label={t('erase.confirm', { name })}>
          <input name="confirm" required maxLength={20} autocomplete="off" spellcheck={false} onInput={(e) => (typed.value = e.currentTarget.value)} />
        </Field>
        {!guest && <Secret ctx={ctx} label={t('account.password')} name="password" />}
        <Refused ctx={ctx} code={refused} />
        <div class="row">
          <Button tone="danger" type="submit" disabled={busy.value || nameKey(typed.value) !== nameKey(name)}>
            {t('erase.go')}
          </Button>
          <Button tone="quiet" onClick={done}>
            {t('account.back')}
          </Button>
        </div>
      </form>
    );
  };

  const view = signal<'all' | 'password' | 'erase'>('all');
  ctx.on('toast', ({ text }) => void (text.key === 'account.passwordChanged' && (view.value = 'all')));
  const Mine = () => {
    const session = ctx.state.session.value;
    if (!session) return null;
    const { name, guest } = session;
    const back = (): void => void (view.value = 'all');
    if (view.value === 'erase') return <Erase name={name} guest={guest} done={back} />;
    if (view.value === 'password') return <Password done={back} />;
    return (
      <>
        <h3 class="named">{name}</h3>
        {guest ? (
          <Keep />
        ) : (
          <div class="stack">
            <p>{t('mine.kept')}</p>
            <Button onClick={() => (view.value = 'password')}>{t('mine.password')}</Button>
            <div class="row">
              <Button onClick={() => ctx.send('session.logout', { everywhere: false })}>{t('mine.logout')}</Button>
              <Button onClick={() => ctx.send('session.logout', { everywhere: true })}>{t('mine.everywhere')}</Button>
            </div>
          </div>
        )}
        <Crease class="stack">
          <h3>{t('data.title')}</h3>
          <p>{t('data.text')}</p>
          <div class="row">
            <Button disabled={busy.value} onClick={() => ask('account.export', {})}>
              {t('data.export')}
            </Button>
            <Button tone="quiet" class="away-for-good" onClick={() => (view.value = 'erase')}>
              {t('data.erase')}
            </Button>
          </div>
        </Crease>
      </>
    );
  };

  // ---- The others ------------------------------------------------------------------------------------------------------
  const isBlocked = (who: Named['who']): boolean => blocked.value.some((b) => keyOf(b.who) === keyOf(who));
  const unblock = (who: Named['who']): void => ask('block.set', { who, on: false });

  const One = ({ one }: { one: Named }) => {
    const radio = one.who.t === 'radio';
    const mute = !isBlocked(one.who);
    return (
      <>
        <div class="row between">
          <h3 class="named">{one.name}</h3>
          <Button tone="quiet" onClick={() => (chosen.value = undefined)}>
            {t('account.back')}
          </Button>
        </div>
        <div class="stack">
          <p>{t(mute ? (radio ? 'block.radio' : 'block.near') : 'block.done')}</p>
          <Button disabled={busy.value} onClick={() => ask('block.set', { who: one.who, on: mute })}>
            {t(mute ? 'block.go' : 'block.undo')}
          </Button>
        </div>
        <Crease>
          <form
            class="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const { reason = 'other', text = '' } = read(e.currentTarget);
              ask('report.send', { who: one.who, reason: reason as (typeof REPORT_REASONS)[number], text, ...(one.message !== undefined && { message: one.message }) });
              chosen.value = undefined;
            }}
          >
            <p>{t(radio ? 'report.radio' : 'report.near')}</p>
            <Field label={t('report.reason')}>
              <select name="reason">
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`report.${r}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('report.text')}>
              <textarea name="text" rows={3} maxLength={500} />
            </Field>
            <Button type="submit" disabled={busy.value}>
              {t('report.go')}
            </Button>
          </form>
        </Crease>
      </>
    );
  };

  const People = () => {
    void ctx.state.revision.value;
    if (chosen.value) return <One key={keyOf(chosen.value.who)} one={chosen.value} />;
    const me = ctx.state.me.value?.id;
    const inView = [...ctx.state.entities.values()].filter((e) => e.kind === 'player' && e.id !== me && e.comps.name).map((e): Named & { key: string; detail: string } => ({ key: `n${e.id}`, who: { t: 'near', player: e.id }, name: e.comps.name!, detail: t('people.near') }));
    const others = heard.value.filter((h) => !inView.some((v) => v.key === h.key)).map((h) => ({ ...h, detail: t(h.who.t === 'radio' ? 'people.radio' : 'people.heard', { n: Math.max(Math.round((ctx.state.now() - h.at) / 60_000), 1) }) }));
    const all = [...inView, ...others].filter((p) => !isBlocked(p.who));
    return (
      <>
        <List
          label={t('people.title')}
          rows={all.map((p) => ({ id: p.key, title: p.name, detail: p.detail, onSelect: () => (chosen.value = p) }))}
          empty={<Empty title={t('people.none')} text={t('people.noneText')} />}
        />
        {blocked.value.length > 0 && (
          <Crease class="stack">
            <h3>{t('people.blocked')}</h3>
            <List
              label={t('people.blocked')}
              rows={blocked.value.map(({ who, name }) => ({
                id: keyOf(who),
                title: name,
                detail: t(who.t === 'radio' ? 'people.asRadio' : 'people.asNear'),
                end: (
                  <Button disabled={busy.value} aria-label={`${t('block.undo')} : ${name}`} onClick={() => unblock(who)}>
                    {t('block.undo')}
                  </Button>
                ),
              }))}
            />
          </Crease>
        )}
      </>
    );
  };

  // ---- Moderation ------------------------------------------------------------------------------------------------------
  const when = (iso: string | undefined): string => (iso ? new Date(iso).toLocaleString(lang.value, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const duration = (min: number): string => (min >= DAY ? t('mod.days', { n: min / DAY }) : t('mod.minutes', { n: min }));
  const reasonOf = (r: string | undefined): string => ((REPORT_REASONS as readonly string[]).includes(r ?? '') ? t(`report.${r!}`) : (r ?? ''));

  /** A player as a moderator sees him: what was decided about him, never where he is. */
  const File = ({ who, report, done }: { who: string; report?: string; done: () => void }) => {
    const sheet = useSignal<string[][] | undefined>(undefined);
    const words = useSignal<string[][]>([]);
    const load = async (): Promise<void> => {
      sheet.value = await command('mod.player', who);
      if (!sheet.value) done();
    };
    useEffect(() => {
      void load();
      if (report) void command('mod.report', report).then((r) => (words.value = r ?? []));
    }, []);
    const [person, ...past] = sheet.value ?? [];
    if (!person) return <p>{t('arrival.busy')}</p>;
    const [id, name, role, kind, created, seen, banned, muted, reports] = person as [string, string, string, string, string, string, string, string, string];
    const act = async (...args: Parameters<typeof command>): Promise<void> => {
      if (await command(...args)) await load();
    };
    const sanction = (e: Form): void => {
      e.preventDefault();
      const { what = 'mod.mute 30', why = '' } = read(e.currentTarget);
      const [verb, minutes] = what.split(' ') as [string, string];
      void act(verb, id, ...(minutes ? [minutes] : []), why.trim());
    };
    return (
      <>
        <div class="row between">
          <h3 class="named">{name}</h3>
          <Button tone="quiet" onClick={done}>
            {t('account.back')}
          </Button>
        </div>
        <dl class="facts">
          <dt>{t('mod.account')}</dt>
          <dd>{`${id}, ${t(kind === 'guest' ? 'mod.guestRole' : roleKey(role))}`}</dd>
          <dt>{t('mod.since')}</dt>
          <dd>{when(created)}</dd>
          <dt>{t('mod.seen')}</dt>
          <dd>{when(seen)}</dd>
          <dt>{t('mod.reportsOf')}</dt>
          <dd>{reports}</dd>
          {muted && (
            <>
              <dt>{t('mod.mutedUntil')}</dt>
              <dd>{when(muted)}</dd>
            </>
          )}
          {banned && (
            <>
              <dt>{t('mod.bannedUntil')}</dt>
              <dd>{when(banned)}</dd>
            </>
          )}
        </dl>
        {words.value.length > 0 && (
          <Crease class="stack">
            {words.value.map(([what, text], i) => (
              <div key={i}>
                <h3>{t(what === 'by' ? 'mod.by' : what === 'named' ? 'mod.named' : what === 'said' ? 'mod.said' : 'mod.text')}</h3>
                <p class="quote">{text || t('mod.erased')}</p>
              </div>
            ))}
            <div class="row">
              {(['dismissed', 'sanctioned'] as const).map((outcome) => (
                <Button key={outcome} onClick={() => void command('mod.close', report!, outcome).then((ok) => ok && done())}>
                  {t(outcome === 'dismissed' ? 'mod.dismiss' : 'mod.settle')}
                </Button>
              ))}
            </div>
          </Crease>
        )}
        <Crease>
          <form class="stack" onSubmit={sanction}>
            <Field label={t('mod.sanction')}>
              <select name="what">
                {[30, DAY, 7 * DAY].map((m) => (
                  <option key={m} value={`mod.mute ${m}`}>
                    {t('mod.mute', { time: duration(m) })}
                  </option>
                ))}
                <option value="mod.kick">{t('mod.kick')}</option>
                {[DAY, 7 * DAY, 30 * DAY, 3650 * DAY].map((m) => (
                  <option key={m} value={`mod.ban ${m}`}>
                    {m > 365 * DAY ? t('mod.banForGood') : t('mod.ban', { time: duration(m) })}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('mod.why')} hint={t('mod.whyHint')}>
              <input name="why" required maxLength={120} autocomplete="off" />
            </Field>
            <Button tone="danger" type="submit">
              {t('mod.apply')}
            </Button>
          </form>
          <div class="row">
            {muted && <Button onClick={() => void act('mod.mute', id, 0)}>{t('mod.unmute')}</Button>}
            {banned && <Button onClick={() => void act('mod.ban', id, 0)}>{t('mod.unban')}</Button>}
          </div>
        </Crease>
        {ctx.state.session.value?.role === 'admin' && kind !== 'guest' && (
          <Crease>
            <Field label={t('mod.role')}>
              <select value={role} onChange={(e) => void act('mod.role', id, e.currentTarget.value)}>
                <option value="player">{t('mod.playerRole')}</option>
                <option value="moderator">{t('mod.moderatorRole')}</option>
                <option value="admin">{t('mod.adminRole')}</option>
              </select>
            </Field>
          </Crease>
        )}
        {past.length > 0 && (
          <Crease class="stack">
            <h3>{t('mod.past')}</h3>
            <List label={t('mod.past')} rows={past.map(([at, action, ...rest], i) => ({ id: i, title: sentence(action, rest), detail: when(at) }))} />
          </Crease>
        )}
      </>
    );
  };
  const roleKey = (role: string): string => (role === 'admin' ? 'mod.adminRole' : role === 'moderator' ? 'mod.moderatorRole' : 'mod.playerRole');
  /** A line of the journal, as one says it. */
  const sentence = (action = '', [a = '', ...rest]: string[]): string => {
    const why = rest.join(' ');
    if (action === 'mod.mute') return a === '0' ? t('mod.unmute') : `${t('mod.mute', { time: duration(Number(a)) })} : ${why}`;
    if (action === 'mod.ban') return a === '0' ? t('mod.unban') : `${Number(a) > 365 * DAY ? t('mod.banForGood') : t('mod.ban', { time: duration(Number(a)) })} : ${why}`;
    if (action === 'mod.kick') return `${t('mod.kick')} : ${a}`;
    if (action.endsWith('.role')) return `${t('mod.didRole')} : ${a && t(roleKey(a))}`;
    if (action === 'mod.close') return `${t('mod.didClose')} : ${t(why === 'dismissed' ? 'mod.dismiss' : 'mod.settle')}`;
    const plain = { 'mod.reports': t('mod.didReports'), 'mod.report': t('mod.didReport'), 'mod.player': t('mod.didPlayer'), 'mod.journal': t('mod.journal') }[action];
    return plain ?? [action, a, why].filter(Boolean).join(' ');
  };

  const Moderation = () => {
    const open = useSignal<{ who: string; report?: string } | undefined>(undefined);
    const list = useSignal<string[][] | undefined>(undefined);
    const journal = useSignal<string[][] | undefined>(undefined);
    useEffect(() => {
      if (!open.value) void command('mod.reports').then((r) => (list.value = r ?? []));
    }, [open.value]);
    if (open.value) return <File {...open.value} done={() => (open.value = undefined)} />;
    return (
      <>
        <List
          label={t('mod.reports')}
          rows={(list.value ?? []).map(([id, at, reason, name, who, n]) => ({ id: id!, title: name!, detail: `${reasonOf(reason)}, ${when(at)}`, end: Number(n) > 1 ? t('mod.times', { n: n! }) : undefined, onSelect: () => (open.value = { who: who!, report: id! }) }))}
          empty={list.value && <Empty title={t('mod.none')} text={t('mod.noneText')} />}
        />
        <Crease>
          <form
            class="find"
            onSubmit={(e) => {
              e.preventDefault();
              open.value = { who: read(e.currentTarget).who!.trim() };
            }}
          >
            <Field label={t('mod.find')}>
              <input name="who" required maxLength={20} autocomplete="off" spellcheck={false} />
            </Field>
            <Button type="submit">{t('mod.open')}</Button>
          </form>
        </Crease>
        {ctx.state.session.value?.role === 'admin' && (
          <Crease class="stack">
            {journal.value ? (
              <List label={t('mod.journal')} rows={journal.value.map(([id, at, by, action, target, ...args]) => ({ id: id!, title: sentence(action, args), detail: [by || t('mod.console'), target, when(at)].filter(Boolean).join(', ') }))} />
            ) : (
              <Button onClick={() => void command('mod.journal').then((r) => (journal.value = r))}>{t('mod.journal')}</Button>
            )}
          </Crease>
        )}
      </>
    );
  };

  const Panel = () => {
    const role: ServerMessages['session.ok']['role'] = ctx.state.session.value?.role ?? 'player';
    return (
      <Tabs
        label={t('account.title')}
        value={tab}
        tabs={[
          { id: 'mine', title: t('account.mine'), content: () => <Mine /> },
          { id: 'people', title: t('people.title'), content: () => <People /> },
          ...(role === 'player' ? [] : [{ id: 'mod', title: t('mod.title'), content: () => <Moderation /> }]),
        ]}
      />
    );
  };
  return { Panel, show };
}
