// Zeit im Satz stoppen: Beim Stoppen ist der Satz auch gleich erledigt.
import { haptic } from '../lib/haptics';
import { workoutActions } from '../state/store';
import { checkSet } from './check-set';
import { inputRegistry } from './input-registry';
import type { ShowMessage } from './Toast';

export function toggleHold(entry: number, index: number, running: boolean, show: ShowMessage) {
  inputRegistry.close();
  if (running) {
    checkSet(entry, index, show);
    return;
  }
  haptic.tap();
  workoutActions.startHold(entry, index);
}
