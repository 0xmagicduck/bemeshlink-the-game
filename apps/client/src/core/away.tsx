import { signal } from '@preact/signals';
import { Button } from './kit.tsx';
import { t } from './i18n.ts';

const online = signal(navigator.onLine);
for (const name of ['online', 'offline']) addEventListener(name, () => void (online.value = navigator.onLine));

/** Before the world is there: a set tuned to nothing. The needle looks along the band, and no mark ever rises. */
export const Away = ({ retry }: { retry: () => void }) => (
  <div class="away">
    <div class="away-text">
      <h1>{t('away.title')}</h1>
      <p role="status">{t(online.value ? 'away.server' : 'away.network')}</p>
      <Button tone="primary" onClick={retry}>
        {t('net.retry')}
      </Button>
    </div>
    <div class="away-dial" aria-hidden="true">
      <i />
    </div>
  </div>
);
