import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { isPaused, type RunTarget } from '../core/run';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { movement } from '../lib/movement';
import { useRun } from '../state/run';
import { langOf, useApp } from '../state/store';
import { Icon, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { inputRegistry } from './input-registry';
import { distanceText } from './run';
import { startRun } from './start-run';

/** An einer Laufübung im Training: mit GPS aufzeichnen oder den laufenden Lauf öffnen. Eintragen geht in den Feldern darunter. `open`: Es gibt noch einen leeren Abschnitt. */
export function RunRow({ into, open: waiting }: { into: RunTarget; open: boolean }) {
  const c = useColors();
  const lang = useApp(langOf);
  const { run, track } = useRun();
  if (!movement) return null;
  const separate = !!run && run.into?.workoutId !== into.workoutId;
  // Kräftig, solange der Lauf noch aussteht. Danach steht der nächste Schritt woanders.
  const strong = waiting && !run;
  const ink = strong ? 'onAccent' : 'accentText';
  const open = () => {
    // Ein offenes Feld wird sonst erst nach dem Lauf übernommen.
    inputRegistry.close();
    haptic.tap();
    if (run) router.push('/run');
    else void startRun(into);
  };
  return (
    <View style={styles.box}>
      <Tap onPress={open} style={[styles.button, { backgroundColor: strong ? c.accent : c.field }]}>
        <Icon name={run ? 'figure.run' : 'location.fill'} size={17} color={ink} />
        <Text variant="headline" color={ink} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontVariant: ['tabular-nums'] }}>
          {run ? `${t(isPaused(run) ? 'runPaused' : 'runOpen')} · ${distanceText(track?.meters ?? 0, lang)}` : t('runRecord')}
        </Text>
      </Tap>
      {separate && <Text variant="small" color="muted">{t('runSeparate')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginHorizontal: space.l, marginBottom: space.m, gap: space.xs },
  button: {
    minHeight: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.m,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
});
