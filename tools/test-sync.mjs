// Runs js/sync.js on several simulated devices against a simulated cloud that
// behaves like the real one where it matters: at most 1000 rows per request,
// jsonb keys in another order, writes that can fail, and the triggers of
// supabase/migrations/20261223150000_deleted_records.sql.
// Usage: node tools/test-sync.mjs [path to another sync.js]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = process.argv[2] || new URL('../js/sync.js', import.meta.url);
const source = readFileSync(file, 'utf8');
const copy = v => JSON.parse(JSON.stringify(v));
const shuffle = v => Array.isArray(v) ? v.map(shuffle)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffle(x)])) : v;

let now;
class FakeDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const wait = ms => { now += ms; };

class Cloud {
  constructor() { this.tables = {}; this.writes = []; this.remembersDeletions = true; this.serial = 0; }
  rows(table) { return this.tables[table] || (this.tables[table] = new Map()); }
  get(table, id) { return this.rows(table).get(String(id)); }
  put(table, row) { this.rows(table).set(String(row.id ?? row.user_id), copy(row)); }

  delete(table, row) {
    this.rows(table).delete(String(row.id));
    if (this.remembersDeletions) this.rows('deleted_records').set(table + '/' + row.id, { id: ++this.serial, user_id: row.user_id, table_name: table, record_id: row.id, version: row.updated_at, deleted_at: new Date(now).toISOString() });
  }
  insert(table, row) {
    const mark = this.rows('deleted_records').get(table + '/' + row.id);
    if (mark && row.updated_at <= mark.version) return;
    this.rows('deleted_records').delete(table + '/' + row.id);
    this.put(table, { ...this.get(table, row.id ?? row.user_id), ...row });
  }

  client(device) {
    const cloud = this;
    const run = async q => {
      const { op, table, payload, filters, order, descending, limit, single, count } = q;
      const before = device.beforeRequest;
      if (before) { device.beforeRequest = null; await before(q); }
      if (device.brokenTable === table) return { data: null, error: { message: 'broken' } };
      if (device.offline) return { data: null, error: { message: 'offline' } };
      if (table === 'deleted_records' && !cloud.remembersDeletions) return { data: null, error: { code: 'PGRST205', message: 'no table' } };
      const matching = [...cloud.rows(table).values()].filter(row => filters.every(f => f(row)));
      if (op === 'select') {
        let data = device.anonymous ? [] : matching;
        if (order) data = data.sort((a, b) => (a[order] < b[order] ? -1 : 1) * (descending ? -1 : 1));
        const total = data.length;
        data = data.slice(0, Math.min(limit ?? 1000, 1000)).map(row => shuffle(copy(row)));
        const answer = { data: single ? data[0] ?? null : data, error: null, count: count ? total : null };
        if (device.afterSelect) await device.afterSelect(table);
        return answer;
      }
      if (device.anonymous) return { data: null, error: { code: '42501', message: 'row-level security' } };
      cloud.writes.push({ op, table, device: device.name, payload: payload && copy(payload) });
      if (op === 'delete') matching.forEach(row => cloud.delete(table, row));
      if (op === 'upsert') [].concat(payload).forEach(row => cloud.insert(table, row));
      if (op === 'update') {
        matching.forEach(row => cloud.put(table, { ...row, ...payload }));
        return { data: matching.map(row => ({ id: row.id ?? row.user_id })), error: null };
      }
      return { error: null };
    };
    return {
      from(table) {
        const q = { op: 'select', table, filters: [] };
        const api = {
          select: (_c, o) => { if (q.op !== 'update') q.op = 'select'; q.count = o && o.count; return api; },
          upsert: payload => { q.op = 'upsert'; q.payload = payload; return api; },
          update: payload => { q.op = 'update'; q.payload = payload; return api; },
          delete: () => { q.op = 'delete'; return api; },
          eq: (c, v) => { q.filters.push(r => String(r[c]) === String(v)); return api; },
          gt: (c, v) => { q.filters.push(r => r[c] > v); return api; },
          in: (c, vs) => { q.filters.push(r => vs.map(String).includes(String(r[c]))); return api; },
          order: (c, o) => { q.order = c; q.descending = !!o && o.ascending === false; return api; },
          limit: n => { q.limit = n; return api; },
          maybeSingle: () => { q.single = true; return api; },
          then: (ok, fail) => run(q).then(ok, fail)
        };
        return api;
      }
    };
  }
}

const emptyDb = () => ({
  exercises: [], workouts: [], templates: [], programs: [], measurements: [], supplements: [], supplementLog: [],
  achievements: [], nutritionLog: [], foodLibrary: [], mealPlans: [], currentWorkout: null, activeProgram: null,
  weekStatus: { weekKey: 1, mode: 'normal' }, customCategories: {}, exerciseFlags: {}, settings: { barWeight: 20 },
  nutritionGoals: { calories: 2000, protein: 150, carbs: 200, fat: 60 }
});

