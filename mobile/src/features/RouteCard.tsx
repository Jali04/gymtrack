import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { clock } from '../core/format';
import { hasSetFor, type Route } from '../core/run';
import type { Workout } from '../core/types';
import { t } from '../lib/i18n';
import { storage } from '../state/storage';
import { langOf, useApp } from '../state/store';
import { Card, Text } from '../ui/kit';
import { Stat } from '../ui/Stat';
import { space, useColors } from '../ui/theme';
import { runDetails } from './run';

const PAD = 14;

/** Umriss der Strecke, Norden ist oben. Ohne Karte, denn dafür ginge der Ort an einen Kartendienst. */
export function outline({ lines }: Route, width: number, height: number) {
  const all = lines.flat();
  const lats = all.map(([lat]) => lat);
  const lons = all.map(([, lon]) => lon);
  const [north, south, west, east] = [Math.max(...lats), Math.min(...lats), Math.min(...lons), Math.max(...lons)];
  // Längengrade rücken nach Norden zusammen.
  const squeeze = Math.cos((((north + south) / 2) * Math.PI) / 180);
  const scale = Math.min((width - 2 * PAD) / ((east - west) * squeeze || 1e-9), (height - 2 * PAD) / (north - south || 1e-9));
  const left = (width - (east - west) * squeeze * scale) / 2;
  const top = (height - (north - south) * scale) / 2;
  return lines.map((line) => line.map(([lat, lon]) => ({ x: left + (lon - west) * squeeze * scale, y: top + (north - lat) * scale })));
}

/** Strecken und Kilometerzeiten aller Läufe eines Trainings, die auf diesem Handy aufgezeichnet wurden */
export function RouteCards({ workout }: { workout: Workout }) {
  const scope = useApp((s) => s.scope);
  const [all] = useState(() => storage.routesOf(scope, workout.id));
  const routes = all.filter((route) => hasSetFor(route, workout));
  return routes.map((route, i) => <RouteCard key={i} route={route} number={routes.length > 1 ? `${t('runNumber', { n: i + 1 })}: ` : ''} />);
}

function RouteCard({ route, number }: { route: Route; number: string }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const height = 200;
  const lines = width && route.lines.length ? outline(route, width, height) : [];
  const start = lines[0]?.[0];
  const end = lines.at(-1)?.at(-1);
  const slowest = Math.max(...route.splits);
  return (
    <>
      {route.lines.length > 0 && (
        <Card>
          <Text variant="headline" accessibilityRole="header">{number + t('runRoute')}</Text>
          <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {width > 0 && (
              <Svg width={width} height={height}>
                {lines.map((line, i) => (
                  <Path key={i} d={line.map(({ x, y }, k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} stroke={c.accentText} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                ))}
                {start && <Circle cx={start.x} cy={start.y} r={6} fill={c.card} stroke={c.accentText} strokeWidth={3} />}
                {end && <Circle cx={end.x} cy={end.y} r={6} fill={c.text} />}
              </Svg>
            )}
          </View>
          <Text variant="small" color="muted">{`${t('runRouteLegend')} ${t('runRouteBody')}`}</Text>
        </Card>
      )}
      {route.splits.length > 0 && (
        <Card style={{ gap: space.s }}>
          <Text variant="headline" accessibilityRole="header">{number + t('runSplits')}</Text>
          {route.splits.map((sec, i) => (
            <View key={i} accessible accessibilityLabel={t('runSplit', { n: i + 1, time: clock(sec) })} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <Text color="muted" numberOfLines={1} style={{ minWidth: 28 }}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <View style={{ width: `${(sec / slowest) * 100}%`, height: 8, borderRadius: 4, backgroundColor: c.accentText, opacity: 0.5 }} />
              </View>
              <Text style={{ fontVariant: ['tabular-nums'] }}>{clock(sec)}</Text>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

/** Strecke, Zeit und Tempo als große Zahlen */
export function RunStats({ workout }: { workout: Workout }) {
  const lang = useApp(langOf);
  const set = workout.exercises[0]?.sets[0];
  const [km] = set?.km ? runDetails(workout, lang) : [];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
      {km && <Stat value={km} label={t('runDistance')} />}
      {set?.time && <Stat value={set.time} label={t('runTime')} />}
      {set?.pace ? <Stat value={set.pace} label={t('runPaceAverage')} /> : null}
    </View>
  );
}
