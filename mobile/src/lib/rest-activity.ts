// Countdown auf dem Sperrbildschirm und in der Dynamic Island (nur iPhone).
// iOS zählt selbst herunter und zeigt am Ende „Pause beendet“, auch wenn die
// App schläft. Verschwinden kann die Anzeige erst, wenn die App wieder offen ist.
import { requireOptionalNativeModule } from 'expo';
import { AppState } from 'react-native';

import type { RestTimer } from '../core/rest';
import { t } from './i18n';

interface RestActivityModule {
  show(startAt: number, endAt: number, title: string, overTitle: string): Promise<void>;
  end(): Promise<void>;
}

const native = requireOptionalNativeModule<RestActivityModule>('RestActivity');

let shownUntil: number | null = null;

// Nacheinander, sonst kann ein schnelles „Start, Überspringen“ eine Anzeige stehen lassen.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => {
  queue = queue.then(job).catch(() => {});
};

/** Zeigt die laufende Pause an. Ohne Pause oder nach ihrem Ende kommt die Anzeige weg. */
export function syncRestActivity(rest: RestTimer | null) {
  if (!native) return;
  const running = rest && rest.endAt > Date.now() ? rest : null;
  shownUntil = running?.endAt ?? null;
  if (running) {
    enqueue(() => native.show(running.endAt - running.totalSec * 1000, running.endAt, t('pause'), t('restOver')));
  } else {
    enqueue(() => native.end());
  }
}

if (native) {
  AppState.addEventListener('change', (s) => {
    if (s === 'active' && shownUntil != null && shownUntil <= Date.now()) syncRestActivity(null);
  });
}