class Device {
  constructor(cloud, name, start = emptyDb(), { user = 'u1' } = {}) {
    Object.assign(this, { name, cloud, user, storage: { gymdb: JSON.stringify(start), dscpln_last_account: user } });
    this.boot();
  }
  // Like closing and opening the app: only the storage survives.
  boot() {
    const { storage } = this;
    const device = this;
    const quiet = () => {};
    const window = { currentSession: { user: { id: this.user } }, _syncedUserId: this.user, supabaseClient: this.cloud.client(this) };
    this.window = window;
    this.ctx = vm.createContext({
      window, Date: class extends FakeDate { static now() { return now + (device.clock || 0); } }, setTimeout, clearTimeout, db: JSON.parse(storage.gymdb),
      console: { log: quiet, warn: quiet, error: quiet },
      document: { addEventListener: quiet },
      localStorage: {
        getItem: k => storage[k] ?? null,
        setItem: (k, v) => { storage[k] = String(v); },
        removeItem: k => { delete storage[k]; }
      },
      _persistDb: () => {
        this.ctx._storageFull = !!this.full;
        if (!this.full) storage.gymdb = JSON.stringify(this.ctx.db);
        return !this.full;
      },
      hasHealthConsent: () => !this.noConsent,
      _storageFull: false
    });
    vm.runInContext(source, this.ctx, { filename: 'sync.js' });
    this.ctx.initChangeDetection();
  }
  get db() { return this.ctx.db; }
  // Same order as save() in js/db.js.
  async save() {
    this.saveNow();
    await settle();
  }
  saveNow() {
    this.ctx._persistDb();
    this.ctx.syncProfileUpdate();
    this.ctx.syncNutritionGoalsUpdate();
    this.ctx.detectAndSyncChanges();
  }
  async sync() { const r = await this.ctx.syncAll(); await settle(); return r; }
}
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r)); };

const workout = (id, extra = {}) => ({ id, startTime: now, endTime: now, date: now, exercises: [{ exId: 'e5', sets: [] }], templateId: null, templateName: null, notes: null, domain: 'gym', ...extra });
const ids = list => Array.from(list).map(x => x.id).sort();

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

async function twoDevices(change = () => {}) {
  const cloud = new Cloud();
  const start = emptyDb();
  start.workouts = [workout('w1'), workout('w2')];
  start.templates = [{ id: 't1', name: 'Push', type: 'training', exerciseIds: ['e5'], domain: 'gym', updated_at: now }];
  change(start);
  const a = new Device(cloud, 'A', start);
  await a.sync(); wait(1000);
  const b = new Device(cloud, 'B');
  await b.sync(); wait(1000);
  assert.deepEqual(ids(b.db.workouts), ids(a.db.workouts));
  return { cloud, a, b };
}

test('Geladenes wird beim nächsten Speichern nicht zurückgeschickt', async () => {
  const { cloud, b } = await twoDevices();
  cloud.writes.length = 0;
  await b.save();
  assert.deepEqual(cloud.writes, []);
});

test('Ein altes Gerät überschreibt eine neuere Änderung nicht', async () => {
  const { cloud, a, b } = await twoDevices();
  a.db.templates[0].name = 'Push neu'; await a.save(); wait(1000);
  b.db.settings.sound = true; await b.save(); wait(1000);
  assert.equal(cloud.get('templates', 't1').name, 'Push neu');
  await b.sync();
  assert.equal(b.db.templates[0].name, 'Push neu');
});

test('Gelöschtes kommt über ein anderes Gerät nicht zurück', async () => {
  const { cloud, a, b } = await twoDevices();
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  await b.sync();
  assert.deepEqual(ids(b.db.workouts), ['w2']);
  await b.save(); await a.sync();
  assert.deepEqual(ids(a.db.workouts), ['w2']);
  assert.equal(cloud.get('workouts', 'w1'), undefined);
});

test('Offline gelöscht bleibt gelöscht, auch nach einem Neustart', async () => {
  const { cloud, a } = await twoDevices();
  a.offline = true;
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  a.offline = false; a.boot(); await a.sync();
  assert.deepEqual(ids(a.db.workouts), ['w2']);
  assert.equal(cloud.get('workouts', 'w1'), undefined);
});

test('Eine alte App-Version holt Gelöschtes nicht dauerhaft zurück', async () => {
  const { cloud, a } = await twoDevices();
  const old = copy(cloud.get('workouts', 'w1'));
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  cloud.insert('workouts', old);
  await a.sync();
  assert.deepEqual(ids(a.db.workouts), ['w2']);
  assert.equal(cloud.get('workouts', 'w1'), undefined);
});

test('Hier gelöscht, danach woanders geändert: die Änderung bleibt', async () => {
  const { a, b } = await twoDevices();
  a.offline = true; a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  b.db.workouts.find(w => w.id === 'w1').notes = 'wichtig'; await b.save(); wait(1000);
  a.offline = false; await a.sync();
  assert.equal(a.db.workouts.find(w => w.id === 'w1').notes, 'wichtig');
});

