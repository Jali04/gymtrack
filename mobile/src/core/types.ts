// Datenformen der Web-App (js/db.js, js/workout.js). Sie werden hier nur
// beschrieben, nicht verändert: beide Apps lesen und schreiben dieselben Zeilen.

export const EX_TYPES = ['strength', 'cardio', 'stretch', 'isometric', 'time'] as const;
export type ExType = (typeof EX_TYPES)[number];
export type Domain = 'gym' | 'mobility' | 'mixed';
export type SetKind = 'N' | 'W' | 'D';

/** Ein Satz. Welche Felder vorkommen, hängt vom Übungstyp ab. Gewicht immer in kg. */
export interface WorkoutSet {
  type?: SetKind;
  weight?: number | null;
  reps?: number | null;
  rpe?: number | null;
  km?: number | null;
  time?: string;
  pace?: string;
  minutes?: number | null;
  secs?: number | null;
  done?: boolean;
  doneAt?: number;
  restActualSec?: number;
  pr?: boolean;
  /** Nur im laufenden Training: feste Kennung der Zeile. Wird beim Beenden entfernt. */
  key?: string;
  /** Nur im laufenden Training: seit wann die Zeit dieses Satzes läuft. */
  holdAt?: number;
  [key: string]: unknown;
}

/** Absolvierte Intervalle (Web-App: hiitSets). */
export interface IntervalSet {
  mode?: string;
  workSec?: number;
  restSec?: number;
  rounds?: number;
  totalSec?: number;
}

export interface WorkoutEntry {
  exId?: string;
  sets: WorkoutSet[];
  note?: string;
  isCustom?: boolean;
  customName?: string;
  /** Name beim Beenden, damit der Verlauf lesbar bleibt, wenn die Übung gelöscht wird. */
  exName?: string;
  customCategory?: string;
  exType?: ExType;
  /** Beim Beenden festgehalten: Die Werte gelten je Seite. Wird die Übung später umgestellt, bleibt Altes, wie es war. */
  unilateral?: true;
  restSec?: number;
  supersetGroup?: string;
  timerSec?: number;
  /** Im Training getauscht: die Übung, die eigentlich dran gewesen wäre */
  insteadOf?: string;
  /**
   * Bewusst leichter trainiert: Anteil an Gewicht (`weight`) oder Wiederholungen (`reps`) und Sätzen.
   * Gilt später nicht als letzter Stand. false = trotz Pause oder Deload mit voller Last.
   */
  eased?: { weight?: number; reps?: number; sets: number; why: 'break' | 'deload' } | false;
  /** Nur im laufenden Training: die leichteren Sätze für heute */
  goal?: WorkoutSet[];
  hiitSets?: IntervalSet[];
  /** Einheit einer eigenen Sportart. `sportFields`: ihre Bausteine von damals als JSON-Text. Gelesen wird mit unitOf. */
  sportId?: string;
  sportIcon?: string;
  sportFields?: string;
  /** Wie bei WorkoutSet: nur im laufenden Training. */
  key?: string;
  [key: string]: unknown;
}

export interface Workout {
  id: string;
  date: number;
  startTime: number;
  endTime?: number | null;
  exercises: WorkoutEntry[];
  templateId?: string | null;
  templateName?: string | null;
  notes?: string | null;
  domain?: Domain;
  updated_at?: number;
  /** Nur im laufenden Training: nach einer Pause trotzdem normal trainieren */
  normal?: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  category: string;
  notes?: string | null;
  domain?: Domain;
  updated_at?: number;
}

/** Zielwerte einer Übung in einer Vorlage */
export interface Target {
  sets?: number;
  repsMin?: number;
  repsMax?: number;
}

export interface Template {
  id: string;
  name: string;
  type: string;
  exerciseIds: string[];
  domain?: Domain;
  /** Übungs-ID → Zielwerte. Gelesen wird mit targetOf. */
  targets?: Record<string, Target> | null;
  updated_at?: number;
}

export interface Program {
  id: string;
  name: string;
  /** Wochentag (0 = Sonntag) → Vorlagen-ID. Gelesen wird mit daysOf. */
  schedule: Record<string, string>;
  /** Der Reihe nach statt an festen Wochentagen */
  inOrder?: boolean;
  updated_at?: number;
}

/** Ein Baustein einer eigenen Sportart. Gelesen wird mit fieldsOf. */
export interface SportField {
  id: string;
  kind: string;
  /** Nur beim Zähler, z. B. „Routen“ */
  name?: string;
  /** Nur bei der Strecke */
  unit?: 'km' | 'm';
  /** Nur beim Schwerpunkt */
  options?: string[];
  [key: string]: unknown;
}

/** Eigene Sportart aus dem Lab. Ihre Einheiten sind normale Trainings. */
export interface Sport {
  id: string;
  name: string;
  /** Schlüssel aus SPORT_ICONS */
  icon: string;
  /** „mobility“ zählt nicht fürs Wochenziel */
  domain: 'gym' | 'mobility';
  fields: SportField[];
  /** Vorschlag einer verbundenen KI, noch nicht übernommen */
  draft: boolean;
  archived: boolean;
  updated_at?: number;
}

export const MACHINES = ['stack', 'plates'] as const;
export type Machine = (typeof MACHINES)[number];

