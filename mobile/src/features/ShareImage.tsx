// Das Bild zum Teilen, gezeichnet auf dem Gerät. Was hier steht, ist genau das, was andere sehen.
import type { Ref } from 'react';
import Svg, { Defs, G, Image, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { started } from '../core/ease';
import { weightIn, type Lang, type Unit } from '../core/format';
import { workoutGlow, type Glows, type Moment } from '../core/glow';
import { hasSetFor, isRun, type Route } from '../core/run';
import { hasWeight, shareMoment, type ShareOptions } from '../core/share-image';
import { minutesOf } from '../core/past';
import { isUnit, unitOf } from '../core/sports';
import type { Library, Workout } from '../core/types';
import { summarize } from '../core/workout';
import { exerciseName, locale, t } from '../lib/i18n';
import type { Figure } from '../ui/body-figures';
import { themes } from '../ui/theme';
import { glowNames, GLOW_COLOR } from './GlowFigure';
import { valueText } from './progress';
import { outline } from './RouteCard';
import { runDetails } from './run';
import { unitDetails } from './sports';

/** Hochkant wie eine Story. iOS zeichnet in der Auflösung des Bildschirms: 360 Punkte sind 1080 Pixel. */
export const SHARE_WIDTH = 360;
export const SHARE_HEIGHT = 640;
const MIDDLE = SHARE_WIDTH / 2;
const INNER = SHARE_WIDTH - 48;
/** Oben und unten liegen in einer Story das Profil und die Antwortzeile darüber: Dort bleibt es leer. */
const FIGURE_TOP = 116;
const FIGURE = 246;
const MUSCLES = 3;

const c = themes.dark;

/** SVG bricht nicht um: lange Namen kürzen und dann kleiner setzen */
const short = (text: string, most: number) => {
  // Zeichen statt Codeeinheiten, sonst zerschneidet es ein Emoji.
  const all = Array.from(text);
  return all.length > most ? `${all.slice(0, most - 1).join('').trimEnd()}…` : text;
};
const widthOf = (char: string) => (/[WM\p{Extended_Pictographic}]/u.test(char) && !/\d/.test(char) ? 1 : /\p{Lu}/u.test(char) ? 0.76 : 0.6);
const fit = (text: string, size: number) => Math.min(size, INNER / Array.from(text).reduce((sum, char) => sum + widthOf(char), 0));

function Line({ text, y, size, color = c.text, bold }: { text: string; y: number; size: number; color?: string; bold?: boolean }) {
  return <SvgText x={MIDDLE} y={y} fill={color} fontSize={fit(text, size)} fontWeight={bold ? '800' : '500'} textAnchor="middle">{text}</SvgText>;
}

function momentLines(moment: Moment, weights: boolean, unit: Unit, lang: Lang): string[] {
  // Beim Körpergewicht ist es Zusatzgewicht. Ohne das Wort läse es sich wie die ganze Last.
  const added = moment.added ? `· ${t('metricAdded')}` : '';
  if (moment.kind === 'record') {
    const { name, kind, value } = moment.record;
    return [t('recordFor', { name: short(exerciseName(name), 24) }), ...(kind === 'weight' && !weights ? [] : [[valueText(kind, value, unit, lang), kind === 'weight' && added].filter(Boolean).join(' ')])];
  }
  const { metric, now, weight, name } = moment;
  const value = metric === 'weight' && !weights ? '' : valueText(metric, now, unit, lang);
  const extra = weights && weight != null ? t('withWeight', { weight: valueText('weight', weight, unit, lang) }) : metric === 'weight' && weights ? added : '';
  return [`${t('betterThanLast')}: ${short(exerciseName(name), 24)}`, ...(value ? [[value, extra].filter(Boolean).join(' ')] : [])];
}

/** Die aufgezeichnete Strecke eines Laufs. Die eines gelöschten Satzes liegt bis zum nächsten Start noch da. */
export const shareRoute = (library: Library, workout: Workout, routes: Route[]) =>
  (isRun(library, workout) ? routes.find((r) => r.lines.length > 0 && hasSetFor(r, workout)) : undefined);

/** Was es zum Dazunehmen gibt. Ohne Gewicht im Training braucht es auch keinen Schalter dafür. */
export function shareExtras(library: Library, workout: Workout, route: Route | undefined) {
  return { weights: !!summarize(library, workout).volumeKg || hasWeight(shareMoment(library, workout)), route: !!route, effort: isUnit(workout) && !!unitOf(workout.exercises[0]).effort };
}

interface Shown {
  library: Library;
  workout: Workout;
  route?: Route;
  options: ShareOptions;
  unit: Unit;
  lang: Lang;
}

/** Alles, was auf dem Bild steht */
function contentOf({ library, workout, route, options, unit, lang }: Shown) {
  const run = isRun(library, workout);
  const glows = workoutGlow(library, workout);
  const names = glowNames(Object.keys(glows), MUSCLES).join(', ');
  const { sets, volumeKg } = summarize(library, workout);
  const minutes = minutesOf(workout);
  const moment = shareMoment(library, workout);
  const details = run ? runDetails(workout, lang) : unitDetails(workout, lang, options.effort) ?? [];
  const drawn = route && options.route ? outline(route, INNER, FIGURE) : null;
  const stats = details.length ? details : [
    minutes && `${minutes} ${t('minutesShort')}`,
    sets > 0 && `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`,
    options.weights && volumeKg ? `${Math.round(weightIn(volumeKg, unit)).toLocaleString(locale())} ${unit}` : '',
  ].filter((x) => typeof x === 'string' && x);
  return {
    glows, names, drawn,
    date: new Date(started(workout)).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }),
    title: short(workout.templateName ?? t(run ? 'run' : 'freeWorkout'), 28),
    // Ohne trainierte Muskeln stünde da nur eine graue Figur. Dann ist die erste Zahl das Bild.
    big: names ? '' : String(stats.shift() ?? ''),
    stats: stats.join('  ·  '),
    moment: moment ? momentLines(moment, options.weights, unit, lang) : [],
    record: moment?.kind === 'record',
  };
}

