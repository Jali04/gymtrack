// Lauf und Schritte mit einem nachgebauten iPhone: was gespeichert wird, was hochgeladen würde und wann GPS läuft.
import type { Point } from '../src/core/run';

const mockDisk = new Map<string, string>();
const mockFiles = new Map<string, Point[]>();
const mockPhone = {
  recording: null as string | null, answer: 'granted', health: true, healthFails: false, healthEmpty: false, motionFails: false, startFails: false,
  steps: {} as Record<string, number>, runs: [] as unknown[], shown: null as unknown[] | null, listeners: {} as Record<string, (e?: any) => void>,
};
/** Wie Expo auf dem iPhone: Ein Argument zu viel ist ein Fehler. */
const mockStrict = (module: Record<string, (...args: any[]) => unknown>) => Object.fromEntries(Object.entries(module).map(([name, f]) => [name, (...args: unknown[]) => {
  if (name !== 'showRun' && args.length !== f.length) throw new Error(`${name}: ${args.length} Argumente`);
  return f(...args);
}]));
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => mockStrict({
    sources: () => ({ health: mockPhone.health, phone: true }),
    askHealth: async () => { if (mockPhone.healthFails) throw new Error('Missing entitlement'); },
    healthSteps: async (_days: number) => (mockPhone.healthEmpty ? {} : mockPhone.steps),
    healthRuns: async (_since: number) => mockPhone.runs,
    phoneSteps: async (_days: number) => { if (mockPhone.motionFails) throw new Error('denied'); return mockPhone.steps; },
    askLocation: async () => mockPhone.answer,
    startRun: async (id: string) => { if (mockPhone.startFails) throw new Error('no'); mockPhone.recording = id; if (!mockFiles.has(id)) mockFiles.set(id, []); },
    stopRun: async () => { mockPhone.recording = null; },
    runPoints: async (id: string) => mockFiles.get(id) ?? [],
    removeRun: async (id: string) => { mockFiles.delete(id); if (mockPhone.recording === id) mockPhone.recording = null; },
    showRun: async (...args: unknown[]) => { mockPhone.shown = args; },
    hideRun: async () => { mockPhone.shown = null; },
    addListener: (event: string, f: (e?: any) => void) => { mockPhone.listeners[event] = f; },
    keepRuns: async (ids: string[]) => { for (const id of mockFiles.keys()) if (!ids.includes(id)) mockFiles.delete(id); },
  }),
}));
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('react-native', () => ({ AppState: { addEventListener: jest.fn(), currentState: 'active' } }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'de' }] }));

const settle = () => jest.advanceTimersByTimeAsync(20);
const app = () => ({
  store: require('../src/state/store') as typeof import('../src/state/store'),
  run: require('../src/state/run') as typeof import('../src/state/run'),
  steps: require('../src/state/steps') as typeof import('../src/state/steps'),
  storage: (require('../src/state/storage') as typeof import('../src/state/storage')).storage,
});
/** Läuft nach Norden, ein Punkt je Sekunde */
async function walk(seconds: number, speed = 3, from = 48) {
  for (let i = 0; i < seconds; i++) {
    await jest.advanceTimersByTimeAsync(1000);
    const point: Point = [Date.now(), from + (i * speed) / 111_195, 16, 5];
    if (!mockPhone.recording) continue;
    mockFiles.get(mockPhone.recording)!.push(point);
    mockPhone.listeners.onPoints({ points: [point] });
  }
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 28, 12) });
  jest.resetModules();
  mockDisk.clear();
  mockFiles.clear();
  Object.assign(mockPhone, { recording: null, answer: 'granted', health: true, healthFails: false, healthEmpty: false, motionFails: false, startFails: false, steps: {}, runs: [], shown: null, listeners: {} });
});

