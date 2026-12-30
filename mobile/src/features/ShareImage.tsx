// Das Bild zum Teilen, gezeichnet auf dem Gerät. Was hier steht, ist genau das, was andere sehen.
import type { Ref } from 'react';
import Svg, { Defs, G, Image, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { started } from '../core/ease';
import { weightIn, type Lang, type Unit } from '../core/format';
import { workoutGlow, type Glows, type Moment } from '../core/glow';
import { isRun, type Route } from '../core/run';
import { hasWeight, shareMoment, type ShareOptions } from '../core/share-image';
import type { Library, Workout } from '../core/types';
import { summarize } from '../core/workout';
import { exerciseName, locale, t } from '../lib/i18n';
import type { Figure } from '../ui/body-figures';
import { themes } from '../ui/theme';
import { glowNames, GLOW_COLOR } from './GlowFigure';
import { valueText } from './progress';
import { outline } from './RouteCard';
import { runDetails } from './run';

/** Hochkant wie eine Story. iOS zeichnet in der Auflösung des Bildschirms: 360 Punkte sind 1080 Pixel. */
export const SHARE_WIDTH = 360;
export const SHARE_HEIGHT = 640;
const MIDDLE = SHARE_WIDTH / 2;
const INNER = SHARE_WIDTH - 48;
const FIGURE = 300;
const MUSCLES = 3;

const c = themes.dark;

/** SVG bricht nicht um: lange Namen kürzen und dann kleiner setzen */
const short = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);
const fit = (text: string, size: number) => Math.min(size, INNER / (text.length * 0.6));

function Line({ text, y, size, color = c.text, bold }: { text: string; y: number; size: number; color?: string; bold?: boolean }) {
  return <SvgText x={MIDDLE} y={y} fill={color} fontSize={fit(text, size)} fontWeight={bold ? '800' : '500'} textAnchor="middle">{text}</SvgText>;
}

function momentLines(moment: Moment, weights: boolean, unit: Unit, lang: Lang): string[] {
  if (moment.kind === 'record') {
    const { name, kind, value } = moment.record;
    return [t('recordFor', { name: short(exerciseName(name), 24) }), ...(kind === 'weight' && !weights ? [] : [valueText(kind, value, unit, lang)])];
  }
  const { metric, now, weight, name } = moment;
  const value = metric === 'weight' && !weights ? '' : valueText(metric, now, unit, lang);
  const extra = weights && weight != null ? t('withWeight', { weight: valueText('weight', weight, unit, lang) }) : '';
  return [`${t('betterThanLast')}: ${short(exerciseName(name), 24)}`, ...(value ? [[value, extra].filter(Boolean).join(' ')] : [])];
}

/** Was es zum Dazunehmen gibt. Ohne Gewicht im Training braucht es auch keinen Schalter dafür. */
export function shareExtras(library: Library, workout: Workout, route: Route | undefined) {
  return { weights: !!summarize(library, workout).volumeKg || hasWeight(shareMoment(library, workout)), route: !!route };
}

export const shareRoute = (library: Library, workout: Workout, routes: Route[]) =>
  (isRun(library, workout) ? routes.find((r) => r.lines.length > 0) : undefined);

export function ShareImage({ ref, library, workout, route, options, figure, unit, lang }: {
  ref: Ref<Svg>; library: Library; workout: Workout; route?: Route; options: ShareOptions;
  figure: { front: Figure; back: Figure }; unit: Unit; lang: Lang;
}) {
  const run = isRun(library, workout);
  const glows = workoutGlow(library, workout);
  const names = glowNames(Object.keys(glows), MUSCLES);
  const { sets, minutes, volumeKg } = summarize(library, workout);
  const moment = shareMoment(library, workout);
  const details = run ? runDetails(workout, lang) : [];
  const title = short(workout.templateName ?? t(run ? 'run' : 'freeWorkout'), 28);
  const drawn = route && options.route ? outline(route, INNER, FIGURE) : null;
  const stats = run && details.length ? details : [
    minutes > 0 && `${minutes} ${t('minutesShort')}`,
    sets > 0 && `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`,
    options.weights && volumeKg ? `${Math.round(weightIn(volumeKg, unit)).toLocaleString(locale())} ${unit}` : '',
  ].filter((x) => typeof x === 'string' && x);
  // Ohne trainierte Muskeln stünde da nur eine graue Figur. Dann ist die erste Zahl das Bild.
  const big = !drawn && !names.length ? stats.shift() : undefined;
  const date = new Date(started(workout)).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <Svg ref={ref} width={SHARE_WIDTH} height={SHARE_HEIGHT} viewBox={`0 0 ${SHARE_WIDTH} ${SHARE_HEIGHT}`}>
      <Defs>
        <RadialGradient id="share-ember" cx="50%" cy="36%" rx="80%" ry="42%">
          <Stop offset="0" stopColor={c.glowSolid} stopOpacity={0.4} />
          <Stop offset="1" stopColor={c.glowSolid} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={SHARE_WIDTH} height={SHARE_HEIGHT} fill={c.bg} />
      <Rect width={SHARE_WIDTH} height={SHARE_HEIGHT} fill="url(#share-ember)" />
      <Line text={date} y={52} size={15} color={c.muted} />
      {drawn ? (
        <G x={24} y={80}>
          {drawn.map((line, i) => (
            <Path key={i} d={line.map(({ x, y }, k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} stroke={c.glowHigh} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
          ))}
        </G>
      ) : big ? <Line text={String(big)} y={258} size={84} bold color={c.glowHigh} /> : (
        <>
          <Body figure={figure.front} glows={glows} x={MIDDLE - 6} toLeft />
          <Body figure={figure.back} glows={glows} x={MIDDLE + 6} />
        </>
      )}
      <Line text={title} y={432} size={34} bold />
      {names.length > 0 && <Line text={names.join(', ')} y={462} size={17} color={c.muted} />}
      {stats.length > 0 && <Line text={stats.join('  ·  ')} y={names.length ? 498 : 470} size={20} bold />}
      {moment && momentLines(moment, options.weights, unit, lang).map((text, i) => (
        <Line key={i} text={text} y={540 + i * 30} size={i ? 24 : 17} bold={i > 0} color={moment.kind === 'record' ? c.gold : c.glowHigh} />
      ))}
      <Line text="DSCPLN" y={614} size={14} bold color={c.accent} />
    </Svg>
  );
}

/** Dieselbe Figur wie GlowFigure, aber in einem Stück, damit iOS sie als Bild speichern kann */
function Body({ figure, glows, x, toLeft }: { figure: Figure; glows: Glows; x: number; toLeft?: boolean }) {
  const scale = FIGURE / figure.height;
  return (
    <G transform={`translate(${toLeft ? x - figure.width * scale : x}, 84) scale(${scale})`}>
      <Path d={figure.outline} fill={c.rested} />
      {figure.muscles.map(({ muscle, d }, i) => glows[muscle] && <Path key={i} d={d} fill={c[GLOW_COLOR[glows[muscle]]]} />)}
      <Image href={figure.shading} width={figure.width} height={figure.height} preserveAspectRatio="none" />
    </G>
  );
}
