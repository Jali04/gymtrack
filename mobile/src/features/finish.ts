import { router } from 'expo-router';

import { easeInHint, isCalm, openItems } from '../core/workout';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { runActions, runInWorkout } from '../state/run';
import { fullLibrary, getState, workoutActions } from '../state/store';
import { confirm, menu, notice } from '../ui/dialogs';
import { inputRegistry } from './input-registry';

/** Beendet das laufende Training nach einer Rückfrage und zeigt die Zusammenfassung. */
export function finishWorkout(open: 'replace' | 'push') {
  inputRegistry.close();
  workoutActions.stopHolds();
  const workout = getState().current;
  if (!workout) return;
  if (runInWorkout()) {
    confirm(t('runStillOpen'), t('runStillOpenBody'), t('runPlace'), () => {
      // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
      setTimeout(runActions.finish(false) ? () => finishWorkout(open) : () => notice(t('runLoading')), 350);
    });
    return;
  }
  const items = openItems(workout);
  if (!items.hasData) {
    notice(t('nothingLogged'), t('nothingLoggedBody'));
    return;
  }
  const save = (keepUnchecked: boolean) => {
    // Vorher fragen: Im gespeicherten Training steht nicht mehr, warum es leichter war.
    const library = fullLibrary(getState());
    const ease = easeInHint(library, workout) ?? (isCalm(library, workout) ? 'calm' : null);
    const done = workoutActions.finish(keepUnchecked);
    haptic.success();
    void syncNow();
    if (done) router[open]({ pathname: '/summary', params: { id: done.id, ...(ease && { ease }) } });
  };
  const lost = [
    items.incompleteSets === 1 ? t('finishIncompleteOne') : items.incompleteSets ? t('finishIncomplete', { n: items.incompleteSets }) : '',
    items.emptyExercises ? t('finishEmpty') : '',
  ].filter(Boolean).join('\n');
  if (!items.uncheckedSets) {
    confirm(t('finishTitle'), lost, t('finish'), () => save(true));
    return;
  }
  const title = items.uncheckedSets === 1
    ? t('finishUncheckedShortOne')
    : t('finishUncheckedShort', { n: items.uncheckedSets });
  menu([title, lost].filter(Boolean).join('\n'), [
    { label: t('finishKeep'), onPress: () => save(true) },
    // Ohne einen einzigen abgehakten Satz bliebe nichts übrig.
    ...(items.checkedSets ? [{ label: t('finishDrop'), onPress: () => save(false) }] : []),
  ]);
}

export function askDiscard(before?: () => void) {
  confirm(t('discardTitle'), t(runInWorkout() ? 'discardRunBody' : 'discardBody'), t('discard'), () => {
    before?.();
    // Sonst liefe GPS ohne Ziel weiter.
    if (runInWorkout()) runActions.discard();
    workoutActions.discard();
  }, true);
}
