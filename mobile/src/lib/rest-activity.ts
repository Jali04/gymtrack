// Countdown auf dem Sperrbildschirm und in der Dynamic Island (nur iPhone).
// iOS zählt selbst herunter und zeigt danach „Pause beendet“, auch wenn die App
// schläft (bei Pausen unter 2 Minuten steht erst kurz 0:00 da). Verschwinden kann die Anzeige erst, wenn die App wieder offen ist.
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
let timer: ReturnType<typeof setTimeout> | undefined;

// Nacheinander, sonst kann ein schnelles „Start, Überspringen“ eine Anzeige stehen lassen.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => {
  queue = queue.then(job).catch(() => {});
};

/**
 * Zeigt die laufende Pause an, ohne Pause kommt die Anzeige weg. Läuft die Zeit
 * bei offener App ab, verschwindet sie von selbst, egal welcher Bildschirm offen ist.
 */
export function syncRestActivity(rest: RestTimer | null) {
  if (!native) return;
  const running = rest && rest.endAt > Date.now() ? rest : null;
  shownUntil = running?.endAt ?? null;
  clearTimeout(timer);
  if (running) {
    // Kleiner Zuschlag: Ein Timer darf minimal zu früh kommen, dann bliebe die Anzeige stehen.
    timer = setTimeout(removeIfOver, running.endAt - Date.now() + 250);
    enqueue(() => native.show(running.endAt - running.totalSec * 1000, running.endAt, t('pause'), t('restOver')));
  } else {
    enqueue(() => native.end());
  }
}

/** Nur bei offener App: Auf dem Sperrbildschirm soll „Pause beendet“ stehen bleiben. */
function removeIfOver() {
  if (AppState.currentState === 'active' && shownUntil != null && shownUntil <= Date.now()) syncRestActivity(null);
}

if (native) AppState.addEventListener('change', removeIfOver);