test('Woanders gelöscht, hier offline geändert: die Änderung bleibt', async () => {
  const { cloud, a, b } = await twoDevices();
  b.offline = true; b.db.workouts.find(w => w.id === 'w1').notes = 'wichtig'; await b.save(); wait(1000);
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  b.offline = false; b.boot(); await b.sync();
  assert.equal(cloud.get('workouts', 'w1')?.notes, 'wichtig');
});

test('Rückgängig nach dem Löschen', async () => {
  const { cloud, a, b } = await twoDevices();
  const w = a.db.workouts.find(x => x.id === 'w1');
  a.db.workouts = a.db.workouts.filter(x => x !== w); a.saveNow(); wait(10);
  a.db.workouts.push(w); await a.save(); wait(1000);
  await a.sync(); await b.sync();
  assert.ok(cloud.get('workouts', 'w1'));
  assert.deepEqual(ids(a.db.workouts), ['w1', 'w2']);
  assert.deepEqual(ids(b.db.workouts), ['w1', 'w2']);
});

test('Offline Geändertes und Neues wird nach einem Neustart hochgeladen', async () => {
  const { cloud, a } = await twoDevices();
  a.offline = true;
  a.db.templates[0].name = 'Offline'; a.db.workouts.push(workout('w3')); a.db.settings.barWeight = 15;
  await a.save(); wait(1000);
  a.offline = false; a.boot(); await a.sync();
  assert.equal(cloud.get('templates', 't1').name, 'Offline');
  assert.ok(cloud.get('workouts', 'w3'));
  assert.equal(cloud.get('profiles', 'u1').settings.barWeight, 15);
});

test('Abgemeldet geändert und gelöscht kommt nach dem Anmelden an', async () => {
  const { cloud, a } = await twoDevices();
  a.window.currentSession = null;
  a.db.templates[0].name = 'Abgemeldet'; a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1');
  await a.save(); wait(1000);
  a.boot(); await a.sync();
  assert.equal(cloud.get('templates', 't1').name, 'Abgemeldet');
  assert.equal(cloud.get('workouts', 'w1'), undefined);
});

test('Mehr als 1000 Einträge werden vollständig gelesen', async () => {
  const { cloud, a, b } = await twoDevices(d => { for (let i = 0; i < 2300; i++) d.workouts.push(workout('x' + i, { updated_at: now })); });
  assert.equal(b.db.workouts.length, 2302);
  cloud.writes.length = 0;
  await a.sync(); await b.sync();
  assert.deepEqual(cloud.writes, []);
});

test('Während des Abgleichs Gespeichertes geht nicht verloren', async () => {
  const { cloud, a } = await twoDevices();
  a.afterSelect = async table => {
    if (table !== 'workouts') return;
    a.afterSelect = null;
    a.db.workouts.push(workout('neu')); await a.save();
  };
  await a.sync(); await a.sync();
  assert.ok(ids(a.db.workouts).includes('neu'));
  assert.ok(cloud.get('workouts', 'neu'));
});

test('Verliert die Cloud Einträge ohne Löschung, lädt das Gerät sie wieder hoch', async () => {
  const { cloud, a } = await twoDevices();
  cloud.rows('workouts').clear();
  await a.sync();
  assert.equal(a.db.workouts.length, 2);
  assert.equal(cloud.rows('workouts').size, 2);
});

test('Leere Antworten ohne gültige Anmeldung löschen nichts', async () => {
  const { a } = await twoDevices();
  a.anonymous = true; await a.sync();
  assert.deepEqual(ids(a.db.workouts), ['w1', 'w2']);
  assert.equal(a.db.settings.barWeight, 20);
});

const restore = (device, backup) => { device.ctx.pauseSync(); device.storage.gymdb = JSON.stringify(backup); device.ctx.confirmRestoreForSync(); };

test('Wiederhergestellte Sicherung bleibt auf allen Geräten', async () => {
  const { cloud, a, b } = await twoDevices();
  const backup = copy(b.db);
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  await b.sync();
  assert.deepEqual(ids(b.db.workouts), ['w2']);
  restore(b, backup); b.boot(); await b.sync(); wait(1000);
  await a.sync(); await b.sync();
  assert.deepEqual(ids(a.db.workouts), ['w1', 'w2']);
  assert.deepEqual(ids(b.db.workouts), ['w1', 'w2']);
  assert.ok(cloud.get('workouts', 'w1'));
});

test('Wiederherstellen während eines laufenden Abgleichs', async () => {
  const { a, b } = await twoDevices();
  const backup = copy(b.db);
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  b.afterSelect = async table => { if (table === 'workouts') { b.afterSelect = null; restore(b, backup); } };
  await b.sync();
  assert.deepEqual(ids(JSON.parse(b.storage.gymdb).workouts), ['w1', 'w2']);
  b.boot(); await b.sync(); await a.sync();
  assert.deepEqual(ids(a.db.workouts), ['w1', 'w2']);
});

test('Nach dem Wiederherstellen gelten spätere Löschungen anderer Geräte', async () => {
  const { a, b } = await twoDevices();
  restore(b, copy(b.db)); b.boot(); b.clock = -3600e3; b.brokenTable = 'programs'; await b.sync(); wait(1000);
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  await b.sync();
  assert.deepEqual(ids(b.db.workouts), ['w2']);
});

