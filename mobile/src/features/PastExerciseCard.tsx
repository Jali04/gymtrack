import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { View } from 'react-native';

import { entryName, entryType, isUnilateral } from '../core/exercises';
import { clock } from '../core/format';
import type { Library, Workout } from '../core/types';
import { entryHasData, setHasData } from '../core/workout';
import { haptic } from '../lib/haptics';
import { exerciseName, t } from '../lib/i18n';
import { pastActions } from '../state/store';
import { confirm, menu } from '../ui/dialogs';
import { Card, IconButton, Text } from '../ui/kit';
import { AddSet, Columns, DayNote, IntervalRows, styles } from './ExerciseCard';
import { inputRegistry } from './input-registry';
import { EffortPicker, fieldsFor, SetRow, type RowSettings } from './SetRow';
import type { ShowMessage } from './Toast';

/** Eine Übung in einem gespeicherten Training: wie im Training, aber ohne Abhaken, Pause und Vorschläge. */
export function PastExerciseCard({
  library, workout, index, settings, onMessage,
}: { library: Library; workout: Workout; index: number; settings: RowSettings; onMessage: ShowMessage }) {
  const entry = workout.exercises[index];
  const type = entryType(library, entry);
  const name = exerciseName(entryName(library, entry));
  const fields = fieldsFor(type, settings);
  const effort = settings.effort && type === 'strength';
  const [asked, setAsked] = useState<string | null>(null);

  const remove = () => {
    const drop = () => pastActions.removeExercise(index);
    if (entryHasData(entry)) confirm(t('removeExercise'), t('removeExerciseBody'), t('remove'), drop, true);
    else drop();
  };
  const openMenu = () => {
    inputRegistry.close();
    menu(name, [
      { label: t('noteMenu'), onPress: () => router.push({ pathname: '/note', params: { index, for: 'past' } }) },
      // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
      { label: t('removeExercise'), danger: true, onPress: () => setTimeout(remove, 350) },
    ]);
  };

  const counts = { N: 0, W: 0, D: 0 };
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" accessibilityRole="header">{name}</Text>
          {!entry.isCustom && isUnilateral(library, entry.exId) && <Text variant="small" color="muted">{t('perSide')}</Text>}
        </View>
        <IconButton icon="ellipsis" label={`${t('more')}: ${name}`} onPress={openMenu} />
      </View>
      {!!entry.note && <DayNote text={entry.note} onPress={() => router.push({ pathname: '/note', params: { index, for: 'past' } })} />}
      {entry.sets.length > 0 && <Columns fields={fields} effort={effort} />}
      {entry.sets.map((set, k) => {
        const number = ++counts[set.type ?? 'N'];
        const asking = effort && set.type !== 'W' && asked === set.key;
        return (
          <Fragment key={set.key}>
            <SetRow
              entry={index}
              index={k}
              number={number}
              // Hier ist jeder Satz erledigt, das muss nicht hervorstechen.
              set={{ ...set, done: false }}
              type={type}
              fields={fields}
              effort={effort}
              asking={asking}
              onEffort={() => {
                inputRegistry.close();
                setAsked(asking ? null : set.key ?? null);
              }}
              onRemove={() => {
                haptic.warning();
                inputRegistry.close();
                pastActions.removeSet(index, k);
                if (setHasData(set)) onMessage(t('setDeleted'), { label: t('undo'), onPress: () => pastActions.restoreSet(entry.key, k, set) });
              }}
            />
            {asking && <EffortPicker entry={index} index={k} set={set} onDone={() => setAsked(null)} />}
          </Fragment>
        );
      })}
      {Number(entry.timerSec) > 0 && <Text style={styles.duration}>{`${t('duration')}: ${clock(Number(entry.timerSec))}`}</Text>}
      <IntervalRows entry={entry} onRemove={(k) => pastActions.removeIntervals(index, k)} />
      <AddSet name={name} onPress={() => pastActions.addSet(index, type)} />
    </Card>
  );
}
