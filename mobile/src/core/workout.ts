// Regeln rund ums Training. Gleiche Bedeutung wie js/workout.js, damit ein
// Training aus dieser App in der Web-App genauso aussieht wie ein dort geloggtes.

import { entryDomain, entryName, entryType, findExercise, isAssisted, isBodyweight, isUnilateral, templateExercises, usesBarbell, workoutDomain } from './exercises';
import { currentBreak, dayKey, daysBetween, DELOAD, easePlan, inComeback, inDeload, isGym, isSick, lighter, pausedSince, plannedByClaude, started, type ComebackUnit, type Ease } from './ease';
import { paceText, parseDuration, runTimeText, toKg, weightIn, type Unit } from './format';
import { equipment } from './loading';
import { entryTarget } from './targets';
import type { ExType, Library, Template, Workout, WorkoutEntry, WorkoutSet } from './types';

export const uid = (): string =>
  Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---- Starten ---- */

export function newWorkout(now = Date.now()): Workout {
  return { id: uid(), date: now, startTime: now, exercises: [] };
}

export function workoutFromTemplate(lib: Library, tmpl: Template, now = Date.now()): Workout {
  return {
    ...newWorkout(now),
    templateId: tmpl.id,
    // Der Name wird mitgespeichert, damit der Verlauf lesbar bleibt, wenn die
    // Vorlage später umbenannt oder gelöscht wird.
    templateName: tmpl.name,
    exercises: templateExercises(lib, tmpl).map(({ id: exId }) => ({ exId, sets: [] })),
  };
}

/** Gleiche Übungen wie im letzten Training, ohne dessen Sätze. */
export function repeatWorkout(lib: Library, last: Workout, now = Date.now()): Workout {
  return {
    ...newWorkout(now),
    templateId: last.templateId ?? null,
    templateName: last.templateName ?? null,
    exercises: last.exercises.map((e) => {
      const entry: WorkoutEntry = { exId: e.exId, sets: [] };
      if (e.isCustom) {
        entry.isCustom = true;
        entry.customName = e.customName;
        entry.exType = entryType(lib, e);
        if (e.customCategory != null) entry.customCategory = e.customCategory;
      }
      if (e.supersetGroup) entry.supersetGroup = e.supersetGroup;
      if (e.restSec) entry.restSec = e.restSec;
      return entry;
    }),
  };
}

/* ---- Sätze ---- */

export function blankSet(type: ExType, prev?: WorkoutSet): WorkoutSet {
  const kind = prev?.type ?? 'N';
  switch (type) {
    case 'cardio':
      return { type: kind, km: null, time: '', pace: '', rpe: null, done: false };
    case 'stretch':
      return { minutes: null, done: false };
    case 'isometric':
      return { type: kind, weight: null, secs: null, rpe: null, done: false };
    case 'time':
      return { secs: null, done: false };
    default:
      return { type: kind, weight: null, reps: null, rpe: null, done: false };
  }
}

export function setHasData(s: WorkoutSet): boolean {
  if ('secs' in s) return Number(s.secs) > 0;
  if (s.minutes != null) return Number(s.minutes) > 0;
  if ('km' in s || 'pace' in s || (s.time != null && !('reps' in s))) {
    return Number(s.km) > 0 || !!String(s.time ?? '').trim();
  }
  return Number(s.reps) > 0;
}

const VALUE_FIELDS: Record<ExType, (keyof WorkoutSet & string)[]> = {
  strength: ['weight', 'reps'],
  cardio: ['km', 'time'],
  stretch: ['minutes'],
  isometric: ['weight', 'secs'],
  time: ['secs'],
};

export const isEmpty = (v: unknown) => v == null || v === '';

/**
 * Füllt leere Felder mit den Werten vom letzten Mal, die als graue Zahlen im
 * Satz stehen. Eigene Eingaben bleiben unverändert.
 */
export function fillFromGhost(set: WorkoutSet, ghost: WorkoutSet | undefined, type: ExType): WorkoutSet {
  if (!ghost) return set;
  // Strecke und Zeit gehören zusammen: alte Zeit zu neuer Strecke ergäbe ein falsches Tempo.
  if (type === 'cardio' && (!isEmpty(set.km) || !isEmpty(set.time))) return set;
  const next = { ...set };
  for (const f of VALUE_FIELDS[type]) if (isEmpty(next[f]) && !isEmpty(ghost[f])) next[f] = ghost[f];
  if (type === 'cardio') next.pace = paceText(next.km, next.time);
  return next;
}

/** Hakt einen Satz ab und hält die tatsächliche Pause zum vorigen Satz fest. */
export function markDone(sets: WorkoutSet[], index: number, now = Date.now()): WorkoutSet[] {
  const next: WorkoutSet = { ...sets[index], done: true, doneAt: now };
  const prevDone = sets[index - 1]?.doneAt;
  if (prevDone) next.restActualSec = Math.round((now - prevDone) / 1000);
  return sets.map((s, i) => (i === index ? next : s));
}