test('Wiederhergestellt, danach woanders gelöscht, erst dann Abgleich: bleibt gelöscht', async () => {
  const { a, b } = await twoDevices();
  const backup = copy(b.db);
  b.db.workouts = b.db.workouts.filter(w => w.id !== 'w2'); b.saveNow(); // still on its way
  b.ctx.pauseSync();
  const last = await b.ctx.fetchLastDeletion();
  b.storage.gymdb = JSON.stringify(backup); b.ctx.confirmRestoreForSync(last); wait(1000);
  await a.sync();
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  b.boot(); await b.sync(); await a.sync();
  assert.deepEqual(ids(b.db.workouts), ['w2']);
  assert.deepEqual(ids(a.db.workouts), ['w2']);
});

test('Speichern kurz vor dem Neuladen nach dem Wiederherstellen löscht nichts', async () => {
  const { cloud, b } = await twoDevices();
  b.ctx.pauseSync(); b.ctx.db.workouts = []; await b.save(); b.ctx.confirmRestoreForSync();
  b.boot(); await b.sync();
  assert.equal(cloud.rows('workouts').size, 2);
});

test('Während des Ladens gelöscht: taucht nicht wieder auf', async () => {
  const { cloud, a } = await twoDevices();
  a.afterSelect = async table => {
    if (table !== 'workouts') return;
    a.afterSelect = null;
    a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save();
  };
  await a.sync();
  assert.deepEqual(ids(a.db.workouts), ['w2']);
  assert.equal(cloud.get('workouts', 'w1'), undefined);
});

test('Abgebrochener Abgleich meldet keinen Erfolg', async () => {
  const { a } = await twoDevices();
  delete a.storage.dscpln_last_cloud_sync;
  a.afterSelect = async table => { if (table === 'workouts') a.window.currentSession = null; };
  const { failed } = await a.sync();
  assert.ok(failed.length);
  assert.equal(a.storage.dscpln_last_cloud_sync, undefined);
});

test('Voller Speicher: der alte Stand überschreibt die Cloud nach dem Neustart nicht', async () => {
  const { cloud, a, b } = await twoDevices();
  a.db.settings.barWeight = 15; a.db.nutritionGoals.protein = 180; await a.save(); wait(1000);
  b.full = true; await b.sync(); wait(1000); b.boot(); b.full = false; await b.sync();
  assert.equal(cloud.get('profiles', 'u1').settings.barWeight, 15);
  assert.equal(cloud.get('nutrition_goals', 'u1').protein, 180);
  assert.equal(b.db.settings.barWeight, 15);
});

test('Ohne die neue Tabelle in der Cloud läuft der Abgleich weiter', async () => {
  const { cloud, a, b } = await twoDevices();
  cloud.remembersDeletions = false;
  a.db.workouts.push(workout('w3')); await a.save(); wait(1000);
  const { failed } = await b.sync();
  assert.equal(failed.length, 0);
  assert.deepEqual(ids(b.db.workouts), ['w1', 'w2', 'w3']);
});

test('Nachgehende Geräteuhr: Ändern, Löschen und Rückgängig gelten trotzdem', async () => {
  const { cloud, a, b } = await twoDevices();
  b.db.templates[0].name = 'von B'; await b.save(); wait(1000);
  await a.sync(); a.clock = -3600e3;
  Object.assign(a.db.templates[0], { name: 'von A', updated_at: now + a.clock }); await a.save(); wait(1000);
  await b.sync();
  assert.equal(b.db.templates[0].name, 'von A');
  const w = a.db.workouts.find(x => x.id === 'w1');
  a.offline = true; a.db.workouts = a.db.workouts.filter(x => x !== w); await a.save(); wait(1000);
  a.offline = false; await a.sync();
  assert.equal(cloud.get('workouts', 'w1'), undefined);
  a.db.workouts.push(w); await a.save(); await b.sync();
  assert.deepEqual(ids(b.db.workouts), ['w1', 'w2']);
});

test('Zweiter Tab mit alter Liste holt Gelöschtes nicht zurück', async () => {
  const { cloud, a } = await twoDevices();
  const stale = a.ctx;
  a.boot();
  a.db.workouts = a.db.workouts.filter(w => w.id !== 'w1'); await a.save(); wait(1000);
  await stale.syncAll(); await settle();
  assert.equal(cloud.get('workouts', 'w1'), undefined);
});

test('Ohne Einwilligung wird nichts gelesen und nichts geschrieben', async () => {
  const cloud = new Cloud(); const a = new Device(cloud, 'A');
  a.noConsent = true; let reads = 0; a.afterSelect = () => { reads++; };
  a.db.workouts.push(workout('w1')); await a.save(); await a.sync();
  assert.equal(reads + cloud.writes.length, 0);
});

