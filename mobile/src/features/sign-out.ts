import { t } from '../lib/i18n';
import { signOut } from '../state/account';
import { photosOf } from '../state/photos';
import { storage } from '../state/storage';
import { getState } from '../state/store';
import { confirm, notice } from '../ui/dialogs';

/** Fragt nach und sagt dazu, was mit noch nicht hochgeladenen Trainings passiert. */
export function askSignOut(onDone?: () => void) {
  const { current, localWorkouts, edits, scope } = getState();
  if (current || storage.run(scope)) {
    notice(t('finishFirst'));
    return;
  }
  const n = localWorkouts.length;
  const body = [
    n === 1 ? t('signOutPendingOne') : n ? t('signOutPending', { n }) : '',
    edits.length ? t('signOutEdits') : '',
  ].filter(Boolean);
  if (!body.length) body.push(t('signOutBody'));
  if (photosOf(scope).length) body.push(t('signOutPhotos'));
  if (storage.hasMovement(scope)) body.push(t('signOutMovement'));
  confirm(t('signOutTitle'), body.join('\n'), t('signOut'), () => void signOut().then(onDone), true);
}
