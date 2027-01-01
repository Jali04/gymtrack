import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { isQuick, logsOn, sumOf } from '../core/nutrition';
import type { GoalValues, Nutrients } from '../core/types';
import { t } from '../lib/i18n';
import { chosenGoals, fullLibrary, useApp } from '../state/store';
import { Button, Card, Icon, Tap, Text } from '../ui/kit';
import { Sweep } from '../ui/motion';
import { space, useColors } from '../ui/theme';
import { NUTRIENT_NAME, kcalText, whole } from './food';

const WIDTH = 264;
const HEIGHT = 200;
const STROKE = 13;
/** Vom Anfang unten links über oben nach unten rechts */
const SPAN = (240 * Math.PI) / 180;

/** Im Bogen ist der Platz fest. Größere Schrift gibt es darunter und in der Vorlesehilfe. */
const FIXED = 1.15;

function arc(r: number) {
  const at = (angle: number) => `${(WIDTH / 2 + r * Math.cos(angle)).toFixed(2)} ${(STROKE + 116 + r * Math.sin(angle)).toFixed(2)}`;
  const from = -Math.PI / 2 - SPAN / 2;
  return { d: `M${at(from)}A${r} ${r} 0 1 1 ${at(from + SPAN)}`, length: r * SPAN };
}
const KCAL_ARC = arc(116);
const PROTEIN_ARC = arc(98);

/** Was an diesem Tag gegessen wurde und wie es zum Richtwert steht. Ohne Ampel: Ein Tag darüber ist kein Fehler. */
export function GoalCard({ day }: { day: string }) {
  const library = useApp(fullLibrary);
  const logs = logsOn(library, day);
  const sum = sumOf(logs);
  const goals = useApp(chosenGoals);
  const open = () => router.push('/nutrition/goals');
  const quick = logs.filter((x) => isQuick(x.entry));
  const others = (['carbs', 'fat'] as const).map((key) => ({
    key, name: t(NUTRIENT_NAME[key]), text: goals ? t('gramsOf', { n: whole(sum[key]), of: whole(goals[key]) }) : `${whole(sum[key])} g`,
  }));
  const proteinOf = goals?.protein ? t('ofProtein', { n: whole(goals.protein) }) : t('protein');
  const kcalOf = goals ? t('ofKcal', { n: whole(goals.calories) }) : t('kcalEaten');
  const content = (
    <Card>
      {goals && <View style={styles.chevron}><Icon name="chevron.right" size={14} color="muted" /></View>}
      {goals ? <Arcs sum={sum} goals={goals} kcalOf={kcalOf} proteinOf={proteinOf} /> : (
        <View style={{ flexDirection: 'row', gap: space.l }}>
          <Value value={whole(sum.calories)} of={kcalOf} color="accentText" style={{ flex: 1 }} />
          <Value value={`${whole(sum.protein)} g`} of={proteinOf} color="blue" style={{ flex: 1 }} />
        </View>
      )}
      <View style={styles.others}>
        {others.map(({ key, name, text }) => (
          <Text key={key} variant="small" color="muted">{name} <Text variant="small" style={styles.number}>{text}</Text></Text>
        ))}
      </View>
      {quick.length > 0 && <Text variant="small" color="muted">{t(quick.some((x) => !x.entry.protein) ? 'quickMissingAll' : 'quickMissing')}</Text>}
      {!goals && <Button label={t('setGoals')} kind="secondary" onPress={open} />}
    </Card>
  );
  if (!goals) return content;
  const spoken = [kcalText(sum.calories), kcalOf, `${whole(sum.protein)} g ${proteinOf}`, ...others.map((m) => `${m.name}: ${m.text}`)].join(', ');
  return <Tap onPress={open} accessibilityLabel={spoken} accessibilityHint={t('changeGoals')}>{content}</Tap>;
}

/** Außen die Kalorien, innen das Eiweiß, beide gleich wichtig. Voll ist voll: Darüber ändert sich nur die Zahl. */
function Arcs({ sum, goals, kcalOf, proteinOf }: { sum: Nutrients; goals: GoalValues; kcalOf: string; proteinOf: string }) {
  const c = useColors();
  return (
    <View style={styles.arcs}>
      <Svg width={WIDTH} height={HEIGHT} style={StyleSheet.absoluteFill}>
        <Path d={KCAL_ARC.d} fill="none" stroke={c.field} strokeWidth={STROKE} strokeLinecap="round" />
        <Sweep {...KCAL_ARC} part={sum.calories / goals.calories} color={c.accentText} width={STROKE} />
        {goals.protein > 0 && (
          <>
            <Path d={PROTEIN_ARC.d} fill="none" stroke={c.field} strokeWidth={STROKE} strokeLinecap="round" />
            <Sweep {...PROTEIN_ARC} part={sum.protein / goals.protein} color={c.blue} width={STROKE} />
          </>
        )}
      </Svg>
      <Value value={whole(sum.calories)} of={kcalOf} color="accentText" fixed />
      <Value value={`${whole(sum.protein)} g`} of={proteinOf} color="blue" fixed />
    </View>
  );
}

function Value({ value, of, color, fixed, style }: { value: string; of: string; color: 'accentText' | 'blue'; fixed?: boolean; style?: object }) {
  const scale = fixed ? { maxFontSizeMultiplier: FIXED, numberOfLines: 1, adjustsFontSizeToFit: true } : {};
  return (
    <View style={[{ alignItems: 'center' }, style]}>
      <Text variant="hero" color={color} {...scale} style={styles.number}>{value}</Text>
      <Text variant="small" color="muted" {...scale} style={{ textAlign: 'center' }}>{of}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  arcs: { width: WIDTH, height: HEIGHT, alignSelf: 'center', alignItems: 'center', paddingTop: 54, paddingHorizontal: 52, gap: space.xs },
  chevron: { position: 'absolute', top: space.l, right: space.l },
  others: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.xl, rowGap: space.xs },
  number: { fontVariant: ['tabular-nums'] },
});
