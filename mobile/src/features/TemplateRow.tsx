import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { templateExercises } from '../core/exercises';
import type { Library, Template, Workout } from '../core/types';
import { workoutFromTemplate } from '../core/workout';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { workoutActions } from '../state/store';
import { Badge, Tap, Text } from '../ui/kit';
import { space, TOUCH, useColors } from '../ui/theme';
import { templateIcon } from './icons';
import { templateMenu } from './template-menu';
import { unitFirst } from './start-run';

export function begin(workout: Workout) {
  if (unitFirst()) return;
  haptic.press();
  if (workoutActions.start(workout)) router.push('/workout');
}

export const exerciseCount = (n: number) => (n === 1 ? t('exerciseCount') : t('exercisesCount', { n }));

export const previewTemplate = (template: Template) => router.push({ pathname: '/template/[id]', params: { id: template.id } });

/** Antippen zeigt die Übungen, „Starten“ daneben legt sofort los. */
export function TemplateRow({ library, template, first, detail, startable = true }: {
  library: Library; template: Template; first: boolean;
  /** Steht hinter der Zahl der Übungen */
  detail?: string;
  startable?: boolean;
}) {
  const c = useColors();
  const exercises = templateExercises(library, template).length;
  return (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Tap
        onPress={() => previewTemplate(template)}
        onLongPress={() => templateMenu(template)}
        accessibilityHint={t('previewHint')}
        accessibilityActions={[{ name: 'longpress', label: t('more') }]}
        onAccessibilityAction={() => templateMenu(template)}
        style={styles.name}>
        <Badge icon={templateIcon(library, template)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text>{template.name}</Text>
          <Text variant="small" color="muted">{[exerciseCount(exercises), detail].filter(Boolean).join(' · ')}</Text>
        </View>
      </Tap>
      {startable && exercises > 0 && (
        <Tap
          onPress={() => begin(workoutFromTemplate(library, template))}
          accessibilityLabel={t('startNamed', { name: template.name })}
          style={styles.start}>
          <Text variant="headline" color="accentText">{t('start')}</Text>
        </Tap>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  name: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: space.l, paddingVertical: space.m },
  start: { minWidth: TOUCH, justifyContent: 'center', paddingHorizontal: space.l },
});