export interface ExerciseFlags {
  type?: ExType;
  domain?: Domain;
  archived?: boolean;
  bodyweight?: boolean;
  /** Eine Seite nach der anderen: Eingetragen wird je Seite, ein Satz gilt für beide. */
  unilateral?: boolean;
  /** Maschine mit Gewichtsblock oder mit Scheiben. Gelesen wird mit machineOf. */
  machine?: Machine;
  /** Selbst gewählte Muskeln. Gelesen wird mit ownMuscles. */
  muscles?: Record<string, number>;
}

export type AbsenceMode = 'sick' | 'vacation' | 'travel' | 'deload';
export interface Absence {
  id: string;
  mode: AbsenceMode;
  /** Tage wie 2026-12-23 */
  from: string;
  /** null = läuft noch */
  to: string | null;
}
/** Wird als Ganzes behalten: Hier steht auch, was nur die Web-App oder Claude braucht. */
export interface WeekStatus {
  mode?: string;
  absences?: Absence[];
  comeback?: {
    status?: string; startedAt?: number; sessions?: number; expiresAt?: number; endedAt?: number;
    /** Noch krank oder im Urlaub beendet: Die Web-App bietet danach noch einmal einen leichten Start an. */
    duringPause?: boolean;
    /** Einheiten und Ziele, die Claude über den Connector anlegt. Gelesen wird mit comebackUnit und plannedSets. */
    units?: unknown; plan?: unknown;
  };
  [key: string]: unknown;
}

export interface Profile {
  activeProgramId: string | null;
  exerciseFlags: Record<string, ExerciseFlags>;
  updated_at?: number;
  customCategories: Record<string, string>;
  /** Krank/Urlaub/Unterwegs und Wiedereinstieg (js/absences.js, js/comeback.js) */
  weekStatus: WeekStatus;
  settings: {
    unit?: 'kg' | 'lbs';
    barWeight?: number;
    plates?: number[];
    categoryMuscles?: Record<string, Record<string, number>>;
    customMuscles?: { id?: string; name?: string; group?: string }[];
    /** Trainings je Woche */
    weeklyGoal?: number;
    restTimer?: { enabled?: boolean; sec?: number; sound?: boolean };
  };
}

export interface Measurement {
  id: string;
  date: number;
  /** Immer kg */
  weight: number;
  /** Körperfett in Prozent */
  bf?: number | null;
  note?: string | null;
  updated_at?: number;
}

/** Zusammengehörige Werte stehen in einer Gruppe, damit beim Abgleich nie Teile zweier Geräte gemischt werden. */
export interface Supplement {
  id: string;
  name: string;
  form: string | null;
  /** Tageszeit: morgens, mittags, vor_training, nach_training, abends, egal */
  time: string | null;
  /**
   * Menge je Einnahme, der Connector erlaubt auch freien Text. `stock`: Bestand beim letzten Auffüllen, `takenThen`:
   * Einnahmen bis dahin. Der Bestand steht in der Einheit der Menge, deshalb gehört beides zusammen.
   */
  dose: { amount: string | null; unit: string | null; stock: number | null; takenThen: number };
  /** `days`: 0 = Sonntag, gilt nur für „weekdays“, `every` nur für „every_x_days“ */
  plan: { frequency: string | null; days: number[] | null; every: number | null };
  state: { active: boolean; pauses: { from: number; to: number | null }[] };
  color: string | null;
  notes: string | null;
  scoop: string | null;
  createdAt: number;
  updated_at?: number;
}

/** Ein Haken. Keine Zeile heißt: nicht genommen. */
export interface SupplementLog {
  id: string;
  suppId: string;
  /** 2026-12-23, nach der Uhr des Geräts */
  date: string;
  taken: boolean;
  updated_at?: number;
}

export interface Nutrients {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}
export type GoalValues = Nutrients;

/** Richtwerte für einen Tag. Davon gibt es je Konto eine Zeile. */
export interface NutritionGoals {
  id: string;
  goals: GoalValues;
  updated_at?: number;
}

/** Alle Werte gelten für die ganze Portion. */
export interface FoodEntry extends Nutrients {
  name: string;
  /** 0 = nur Kalorien eingetragen */
  grams: number;
  /** So wurde es eingetragen, zum Beispiel 2 „pcs“ */
  amount: number | null;
  unit: string | null;
}
export interface FoodLog {
  id: string;
  /** 2026-12-23, nach der Uhr des Geräts */
  date: string;
  /** breakfast, lunch, dinner, snack */
  meal: string;
  entry: FoodEntry;
  updated_at?: number;
}

export interface Food {
  id: string;
  name: string;
  /** Werte für 100 g. Mit `size` 1 ist der Bezug unklar, siehe isUnclear. */
  per: Nutrients & { size: number };
  custom: boolean;
  updated_at?: number;
}

/** Freier Text */
export interface MealPlan {
  id: string;
  name: string;
  content: string;
  active: boolean;
  order: number;
  updated_at?: number;
}

/** Alles, was die App aus dem Konto liest. Änderungen gehen über core/edits.ts. */
export interface Library {
  exercises: Exercise[];
  templates: Template[];
  programs: Program[];
  profile: Profile;
  workouts: Workout[];
  /** Was optional ist, fehlt in Kontokopien aus älteren App-Versionen bis zum nächsten Abgleich. */
  measurements?: Measurement[];
  supplements?: Supplement[];
  supplement_log?: SupplementLog[];
  nutrition_logs?: FoodLog[];
  nutrition_goals?: NutritionGoals[];
  food_library?: Food[];
  meal_plans?: MealPlan[];
  /** Fehlt auch, wenn das Konto die Tabelle noch nicht kennt */
  sports?: Sport[];
}