/** Die Angabe gehört zu genau diesem Satz mit diesen Werten. */
export const withoutEffort = (s: WorkoutSet): WorkoutSet => (s.rpe == null ? s : { ...s, rpe: null });

export function markUndone(sets: WorkoutSet[], index: number): WorkoutSet[] {
  const { doneAt: _doneAt, restActualSec: _rest, pr: _pr, ...rest } = sets[index];
  return sets.map((s, i) => (i === index ? withoutEffort({ ...rest, done: false }) : s));
}

const FORGOTTEN_HOLD_SEC = 3600;

/** Gestoppte Sekunden, null bei Fehltipp oder vergessener Zeit. */
export function heldSec(set: WorkoutSet, now = Date.now()): number | null {
  const secs = set.holdAt ? Math.round((now - set.holdAt) / 1000) : 0;
  return secs < 1 || secs > FORGOTTEN_HOLD_SEC ? null : secs;
}

/** Trägt die gestoppte Zeit ein. Wer das Stoppen vergessen hat, bekommt keine Fantasiezeit. */
export function stopHold(set: WorkoutSet, type: ExType, now = Date.now()): WorkoutSet {
  const { holdAt, ...rest } = set;
  if (!holdAt) return set;
  const secs = heldSec(set, now);
  if (secs == null) return rest;
  return { ...rest, ...(type === 'stretch' ? { minutes: Math.round((secs / 60) * 100) / 100 } : { secs }) };
}

/** Im Supersatz pausiert man erst nach der letzten Übung, an der noch etwas offen ist. */
export function nextInSuperset(entries: WorkoutEntry[], index: number): WorkoutEntry | undefined {
  const group = entries[index]?.supersetGroup;
  if (!group) return undefined;
  // Fertige Intervalle haben keine Sätze zum Abhaken. Ein leerer Satz daneben zählt dann nicht.
  const open = (e: WorkoutEntry) => (e.hiitSets?.length ? e.sets.some((s) => !s.done && setHasData(s)) : !e.sets.length || e.sets.some((s) => !s.done));
  return entries.find((e, i) => i > index && e.supersetGroup === group && open(e));
}

/** Ein Supersatz mit nur noch einer Übung ist keiner mehr. */
export function dropLoneSupersets(entries: WorkoutEntry[]): WorkoutEntry[] {
  return entries.map((e) => {
    if (!e.supersetGroup || entries.filter((x) => x.supersetGroup === e.supersetGroup).length > 1) return e;
    const { supersetGroup: _group, ...rest } = e;
    return rest;
  });
}

/* ---- Letztes Mal ---- */

export interface LastTime {
  sets: WorkoutSet[];
  note?: string;
  date: number;
  /** Zuletzt überhaupt gemacht, auch wenn das bewusst leichter war */
  seen: number;
  /** Name des Trainingstags, wenn die Werte von einem anderen Tag stammen ('' = freies Training). */
  otherDay: string | null;
  restSec?: number;
}

export function isSameDay(a: Workout, b: Workout): boolean {
  if (a.templateId && a.templateId === b.templateId) return true;
  if (a.templateName && b.templateName) return a.templateName === b.templateName;
  return !a.templateId && !b.templateId;
}

interface Past {
  workout: Workout;
  entry: WorkoutEntry;
}

/** Alle früheren Einträge derselben Übung, neueste zuerst. */
export function pastEntries(lib: Library, current: Workout, entry: WorkoutEntry): Past[] {
  const type = entryType(lib, entry);
  const matches = (e: WorkoutEntry) =>
    (entry.isCustom ? !!e.isCustom && e.customName === entry.customName : !e.isCustom && e.exId === entry.exId) &&
    entryType(lib, e) === type &&
    e.sets.length > 0;
  return lib.workouts
    .filter((w) => w.id !== current.id)
    .flatMap((w) => {
      const found = w.exercises.find(matches);
      return found ? [{ workout: w, entry: found }] : [];
    })
    .sort((a, b) => started(b.workout) - started(a.workout));
}

/**
 * Letzte Werte einer Übung. Der gleiche Trainingstag (z. B. "Upper") zählt
 * zuerst; nur wenn die Übung dort noch nie dran war, das neueste Training überhaupt.
 */
export function lastTime(lib: Library, current: Workout, entry: WorkoutEntry): LastTime | null {
  const past = fullEntries(lib, current, entry);
  if (!past.length) return null;
  const sameDay = past.find((p) => isSameDay(p.workout, current));
  const { workout: source, entry: found } = sameDay ?? past[0];
  // Zwischendurch leichter trainiert: Damit sind die vollen Werte von davor nicht alt.
  const eased = pastEntries(lib, current, entry).filter((p) => wasEased(lib, p)).map((p) => started(p.workout));
  return {
    sets: entry.goal ?? found.sets,
    note: found.note,
    date: started(source),
    seen: Math.max(started(source), ...eased),
    otherDay: sameDay ? null : (source.templateName ?? ''),
    restSec: found.restSec,
  };
}

