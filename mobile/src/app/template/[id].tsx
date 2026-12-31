import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { templateExercises } from '../../core/exercises';
import { targetOf } from '../../core/targets';
import { lastTime, workoutFromTemplate } from '../../core/workout';
import { setText, targetText } from '../../features/history';
import { exerciseIcon } from '../../features/icons';
import { templateMenu } from '../../features/template-menu';
import { unitFirst } from '../../features/start-run';
import { haptic } from '../../lib/haptics';
import { exerciseName, t } from '../../lib/i18n';
import { fullLibrary, langOf, unitOf, useApp, workoutActions } from '../../state/store';
import { Button, Empty, Group, IconButton, Row, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';

/** Was in der Vorlage steckt und was beim letzten Mal ging, bevor man loslegt. */
export default function TemplatePreview() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const running = useApp((s) => s.current != null);
  const [starting, setStarting] = useState(false);
  const found = library.templates.find((x) => x.id === id);
  // Wird die Vorlage gelöscht, bleibt sie stehen, bis das Blatt zu ist.
  const [atOpen] = useState(found);
  const template = found ?? atOpen;
  if (!template) return <Empty title={t('templateGone')} />;

  const exercises = templateExercises(library, template);
  const planned = workoutFromTemplate(library, template);
  const last = (exId: string) => {
    const entry = { exId, sets: [] };
    const past = lastTime(library, planned, entry);
    if (!past) return t('noLast');
    const sets = past.sets.filter((s) => s.type !== 'W').map((s) => setText(library, entry, s, unit, lang));
    return sets.length ? `${t('lastTime')}: ${sets.join(', ')}` : t('noLast');
  };
  const details = (exId: string) => {
    const target = targetOf(template, exId);
    return [target && `${t('target')}: ${targetText(target)}`, last(exId)].filter(Boolean).join('\n');
  };
  const start = () => {
    if (unitFirst() || !workoutActions.start(workoutFromTemplate(library, template))) return;
    haptic.press();
    setStarting(true);
    router.replace('/workout');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <Text variant="hero" accessibilityRole="header" style={{ flex: 1 }}>{template.name}</Text>
          <IconButton icon="ellipsis" label={`${t('more')}: ${template.name}`} onPress={() => templateMenu(template, () => router.back())} />
        </View>
        {!exercises.length && <Text color="muted">{t('templateEmpty')}</Text>}
        <Group>
          {exercises.map((ex, i) => (
            <Row key={`${ex.id}-${i}`} first={i === 0} icon={exerciseIcon(library, ex)} title={exerciseName(ex.name)} detail={details(ex.id)} />
          ))}
        </Group>
      </ScrollView>
      {/* Bleibt stehen, während das Blatt zugeht. */}
      {exercises.length > 0 && (!running || starting) && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.m, borderTopColor: c.line }]}>
          <Button label={t('start')} icon="play.fill" onPress={start} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
