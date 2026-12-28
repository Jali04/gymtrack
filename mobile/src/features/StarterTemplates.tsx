import { router } from 'expo-router';
import { AccessibilityInfo, View } from 'react-native';

import { STARTERS, starterNames } from '../core/starter';
import { haptic } from '../lib/haptics';
import { exerciseName, t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { addStarters, fullLibrary, langOf, useApp } from '../state/store';
import { Button, Group, Row, Text } from '../ui/kit';
import { space } from '../ui/theme';

/** Vorschlag für alle, die noch keine Vorlage haben. */
export function StarterTemplates() {
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const adopt = () => {
    addStarters();
    haptic.success();
    AccessibilityInfo.announceForAccessibility(t('startersAdded'));
    void syncNow();
    // Dort stehen sie mit „Starten“, auf der Trainingsseite wären sie sonst einfach weg.
    router.push('/template/list');
  };
  return (
    <Group title={t('starters')}>
      {STARTERS.map(({ name, slots }, i) => (
        <Row key={name} first={i === 0} icon="dumbbell.fill" title={t(name)} detail={starterNames(library, slots, lang).map(exerciseName).join(', ')} />
      ))}
      <View style={{ padding: space.l, paddingTop: space.s, gap: space.m }}>
        <Text variant="small" color="muted">{t('startersBody')}</Text>
        <Button kind="secondary" icon="plus" label={t('addStarters')} onPress={adopt} />
      </View>
    </Group>
  );
}
