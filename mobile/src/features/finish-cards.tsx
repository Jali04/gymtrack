// Die Karten nach dem Training: was gearbeitet hat und der beste Moment. Immer aus echten Werten.
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import type { Glows, Moment } from '../core/glow';
import type { Route } from '../core/run';
import type { Workout } from '../core/types';
import type { Summary } from '../core/workout';
import { exerciseName, t } from '../lib/i18n';
import { langOf, unitOf, useApp } from '../state/store';
import { Icon, Text } from '../ui/kit';
import { Column, Pop, useProgress } from '../ui/motion';
import { radius, space, useColors } from '../ui/theme';
import { glowNames, GlowFigure } from './GlowFigure';
import { shortDate, valueText } from './progress';
import { outline, RunStats } from './RouteCard';

const center = { textAlign: 'center' } as const;

const setsAndTime = ({ sets, minutes }: Summary) => `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')} · ${minutes} ${t('minutesShort')}`;

export const musclesSpoken = (glows: Glows, sum: Summary) => `${t('trainedToday')}: ${glowNames(Object.keys(glows)).join(', ')}. ${setsAndTime(sum)}`;

export function MusclesCard({ glows, sum }: { glows: Glows; sum: Summary }) {
  const { width, height } = useWindowDimensions();
  const others = glowNames(Object.keys(glows)).slice(2);
  return (
    <>
      <GlowFigure levels={glows} height={Math.min(height * (height < 700 ? 0.36 : 0.44), width * 0.95)} kindle />
      <Animated.View entering={FadeInDown.delay(250).duration(300)} style={{ alignItems: 'center', gap: space.s }}>
        <Text variant="label" color="muted">{t('trainedToday')}</Text>
        <Text variant="hero" accessibilityRole="header" style={center}>{glowNames(Object.keys(glows), 2).join(', ')}</Text>
        {others.length > 0 && <Text color="muted" style={center}>{t('alsoTrained', { names: others.join(', ') })}</Text>}
        <Text variant="headline" style={center}>{setsAndTime(sum)}</Text>
      </Animated.View>
    </>
  );
}

/** Die Strecke zeichnet sich selbst. Sie bleibt auf dem Gerät. */
export function RouteMoment({ route, workout }: { route: Route; workout: Workout }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const part = useProgress(1800, 350);
  const height = 260;
  const lines = width ? outline(route, width, height) : [];
  // Alle Abschnitte zusammen sind ein Weg: Pausen dazwischen bleiben Lücken.
  let left = Math.max(1, Math.round(lines.flat().length * part));
  const drawn = lines.flatMap((line) => {
    const shown = line.slice(0, left);
    left = Math.max(0, left - line.length);
    return shown.length ? [shown] : [];
  });
  const start = drawn[0]?.[0];
  const head = drawn.at(-1)?.at(-1);
  return (
    <>
      <Text variant="hero" accessibilityRole="header" style={center}>{t('yourRun')}</Text>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, alignSelf: 'stretch' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {width > 0 && (
          <Svg width={width} height={height}>
            {drawn.map((line, i) => (
              <Path key={i} d={line.map(({ x, y }, k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} stroke={c.glowHigh} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
            ))}
            {start && <Circle cx={start.x} cy={start.y} r={6} fill={c.bg} stroke={c.glowHigh} strokeWidth={3} />}
            {head && <Circle cx={head.x} cy={head.y} r={7} fill={c.text} />}
          </Svg>
        )}
      </View>
      <View style={{ alignSelf: 'stretch' }}><RunStats workout={workout} /></View>
    </>
  );
}

export function momentSpoken(moment: Moment, unit: 'kg' | 'lbs', lang: 'de' | 'en'): string {
  if (moment.kind === 'record') return `${t('recordFor', { name: exerciseName(moment.record.name) })}: ${valueText(moment.record.kind, moment.record.value, unit, lang)}`;
  const value = (n: number) => valueText(moment.metric, n, unit, lang);
  return `${t('betterThanLast')}. ${exerciseName(moment.name)}: ${value(moment.now)}, ${shortDate(moment.date)}: ${value(moment.before)}`;
}

const BARS = 170;

export function MomentCard({ moment }: { moment: Moment }) {
  const c = useColors();
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const part = useProgress(1100, 300);
  if (moment.kind === 'record') {
    const { record: { name, kind, value }, before, more } = moment;
    const shown = part < 1 ? Math.round(before + (value - before) * part) : value;
    return (
      <View accessible accessibilityLabel={[momentSpoken(moment, unit, lang), more && t(more === 1 ? 'oneMoreRecord' : 'moreRecords', { n: more })].filter(Boolean).join('. ')} style={{ alignItems: 'center', gap: space.m }}>
        <Pop on atStart><Icon name="trophy.fill" size={64} color="onAccent" /></Pop>
        <Text variant="title" color="onAccent" style={center}>{t('recordFor', { name: exerciseName(name) })}</Text>
        <Text color="onAccent" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={{ fontSize: 72, fontWeight: '800', letterSpacing: -2, fontVariant: ['tabular-nums'] }}>{valueText(kind, shown, unit, lang)}</Text>
        <Text variant="headline" color="onAccent" style={center}>{t('moreThanEver', { diff: valueText(kind, Math.round((value - before) * 1000) / 1000, unit, lang) })}</Text>
        {more > 0 && <Text color="onAccent" style={center}>{t(more === 1 ? 'oneMoreRecord' : 'moreRecords', { n: more })}</Text>}
      </View>
    );
  }
  const { metric, before, now, weight, date, name } = moment;
  const bar = (value: number, label: string, color: string, strong: boolean) => (
    <View style={{ width: 110, alignItems: 'center', justifyContent: 'flex-end', gap: space.s }}>
      <Text variant={strong ? 'title' : 'headline'} color={strong ? 'text' : 'muted'} style={center}>{valueText(metric, value, unit, lang)}</Text>
      <Column height={(value / now) * BARS} style={{ alignSelf: 'stretch', borderRadius: radius.field, borderCurve: 'continuous', backgroundColor: color }} />
      <Text variant="small" color="muted">{label}</Text>
    </View>
  );
  return (
    <View accessible accessibilityLabel={momentSpoken(moment, unit, lang)} style={{ alignItems: 'center', gap: space.xl }}>
      <View style={{ alignItems: 'center', gap: space.s }}>
        <Text variant="label" color="muted">{t('betterThanLast')}</Text>
        <Text variant="hero" style={center}>{exerciseName(name)}</Text>
        {weight != null && <Text color="muted">{t('withWeight', { weight: valueText('weight', weight, unit, lang) })}</Text>}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.xl, minHeight: BARS + 70 }}>
        {bar(before, shortDate(date), c.line, false)}
        {bar(now, t('today'), c.glowHigh, true)}
      </View>
    </View>
  );
}