/** Vergleichssatz: der erste Arbeitssatz gehört zum ersten Arbeitssatz, nicht zum ersten Aufwärmsatz. */
export function ghostSet({ sets, goal }: Pick<WorkoutEntry, 'sets' | 'goal'>, index: number, last: LastTime | null): WorkoutSet | undefined {
  const kind = (s: WorkoutSet) => s.type ?? 'N';
  const own = kind(sets[index]);
  const position = sets.slice(0, index).filter((s) => kind(s) === own).length;
  return (goal ?? last?.sets)?.filter((s) => kind(s) === own)[position];
}

/** Leere Sätze wie beim letzten Mal, damit man nur noch eintragen oder abhaken muss. */
export function preparedSets(lib: Library, current: Workout, entry: WorkoutEntry): WorkoutSet[] {
  const type = entryType(lib, entry);
  const last = lastTime(lib, current, entry);
  const sets = last ? last.sets.map((s) => blankSet(type, s)) : [blankSet(type)];
  // Beim Wiedereinstieg mit Claude sind weniger Sätze Absicht.
  if (isSick(lib, started(current)) || (!current.normal && inComeback(lib, started(current)))) return sets;
  // Sonst mindestens so viele Arbeitssätze wie geplant, vor einem Dropsatz am Ende.
  const isWork = (s: WorkoutSet) => (s.type ?? 'N') === 'N';
  const missing = (entryTarget(lib, current, entry)?.sets ?? 0) - sets.filter(isWork).length;
  const after = sets.findLastIndex(isWork) + 1 || sets.length;
  return [...sets.slice(0, after), ...Array.from({ length: Math.max(0, missing) }, () => blankSet(type)), ...sets.slice(after)];
}

/** Bereitet ein frisch gestartetes Training oder eine neue Übung vor. */
export function prepareEntry(lib: Library, current: Workout, { goal: _goal, eased: _eased, ...entry }: WorkoutEntry, unit: Unit = 'kg'): WorkoutEntry {
  const restSec = entry.restSec ?? lastTime(lib, current, entry)?.restSec;
  return { ...entry, sets: preparedSets(lib, current, entry), ...(restSec ? { restSec } : {}), ...(claudeEntry(lib, current, entry) ?? easedEntry(lib, current, entry, unit)) };
}

/* ---- Leichter trainieren ---- */

const OLD_MS = 14 * 86_400_000;

/** Leichter macht die App nur Kraft und Halten, nie Cardio oder Dehnen. */
const canEase = (lib: Library, entry: WorkoutEntry, workout: Workout) =>
  ['strength', 'isometric'].includes(entryType(lib, entry)) && entryDomain(lib, entry, workout) !== 'mobility';

/** Bewusst leichter: ein Schritt nach einer Pause oder ein Deload. Das ist kein neuer Stand. */
export const wasEased = (lib: Library, { entry, workout }: Past) => 
  entry.eased !== false && (!!entry.eased || (canEase(lib, entry, workout) && inDeload(lib, started(workout))));

/** Nach einem halben Jahr sagen alte Kilos nichts mehr. */
const FORGOTTEN_LOAD_MS = 180 * 86_400_000;

/** Frühere Einträge ohne die bewusst leichteren. Gibt es nur solche oder sind die vollen zu alt, zählen alle. */
export function fullEntries(lib: Library, current: Workout, entry: WorkoutEntry): Past[] {
  const past = pastEntries(lib, current, entry);
  const full = past.filter((p) => !wasEased(lib, p));
  return full.length && started(current) - started(full[0].workout) < FORGOTTEN_LOAD_MS ? full : past;
}

const normalSets = (sets: WorkoutSet[]) => sets.filter((s) => (s.type ?? 'N') === 'N');
const topWeight = (sets: WorkoutSet[]) => Math.max(0, ...normalSets(sets).map((s) => Number(s.weight) || 0));

/** Wie viel leichter diese Übung heute sein soll. Gezählt wird je Übung: Beine können noch im ersten Schritt sein, wenn Drücken schon im zweiten ist. */
function easeFor(lib: Library, current: Workout, entry: WorkoutEntry): { ease: Ease; why: 'break' | 'deload'; before: number } | null {
  if (current.normal || !canEase(lib, entry, current)) return null;
  const now = started(current);
  // Einen Plan von Claude soll die App nicht noch einmal kürzen.
  if (inComeback(lib, now)) return null;
  const deload = inDeload(lib, now) ? DELOAD : undefined;
  const step = breakStep(lib, current, entry);
  if (step) return { ease: lighter(step.ease, deload), why: 'break', before: step.back };
  return deload ? { ease: deload, why: 'deload', before: now } : null;
}