test('Neues Handy: Standardübungen überschreiben und beleben nichts', async () => {
  const cloud = new Cloud();
  const seeds = () => { const d = emptyDb(); d.exercises = [{ id: 'e1', name: 'Bankdrücken', category: 'Brust' }, { id: 'e2', name: 'Kniebeugen', category: 'Beine' }]; return d; };
  const a = new Device(cloud, 'A', seeds()); await a.sync(); wait(1000);
  a.db.exercises = a.db.exercises.filter(e => e.id !== 'e1'); a.db.exercises[0].name = 'Tiefe Kniebeugen'; await a.save(); wait(1000);
  const b = new Device(cloud, 'B', seeds()); await b.sync();
  assert.deepEqual(Array.from(b.db.exercises, e => e.name), ['Tiefe Kniebeugen']);
  assert.deepEqual([...cloud.rows('exercises').values()].map(e => e.name), ['Tiefe Kniebeugen']);
});

test('Löschung in einem Konto betrifft kein anderes Konto', async () => {
  const cloud = new Cloud();
  const start = emptyDb(); start.templates = [{ id: 'gleich', name: 'A', type: 'training', exerciseIds: [], updated_at: now }];
  const a = new Device(cloud, 'A', start); await a.sync(); wait(1000);
  a.db.templates = []; await a.save(); wait(1000);
  cloud.rows('deleted_records').clear();
  cloud.put('templates', { id: 'gleich', user_id: 'u2', name: 'B', type: 'training', exercise_ids: [], updated_at: now - 1500 });
  a.window.currentSession = { user: { id: 'u2' } }; a.window._syncedUserId = 'u2'; a.storage.dscpln_last_account = 'u2';
  await a.sync();
  assert.ok(cloud.get('templates', 'gleich'));
});

test('Profil: Änderungen von zwei Geräten bleiben beide erhalten', async () => {
  const { cloud, a, b } = await twoDevices();
  a.db.exerciseFlags = { e5: { type: 'strength' } }; await a.save(); wait(1000);
  b.db.settings = { ...b.db.settings, barWeight: 15 }; await b.save(); wait(1000);
  const p = cloud.get('profiles', 'u1');
  assert.deepEqual(p.exercise_flags, { e5: { type: 'strength' } });
  assert.equal(p.settings.barWeight, 15);
  assert.deepEqual(copy(b.db.exerciseFlags), { e5: { type: 'strength' } });
  await a.sync();
  assert.equal(a.db.settings.barWeight, 15);
});

test('Profil: dieselbe Einstellung, die spätere Änderung gewinnt', async () => {
  const { cloud, a, b } = await twoDevices();
  b.offline = true; b.db.settings.barWeight = 10; await b.save(); wait(1000);
  a.db.settings.barWeight = 15; await a.save(); wait(1000);
  b.offline = false; await b.sync();
  assert.equal(cloud.get('profiles', 'u1').settings.barWeight, 15);
  assert.equal(b.db.settings.barWeight, 15);
});

test('Profil: ein neuer Satz macht eine alte Einstellung nicht neuer', async () => {
  const { cloud, a, b } = await twoDevices();
  b.offline = true; b.db.settings.barWeight = 10; await b.save(); wait(1000);
  a.db.settings.barWeight = 15; await a.save(); wait(1000);
  b.db.currentWorkout = { id: 'run', startTime: now, exercises: [] }; await b.save(); wait(1000);
  b.offline = false; await b.sync();
  assert.equal(cloud.get('profiles', 'u1').settings.barWeight, 15);
});

test('Profil: ein gelöschter Eintrag bleibt gelöscht, eine fehlende Einstellung nicht', async () => {
  const { cloud, a, b } = await twoDevices(d => { d.exerciseFlags = { e5: { archived: true } }; });
  b.db.settings.plates = [20]; await b.save(); wait(1000);
  a.db.exerciseFlags = {}; await a.save(); wait(1000);
  await b.sync();
  assert.deepEqual(copy(b.db.exerciseFlags), {});
  const p = cloud.get('profiles', 'u1'); delete p.settings.barWeight; p.updated_at = now;
  await b.sync();
  assert.equal(b.db.settings.barWeight, 20);
});

test('Profil: laufendes Training schreibt nur seine eigenen Spalten', async () => {
  const { cloud, a, b } = await twoDevices();
  a.db.exerciseFlags = { e5: { type: 'time' } }; await a.save(); wait(1000);
  cloud.writes.length = 0;
  b.db.currentWorkout = { id: 'run', startTime: now, exercises: [] }; await b.save();
  assert.deepEqual(Object.keys(cloud.writes[0].payload).sort(), ['current_workout', 'current_workout_at', 'id', 'updated_at']);
  assert.deepEqual(cloud.get('profiles', 'u1').exercise_flags, { e5: { type: 'time' } });
  wait(1000); await a.sync();
  assert.equal(a.db.currentWorkout.id, 'run');
  wait(1000); b.db.currentWorkout = null; await b.save();
  assert.equal(cloud.get('profiles', 'u1').current_workout, null);
});

test('Profil: laufendes Training taucht nicht mitten in der Benutzung auf', async () => {
  const { a, b } = await twoDevices();
  b.db.currentWorkout = { id: 'run', startTime: now, exercises: [] }; await b.save(); wait(1000);
  a.db.settings.barWeight = 15; await a.save();
  assert.equal(a.db.currentWorkout, null);
  await a.sync();
  assert.equal(a.db.currentWorkout.id, 'run');
});

