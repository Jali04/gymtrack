import { t } from '../lib/i18n';
import { signOut } from '../state/account';
import { getState } from '../state/store';
import { confirm, notice } from '../ui/dialogs';

/** Fragt nach und sagt dazu, was mit noch nicht hochgeladenen Trainings passiert. */
export function askSignOut(onDone?: () => void) {
  const { current, localWorkouts } = getState();
  if (current) {
    notice(t('finishFirst'));
    return;
  }
  const n = localWorkouts.length;
  const body = n === 0 ? t('signOutBody') : n === 1 ? t('signOutPendingOne') : t('signOutPending', { n });
  confirm(t('signOutTitle'), body, t('signOut'), () => void signOut().then(onDone), true);
}