function breakStep(lib: Library, current: Workout, entry: WorkoutEntry): { ease: Ease; back: number } | null {
  const past = pastEntries(lib, current, entry).filter((p) => started(p.workout) < started(current));
  const pause = currentBreak(lib, current, past.map((p) => started(p.workout)));
  if (!pause) return null;
  const since = past.filter((p) => started(p.workout) >= pause.back);
  const before = past[since.length];
  const step = pause.steps[since.length];
  if (!before || !step) return null;
  // War die Übung schon vor der Pause lange nicht dran, zählt ihre eigene Pause.
  const own = easePlan(daysBetween(dayKey(started(before.workout)), dayKey(pause.back)), null)[since.length];
  const ease = lighter(step, own);
  // Wer schon wieder schwerer trainiert hat, braucht keine Stufen mehr.
  const full = topWeight(fullEntries({ ...lib, workouts: lib.workouts.filter((w) => started(w) < pause.back) }, current, entry)[0]?.entry.sets ?? []);
  const isBack = since.some(({ entry: e }) => e.eased === false || (!e.eased && !!ease.weight && full > 0 && topWeight(e.sets) >= full * ease.weight));
  return isBack ? null : { ease, back: pause.back };
}

function easedWeight(kg: number, share: number, unit: Unit): number {
  const value = weightIn(kg, unit);
  const step = unit === 'lbs' ? (value < 45 ? 2.5 : 5) : value < 20 ? 1 : 2.5;
  return toKg(String(Math.max(step, Math.round((value * share) / step) * step)), unit) ?? kg;
}

/** Die Werte aus Claudes Plan für den Wiedereinstieg, zum Abhaken. Gewichte stehen dort wie überall in kg. */
function claudeEntry(lib: Library, current: Workout, entry: WorkoutEntry): Pick<WorkoutEntry, 'sets' | 'goal' | 'eased'> | null {
  const type = entryType(lib, entry);
  if (current.normal || entry.isCustom || !['strength', 'isometric'].includes(type)) return null;
  const plan = plannedByClaude(lib, entry.exId, started(current));
  if (!plan) return null;
  const work = normalSets(lastTime(lib, current, entry)?.sets ?? []);
  const full = topWeight(work);
  const value: WorkoutSet = {
    type: 'N',
    ...((plan.weight || (plan.weight === 0 && full > 0)) && { weight: plan.weight }),
    ...(type === 'isometric' ? plan.secs && { secs: plan.secs } : plan.reps && { reps: plan.reps }),
  };
  const goal = Array.from({ length: plan.sets }, () => value);
  const sets = goal.map((s) => blankSet(type, s));
  // Nur wenn es wirklich leichter ist als vorher, zählt es später nicht als letzter Stand.
  if (!isLighter(lib, entry, goal, work)) return { sets, goal };
  const weight = full > 0 && plan.weight && !isAssisted(lib, entry) && plan.weight < full ? plan.weight / full : 0;
  return { sets, goal, eased: { why: 'break', sets: Math.min(1, plan.sets / Math.max(1, work.length)), ...(weight && { weight }) } };
}

/** Claudes Gewichte sind auf 0,25 kg gerundet. */
const PLAN_STEP_KG = 0.13;

/** Leichter als vorher: weniger Gewicht (oder mehr Hilfe), sonst weniger Wiederholungen, Zeit oder Sätze */
function isLighter(lib: Library, entry: WorkoutEntry, sets: WorkoutSet[], before: WorkoutSet[]): boolean {
  if (!before.length || !sets.length) return !!before.length;
  // Bei Unterstützung ist der Satz mit der wenigsten Hilfe der schwerste.
  const assisted = isAssisted(lib, entry);
  const kg = (s: WorkoutSet) => Number(s.weight) || 0;
  // Ein Satz ohne Eintrag heißt nicht „ganz ohne Hilfe“.
  const loads = (list: WorkoutSet[]) => list.filter((s) => !isEmpty(s.weight)).map(kg);
  const best = (list: WorkoutSet[]) => (!loads(list).length ? 0 : assisted ? Math.min(...loads(list)) : Math.max(...loads(list)));
  // Gewicht noch offen: Verglichen wird am Ende.
  if (topWeight(before) > 0 && sets.every((s) => s.weight == null)) return true;
  const [now, then] = [best(sets), best(before)];
  if (Math.abs(now - then) > PLAN_STEP_KG) return now < then !== assisted;
  // Leichtere Sätze danach haben oft mehr Wiederholungen, die zählen hier nicht.
  const top = (list: WorkoutSet[], key: 'reps' | 'secs') =>
    Math.max(0, ...list.filter((s) => Math.abs(kg(s) - best(list)) <= PLAN_STEP_KG).map((s) => Number(s[key]) || 0));
  return top(sets, 'reps') < top(before, 'reps') || top(sets, 'secs') < top(before, 'secs') || sets.length < before.length;
}

