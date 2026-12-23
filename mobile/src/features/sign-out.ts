import { t } from '../lib/i18n';
import { signOut } from '../state/account';
import { getState } from '../state/store';
import { confirm, notice } from '../ui/dialogs';

/** Fragt nach und sagt dazu, was mit noch nicht hochgeladenen Trainings passiert. */
export function askSignOut(onDone?: () => void) {
  const { current, localWorkouts, edits } = getState();
  if (current) {
    notice(t('finishFirst'));
    return;
  }
  const n = localWorkouts.length;
  const body = [
    n === 1 ? t('signOutPendingOne') : n ? t('signOutPending', { n }) : '',
    edits.length ? t('signOutEdits') : '',
  ].filter(Boolean).join('\n') || t('signOutBody');
  confirm(t('signOutTitle'), body, t('signOut'), () => void signOut().then(onDone), true);
}