test('ein Lauf wird zum Training, ohne Ort, und GPS ist danach aus', async () => {
  const { store, run, storage } = app();
  expect(await run.runActions.start()).toBe('granted');
  await settle();
  expect(mockPhone.recording).toBe(run.getRun().run!.id);
  await walk(400);
  expect(mockPhone.shown![0]).toBe('Laufen');
  run.runActions.pause();
  await settle();
  expect(mockPhone.recording).toBeNull();
  expect(mockPhone.shown![1]).toBeNull();
  await jest.advanceTimersByTimeAsync(60_000);
  expect(await run.runActions.resume()).toBe('granted');
  expect(await run.runActions.resume()).toBe('granted');
  await walk(100, 3, 48.1);
  const done = run.runActions.finish()!;
  await settle();
  const [saved] = store.getState().localWorkouts;
  expect(saved).toEqual(done);
  const [set] = saved.exercises[0].sets;
  expect(Math.abs(Number(set.km) - 1.49)).toBeLessThan(0.03);
  expect(set.time).toBe('8:20');
  // Was hochgeladen wird, enthält keine Koordinaten.
  expect(JSON.stringify(saved)).not.toMatch(/48\.\d|"lat|"lines|"splits/);
  expect(storage.route('guest', done.id)!.lines).toHaveLength(2);
  expect(mockPhone.recording).toBeNull();
  expect(mockPhone.shown).toBeNull();
  expect(mockFiles.size).toBe(0);
  expect(run.getRun().run).toBeNull();
});

test('nach einem Absturz geht der Lauf mit allen Punkten weiter', async () => {
  await app().run.runActions.start();
  await walk(200);
  const { id } = app().run.getRun().run!;
  mockPhone.recording = null;
  jest.resetModules();
  const { run } = app();
  run.startRuns();
  // Solange die Punkte fehlen, lässt sich nichts Falsches speichern.
  expect(run.getRun().loading).toBe(true);
  expect(run.runActions.finish()).toBeNull();
  await settle();
  expect(run.getRun().loading).toBe(false);
  expect(run.getRun().track!.meters).toBeGreaterThan(550);
  expect(mockPhone.recording).toBe(id);
});

test('war die App lange weg, steht der Lauf auf Pause, und GPS bleibt aus', async () => {
  await app().run.runActions.start();
  await walk(200);
  mockPhone.recording = null;
  jest.resetModules();
  jest.setSystemTime(Date.now() + 3 * 3_600_000);
  const { run } = app();
  run.startRuns();
  await settle();
  const { segments } = run.getRun().run!;
  expect(segments[0].to! - segments[0].from).toBeLessThan(201_000);
  expect(mockPhone.recording).toBeNull();
});

test('ohne Bewegung pausiert der Lauf von selbst', async () => {
  const { run } = app();
  await run.runActions.start();
  await walk(60);
  await walk(21 * 60, 0);
  await settle();
  const [{ from, to }] = run.getRun().run!.segments;
  expect(to! - from).toBeLessThan(61_000);
  expect(run.getRun().why).toBe('idle');
  expect(mockPhone.recording).toBeNull();
});

test('Standort entzogen: Pause mit Grund, Weiterlaufen fragt wieder nach', async () => {
  const { run } = app();
  await run.runActions.start();
  await walk(30);
  mockPhone.listeners.onDenied();
  expect(run.getRun().why).toBe('denied');
  mockPhone.answer = 'denied';
  expect(await run.runActions.resume()).toBe('denied');
  expect(run.getRun().run!.segments).toHaveLength(1);
  mockPhone.answer = 'granted';
  expect(await run.runActions.resume()).toBe('granted');
  expect(run.getRun().why).toBeNull();
});

test('beim Start verschwinden Punkte ohne Lauf, pausierte Läufe anderer Konten bleiben', async () => {
  const { store, run } = app();
  await run.runActions.start();
  await walk(30);
  const { id } = run.getRun().run!;
  store.switchScope('konto-b');
  mockFiles.set('rest', []);
  run.startRuns();
  await settle();
  expect([...mockFiles.keys()]).toEqual([id]);
});

test('einen Lauf aus Apple Health gibt es nur einmal', async () => {
  const { store, run } = app();
  const health = { id: 'h', startTime: Date.now() + 0.4, endTime: Date.now() + 1_800_000.6, seconds: 1700.2, meters: 5000, source: 'Apple Watch' };
  expect(Number.isInteger(run.adoptHealthRun(health)!.startTime)).toBe(true);
  expect(run.adoptHealthRun(health)).toBeNull();
  expect(store.getState().localWorkouts).toHaveLength(1);
});

test('nach dem Trennen kommt keine späte Antwort mehr an', async () => {
  mockPhone.healthFails = true;
  mockPhone.steps = { '2026-12-28': 5000 };
  const { steps } = app();
  await steps.connectSteps();
  const late = steps.refreshSteps();
  steps.disconnectSteps();
  await late;
  expect(mockDisk.has('steps:guest')).toBe(false);
});

test('ohne Standort startet nichts', async () => {
  const { run } = app();
  for (const answer of ['denied', 'reduced']) {
    mockPhone.answer = answer;
    expect(await run.runActions.start()).toBe(answer);
  }
  mockPhone.answer = 'granted';
  mockPhone.startFails = true;
  expect(await run.runActions.start()).toBe('failed');
  expect(run.getRun().run).toBeNull();
});

test('beim Kontowechsel hält der Lauf an und bleibt beim alten Konto', async () => {
  const { store, run } = app();
  await run.runActions.start();
  await walk(30);
  store.switchScope('konto-b');
  await settle();
  expect(mockPhone.recording).toBeNull();
  expect(mockPhone.shown).toBeNull();
  expect(run.getRun().run).toBeNull();
  store.switchScope('guest');
  expect(run.getRun().run!.segments[0].to).toBeDefined();
});

test('verworfen heißt weg', async () => {
  const { store, run } = app();
  await run.runActions.start();
  await walk(30);
  run.runActions.discard();
  await settle();
  expect(store.getState().localWorkouts).toEqual([]);
  expect(mockFiles.size).toBe(0);
  expect([...mockDisk.keys()].filter((k) => /^(run|route)/.test(k))).toEqual([]);
});

test('die Strecke eines gelöschten Laufs verschwindet beim nächsten Start', async () => {
  const { store, run, storage } = app();
  await run.runActions.start();
  await walk(60);
  const { id } = run.runActions.finish()!;
  run.startRuns();
  expect(storage.route('guest', id)).not.toBeNull();
  store.pastActions.remove(id);
  run.startRuns();
  expect(storage.route('guest', id)).toBeNull();
});

test('Apple Health zuerst, und davon wird nichts gespeichert', async () => {
  mockPhone.steps = { '2026-12-28': 5000 };
  const { steps } = app();
  expect(await steps.connectSteps()).toBe('health');
  expect(steps.getSteps()).toMatchObject({ source: 'health', days: { '2026-12-28': 5000 } });
  expect(mockDisk.has('steps:guest')).toBe(false);
});

test('ohne Berechtigung für Apple Health zählt das iPhone, die Tage bleiben gemerkt', async () => {
  mockPhone.healthFails = true;
  mockPhone.steps = { '2026-12-28': 5000, '2026-12-27': 7000 };
  const { steps } = app();
  expect(await steps.connectSteps()).toBe('phone');
  mockPhone.steps = { '2026-12-28': 6000 };
  await steps.refreshSteps();
  expect(steps.getSteps().days).toEqual({ '2026-12-28': 6000, '2026-12-27': 7000 });
  expect(JSON.parse(mockDisk.get('steps:guest')!)).toEqual({ '2026-12-28': 6000, '2026-12-27': 7000 });
  steps.disconnectSteps();
  expect([...mockDisk.keys()].filter((k) => k.startsWith('step'))).toEqual([]);
});

test('in Apple Health abgelehnt: Der Schrittzähler und seine Tage bleiben', async () => {
  mockPhone.healthFails = true;
  mockPhone.steps = { '2026-12-28': 5000 };
  const { steps } = app();
  await steps.connectSteps();
  Object.assign(mockPhone, { healthFails: false, healthEmpty: true });
  expect(await steps.connectSteps()).toBe('empty');
  expect(steps.getSteps()).toMatchObject({ source: 'phone', days: { '2026-12-28': 5000 } });
});

test('nach dem Neustart ohne Standort steht der Lauf auf Pause', async () => {
  await app().run.runActions.start();
  await walk(60);
  jest.resetModules();
  mockPhone.recording = null;
  mockPhone.answer = 'denied';
  const { run } = app();
  run.startRuns();
  await settle();
  expect(run.getRun()).toMatchObject({ why: 'denied', loading: false });
  expect(mockPhone.recording).toBeNull();
});

test('beides abgelehnt', async () => {
  Object.assign(mockPhone, { healthFails: true, motionFails: true });
  const { steps } = app();
  expect(await steps.connectSteps()).toBe('denied');
  expect(steps.getSteps().source).toBeNull();
});

test('Schritte sind je Konto getrennt und verschwinden mit dem Konto', async () => {
  mockPhone.healthFails = true;
  mockPhone.steps = { '2026-12-28': 5000 };
  const { store, steps } = app();
  store.switchScope('konto-a');
  await steps.connectSteps();
  store.switchScope('konto-b');
  expect(steps.getSteps()).toMatchObject({ source: null, days: {} });
  store.switchScope('konto-a');
  expect(steps.getSteps().days).toEqual({ '2026-12-28': 5000 });
  store.forgetScope('konto-a');
  expect([...mockDisk.keys()].filter((k) => k.includes('konto-a'))).toEqual([]);
});