/** Claude hat kein Gewicht genannt, bisher gab es aber eines: Dann nicht ohne Gewicht abhaken. */
export const weightOpen = (lib: Library, current: Workout, { goal, ...entry }: WorkoutEntry): boolean =>
  !!goal && goal.every((s) => s.weight == null) && topWeight(lastTime(lib, current, entry)?.sets ?? []) > 0;

/** Eine Einheit aus Claudes Plan. Die Werte trägt der Start ein. */
export function workoutFromUnit({ name, exerciseIds }: ComebackUnit, now = Date.now()): Workout {
  return { ...newWorkout(now), ...(name && { templateName: name }), exercises: exerciseIds.map((exId) => ({ exId, sets: [] })) };
}

const lastCheck = (workout: Workout) => Math.max(0, ...workout.exercises.flatMap((e) => e.sets.map((s) => Number(s.doneAt) || 0)));

/** Seit Stunden passiert nichts mehr: Das Beenden wurde wohl vergessen. */
export const isForgotten = (workout: Workout, now = Date.now()): boolean => now - Math.max(started(workout), lastCheck(workout)) >= FORGOTTEN_MS;

/** Die leichteren Sätze für heute, ohne Dropsätze. null = wie sonst auch */
function easedEntry(lib: Library, current: Workout, entry: WorkoutEntry, unit: Unit): Pick<WorkoutEntry, 'sets' | 'goal' | 'eased'> | null {
  const found = easeFor(lib, current, entry);
  if (!found) return null;
  const earlier = { ...lib, workouts: lib.workouts.filter((w) => started(w) < found.before) };
  const last = lastTime(earlier, current, entry);
  if (!last) return null;
  const { why } = found;
  // Gab es bisher nur Deload-Werte, sind die schon leicht genug.
  const [latest] = fullEntries(earlier, current, entry);
  const ease = why === 'deload' && wasEased(lib, latest) ? { weight: 1, sets: 1 } : found.ease;
  const kind = (s: WorkoutSet) => s.type ?? 'N';
  const work = normalSets(last.sets);
  // Der Deload rundet auf, sonst bliebe von 3 Sätzen nur einer.
  const keep = Math.max(1, ease.sets === DELOAD.sets ? Math.ceil(work.length * ease.sets) : Math.round(work.length * ease.sets));
  const base = [...last.sets.filter((s) => kind(s) === 'W'), ...work.slice(0, keep)];
  // Weniger Unterstützung wäre schwerer, und Körpergewicht lässt sich nicht kürzen: Dort sind es weniger Wiederholungen.
  const byReps = isAssisted(lib, entry) || topWeight(work) === 0;
  const share = ease.weight;
  const bar = usesBarbell(lib, entry) ? (toKg(String(equipment(lib.profile.settings, unit).bar), unit) ?? 0) : 0;
  const type = entryType(lib, entry);
  const eased = { why, sets: keep / Math.max(1, work.length), ...(share && share < 1 ? { [byReps ? 'reps' : 'weight']: share } : {}) };
  const sets = base.map((s) => blankSet(type, s));
  // Zu lange her für Kilos. Im Deload zählen auch sonst nur frische Werte.
  const tooOld = started(current) - last.date >= FORGOTTEN_LOAD_MS;
  if (share == null || tooOld || (why === 'deload' && valuesAreOld(lib, current, last.seen))) return { sets, eased: { why, sets: eased.sets } };
  const goal = base.map(({ rpe: _rpe, pr: _pr, ...s }) => {
    if (share === 1) return s;
    const fewer = Number(s.reps) > 0 ? { ...s, reps: Math.max(1, Math.round(Number(s.reps) * share)) } : s;
    if (byReps) return fewer;
    const kg = Number(s.weight) || 0;
    if (!kg) return s;
    const weight = easedWeight(kg, share, unit);
    // Leichter als die leere Stange geht nicht. Wer schon darunter war, nimmt etwas anderes.
    if (kg >= bar && weight < bar) return { ...fewer, weight: bar };
    return { ...s, weight: kind(s) === 'W' ? Math.min(kg, weight) : weight };
  });
  return { sets, goal, eased };
}

/** Vermerk zum Speichern: false, wenn trotz Pause oder Deload mit voller Last trainiert wurde. */
export function easedAtEnd(lib: Library, current: Workout, { goal: _goal, eased, ...entry }: WorkoutEntry): Pick<WorkoutEntry, 'eased'> {
  const earlier = { ...lib, workouts: lib.workouts.filter((w) => started(w) < started(current)) };
  if (!eased) return current.normal && easeFor(lib, { ...current, normal: false }, entry) ? { eased: false } : {};
  if (plannedByClaude(lib, entry.exId, started(current))) {
    return { eased: isLighter(lib, entry, normalSets(entry.sets), normalSets(lastTime(earlier, current, entry)?.sets ?? [])) ? eased : false };
  }
  if (!eased.weight || isAssisted(lib, entry)) return { eased };
  const full = topWeight(lastTime(earlier, current, entry)?.sets ?? []);
  const top = topWeight(entry.sets);
  // Bei kleinen Hanteln rundet die Vorgabe auf das volle Gewicht, das ist dann trotzdem leichter gemeint.
  return { eased: full > 0 && top >= full && top > easedWeight(full, eased.weight, 'kg') ? false : eased };
}