test('Profil: erster Start mit der neuen Version, neuere Cloud gewinnt', async () => {
  const { cloud, a } = await twoDevices();
  delete a.storage.dscpln_sync_profile; delete a.storage.dscpln_sync_memory;
  Object.assign(cloud.get('profiles', 'u1'), { settings: { barWeight: 12 }, updated_at: now });
  a.boot(); await a.sync();
  assert.equal(a.db.settings.barWeight, 12);
});

test('Profil: neues Konto, die Handy-App hat schon ein Feld geschrieben, hier bleibt alles erhalten', async () => {
  const cloud = new Cloud();
  const start = emptyDb();
  start.programs = [{ id: 'p1', name: 'Plan', schedule: {}, updated_at: now }];
  start.activeProgram = { id: 'p1' };
  start.weekStatus = { weekKey: 5, mode: 'sick', absences: [{ id: 'x', mode: 'sick', from: '2026-12-20', to: null }] };
  start.customCategories = { c1: 'Eigene' };
  start.exerciseFlags = { e5: { type: 'time' } };
  cloud.put('profiles', { id: 'u1', active_program_id: null, week_status: { mode: 'normal', weekKey: 0 }, custom_categories: {}, settings: {}, exercise_flags: { e6: { archived: true } }, current_workout: null, updated_at: now + 500 });
  wait(1000);
  const a = new Device(cloud, 'A', start);
  await a.sync();
  const p = cloud.get('profiles', 'u1');
  assert.equal(a.db.activeProgram.id, 'p1'); assert.equal(p.active_program_id, 'p1');
  assert.equal(p.week_status.mode, 'sick'); assert.deepEqual(ids(p.week_status.absences), ['x']);
  assert.deepEqual(p.custom_categories, { c1: 'Eigene' });
  assert.equal(p.settings.barWeight, 20);
  assert.deepEqual(p.exercise_flags, { e5: { type: 'time' }, e6: { archived: true } });
});

test('Profil: neues Konto, Pausen aus der Handy-App und von hier bleiben beide', async () => {
  const cloud = new Cloud();
  const start = emptyDb();
  start.weekStatus = { weekKey: 5, mode: 'normal', absences: [
    { id: 'v', mode: 'sick', from: '2026-12-01', to: '2026-12-02' }, { id: 'w', mode: 'deload', from: '2026-12-21', to: '2026-12-22' }, { id: 'x', mode: 'sick', from: '2026-12-10', to: null }] };
  cloud.put('profiles', { id: 'u1', active_program_id: null, week_status: { mode: 'normal', weekKey: 7, absences: [{ id: 'y', mode: 'vacation', from: '2026-12-20', to: '2026-12-23' }] }, custom_categories: {}, settings: { weeklyGoal: 4 }, exercise_flags: {}, current_workout: null, updated_at: now + 500 });
  wait(1000);
  const a = new Device(cloud, 'A', start);
  await a.sync();
  assert.deepEqual(cloud.get('profiles', 'u1').week_status.absences.map(x => [x.id, x.from, x.to]), [
    ['v', '2026-12-01', '2026-12-02'], ['x', '2026-12-10', '2026-12-19'], ['y', '2026-12-20', '2026-12-23'], ['x_y', '2026-12-24', null]]);
  assert.equal(a.db.settings.weeklyGoal, 4);
  assert.equal(a.db.settings.barWeight, 20);
});

async function firstSync(mine, theirs) {
  const cloud = new Cloud();
  const start = emptyDb();
  start.weekStatus = { weekKey: 5, mode: 'normal', absences: mine };
  cloud.put('profiles', { id: 'u1', active_program_id: null, week_status: { mode: 'normal', weekKey: 7, absences: theirs }, custom_categories: {}, settings: {}, exercise_flags: {}, current_workout: null, updated_at: now });
  wait(1000);
  const a = new Device(cloud, 'A', start);
  const read = () => cloud.get('profiles', 'u1').week_status.absences.map(x => [x.id, x.from, x.to]);
  const first = await a.sync();
  assert.ok(!first.failed.includes('profiles'));
  const result = read();
  wait(1000); await a.sync();
  assert.deepEqual(read(), result);
  return result;
}
const day = offset => new Date(now + offset * 86400000).toISOString().slice(0, 10);

test('Profil: dieselbe Pause auf beiden Seiten, der Stand der Cloud gilt', async () => {
  assert.deepEqual(await firstSync([{ id: 'x', mode: 'sick', from: day(-10), to: null }], [{ id: 'x', mode: 'sick', from: day(-10), to: day(-5) }]),
    [['x', day(-10), day(-5)]]);
});

test('Profil: laufende Pause in der Cloud, Geplantes von hier bleibt', async () => {
  assert.deepEqual(await firstSync([{ id: 'x', mode: 'sick', from: day(-9), to: null }, { id: 'z', mode: 'vacation', from: day(5), to: day(9) }], [{ id: 'y', mode: 'sick', from: day(-3), to: null }]),
    [['x', day(-9), day(-4)], ['y', day(-3), null], ['z', day(5), day(9)]]);
});

