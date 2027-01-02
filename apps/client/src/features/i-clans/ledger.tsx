import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Button, Empty } from '../../core/kit.tsx';
import { type Clans, hour } from './state.ts';

const BOOKS = ['diplomacy.log', 'clan.log'] as const;

/** What happened, as somebody wrote it down by lamplight. It is read where the book is. */
export function Ledger({ c }: { c: Clans }) {
  const { t, text } = c.ctx;
  const lang = c.ctx.lang.value;
  const book = useSignal<(typeof BOOKS)[number]>('diplomacy.log');
  const here = c.clan.value?.atTreasury;
  const read = (): void => BOOKS.forEach((b) => c.read(b));
  useEffect(read, [here]);
  // Each line written comes with a new state: the page follows what happens while it is open.
  useEffect(() => {
    const soon = setTimeout(read, 400);
    return () => clearTimeout(soon);
  }, [c.clan.value, c.ties.value]);
  const all = c.ledger.value;
  const open = all[book.value];
  if (!open || !all['clan.log']) return null;
  // The first line of a clan is its foundation: a book without a line is one that cannot be reached.
  if (!all['clan.log'].entries.length) return <Empty title={t('clan.ledger.away')} text={t('clan.ledger.away.text')} />;
  const days = Map.groupBy(open.entries, (e) => new Date(e.at).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' }));
  return (
    <>
      <div class="clan-books" role="group" aria-label={t('clan.ledger.which')}>
        {BOOKS.map((b) => <button key={b} type="button" aria-pressed={b === book.value} onClick={() => (book.value = b)}>{t(b === 'clan.log' ? 'clan.ledger.clan' : 'clan.ledger.others')}</button>)}
      </div>
      {open.entries.length === 0 && <Empty title={t('clan.ledger.blank')} text={t('clan.ledger.blank.text')} />}
      {[...days].map(([day, entries]) => (
        <section key={day} class="clan-day-page">
          <h3>{day}</h3>
          <ol>
            {entries.map((e) => <li key={e.id}><time dateTime={new Date(e.at).toISOString()}>{hour(e.at, lang)}</time><p>{text(e.text)}</p></li>)}
          </ol>
        </section>
      ))}
      {open.more && <Button onClick={() => c.read(book.value, open.entries.at(-1)!.id)}>{t('clan.ledger.more')}</Button>}
    </>
  );
}