/**
 * Alte Werte trägt die App nicht per Haken ein, man wählt sie selbst. Geprüft
 * wird je Übung: Am zweiten Tag nach einer Pause sind die Werte einer anderen
 * Übung immer noch von davor.
 */
export function valuesAreOld(lib: Library, current: Workout, date: number): boolean {
  const now = started(current);
  return isSick(lib, now) || inComeback(lib, now) || now - date > OLD_MS || pausedSince(lib, date, now);
}

/** Dasselbe für eine Übung. Die leichteren Werte sind für heute gerechnet, die gelten. */
export const isOld = (lib: Library, current: Workout, entry: WorkoutEntry, last: LastTime | null): boolean =>
  !!last && !entry.goal && (started(current) - last.date >= FORGOTTEN_LOAD_MS || (!current.normal && valuesAreOld(lib, current, last.seen)));

/** Laufen und Ähnliches zum ersten Mal seit der Pause: Dafür gibt es keine leichteren Werte. */
const isFirstSince = (lib: Library, current: Workout, e: WorkoutEntry, back: number): boolean =>
  !canEase(lib, e, current) && entryDomain(lib, e, current) !== 'mobility' && (lastTime(lib, current, e)?.seen ?? Infinity) < back;

/** Hinweis über dem Training: krank gemeldet, Wiedereinstieg mit Claude, nach einer Pause oder im Deload. */
export function easeInHint(lib: Library, current: Workout): 'sick' | 'claude' | 'break' | 'deload' | null {
  const now = started(current);
  if (isSick(lib, now)) return 'sick';
  if (current.normal) return null;
  if (inComeback(lib, now)) return 'claude';
  const why = current.exercises.flatMap((e) => (e.eased ? [e.eased.why] : []));
  if (why.includes('break')) return 'break';
  // Auch für Laufen und Ähnliches gilt nach einer Pause: langsam anfangen.
  const back = currentBreak(lib, current)?.back;
  return back && current.exercises.some((e) => isFirstSince(lib, current, e, back)) ? 'break' : why.length ? 'deload' : null;
}

/* ---- Rekorde ---- */

export interface PersonalRecord {
  name: string;
  kind: 'weight' | 'e1rm' | 'reps';
  value: number;
}

/** Krank oder heute bewusst leichter. Ein erst während des Trainings eingetragener Deload zählt auch. */
export const isCalm = (lib: Library, current: Workout, hint = easeInHint(lib, current)): boolean =>
  !!hint || (!current.normal && inDeload(lib, started(current)));

/** Dasselbe für eine Übung: Nach einer Pause bleibt nur ruhig, was heute noch leichter startet. Alles andere läuft schon wieder normal. */
export function isEntryCalm(lib: Library, current: Workout, entry: WorkoutEntry, hint = easeInHint(lib, current)): boolean {
  if (hint !== 'break' || inDeload(lib, started(current))) return isCalm(lib, current, hint);
  const back = currentBreak(lib, current)?.back;
  return !!entry.eased || (!!back && isFirstSince(lib, current, entry, back));
}

/** Gefeiert wird nur echt Gehobenes, nichts Geschätztes. */
export const celebrates = (lib: Library, current: Workout, entry: WorkoutEntry, record: PersonalRecord): boolean =>
  record.kind !== 'e1rm' && !isEntryCalm(lib, current, entry);

export interface Best {
  weight: number;
  /** Geschätztes Maximalgewicht */
  e1rm: number;
  /** Meiste Wiederholungen ohne Zusatzgewicht */
  reps: number;
}

/** Rundung beim Umrechnen von lbs ist kein Rekord. */
const WEIGHT_TOLERANCE_KG = 0.05;
/** Darüber wird die Schätzung zu ungenau. */
const E1RM_MAX_REPS = 10;
const epley = (weight: number, reps: number) => (reps === 1 ? weight : weight * (1 + reps / 30));

/**
 * `past`: Bei früheren langen Sätzen zählen 10 Wiederholungen. So gilt 80 × 8
 * nach 80 × 12 nicht als Rekord, und zu hoch geschätzt wird auch nichts.
 */
export function best(sets: WorkoutSet[], past = false): Best {
  let weight = 0;
  let e1rm = 0;
  let reps = 0;
  for (const s of sets) {
    const w = Number(s.weight) || 0;
    const r = Number(s.reps) || 0;
    if (s.type === 'W' || r <= 0) continue;
    if (w <= 0) {
      reps = Math.max(reps, r);
      continue;
    }
    weight = Math.max(weight, w);
    if (past || r <= E1RM_MAX_REPS) e1rm = Math.max(e1rm, epley(w, Math.min(r, E1RM_MAX_REPS)));
  }
  return { weight, e1rm, reps };
}

