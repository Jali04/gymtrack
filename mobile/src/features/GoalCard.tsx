import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { isQuick, logsOn, MACROS, sumOf } from '../core/nutrition';
import { t } from '../lib/i18n';
import { chosenGoals, fullLibrary, useApp } from '../state/store';
import { Button, Card, Icon, Tap, Text } from '../ui/kit';
import { Fill } from '../ui/motion';
import { radius, space, useColors, type Theme } from '../ui/theme';
import { NUTRIENT_NAME, kcalText, whole } from './food';

/** Eigene Farben zum Wiederfinden, keine Bewertung. Der Name steht immer dabei. */
const MACRO_COLOR: Record<(typeof MACROS)[number], keyof Theme> = { protein: 'blue', carbs: 'gold', fat: 'purple' };

/** Was an diesem Tag gegessen wurde und wie es zum Richtwert steht. Ohne Ampel: Ein Tag darüber ist kein Fehler. */
export function GoalCard({ day }: { day: string }) {
  const c = useColors();
  const library = useApp(fullLibrary);
  const logs = logsOn(library, day);
  const sum = sumOf(logs);
  const goals = useApp(chosenGoals);
  const open = () => router.push('/nutrition/goals');
  const left = goals ? Math.round(goals.calories) - Math.round(sum.calories) : 0;
  const status = goals && (left >= 0 ? t('kcalLeft', { n: whole(left) }) : t('kcalOver', { n: whole(-left) }));
  const eaten = goals ? t('ofKcal', { n: whole(goals.calories) }) : t('kcalEaten');
  const quick = logs.filter((x) => isQuick(x.entry));
  const macros = MACROS.map((key) => ({
    key, name: t(NUTRIENT_NAME[key]), of: goals?.[key] ?? 0,
    text: goals ? t('gramsOf', { n: whole(sum[key]), of: whole(goals[key]) }) : `${whole(sum[key])} g`,
  }));
  const content = (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: space.s }}>
        <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{whole(sum.calories)}</Text>
        <Text color="muted" style={{ flex: 1 }}>{eaten}</Text>
        {goals && <Icon name="chevron.right" size={14} color="muted" />}
      </View>
      {goals && (
        <>
          <Bar part={sum.calories / goals.calories} height={10} />
          <Text variant="small" color="muted">{status}</Text>
        </>
      )}
      <View style={{ flexDirection: 'row', gap: space.l }}>
        {macros.map(({ key, name, of, text }) => (
          <View key={key} style={{ flex: 1, gap: space.xs }}>
            <Text variant="label" color="muted" numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
            <Text variant="label" numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'] }}>{text}</Text>
            {of > 0 && <Bar part={sum[key] / of} height={5} color={c[MACRO_COLOR[key]]} />}
          </View>
        ))}
      </View>
      {quick.length > 0 && <Text variant="small" color="muted">{t(quick.some((x) => !x.entry.protein) ? 'quickMissingAll' : 'quickMissing')}</Text>}
      {!goals && <Button label={t('setGoals')} kind="secondary" onPress={open} />}
    </Card>
  );
  if (!goals) return content;
  const spoken = [kcalText(sum.calories), eaten, status, ...macros.map((m) => `${m.name}: ${m.text}`)].join(', ');
  return <Tap onPress={open} accessibilityLabel={spoken} accessibilityHint={t('changeGoals')}>{content}</Tap>;
}

function Bar({ part, height, color }: { part: number; height: number; color?: string }) {
  const c = useColors();
  return (
    <View style={[styles.bar, { height, backgroundColor: c.field }]}>
      <Fill part={part} color={color ?? c.accentText} duration={350} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderRadius: radius.field, overflow: 'hidden' },
});