/** Für VoiceOver: Auch wer das Bild nicht sieht, soll wissen, was andere zu sehen bekommen. */
export function shareSpoken(shown: Shown): string {
  const { date, title, names, big, stats, moment, drawn } = contentOf(shown);
  return [t('sharePreview'), date, title, names, big, stats, ...moment, drawn && t('shareRoute')].filter(Boolean).join('. ');
}

export function ShareImage({ ref, figure, ...shown }: Shown & { ref: Ref<Svg>; figure: { front: Figure; back: Figure } }) {
  const { glows, names, drawn, date, title, big, stats, moment, record } = contentOf(shown);
  return (
    <Svg ref={ref} width={SHARE_WIDTH} height={SHARE_HEIGHT} viewBox={`0 0 ${SHARE_WIDTH} ${SHARE_HEIGHT}`}>
      <Defs>
        <RadialGradient id="share-ember" cx="50%" cy="37%" rx="80%" ry="42%">
          <Stop offset="0" stopColor={c.glowSolid} stopOpacity={0.4} />
          <Stop offset="1" stopColor={c.glowSolid} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={SHARE_WIDTH} height={SHARE_HEIGHT} fill={c.bg} />
      <Rect width={SHARE_WIDTH} height={SHARE_HEIGHT} fill="url(#share-ember)" />
      <Line text={date} y={102} size={15} color={c.muted} />
      {drawn ? (
        <G x={24} y={FIGURE_TOP}>
          {drawn.map((line, i) => (
            <Path key={i} d={line.map(({ x, y }, k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} stroke={c.glowHigh} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
          ))}
        </G>
      ) : big ? <Line text={big} y={270} size={84} bold color={c.glowHigh} /> : (
        <>
          <Body figure={figure.front} glows={glows} x={MIDDLE - 6} toLeft />
          <Body figure={figure.back} glows={glows} x={MIDDLE + 6} />
        </>
      )}
      {drawn && big ? <Line text={big} y={408} size={46} bold color={c.glowHigh} /> : null}
      <Line text={title} y={drawn ? 440 : 402} size={drawn ? 24 : 34} bold />
      {names ? <Line text={names} y={428} size={17} color={c.muted} /> : null}
      {stats ? <Line text={stats} y={drawn ? 470 : names ? 460 : 436} size={20} bold /> : null}
      {moment.map((text, i) => (
        <Line key={i} text={text} y={(drawn ? 500 : 490) + i * 28} size={i ? 24 : 17} bold={i > 0} color={record ? c.gold : c.glowHigh} />
      ))}
      <Line text="DSCPLN" y={550} size={14} bold color={c.accent} />
    </Svg>
  );
}

/** Dieselbe Figur wie GlowFigure, aber in einem Stück, damit iOS sie als Bild speichern kann */
function Body({ figure, glows, x, toLeft }: { figure: Figure; glows: Glows; x: number; toLeft?: boolean }) {
  const scale = FIGURE / figure.height;
  return (
    <G transform={`translate(${toLeft ? x - figure.width * scale : x}, ${FIGURE_TOP}) scale(${scale})`}>
      <Path d={figure.outline} fill={c.rested} />
      {figure.muscles.map(({ muscle, d }, i) => glows[muscle] && <Path key={i} d={d} fill={c[GLOW_COLOR[glows[muscle]]]} />)}
      <Image href={figure.shading} width={figure.width} height={figure.height} preserveAspectRatio="none" />
    </G>
  );
}