/** Bestwert der Übung vor dem laufenden Training, sonst null (der erste Satz ist kein Rekord). */
export function previousBest(lib: Library, current: Workout, entry: WorkoutEntry): Best | null {
  if (entry.isCustom || !entry.exId || entryType(lib, entry) !== 'strength' || isAssisted(lib, entry)) return null;
  if (entryDomain(lib, entry, current) === 'mobility') return null;
  const sets = lib.workouts
    .filter((w) => w.id !== current.id && started(w) < started(current))
    .flatMap((w) => w.exercises)
    .filter((e) => !e.isCustom && e.exId === entry.exId && entryType(lib, e) === 'strength')
    .flatMap((e) => e.sets);
  return comparable(best(sets, true), isBodyweight(lib, entry));
}

export function comparable(result: Best, bodyweight: boolean): Best | null {
  // Beim Körpergewicht zählt nur, was dazukommt: daraus lässt sich kein Maximum schätzen.
  if (bodyweight) return result.weight > 0 || result.reps > 0 ? { ...result, e1rm: 0 } : null;
  // Fehlt sonst das Gewicht, wurde es wohl nur vergessen.
  if (result.weight > 0) return { ...result, reps: 0 };
  return result.reps > 0 ? result : null;
}

/** Bestwerte zusammengefasst: früher und heute. */
export function bestOf(before: Best, sets: WorkoutSet[]): Best {
  const now = best(sets, true);
  // Ohne früheren Wert bleibt es bei 0: Der erste Satz ist kein Rekord.
  const top = (key: keyof Best) => (before[key] ? Math.max(before[key], now[key]) : 0);
  return { weight: top('weight'), e1rm: top('e1rm'), reps: top('reps') };
}

export function recordIn(sets: WorkoutSet[], before: Best | null, name: string): PersonalRecord | null {
  if (!before) return null;
  const now = best(sets);
  if (before.weight && now.weight > before.weight + WEIGHT_TOLERANCE_KG) return { name, kind: 'weight', value: now.weight };
  if (before.e1rm && now.e1rm > before.e1rm * 1.001) return { name, kind: 'e1rm', value: now.e1rm };
  if (before.reps && now.reps > before.reps) return { name, kind: 'reps', value: now.reps };
  return null;
}

/* ---- Beenden ---- */

export interface Summary {
  minutes: number;
  exercises: number;
  /** Arbeitssätze ohne Mobility; Aufwärmsätze zählen getrennt. */
  sets: number;
  warmups: number;
  mobility: Mobility;
  /** null, wenn Körpergewichtsübungen dabei sind: ihr Gewicht kennt diese App noch nicht. */
  volumeKg: number | null;
  records: PersonalRecord[];
}

export const entryHasData = (e: WorkoutEntry) =>
  e.sets.some(setHasData) || Number(e.timerSec) > 0 || (e.hiitSets?.length ?? 0) > 0;

/** Zählt, was beim Beenden wegfällt oder noch nicht abgehakt ist. */
export function openItems(workout: Workout) {
  return {
    hasData: workout.exercises.some(entryHasData),
    emptyExercises: workout.exercises.filter((e) => !entryHasData(e)).length,
    checkedSets: workout.exercises.flatMap((e) => e.sets).filter((s) => setHasData(s) && s.done).length,
    /** Gewicht eingetragen, aber keine Wiederholungen oder Zeit: fällt beim Beenden weg. */
    incompleteSets: workout.exercises.flatMap((e) => e.sets).filter((s) => !setHasData(s) && Number(s.weight) > 0).length,
    /** Ein Satz ist abgehakt: Dann steht das Ende fest, auch wenn das Beenden vergessen wurde. */
    endKnown: lastCheck(workout) > 0,
    uncheckedSets: workout.exercises.flatMap((e) => e.sets).filter((s) => setHasData(s) && !s.done).length,
  };
}

const FORGOTTEN_MS = 6 * 3_600_000;

/**
 * Ende des Trainings. Wer vergessen hat zu beenden, bekommt die Zeit des letzten
 * abgehakten Satzes, sonst wie in der Web-App eine Schätzung: 3 Minuten je Satz.
 */
export function endTimeOf(workout: Workout, now = Date.now()): number {
  if (now - started(workout) < FORGOTTEN_MS) return now;
  const lastDone = lastCheck(workout);
  if (lastDone) return lastDone;
  const sets = workout.exercises.flatMap((e) => e.sets).filter(setHasData).length;
  const intervals = workout.exercises.flatMap((e) => e.hiitSets ?? []).reduce((sum, s) => sum + (Number(s.totalSec) || 0), 0);
  return started(workout) + Math.min(180, Math.max(15, sets * 3 + intervals / 60)) * 60_000;
}