test('Profil: unlesbare Pausen in der Cloud halten den Abgleich nicht auf', async () => {
  assert.deepEqual(await firstSync([{ id: 'x', mode: 'sick', from: day(-9), to: day(-8) }], [null]), [['x', day(-9), day(-8)]]);
  const cloud = new Cloud();
  cloud.put('profiles', { id: 'u1', active_program_id: null, week_status: { mode: 'normal', weekKey: 7, absences: {} }, custom_categories: {}, settings: {}, exercise_flags: {}, current_workout: null, updated_at: now });
  const start = emptyDb(); start.weekStatus = { weekKey: 5, mode: 'normal', absences: [{ id: 'x', mode: 'sick', from: day(-9), to: day(-8) }] };
  const a = new Device(cloud, 'A', start);
  assert.ok(!(await a.sync()).failed.includes('profiles'));
  assert.deepEqual(ids(a.db.weekStatus.absences), ['x']);
});

test('Profil: ohne Gedächtnis kommt ein anderswo beendetes Programm nicht zurück', async () => {
  const { cloud, a } = await twoDevices(s => { s.activeProgram = { id: 'p1' }; });
  delete a.storage.dscpln_sync_profile; delete a.storage.dscpln_sync_memory;
  Object.assign(cloud.get('profiles', 'u1'), { settings: {}, active_program_id: null, updated_at: now });
  a.boot(); await a.sync();
  assert.equal(a.db.activeProgram, null);
  assert.equal(cloud.get('profiles', 'u1').active_program_id, null);
});

test('Profil: danach beendet ein anderes Gerät das Programm, das gilt auch hier', async () => {
  const { cloud, a } = await twoDevices(s => { s.activeProgram = { id: 'p1' }; });
  Object.assign(cloud.get('profiles', 'u1'), { active_program_id: null, week_status: { weekKey: 0, mode: 'normal' }, updated_at: now });
  await a.sync();
  assert.equal(a.db.activeProgram, null);
  assert.equal(a.db.weekStatus.weekKey, 0);
});

test('Profil: gleichzeitiges Schreiben verdrängt nichts', async () => {
  const { cloud, a, b } = await twoDevices();
  a.afterSelect = async table => {
    if (table !== 'profiles') return;
    a.afterSelect = null;
    b.db.exerciseFlags = { e5: { type: 'time' } }; await b.save(); wait(10);
  };
  a.db.settings.barWeight = 15; await a.save(); await settle();
  const p = cloud.get('profiles', 'u1');
  assert.deepEqual(p.exercise_flags, { e5: { type: 'time' } });
  assert.equal(p.settings.barWeight, 15);
});

test('Profil: zwei Geräte tragen je eine Pause ein', async () => {
  const { cloud, a, b } = await twoDevices();
  a.db.weekStatus = { ...a.db.weekStatus, absences: [{ id: 'x', from: '2026-12-01' }] }; await a.save(); wait(1000);
  b.db.weekStatus = { ...b.db.weekStatus, absences: [{ id: 'y', from: '2026-11-01' }] }; await b.save(); wait(1000);
  await a.sync();
  assert.deepEqual(ids(cloud.get('profiles', 'u1').week_status.absences), ['x', 'y']);
  assert.deepEqual(ids(a.db.weekStatus.absences), ['x', 'y']);
});

// The device ends its plan (startedAt 100) while the cloud gets another version of it.
async function comebackAfter(mine, theirs, forget) {
  const { cloud, a } = await twoDevices(d => { d.weekStatus = { ...d.weekStatus, comeback: { status: 'active', startedAt: 100, plan: { x: 1 } } }; });
  const row = cloud.get('profiles', 'u1');
  row.week_status = { ...row.week_status, comeback: theirs, mode: 'deload' }; row.updated_at = now; wait(1000);
  if (forget) {
    delete a.storage.dscpln_sync_profile; delete a.storage.dscpln_sync_memory;
    a.storage.gym_profile_updated_at = String(now); // this device counts as the newer side
  }
  a.db.weekStatus = { ...a.db.weekStatus, comeback: mine, lastPause: { at: 7 } }; await a.save(); await a.sync();
  const saved = cloud.get('profiles', 'u1').week_status;
  assert.deepEqual(copy(a.db.weekStatus.comeback), saved.comeback);
  return saved;
}
const ended = { status: 'done', startedAt: 100, endedAt: 900, hadClaudePlan: true };
const fresh = { status: 'active', startedAt: 500, plan: { y: 2 }, units: [{ exercises: [] }] };

test('Wiedereinstieg: das Ende des alten Plans verdrängt den neuen von Claude nicht', async () => {
  const saved = await comebackAfter(ended, fresh);
  assert.deepEqual(saved.comeback, fresh);
  assert.equal(saved.mode, 'deload');
  assert.deepEqual(saved.lastPause, { at: 7 });
});

