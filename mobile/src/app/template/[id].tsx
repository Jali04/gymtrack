import { router, useLocalSearchParams } from 'expo-router';
import { useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { templateExercises } from '../../core/exercises';
import { lastTime, workoutFromTemplate } from '../../core/workout';
import { setText } from '../../features/history';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { fullLibrary, langOf, unitOf, useApp, workoutActions } from '../../state/store';
import { Button, Empty, Group, Row, Text } from '../../ui/kit';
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
  const started = useRef(false);
  const template = library.templates.find((x) => x.id === id);
  if (!template) return <Empty title={t('templateGone')} />;

  const planned = workoutFromTemplate(library, template);
  const last = (exId: string) => {
    const entry = { exId, sets: [] };
    const past = lastTime(library, planned, entry);
    if (!past) return t('neverDone');
    const sets = past.sets.filter((s) => s.type !== 'W').map((s) => setText(library, entry, s, unit, lang));
    return sets.length ? `${t('lastTime')}: ${sets.join(', ')}` : t('neverDone');
  };
  const start = () => {
    // Doppelt getippt, während das Blatt zugeht: nur einmal starten.
    if (started.current) return;
    started.current = true;
    haptic.press();
    if (workoutActions.start(workoutFromTemplate(library, template))) router.replace('/workout');
    else started.current = false;
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <Text variant="hero" accessibilityRole="header">{template.name}</Text>
        <Group>
          {templateExercises(library, template).map((ex, i) => (
            <Row key={`${ex.id}-${i}`} first={i === 0} title={ex.name} detail={last(ex.id)} />
          ))}
        </Group>
      </ScrollView>
      {!running && (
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
