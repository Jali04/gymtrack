// Satz abhaken, egal ob über den Kreis oder über die Leiste der Tastatur. Liest
// den Satz immer frisch, damit gerade Getipptes zählt.
import { celebrates } from '../core/workout';
import { haptic } from '../lib/haptics';
import { exerciseName, t } from '../lib/i18n';
import { fullLibrary, getState, workoutActions } from '../state/store';
import { inputRegistry } from './input-registry';
import type { ShowMessage } from './Toast';

const isDone = (entry: number, index: number) => !!getState().current?.exercises[entry]?.sets[index]?.done;

export function checkSet(entry: number, index: number, show: ShowMessage) {
  if (isDone(entry, index)) return;
  // Tastatur zu, damit Pause und Frage nach der Anstrengung zu sehen sind.
  inputRegistry.close();
  const result = workoutActions.checkSet(entry, index);
  if (result.kind === 'empty') {
    haptic.warning();
    show(t(result.reason));
    return;
  }
  haptic.success();
  if (result.record) {
    const { current } = getState();
    const done = current?.exercises[entry];
    show(`${t('newRecord')}: ${exerciseName(result.record.name)}`, undefined, !!done && celebrates(fullLibrary(getState()), current, done, result.record));
  }
  else if (result.next) show(`${t('nextUp')} ${exerciseName(result.next)}`);
}

export function toggleSet(entry: number, index: number, show: ShowMessage) {
  if (!isDone(entry, index)) {
    checkSet(entry, index, show);
    return;
  }
  haptic.tap();
  workoutActions.uncheckSet(entry, index);
}
