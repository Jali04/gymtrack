import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { pastActions, useApp } from '../state/store';
import { Toast } from './Toast';

/** Meldung nach dem Ändern oder Löschen eines gespeicherten Trainings. */
export function PastUndo({ deleted }: { deleted: boolean }) {
  const last = useApp((s) => s.pastUndo);
  const message = last && !last.after === deleted
    ? { id: last.id, text: t(deleted ? 'workoutDeleted' : 'workoutSaved'), action: { label: t('undo'), onPress: undo } }
    : null;
  return <Toast message={message} onDone={pastActions.forgetUndo} />;
}

function undo() {
  pastActions.undo();
  void syncNow();
}
