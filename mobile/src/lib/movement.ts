// Verbindung zu modules/movement: Apple Health, Schrittzähler und GPS. Nur iPhone.
import { requireOptionalNativeModule } from 'expo';

import type { HealthRun, Point } from '../core/run';
import type { StepDays } from '../core/steps';

/** `reduced`: Der genaue Standort ist ausgeschaltet, damit lässt sich keine Strecke messen. */
export type LocationAnswer = 'granted' | 'reduced' | 'denied' | 'unasked';

interface MovementModule {
  sources(): { health: boolean; phone: boolean };
  /** Scheitert, wenn der App beim Signieren die Berechtigung für Apple Health fehlt. */
  askHealth(): Promise<void>;
  healthSteps(days: number): Promise<StepDays>;
  healthRuns(since: number): Promise<HealthRun[]>;
  phoneSteps(days: number): Promise<StepDays>;

  askLocation(): Promise<LocationAnswer>;
  startRun(id: string): Promise<void>;
  stopRun(): Promise<void>;
  runPoints(id: string): Promise<Point[]>;
  removeRun(id: string): Promise<void>;
  /** Löscht die Punkte aller anderen Läufe. */
  keepRuns(ids: string[]): Promise<void>;

  showRun(title: string, countsFrom: number | null, time: string, distance: string, pace: string): Promise<void>;
  hideRun(): Promise<void>;

  addListener(event: 'onPoints', listener: (e: { points: Point[] }) => void): { remove(): void };
  addListener(event: 'onDenied', listener: () => void): { remove(): void };
}

/** null auf Android und in der Browser-Vorschau: Dann zeigt die App weder Schritte noch „Lauf starten“. */
export const movement = requireOptionalNativeModule<MovementModule>('Movement');