test('Wiedereinstieg: der neue Plan kommt an, während das Ende hochgeladen wird', async () => {
  const { cloud, a } = await twoDevices(d => { d.weekStatus = { ...d.weekStatus, comeback: { ...ended, status: 'active' } }; });
  a.afterSelect = async table => {
    if (table !== 'profiles') return;
    a.afterSelect = null;
    const row = cloud.get('profiles', 'u1');
    row.week_status = { ...row.week_status, comeback: fresh }; row.updated_at = now; wait(10);
  };
  a.db.weekStatus = { ...a.db.weekStatus, comeback: ended }; await a.save(); await settle();
  assert.deepEqual(cloud.get('profiles', 'u1').week_status.comeback, fresh);
  assert.deepEqual(copy(a.db.weekStatus.comeback), fresh);
});

test('Wiedereinstieg: ein hier neu gestarteter gilt vor dem alten', async () => {
  assert.deepEqual((await comebackAfter(fresh, ended)).comeback, fresh);
});

test('Wiedereinstieg: nur eine Seite geändert, das gilt auch bei früherem Start', async () => {
  const active = { status: 'active', startedAt: 100, plan: { x: 1 } };
  const earlier = { ...fresh, startedAt: 50 };
  assert.deepEqual((await comebackAfter(earlier, active)).comeback, earlier);
  assert.deepEqual((await comebackAfter(active, earlier)).comeback, earlier);
});

test('Wiedereinstieg: derselbe Plan bleibt beendet', async () => {
  assert.deepEqual((await comebackAfter(ended, { ...fresh, startedAt: 100 })).comeback, ended);
});

test('Wiedereinstieg: erster Abgleich, eine Ablehnung hier beendet den Plan des Kontos nicht', async () => {
  const dismissed = { status: 'dismissed', startedAt: 800 };
  assert.deepEqual((await comebackAfter(dismissed, fresh, true)).comeback, fresh);
  assert.deepEqual((await comebackAfter(dismissed, fresh)).comeback, dismissed);
});

test('Wiedereinstieg: auch ohne Gedächtnis gilt der neuere Plan', async () => {
  assert.deepEqual((await comebackAfter(ended, fresh, true)).comeback, fresh);
});

test('Offline verworfenes Training läuft nicht wieder an', async () => {
  const { cloud, a } = await twoDevices();
  a.db.currentWorkout = { id: 'run', startTime: now, exercises: [] }; await a.save(); wait(1000);
  a.offline = true; a.db.currentWorkout = null; await a.save(); wait(1000);
  a.offline = false; a.boot(); await a.sync();
  assert.equal(a.db.currentWorkout, null);
  assert.equal(cloud.get('profiles', 'u1').current_workout, null);
});

test('Laufendes Training hier wird nicht durch ein anderes ersetzt', async () => {
  const { a, b } = await twoDevices();
  a.db.currentWorkout = { id: 'hier', startTime: now, exercises: [] }; a.ctx._persistDb();
  b.db.currentWorkout = { id: 'dort', startTime: now, exercises: [] }; await b.save();
  await a.sync();
  assert.equal(a.db.currentWorkout.id, 'hier');
});

test('Ernährungsziele: nur echte Änderungen, Körperangaben bleiben auf dem Gerät', async () => {
  const { cloud, a, b } = await twoDevices();
  b.db.nutritionGoals.height = 180;
  a.db.nutritionGoals.calories = 2500; await a.save(); wait(1000);
  await b.save(); await b.sync();
  assert.equal(cloud.get('nutrition_goals', 'u1').calories, 2500);
  assert.equal(b.db.nutritionGoals.calories, 2500);
  assert.equal(b.db.nutritionGoals.height, 180);
  assert.equal('height' in cloud.get('nutrition_goals', 'u1'), false);
});

test('Ein nicht bestätigtes Konto bekommt und liefert nichts', async () => {
  const { cloud, a } = await twoDevices();
  a.window.currentSession = { user: { id: 'fremd' } }; a.window._syncedUserId = null;
  a.db.workouts.push(workout('privat')); await a.save();
  assert.equal(cloud.get('workouts', 'privat'), undefined);
  assert.equal(cloud.get('profiles', 'fremd'), undefined);
  a.boot(); await a.sync();
  assert.ok(cloud.get('workouts', 'privat'), 'kommt mit dem eigenen Konto nach');
});

test('Kontowechsel während des Abgleichs mischt nichts', async () => {
  const { cloud, a } = await twoDevices();
  a.db.workouts.push(workout('w3')); a.ctx._persistDb();
  a.afterSelect = async table => { if (table === 'workouts') a.window.currentSession = { user: { id: 'u2' } }; };
  await a.sync();
  assert.equal(cloud.get('workouts', 'w3'), undefined);
});

let failed = 0;
for (const [name, fn] of tests) {
  now = Date.UTC(2026, 11, 1);
  try { await fn(); console.log('✓ ' + name); }
  catch (e) { failed++; console.log(`✗ ${name}\n    ${String(e.message).split('\n').slice(0, 4).join('\n    ')}`); }
}
console.log(`${tests.length - failed}/${tests.length} ok`);
process.exit(failed ? 1 : 0);