/**
 * Leere Sätze und Übungen fallen weg; Typ und Name der Übung werden im Eintrag
 * festgehalten. `keepUnchecked: false` lässt auch nicht abgehakte Sätze weg.
 */
export function finishWorkout(
  lib: Library, current: Workout, { keepUnchecked = true, now = Date.now() } = {},
): Workout {
  const { normal: _normal, ...workout } = current;
  const keep = (s: WorkoutSet) => setHasData(s) && (keepUnchecked || !!s.done);
  const exercises = dropLoneSupersets(workout.exercises
    .map((entry) => ({ ...entry, sets: entry.sets.filter(keep) }))
    .map((entry) => ({ ...entry, ...easedAtEnd(lib, current, entry) }))
    .map(({ key: _key, goal: _goal, unilateral: _side, ...e }) => {
      const name = findExercise(lib, e.exId)?.name;
      return {
        ...e,
        exType: entryType(lib, e),
        ...(e.isCustom || !name ? {} : { exName: name }),
        ...(!e.isCustom && isUnilateral(lib, e.exId) && { unilateral: true as const }),
        sets: e.sets.map(({ key: _setKey, holdAt: _hold, ...s }) => s),
      };
    })
    .filter(entryHasData));
  const done: Workout = { ...workout, exercises, endTime: endTimeOf(workout, now), updated_at: now };
  done.domain = workoutDomain(lib, done);
  return done;
}

const entriesIn = (lib: Library, workout: Workout, domain: 'gym' | 'mobility') =>
  workout.exercises.filter((e) => entryDomain(lib, e, workout) === domain);
/** Ein Satz je Seite zählt im Volumen und in den Minuten für beide. */
const sidesOf = (e: WorkoutEntry) => (e.unilateral === true ? 2 : 1);
const gymSets = (lib: Library, workout: Workout): WorkoutSet[] => entriesIn(lib, workout, 'gym').flatMap((e) => e.sets);

/** Arbeitssätze für den Verlauf, ohne Mobility. */
export const workSets = (lib: Library, workout: Workout): number =>
  gymSets(lib, workout).filter((s) => s.type !== 'W').length;

export interface Mobility {
  minutes: number;
  /** Sätze ohne Zeit, zum Beispiel Wiederholungen */
  sets: number;
}

/** Dehnen und andere Mobility zählt in Minuten statt in Arbeitssätzen. */
export function mobilityOf(lib: Library, workouts: Workout[]): Mobility {
  const entries = workouts.flatMap((w) => entriesIn(lib, w, 'mobility'));
  const sets = entries.flatMap((e) => e.sets);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const seconds = sum(entries.map((e) => sum(e.sets.map(setSeconds)) * sidesOf(e))) +
    sum(entries.map((e) => (Number(e.timerSec) || 0) + sum((e.hiitSets ?? []).map((h) => Number(h.totalSec) || 0))));
  return {
    minutes: seconds ? Math.max(1, Math.round(seconds / 60)) : 0,
    sets: sets.filter((s) => s.type !== 'W' && !setSeconds(s)).length,
  };
}

function setSeconds(s: WorkoutSet): number {
  if (Number(s.minutes)) return Number(s.minutes) * 60;
  return Number(s.secs) || parseDuration(runTimeText(String(s.time ?? '')) ?? '') || 0;
}

/** Diese Woche ab Montag. Reine Mobility zählt nicht als Training. */
export function thisWeek(lib: Library, now = new Date()): { workouts: number; sets: number; mobility: Mobility } {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + offset).getTime();
  const week = lib.workouts.filter((w) => started(w) >= day(0) && started(w) < day(7));
  return {
    workouts: week.filter((w) => isGym(lib, w)).length,
    sets: week.reduce((sum, w) => sum + workSets(lib, w), 0),
    mobility: mobilityOf(lib, week),
  };
}

export function summarize(lib: Library, workout: Workout): Summary {
  const bodyweight = workout.exercises.some((e) => entryType(lib, e) === 'strength' && isBodyweight(lib, e));
  const all = gymSets(lib, workout);
  const sets = all.filter((s) => s.type !== 'W');
  const volume = entriesIn(lib, workout, 'gym').reduce((sum, e) => sum + e.sets.filter((s) => s.type !== 'W')
    .reduce((kg, s) => kg + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0) * sidesOf(e), 0);
  return {
    minutes: Math.max(1, Math.round(((workout.endTime ?? started(workout)) - started(workout)) / 60000)),
    exercises: workout.exercises.length,
    sets: sets.length,
    warmups: all.length - sets.length,
    mobility: mobilityOf(lib, [workout]),
    volumeKg: bodyweight || volume === 0 ? null : volume,
    records: workout.exercises
      .map((e) => recordIn(e.sets, previousBest(lib, workout, e), entryName(lib, e)))
      .filter((r): r is PersonalRecord => r !== null),
  };
}
