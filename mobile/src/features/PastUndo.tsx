import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { pastActions, useApp } from '../state/store';
import { Toast } from './Toast';

/** Meldung nach dem Ändern (auf der Seite des Trainings, `id`) oder nach dem Löschen (im Verlauf). */
export function PastUndo({ id }: { id?: string }) {
  const last = useApp((s) => s.pastUndo);
  const message = last && (id ? last.after && last.before.id === id : !last.after)
    ? { id: last.id, text: t(id ? 'workoutSaved' : 'workoutDeleted'), action: { label: t('undo'), onPress: undo } }
    : null;
  return <Toast message={message} onDone={pastActions.forgetUndo} />;
}

function undo() {
  pastActions.undo();
  void syncNow();
}
