/* =============================================
   GYMTRACK / DSCPLN — Synchronization Layer
   ============================================= */

/* Reparatur der Abteilung nach der domain-Migration.

   Die Spalte kam mit `not null default 'gym'` dazu, also liest sich jede Zeile,
   die vorher existierte, als 'gym'. Die echte Abteilung berechnet der Client
   aus den enthaltenen Übungen. Da beide Seiten denselben Zeitstempel tragen,
   gewinnt lokal zwar die Anzeige, es würde aber nie hochgeschoben — und die
   nächste Neuinstallation holte sich 'gym' zurück. Diese beiden Helfer schieben
   den berechneten Wert einmalig hoch und verhindern, dass ein Default-Wert aus
   der Cloud eine berechnete Abteilung überschreibt. */
function _domainNeedsRepush(local, remote) {
  const localDomain = local && local.domain;
  if (!localDomain || localDomain === 'gym') return false;   // 'gym' ist der Default, nichts zu reparieren
  const remoteDomain = remote && remote.domain;
  return remoteDomain == null || remoteDomain === 'gym';
}

// Ein 'gym' aus der Cloud darf ein lokal berechnetes 'mobility'/'mixed' nicht
// plattmachen; jeder andere Remote-Wert stammt von einem aktuellen Client.
function _mergeDomain(incomingDomain, localDomain) {
  if (localDomain && localDomain !== 'gym' && (!incomingDomain || incomingDomain === 'gym')) {
    return localDomain;
  }
  return incomingDomain || localDomain || 'gym';
}

// Mapping definition: local camelCase -> Supabase snake_case
// Local dates come in two shapes: epoch ms (numbers) and ISO strings
// (body weight entries and achievements store `date: new Date().toISOString()`).
// The cloud columns are bigint ms. Translate on the way out, never rewrite the
// local data. Returns null when nothing usable is there.
function _toMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(v);
  if (Number.isFinite(n)) return n;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

// Rows the cloud would reject (not-null columns) stay local instead of failing
// the upload of their whole table.
const _hasFields = (...fields) => row => fields.every(f => row[f] != null && !Number.isNaN(row[f]));

// getTimestamp returns 0 for a record without a stamp: nobody changed it on this
// device (built-in exercises, for example), so it must never beat the cloud copy.
// It is uploaded as the oldest possible version: the database then also refuses
// it if the record was deleted before.
const UNSTAMPED = 1;
const SYNC_MAPPINGS = {
  exercises: {
    isUploadable: _hasFields('name'),
    toDb: item => ({
      id: item.id,
      name: item.name,
      // Altbestand: Spalte ist Pflicht und wird von alten App-Versionen noch
      // gelesen. Die App selbst nutzt sie nur noch zum Übersetzen alter Daten.
      category: item.category != null ? item.category : '',
      notes: item.notes || null,
      // Abteilung (gym | mobility). Fällt auf die Herleitung zurück, falls ein
      // Objekt das Feld noch nicht trägt.
      domain: item.domain || (typeof getExerciseDomain === 'function' ? getExerciseDomain(item) : 'gym'),
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      name: dbItem.name,
      category: dbItem.category,
      notes: dbItem.notes,
      domain: dbItem.domain || 'gym',
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  },
  workouts: {
    isUploadable: _hasFields('start_time', 'date', 'exercises'),
    toDb: item => ({
      id: item.id,
      start_time: _toMs(item.startTime) || _toMs(item.date),
      end_time: item.endTime ? Number(item.endTime) : null,
      date: _toMs(item.date) || _toMs(item.startTime),
      exercises: item.exercises,
      // Persist the training day so "Freies Training" isn't shown after a
      // cloud round-trip, and so progress/ghost text can still compare per day
      // on a fresh install. The name goes along: it survives the template being
      // deleted or renamed, which the id alone does not.
      template_id: item.templateId != null ? String(item.templateId) : null,
      template_name: item.templateName || null,
      notes: item.notes || null,
      domain: item.domain || (typeof resolveWorkoutDomain === 'function' ? resolveWorkoutDomain(item) : 'gym'),
      updated_at: (_toMs(item.updated_at) || _toMs(item.date) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      startTime: Number(dbItem.start_time),
      endTime: dbItem.end_time ? Number(dbItem.end_time) : null,
      date: Number(dbItem.date),
      exercises: dbItem.exercises,
      templateId: dbItem.template_id != null ? String(dbItem.template_id) : null,
      templateName: dbItem.template_name || null,
      notes: dbItem.notes,
      domain: dbItem.domain || 'gym',
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || _toMs(item.date) || 0),

    // The training day only started reaching the cloud in 2026-07. Older rows
    // sit there with template_id null while the local copy still has it — and
    // since both sides carry the same timestamp, neither ever wins: the link is
    // never pushed up, and on the next fresh install those workouts come back
    // as "Freies Training", taking their day comparison with them. These two
    // hooks repair that in place.
    needsRepush: (local, remote) =>
      !!((local.templateId && remote.template_id == null) ||
         (local.templateName && remote.template_name == null) ||
         // Die domain-Spalte kam mit Default 'gym' dazu: jede Zeile, die vor
         // der Migration existierte, liest sich als 'gym'. Lokal wird die
         // Abteilung aber aus den geloggten Blöcken berechnet. Ohne diese
         // Reparatur trügen beide Seiten denselben Zeitstempel, nichts würde je
         // hochgeschoben — und eine Neuinstallation holte sich 'gym' zurück.
         _domainNeedsRepush(local, remote)),
    // A remote row that predates the columns must never blank out a local link.
    mergeLocal: (incoming, local) => {
      if (!incoming.templateId && local.templateId) incoming.templateId = local.templateId;
      if (!incoming.templateName && local.templateName) incoming.templateName = local.templateName;
      incoming.domain = _mergeDomain(incoming.domain, local.domain);
      return incoming;
    }
  },
  templates: {
    isUploadable: _hasFields('name', 'exercise_ids'),
    toDb: item => ({
      id: item.id,
      name: item.name,
      type: item.type || 'training',
      exercise_ids: item.exerciseIds,
      domain: item.domain || (typeof resolveDomainForExerciseIds === 'function' ? resolveDomainForExerciseIds(item.exerciseIds) : 'gym'),
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      name: dbItem.name,
      type: dbItem.type,
      exerciseIds: dbItem.exercise_ids,
      domain: dbItem.domain || 'gym',
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0),
    // Wie bei den Workouts: Zeilen von vor der Migration lesen sich als 'gym'.
    needsRepush: (local, remote) => _domainNeedsRepush(local, remote),
    mergeLocal: (incoming, local) => {
      incoming.domain = _mergeDomain(incoming.domain, local.domain);
      return incoming;
    }
  },
  programs: {
    isUploadable: _hasFields('name', 'schedule'),
    toDb: item => ({
      id: item.id,
      name: item.name,
      schedule: item.schedule,
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      name: dbItem.name,
      schedule: dbItem.schedule,
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  },
  measurements: {
    toDb: item => {
      const date = _toMs(item.date);
      return {
        id: item.id,
        date,
        weight: Number(item.weight),
        bf: item.bf ? Number(item.bf) : null,
        note: item.note || null,
        updated_at: _toMs(item.updated_at) || date || Date.now()
      };
    },
    isUploadable: _hasFields('date', 'weight'),
    sortNewestFirst: true,
    toLocal: dbItem => ({
      id: dbItem.id,
      date: new Date(Number(dbItem.date)).toISOString(), // same shape the app writes
      weight: Number(dbItem.weight),
      bf: dbItem.bf ? Number(dbItem.bf) : null,
      note: dbItem.note,
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => _toMs(item.updated_at) || _toMs(item.date) || 0
  },
  // progress_pics: deliberately not synced for now. Photos have never reached
  // the cloud (the old mapping turned the ISO date into null); uploading body
  // photos for the first time needs the owner's decision (privacy).
  supplements: {
    isUploadable: _hasFields('name'),
    toDb: item => ({
      id: item.id,
      name: item.name,
      form: item.form || null,
      time: item.timeOfDay || item.time || null,
      dosage: item.dosage || null,
      unit: item.dosageUnit || item.unit || null,
      frequency: item.frequency || null,
      weekdays: {
        days: item.frequencyDays || null,
        lastRefillTakenCount: item.lastRefillTakenCount || 0,
        createdAt: item.createdAt || Date.now(),
        frequencyValue: item.frequencyValue || null,
        color: item.color || null,
        notes: item.notes || null,
        scoopSize: item.scoopSize || null,
        // Pausen-Zeiträume liegen im JSON-Feld: keine DB-Migration nötig.
        pausePeriods: Array.isArray(item.pausePeriods) ? item.pausePeriods : []
      },
      supply: item.supplySize ? Number(item.supplySize) : null,
      active: item.active !== false,
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => {
      const weekdaysObj = dbItem.weekdays && typeof dbItem.weekdays === 'object' && !Array.isArray(dbItem.weekdays) ? dbItem.weekdays : null;
      return {
        id: dbItem.id,
        name: dbItem.name,
        form: dbItem.form,
        timeOfDay: dbItem.time || null,
        dosage: dbItem.dosage,
        dosageUnit: dbItem.unit || null,
        frequency: dbItem.frequency,
        frequencyValue: weekdaysObj ? (weekdaysObj.frequencyValue || null) : null,
        frequencyDays: weekdaysObj ? (weekdaysObj.days || []) : (dbItem.weekdays || []),
        lastRefillTakenCount: weekdaysObj ? (weekdaysObj.lastRefillTakenCount || 0) : 0,
        createdAt: weekdaysObj && weekdaysObj.createdAt ? Number(weekdaysObj.createdAt) : Number(dbItem.updated_at),
        supplySize: dbItem.supply ? Number(dbItem.supply) : null,
        active: dbItem.active,
        color: weekdaysObj ? (weekdaysObj.color || null) : null,
        notes: weekdaysObj ? (weekdaysObj.notes || null) : null,
        scoopSize: weekdaysObj ? (weekdaysObj.scoopSize || null) : null,
        pausePeriods: weekdaysObj && Array.isArray(weekdaysObj.pausePeriods) ? weekdaysObj.pausePeriods : [],
        updated_at: Number(dbItem.updated_at)
      };
    },
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  },
  supplement_log: {
    isUploadable: _hasFields('supp_id', 'date'),
    toDb: item => ({
      id: item.id,
      supp_id: item.supId,
      date: item.date,
      taken: item.taken !== false,
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      supId: dbItem.supp_id,
      date: dbItem.date,
      taken: dbItem.taken,
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  },
  achievements: {
    toDb: item => {
      const unlocked = _toMs(item.unlockedAt) || _toMs(item.date);
      return {
        id: item.id,
        unlocked_at: unlocked,
        updated_at: _toMs(item.updated_at) || unlocked || Date.now()
      };
    },
    isUploadable: _hasFields('unlocked_at'),
    toLocal: dbItem => ({
      id: dbItem.id,
      date: new Date(Number(dbItem.unlocked_at)).toISOString(), // what achievements.js reads
      unlockedAt: Number(dbItem.unlocked_at),
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => _toMs(item.updated_at) || _toMs(item.unlockedAt) || _toMs(item.date) || 0
  },

  ai_chats: {
    toDb: item => ({
      id: item.id,
      title: item.title,
      history: item.history,
      created: Number(item.created || Date.now()),
      updated_at: (_toMs(item.updated_at) || _toMs(item.created) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      title: dbItem.title,
      history: dbItem.history,
      created: Number(dbItem.created),
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || _toMs(item.created) || 0)
  },
  nutrition_logs: {
    isUploadable: _hasFields('date', 'time_of_day', 'name', 'calories', 'protein', 'carbs', 'fat', 'grams'),
    toDb: item => ({
      id: item.id,
      date: item.date,
      time_of_day: item.timeOfDay || 'snack', // the app shows entries without one as snack
      name: item.name,
      calories: Number(item.calories),
      protein: Number(item.protein),
      carbs: Number(item.carbs),
      fat: Number(item.fat),
      grams: Number(item.grams),
      logged_amount: item.loggedAmount != null ? Number(item.loggedAmount) : null,
      logged_unit: item.loggedUnit || 'g',
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      date: dbItem.date,
      timeOfDay: dbItem.time_of_day,
      name: dbItem.name,
      calories: Number(dbItem.calories),
      protein: Number(dbItem.protein),
      carbs: Number(dbItem.carbs),
      fat: Number(dbItem.fat),
      grams: Number(dbItem.grams),
      loggedAmount: dbItem.logged_amount != null ? Number(dbItem.logged_amount) : null,
      loggedUnit: dbItem.logged_unit || 'g',
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  },
  food_library: {
    isUploadable: _hasFields('name', 'calories', 'protein', 'carbs', 'fat'),
    toDb: item => ({
      id: item.id,
      name: item.name,
      calories: Number(item.calories),
      protein: Number(item.protein),
      carbs: Number(item.carbs),
      fat: Number(item.fat),
      serving_size: Number(item.servingSize || 100),
      is_custom: item.isCustom !== false,
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      name: dbItem.name,
      calories: Number(dbItem.calories),
      protein: Number(dbItem.protein),
      carbs: Number(dbItem.carbs),
      fat: Number(dbItem.fat),
      servingSize: Number(dbItem.serving_size),
      isCustom: dbItem.is_custom,
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  },
  // Ernährungspläne. Lagen bis Schema-Version 5 als einzelner Textblock rein
  // lokal in `db.mealPlanText` und gingen beim Gerätewechsel verloren.
  meal_plans: {
    toDb: item => ({
      id: item.id,
      name: item.name || 'Mein Plan',
      content: item.content || '',
      active: item.active === true,
      sort_order: Number(item.sortOrder || 0),
      updated_at: (_toMs(item.updated_at) || UNSTAMPED)
    }),
    toLocal: dbItem => ({
      id: dbItem.id,
      name: dbItem.name,
      content: dbItem.content || '',
      active: dbItem.active === true,
      sortOrder: Number(dbItem.sort_order || 0),
      updated_at: Number(dbItem.updated_at)
    }),
    getLocalId: item => item.id,
    getDbId: dbItem => dbItem.id,
    getTimestamp: item => (_toMs(item.updated_at) || 0)
  }
};

// Map Table Names to Local db.js structures
/* =============================================
   SICHERHEITSNETZ: fehlende Spalten in der Cloud

   Der Client kann vor der SQL-Migration ausgerollt werden (oder ein Nutzer
   öffnet eine gecachte neue Version, bevor die Migration lief). PostgREST
   lehnt den ganzen Upsert ab, wenn auch nur eine Spalte fehlt — damit würden
   Übungen, Vorlagen und Workouts komplett nicht mehr synchronisieren, also
   genau die Daten, die geschützt werden sollen.

   Deshalb: erkennt eine fehlende Spalte, entfernt sie aus der Nutzlast und
   schickt den Upsert erneut. Sobald die Migration läuft, greift das nie wieder.
   ============================================= */
const OPTIONAL_COLUMNS = ['domain', 'current_workout', 'current_workout_at'];  // erst ab Migration 20260917
const _missingColumns = new Set();     // pro Sitzung gemerkt, spart Fehlversuche

function _isMissingColumnError(error) {
  if (!error) return null;
  // PostgREST: PGRST204 (Spalte im Schema-Cache unbekannt), Postgres: 42703
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`;
  const m = msg.match(/'([^']+)' column|column "([^"]+)"/i);
  const name = m ? (m[1] || m[2]) : null;
  if (error.code === 'PGRST204' || error.code === '42703' || /column/i.test(msg)) {
    return name || (OPTIONAL_COLUMNS.find(c => msg.includes(c)) || null);
  }
  return null;
}

function _stripKnownMissing(payload) {
  const strip = row => {
    if (!row || typeof row !== 'object') return row;
    const copy = Object.assign({}, row);
    _missingColumns.forEach(c => { delete copy[c]; });
    return copy;
  };
  return Array.isArray(payload) ? payload.map(strip) : strip(payload);
}

/* Upsert mit einem Wiederholungsversuch ohne die fehlende Spalte. */
async function safeUpsert(table, payload, options) {
  const send = body => options
    ? window.supabaseClient.from(table).upsert(body, options)
    : window.supabaseClient.from(table).upsert(body);

  let body = _missingColumns.size ? _stripKnownMissing(payload) : payload;
  let { error } = await send(body);
  if (!error) return { error: null };

  const missing = _isMissingColumnError(error);
  if (!missing || !OPTIONAL_COLUMNS.includes(missing)) return { error };

  console.warn(`[Sync] Spalte "${missing}" fehlt in der Cloud — bitte die SQL-Migration ausführen. ` +
               `Es wird vorerst ohne diese Spalte synchronisiert.`);
  _missingColumns.add(missing);
  const retry = await send(_stripKnownMissing(payload));
  return { error: retry.error };
}

const LOCAL_DB_KEYS = {
  exercises: 'exercises',
  workouts: 'workouts',
  templates: 'templates',
  programs: 'programs',
  measurements: 'measurements',
  progress_pics: 'progressPics',
  supplements: 'supplements',
  supplement_log: 'supplementLog',
  achievements: 'achievements',
  nutrition_logs: 'nutritionLog',
  food_library: 'foodLibrary',
  meal_plans: 'mealPlans'
};

// Cloud data is health data (Art. 9 GDPR): nothing is read from or written to
// Supabase until the signed-in user has given explicit consent (js/auth.js).
function _syncConsentOk() {
  return typeof hasHealthConsent !== 'function' || hasHealthConsent(window.currentSession && window.currentSession.user);
}

/* =============================================
   SYNC MEMORY, for the account this device belongs to

     deleted[table][id]  deleted here, not confirmed by the cloud yet
     profile, goals      the cloud values at the last sync, for a merge per field

   What was deleted on other devices is in the cloud table deleted_records.
   ============================================= */
const SYNC_MEMORY_KEY = 'dscpln_sync_memory';
// After a backup was restored: what had been deleted until then is wanted again.
// Holds the last deletion marker at that time. 'new' if the cloud was not
// reachable: then the first sync afterwards fills it in.
const RESTORED_KEY = 'dscpln_sync_restored';

function _readMemory(userId) {
  try {
    const m = JSON.parse(localStorage.getItem(SYNC_MEMORY_KEY));
    if (m && m.user === userId) return m;
  } catch (e) { /* unreadable: start over */ }
  return { user: userId };
}

function _updateMemory(userId, change) {
  const m = _readMemory(userId);
  change(m);
  try {
    localStorage.setItem(SYNC_MEMORY_KEY, JSON.stringify(m));
  } catch (e) {
    // Storage full: the merge base may be missing, but never outdated.
    localStorage.removeItem(SYNC_MEMORY_KEY);
    try { localStorage.setItem(SYNC_MEMORY_KEY, JSON.stringify({ user: userId, deleted: m.deleted })); } catch (e2) { /* ignore */ }
  }
}

function _deletedHere(m, table) {
  if (!m.deleted) m.deleted = {};
  return m.deleted[table] || (m.deleted[table] = {});
}

// Restoring a backup (js/db.js): pause before replacing `db`, so that neither a
// running sync nor a save stores or sends anything until the app reloads. Confirm only once the
// backup is stored.
let _syncPaused = false;
function pauseSync() { _syncPaused = true; }
function confirmRestoreForSync(lastDeletion) {
  localStorage.removeItem(SYNC_MEMORY_KEY);
  localStorage.setItem(RESTORED_KEY, lastDeletion == null ? 'new' : String(lastDeletion));
}

// The newest deletion marker of this account, null if it cannot be read now.
// Queued, so that a deletion still on its way from here is included.
async function fetchLastDeletion() {
  const user = window.currentSession && window.currentSession.user;
  if (!window.supabaseClient || !user || _syncUserId() !== user.id || !_syncConsentOk()) return null;
  const read = _enqueueWrite(async () => {
    const { data, error } = await window.supabaseClient.from('deleted_records').select('id')
      .eq('user_id', user.id).order('id', { ascending: false }).limit(1);
    if (error) throw error;
    return data.length ? Number(data[0].id) : 0;
  });
  const timeout = new Promise(resolve => setTimeout(() => resolve(null), 3000));
  return Promise.race([read.catch(() => null), timeout]);
}

// The account is gone, its data stays on this device (js/auth.js).
function forgetSyncAccount() {
  [SYNC_MEMORY_KEY, RESTORED_KEY, NEW_PROFILE_KEY, 'dscpln_last_account', 'dscpln_unconfirmed_account', 'dscpln_last_cloud_sync', 'gym_profile_updated_at', 'gym_nutrition_goals_updated_at']
    .forEach(key => localStorage.removeItem(key));
}

// Later than the version it replaces, even if this device's clock is slow.
const _nextStamp = previous => Math.max(Date.now(), (_toMs(previous) || 0) + 1);

// The account this device belongs to, also while signed out: what is deleted
// then must still reach the cloud later. A session the person has not confirmed
// yet (runPostSignInSync in js/auth.js) does not count.
function _syncUserId() {
  const signedIn = window.currentSession && window.currentSession.user.id;
  return signedIn && window._syncedUserId === signedIn ? signedIn : localStorage.getItem('dscpln_last_account');
}

function _canUpload(userId) {
  return !!(!_syncPaused && window.supabaseClient && window.currentSession && window.currentSession.user.id === userId &&
    _syncUserId() === userId && _syncConsentOk());
}

// Writes go out one after the other, so "delete, then undo" arrives in that order.
let _writeQueue = Promise.resolve();
function _enqueueWrite(job) {
  const run = _writeQueue.then(job);
  _writeQueue = run.catch(() => {});
  return run;
}

const _clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// Postgres returns the keys of a jsonb value in its own order.
function _canon(v) {
  if (Array.isArray(v)) return '[' + v.map(_canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + _canon(v[k])).join(',') + '}';
  }
  return v === undefined ? 'null' : JSON.stringify(v);
}
const _same = (a, b) => _canon(a) === _canon(b);

// Three-way merge: whoever changed the value since the last sync wins. If both
// did, the later change does.
function _mergeValue(base, local, remote, localIsNewer) {
  if (_same(local, base)) return remote;
  if (_same(remote, base)) return local;
  return localIsNewer ? local : remote;
}

function _mergeMap(base, local, remote, localIsNewer, keepMissing) {
  base = base || {}; local = local || {}; remote = remote || {};
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    if (k === '__proto__') continue;
    const v = keepMissing && remote[k] === undefined ? local[k] : _mergeValue(base[k], local[k], remote[k], localIsNewer);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// The API returns at most 1000 rows per request, so read page by page.
async function _fetchAllRows(table, userId) {
  const rows = [];
  let total = null;
  for (;;) {
    let query = window.supabaseClient.from(table).select('*', total === null ? { count: 'exact' } : undefined)
      .eq('user_id', userId).order('id').limit(1000);
    if (rows.length) query = query.gt('id', rows[rows.length - 1].id);
    const { data, error, count } = await query;
    if (error) throw error;
    if (total === null) total = count == null ? Infinity : count;
    rows.push(...data);
    if (!data.length || (data.length < 1000 && rows.length >= total)) return rows;
  }
}

function _pushRows(table, rows, userId) {
  return _enqueueWrite(async () => {
    // In blocks, so a long history also gets through on a slow connection.
    for (let i = 0; i < rows.length; i += 100) {
      if (!_canUpload(userId)) return;
      const { error } = await safeUpsert(table, rows.slice(i, i + 100).map(row => ({ ...row, user_id: userId })));
      if (error) throw error;
    }
  });
}

function _pushDeletes(table, ids, userId) {
  return _enqueueWrite(async () => {
    for (let i = 0; i < ids.length; i += 100) {
      if (!_canUpload(userId)) return;
      const block = ids.slice(i, i + 100);
      const { error } = await window.supabaseClient.from(table).delete().eq('user_id', userId).in('id', block);
      if (error) throw error;
      _updateMemory(userId, m => {
        const pending = _deletedHere(m, table);
        block.forEach(id => { delete pending[id]; });
      });
    }
  });
}

// What was deleted on any device: { table: { id: { version, serial } } }, see
// supabase/migrations/20261223150000_deleted_records.sql.
async function _fetchDeletions(userId) {
  const byTable = {};
  const rows = await _fetchAllRows('deleted_records', userId);
  if (localStorage.getItem(RESTORED_KEY) === 'new') {
    localStorage.setItem(RESTORED_KEY, String(rows.length ? rows[rows.length - 1].id : 0));
  }
  for (const row of rows) {
    (byTable[row.table_name] || (byTable[row.table_name] = {}))[row.record_id] = { version: Number(row.version), serial: Number(row.id) };
  }
  return byTable;
}

// One full sync at a time: a second caller gets the running one (after an
// account switch it waits and then runs its own).
let _syncAllRunning = null; // { user, promise }
function syncAll() {
  const user = window.currentSession ? window.currentSession.user.id : null;
  if (_syncAllRunning && _syncAllRunning.user === user) return _syncAllRunning.promise;
  const before = _syncAllRunning ? _syncAllRunning.promise.catch(() => {}) : Promise.resolve();
  const run = { user };
  run.promise = before.then(_runSyncAll).finally(() => { if (_syncAllRunning === run) _syncAllRunning = null; });
  _syncAllRunning = run;
  return run.promise;
}

async function _runSyncAll() {
  const user = window.currentSession && window.currentSession.user;
  if (!user || !_canUpload(user.id)) return;
  console.log('[Sync] Starting full sync cycle');

  // 1. Sync User Profile (Active Program + Week Status)
  const failed = [];
  if (!await _enqueueWrite(() => syncUserProfile(user.id, true))) failed.push('profiles');
  if (!await _enqueueWrite(() => syncNutritionGoals(user.id))) failed.push('nutrition_goals');

  // 2. Sync regular DB tables. Deletions are read before the rows: what is
  // created again in between then shows up as a row and stays.
  let deletions = {};
  try {
    deletions = await _fetchDeletions(user.id);
  } catch (e) {
    // The table may not exist yet, the app can be ahead of the migration.
    if (e.code !== '42P01' && e.code !== 'PGRST205') failed.push('deleted_records');
    console.warn('[Sync] Deletions of other devices not available:', e.message);
  }
  for (const table in SYNC_MAPPINGS) {
    try {
      if (table === 'ai_chats') {
        await syncAiChats(user.id, deletions[table] || {});
      } else {
        await syncTable(table, user.id, deletions[table] || {});
      }
    } catch (e) {
      failed.push(table);
      console.error(`[Sync] Error syncing table ${table}:`, e);
      // Timed out (js/auth.js): the other tables would only wait just as long.
      if (/abort/i.test(`${e && e.name} ${e && e.message}`)) break;
    }
  }
  // Signed out, account switched or backup being restored in the meantime.
  if (!_canUpload(user.id)) return { failed: ['aborted'] };
  // Remember when this device last completed a full cloud sync, so the
  // settings can show it honestly next to the local snapshot.
  if (!failed.length) {
    localStorage.removeItem(RESTORED_KEY);
    try { localStorage.setItem('dscpln_last_cloud_sync', String(Date.now())); } catch (e) {}
  }

  // Workouts pulled from the cloud can arrive without a template name (older
  // rows written before the column existed). Re-derive it now that both
  // workouts and templates are in sync, so the training day stays labelled.
  if (typeof backfillTemplateNames === 'function' && backfillTemplateNames(true)) {
    if (typeof _persistDb === 'function') _persistDb();
  }

  // Theme und Sprache können aus der Cloud gekommen sein (profiles.settings) —
  // erst anwenden, dann neu rendern, damit beides sofort greift.
  try {
    if (db.settings && db.settings.lang && typeof lang !== 'undefined' && db.settings.lang !== lang) {
      lang = db.settings.lang;
      localStorage.setItem('gymLang', lang);
      if (typeof applyTranslations === 'function') applyTranslations();
    }
    if (db.settings && db.settings.theme) {
      localStorage.setItem('gymtrack_theme', db.settings.theme);
    }
    if (typeof applyStoredTheme === 'function') applyStoredTheme();
  } catch (e) {
    console.warn('[Sync] Theme/Sprache konnten nicht angewendet werden:', e);
  }

  // Reload current page/UI elements if function exists
  if (typeof initUI === 'function') {
    initUI();
  }
  if (typeof _refreshAutoBackupUI === 'function') _refreshAutoBackupUI();
  return { failed };
}

/* Laufende Session aus der Cloud übernehmen.

   Eine laufende Session ist der einzige Datensatz, bei dem ein blindes
   "remote gewinnt" schaden würde: sie darf ein bereits beendetes Training nicht
   wiederbeleben und ein laufendes nicht überschreiben. Übernommen wird deshalb
   nur, wenn hier gerade nichts läuft, das Training nicht längst abgeschlossen
   in der Historie steht und es frisch genug ist, um plausibel noch zu laufen. */
const CURRENT_WORKOUT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function _adoptRemoteCurrentWorkout(remoteProfile) {
  const remoteCw = remoteProfile && remoteProfile.current_workout;
  if (!remoteCw || typeof remoteCw !== 'object') return false;

  // Hier läuft bereits ein Training — das gewinnt immer.
  if (db.currentWorkout) return false;

  // Bereits beendet: liegt schon als abgeschlossenes Workout in der Historie.
  if (remoteCw.id && (db.workouts || []).some(w => String(w.id) === String(remoteCw.id))) return false;

  const startedAt = Number(remoteCw.startTime || remoteProfile.current_workout_at || 0);
  if (!startedAt || Date.now() - startedAt > CURRENT_WORKOUT_MAX_AGE_MS) return false;

  db.currentWorkout = remoteCw;
  console.log('[Sync] Laufende Session vom anderen Gerät übernommen:', remoteCw.id);
  return true;
}

// Set while this account's settings only ever came from this device, so an
// import may still replace them (js/modals.js). Cleared once the cloud wins.
const NEW_PROFILE_KEY = 'dscpln_new_profile';

// A profile row nobody has written to since sign-up created it (database
// trigger, all defaults, but updated_at = now). App pushes carry `settings`;
// the connector and very old app versions may have written only week_status.
function _isUntouchedProfile(p) {
  return !p.active_program_id && !p.current_workout && PROFILE_MAPS.every(col => _isUnwritten(col, p[col]));
}

// The column still has the value the database gave it at sign-up.
function _isUnwritten(col, value) {
  if (!value) return true;
  if (col !== 'week_status') return Object.keys(value).length === 0;
  return !value.weekKey && (!value.mode || value.mode === 'normal') &&
    Object.keys(value).every(k => k === 'weekKey' || k === 'mode');
}

// Columns of the profile the app syncs. The running workout is not merged, see
// _adoptRemoteCurrentWorkout.
const PROFILE_MAPS = ['week_status', 'custom_categories', 'exercise_flags', 'settings'];

function _localProfile(src = db) {
  return {
    active_program_id: (src.activeProgram && src.activeProgram.id) || null,
    week_status: src.weekStatus || { weekKey: 0, mode: 'normal' },
    custom_categories: src.customCategories || {},
    exercise_flags: src.exerciseFlags || {},
    settings: src.settings || {},
    current_workout: src.currentWorkout || null
  };
}

function _applyProfile(merged, before) {
  if (!_same(merged.active_program_id, before.active_program_id)) {
    db.activeProgram = merged.active_program_id ? { id: merged.active_program_id } : null;
  }
  if (!_same(merged.week_status, before.week_status)) db.weekStatus = merged.week_status;
  if (!_same(merged.custom_categories, before.custom_categories)) db.customCategories = merged.custom_categories;
  if (!_same(merged.exercise_flags, before.exercise_flags)) db.exerciseFlags = merged.exercise_flags;
  if (!_same(merged.settings, before.settings)) db.settings = merged.settings;
  _acceptFields('activeProgram', 'weekStatus', 'customCategories', 'exerciseFlags', 'settings');
}

// Taken over from the cloud, so not a change made on this device.
function _acceptFields(...keys) {
  if (window._lastSyncedDb) keys.forEach(key => { window._lastSyncedDb[key] = _clone(db[key]); });
}

/* Reads the cloud profile, merges it field by field with this device and writes
   back only the columns that differ. A device with an old copy can therefore no
   longer overwrite what another device (or Claude) changed in the meantime.
   A workout running elsewhere is only taken over in a full sync, which also
   redraws the screen. */
async function syncUserProfile(userId, adoptWorkout, attempt = 1) {
  try {
    const { data: remote, error } = await window.supabaseClient
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    // Signed out or switched account while waiting: `db` belongs to someone else.
    if (!_canUpload(userId)) return true;

    const memory = _readMemory(userId);
    // Sign-up creates the row, so one that was there before cannot be missing.
    if (!remote && memory.profile) throw new Error('profile not readable');
    const local = _localProfile();
    let merged = local;
    let changed = Object.keys(local);

    if (remote && !_isUntouchedProfile(remote)) {
      const remoteTs = Number(remote.updated_at);
      // First run with this account: the newer side counts as the changed one.
      const localTs = Number(localStorage.getItem('gym_profile_updated_at') || 0);
      const base = memory.profile || (remoteTs > localTs ? local : remote);
      const localIsNewer = (memory.profileChangedAt || 0) >= remoteTs;
      if (remoteTs > localTs) localStorage.removeItem(NEW_PROFILE_KEY);

      merged = { current_workout: local.current_workout };
      // First sync here, and only the native app has written to this account so far, single
      // columns. What it left alone or lacks says nothing about the values on this device.
      const nativeOnly = !memory.profile && !localTs && Object.keys(remote.settings || {}).every(k => k === 'weeklyGoal');
      const unwritten = col => remote[col] == null || (nativeOnly && _isUnwritten(col, remote[col]));
      merged.active_program_id = nativeOnly && !remote.active_program_id ? local.active_program_id
        : _mergeValue(base.active_program_id, local.active_program_id, remote.active_program_id, localIsNewer);
      for (const col of PROFILE_MAPS) {
        // null = column never written; it must not wipe this device's values.
        // A setting the cloud row lacks keeps its local default (bar weight, plates, …).
        merged[col] = unwritten(col) ? local[col]
          : _mergeMap(base[col], local[col], remote[col], localIsNewer, nativeOnly || col === 'settings' || (col === 'exercise_flags' && !memory.profile));
      }
      merged.week_status = nativeOnly ? _withAddedAbsences(merged.week_status, local.week_status, remote.week_status)
        : _withMergedAbsences(merged.week_status, base.week_status, local.week_status, remote.week_status, localIsNewer);
      merged.week_status = _withLaterComeback(merged.week_status, memory.profile && base.week_status, local.week_status, remote.week_status);
      changed = Object.keys(merged).filter(col => col === 'current_workout'
        ? !_same(local[col], memory.profile ? memory.profile[col] : remote[col])
        : !_same(merged[col], remote[col]));

      _applyProfile(merged, local);
      // Known here and no longer running here: finished or discarded on this device.
      const known = memory.profile && memory.profile.current_workout;
      const endedHere = !!(known && remote.current_workout && known.id === remote.current_workout.id);
      if (adoptWorkout && !endedHere && _adoptRemoteCurrentWorkout(remote)) {
        merged.current_workout = db.currentWorkout;
        changed = changed.filter(col => col !== 'current_workout');
      }
      _persistDb();
      // Until the write below succeeds, the cloud still has its own values.
      _rememberProfile(userId, Object.assign({}, remote, { current_workout: (memory.profile || remote).current_workout || null }), remoteTs);
    } else {
      // New account: must not blank out this device's settings, muscles, program.
      if (remote) localStorage.setItem(NEW_PROFILE_KEY, userId);
    }

    const sent = _clone(merged);
    let writtenAt = remote && Number(remote.updated_at);
    if (changed.length) writtenAt = await _writeProfile(userId, sent, changed, remote);
    if (writtenAt === false) {
      // Someone else wrote in between: read and merge again.
      if (attempt < 4) return await syncUserProfile(userId, adoptWorkout, attempt + 1);
      throw new Error('profile keeps changing');
    }
    _rememberProfile(userId, sent, writtenAt);
    return true;
  } catch (e) {
    console.error('[Sync] Failed to sync user profile:', e);
    return false;
  }
}

// If the storage is full, the device restarts with older values. It must not take
// those for a change made here later, so the cloud state is not remembered then.
const _storageOk = () => typeof _storageFull === 'undefined' || !_storageFull;

function _rememberProfile(userId, row, updatedAt) {
  if (!_storageOk()) return;
  const profile = {};
  for (const col of ['active_program_id', ...PROFILE_MAPS, 'current_workout']) profile[col] = row[col];
  _updateMemory(userId, m => { m.profile = profile; });
  localStorage.setItem('gym_profile_updated_at', String(updatedAt));
}

// Ending an old comeback plan here must not discard a newer one, for example from
// Claude: if both sides changed it, the plan started later wins as a whole. Same rule
// in mobile/src/core/edits.ts. `base` is undefined if the last synced state is unknown.
function _withLaterComeback(merged, base, local, remote) {
  const [b, l, r] = [base, local, remote].map(ws => ws && ws.comeback);
  if (!l || !r || (base && (_same(l, b) || _same(r, b)))) return merged;
  const [mine, theirs] = [l, r].map(c => Number(c.startedAt) || 0);
  if (mine === theirs) return merged;
  // First sync here: a "no thanks" from before signing in must not end the account's plan.
  const keepsPlan = !base && r.status === 'active' && l.status !== 'active';
  return Object.assign({}, merged, { comeback: mine > theirs && !keepsPlan ? l : r });
}

const _absencesOf = ws => (ws && Array.isArray(ws.absences) ? ws.absences.filter(Boolean) : []);

// Two devices can each have added an absence, so the list is merged by entry.
function _withMergedAbsences(merged, base, local, remote, localIsNewer) {
  if (!merged || !Array.isArray(merged.absences)) return merged;
  const byId = ws => Object.fromEntries(_absencesOf(ws).map(a => [a.id, a]));
  const absences = Object.values(_mergeMap(byId(base), byId(local), byId(remote), localIsNewer))
    .sort((a, b) => (a.from + a.id < b.from + b.id ? -1 : 1)); // same order on every device
  return Object.assign({}, merged, { absences });
}

// The account's absences plus those of this device, on days that are still free there:
// two at once cannot be ended properly.
function _withAddedAbsences(merged, local, remote) {
  const taken = _absencesOf(remote).filter(a => a.from);
  const mine = _absencesOf(local).filter(a => a.from && !taken.some(t => t.id === a.id));
  if (!mine.length) return merged;
  const nextTo = (iso, days) => new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
  const end = a => a.to || '9999-12-31';
  const today = new Date().toISOString().slice(0, 10);
  const free = taken.reduce((left, t) => left.flatMap(a => {
    const planned = !t.to && a.to && a.from > today; // stays next to one that is still running
    if (end(a) < t.from || a.from > end(t) || planned) return [a];
    const parts = [];
    if (a.from < t.from) parts.push(Object.assign({}, a, { to: nextTo(t.from, -1) }));
    if (end(a) > end(t)) parts.push(Object.assign({}, a, { from: nextTo(t.to, 1) }, parts.length ? { id: a.id + '_' + t.id } : {}));
    return parts;
  }), mine);
  const absences = taken.concat(free).sort((a, b) => (a.from + a.id < b.from + b.id ? -1 : 1));
  return Object.assign({}, merged, { absences });
}

// Writes single columns. With `basedOn` only if the row is still the one that
// was read. Returns its new timestamp, or false if someone else wrote first.
async function _writeProfile(userId, row, columns, basedOn) {
  const now = _nextStamp(basedOn ? basedOn.updated_at : localStorage.getItem('gym_profile_updated_at'));
  const payload = { id: userId, updated_at: now };
  columns.forEach(col => { payload[col] = row[col]; });
  // Laufende Session mitschreiben: ein Gerätewechsel mitten im Training
  // kostet sie dadurch nicht mehr. null räumt sie auf allen Geräten ab,
  // sobald das Training beendet oder verworfen wurde.
  if (columns.includes('current_workout')) payload.current_workout_at = row.current_workout ? now : null;
  console.log('[Sync] Writing profile columns:', columns.join(', '));
  if (basedOn) {
    const { data, error } = await window.supabaseClient.from('profiles')
      .update(payload).eq('id', userId).eq('updated_at', basedOn.updated_at).select('id');
    if (error) throw error;
    if (!data.length) return false;
  } else {
    const { error } = await safeUpsert('profiles', payload);
    if (error) throw error;
  }
  return now;
}

const GOAL_FIELDS = ['calories', 'protein', 'carbs', 'fat'];
const _goalsOf = src => Object.fromEntries(GOAL_FIELDS.map(f => [f, Number((src && src[f]) || 0)]));

async function syncNutritionGoals(userId, attempt = 1) {
  try {
    const { data: remoteRow, error } = await window.supabaseClient
      .from('nutrition_goals')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!_canUpload(userId)) return true;

    const memory = _readMemory(userId);
    if (!remoteRow && memory.goals) throw new Error('goals not readable');
    const local = _goalsOf(db.nutritionGoals);
    const remember = (values, updatedAt) => {
      if (!_storageOk()) return;
      _updateMemory(userId, m => { m.goals = values; });
      localStorage.setItem('gym_nutrition_goals_updated_at', String(updatedAt));
    };
    let goals = local;
    if (remoteRow) {
      const remote = _goalsOf(remoteRow);
      const remoteTs = Number(remoteRow.updated_at);
      const localTs = Number(localStorage.getItem('gym_nutrition_goals_updated_at') || 0);
      const base = memory.goals || (remoteTs > localTs ? local : remote);
      // The four values belong together, so they are never mixed.
      goals = _mergeValue(base, local, remote, (memory.goalsChangedAt || 0) >= remoteTs);
      if (!_same(goals, local)) {
        // Body details of the calorie calculator exist on this device only: keep them.
        db.nutritionGoals = Object.assign({}, db.nutritionGoals, goals);
        _acceptFields('nutritionGoals');
        _persistDb();
      }
      remember(remote, remoteTs);
      if (_same(goals, remote)) return true;
    }
    const now = _nextStamp(remoteRow && remoteRow.updated_at);
    const row = { user_id: userId, ...goals, updated_at: now };
    const table = window.supabaseClient.from('nutrition_goals');
    const { data, error: writeError } = remoteRow
      ? await table.update(row).eq('user_id', userId).eq('updated_at', remoteRow.updated_at).select('user_id')
      : await table.upsert(row);
    if (writeError) throw writeError;
    if (remoteRow && !data.length) {
      // Someone else wrote in between: read and merge again.
      if (attempt < 4) return await syncNutritionGoals(userId, attempt + 1);
      throw new Error('goals keep changing');
    }
    remember(goals, now);
    return true;
  } catch (e) {
    console.error('[Sync] Failed to sync nutrition goals:', e);
    return false;
  }
}

// Called on every save. Sends nothing unless something really changed.
let _goalsQueued = false;
function syncNutritionGoalsUpdate() {
  const userId = _syncUserId();
  if (!userId || _syncPaused) return;
  const memory = _readMemory(userId);
  const goals = _goalsOf(db.nutritionGoals);
  if (memory.goals && _same(memory.goals, goals)) return;
  const last = window._lastSyncedDb;
  if (!last || !_same(goals, _goalsOf(last.nutritionGoals))) _updateMemory(userId, m => { m.goalsChangedAt = Date.now(); });
  if (_goalsQueued || !_canUpload(userId)) return;
  _goalsQueued = true;
  _enqueueWrite(() => { _goalsQueued = false; return _canUpload(userId) && syncNutritionGoals(userId); });
}

async function syncTable(table, userId, deletedInCloud) {
  const mapping = SYNC_MAPPINGS[table];
  const localKey = LOCAL_DB_KEYS[table];
  if (!mapping || !localKey) return;

  console.log(`[Sync] Syncing table: ${table}`);
  const remoteData = await _fetchAllRows(table, userId);
  // Signed out or switched account while waiting: `db` belongs to someone else.
  if (!_canUpload(userId)) return;

  // No await from here until the result is stored, so nothing typed gets lost.
  const deletedHere = Object.assign({}, _deletedHere(_readMemory(userId), table), (_deletedSinceStart[userId] || {})[table]);
  const restoredUpTo = Number(localStorage.getItem(RESTORED_KEY)) || 0;
  const localArray = db[localKey] || [];
  const remoteMap = new Map(remoteData.map(item => [mapping.getDbId(item), item]));
  const localMap = new Map(localArray.map(item => [mapping.getLocalId(item), item]));

  const upsertQueue = [];
  const deleteQueue = [];
  const mergedArray = [];
  const pulled = [];
  const removed = [];
  const pull = item => { mergedArray.push(item); pulled.push(item); };

  // Match items by ID
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  for (const id of allIds) {
    const localItem = localMap.get(id);
    const remoteItem = remoteMap.get(id);

    if (localItem && remoteItem) {
      const localTs = mapping.getTimestamp(localItem);
      const remoteTs = mapping.getTimestamp(remoteItem);

      // A field the remote row simply never carried (written before the column
      // existed) is not an intentional deletion — see the workouts mapping.
      const repair = !!(mapping.needsRepush && mapping.needsRepush(localItem, remoteItem));

      if (remoteTs > localTs) {
        // Remote is newer, but keep locally-known fields it predates
        let incoming = mapping.toLocal(remoteItem);
        if (mapping.mergeLocal) incoming = mapping.mergeLocal(incoming, localItem);
        pull(incoming);
        if (repair) upsertQueue.push(mapping.toDb(incoming));
      } else {
        // Local is newer or equal
        mergedArray.push(localItem);
        if (localTs > remoteTs || repair) {
          upsertQueue.push(mapping.toDb(localItem));
        }
      }
    } else if (localItem) {
      const localTs = mapping.getTimestamp(localItem);
      const marker = deletedInCloud[id];
      if (marker && localTs <= marker.version && marker.serial <= restoredUpTo) {
        localItem.updated_at = _nextStamp(marker.version);
      } else if ((marker && localTs <= marker.version) || localTs <= deletedHere[id]) {
        removed.push(id);
        continue;
      }
      // Exists only locally
      mergedArray.push(localItem);
      upsertQueue.push(mapping.toDb(localItem));
    } else if (mapping.getTimestamp(remoteItem) <= deletedHere[id]) {
      // Deleted here while offline or signed out
      deleteQueue.push(id);
    } else {
      // Exists only remotely
      pull(mapping.toLocal(remoteItem));
    }
  }

  // The app lists body weight and photos newest first (progress.js sorts on
  // insert); remote-only rows would otherwise land at the end in DB order.
  if (mapping.sortNewestFirst) {
    mergedArray.sort((a, b) => (_toMs(b.date) || 0) - (_toMs(a.date) || 0));
  }

  // Update local DB memory
  db[localKey] = mergedArray;
  _acceptIntoSnapshot(localKey, pulled, removed);
  // Route through the quota-safe persister so pulled photos migrate to IndexedDB
  if (_persistDb()) {
    // Changed elsewhere after the deletion here: it is back.
    _updateMemory(userId, m => {
      const pending = _deletedHere(m, table);
      pulled.forEach(item => { delete pending[mapping.getLocalId(item)]; });
    });
  }

  // Push updates to remote
  const uploadable = mapping.isUploadable ? upsertQueue.filter(mapping.isUploadable) : upsertQueue;
  if (uploadable.length < upsertQueue.length) {
    console.warn(`[Sync] ${upsertQueue.length - uploadable.length} ${table} record(s) kept local only (missing required fields)`);
  }
  if (uploadable.length) console.log(`[Sync] Pushing ${uploadable.length} records to ${table}`);
  // Both queued right away: what is changed or deleted from now on goes out later.
  await Promise.all([_pushDeletes(table, deleteQueue, userId), _pushRows(table, uploadable, userId)]);
}

// What a sync brought in or removed is not a change made on this device.
// Without this the next save would send all of it back as brand new.
function _acceptIntoSnapshot(localKey, pulled, removed) {
  const snapshot = window._lastSyncedDb;
  if (!snapshot) return;
  const replaced = new Set([...pulled.map(item => item.id), ...removed]);
  snapshot[localKey] = (snapshot[localKey] || []).filter(item => !replaced.has(item.id)).concat(_clone(pulled));
}

async function syncAiChats(userId, deletedInCloud) {
  const mapping = SYNC_MAPPINGS.ai_chats;
  console.log('[Sync] Syncing AI chats');

  const remoteData = await _fetchAllRows('ai_chats', userId);
  if (!_canUpload(userId)) return;

  // Retrieve local chats
  let localChats = {};
  const savedChats = localStorage.getItem('gym_ai_chats');
  if (savedChats) {
    try {
      localChats = JSON.parse(savedChats) || {};
    } catch(e) {
      localChats = {};
    }
  }

  const remoteMap = new Map(remoteData.map(item => [item.id, item]));
  const upsertQueue = [];
  const allIds = new Set([...Object.keys(localChats), ...remoteMap.keys()]);

  for (const id of allIds) {
    const localItem = localChats[id];
    const remoteItem = remoteMap.get(id);

    if (localItem && remoteItem) {
      const localTs = mapping.getTimestamp(localItem);
      const remoteTs = mapping.getTimestamp(remoteItem);

      if (remoteTs > localTs) {
        localChats[id] = mapping.toLocal(remoteItem);
      } else {
        if (localTs > remoteTs) {
          upsertQueue.push(mapping.toDb(localItem));
        }
      }
    } else if (localItem && deletedInCloud[id] && mapping.getTimestamp(localItem) <= deletedInCloud[id].version) {
      delete localChats[id];
    } else if (localItem) {
      upsertQueue.push(mapping.toDb(localItem));
    } else if (remoteItem) {
      localChats[id] = mapping.toLocal(remoteItem);
    }
  }

  // Update local storage
  localStorage.setItem('gym_ai_chats', JSON.stringify(localChats));
  if (typeof loadAiChats === 'function') {
    loadAiChats();
  }

  // Push updates to remote
  if (upsertQueue.length > 0) {
    console.log(`[Sync] Pushing ${upsertQueue.length} AI chats`);
    await _pushRows('ai_chats', upsertQueue, userId);
  }
}

// Also what the cloud has confirmed already: a full sync that is just running may
// have read the rows before. { user: { table: { id: time } } }
const _deletedSinceStart = {};

// Background upload of single records. A failure is not lost: the record is
// newer than the cloud row, so the next full sync sends it again.
function syncTableItems(tableName, items) {
  const mapping = SYNC_MAPPINGS[tableName];
  const userId = _syncUserId();
  if (!mapping || !userId || !items.length) return;

  // Added again after a deletion (undo, import): it is wanted.
  _updateMemory(userId, m => {
    const pending = _deletedHere(m, tableName);
    items.forEach(item => { delete pending[item.id]; });
  });
  items.forEach(item => { delete ((_deletedSinceStart[userId] || {})[tableName] || {})[item.id]; });
  if (!_canUpload(userId)) return;

  const rows = items.map(mapping.toDb).filter(row => !mapping.isUploadable || mapping.isUploadable(row));
  if (!rows.length) return;
  _pushRows(tableName, rows, userId).catch(e => console.error(`[Sync Background Error] Table ${tableName}:`, e));
}

// Background Sync Trigger for user deletions
function syncDeleteTableItems(tableName, items) {
  const userId = _syncUserId();
  if (!userId || !items.length) return;
  const deleted = {};
  items.forEach(item => { deleted[item.id] = Math.max(Date.now(), SYNC_MAPPINGS[tableName].getTimestamp(item)); });
  const sinceStart = _deletedSinceStart[userId] || (_deletedSinceStart[userId] = {});
  sinceStart[tableName] = Object.assign(sinceStart[tableName] || {}, deleted);
  _updateMemory(userId, m => { Object.assign(_deletedHere(m, tableName), deleted); });
  if (!_canUpload(userId)) return;
  _pushDeletes(tableName, items.map(item => item.id), userId)
    .catch(e => console.error(`[Sync Background Error] Delete from ${tableName} failed:`, e));
}

// Called on every save. Sends nothing unless something really changed.
let _profileQueued = false;
function syncProfileUpdate() {
  const userId = _syncUserId();
  if (!userId || _syncPaused) return;
  const memory = _readMemory(userId);
  const local = _localProfile();
  if (memory.profile && _same(memory.profile, local)) return;
  // Compared with the previous save: a new set in the running workout does not
  // make an older, still unsent setting newer.
  const last = window._lastSyncedDb && _localProfile(window._lastSyncedDb);
  if (!last || !_same({ ...local, current_workout: null }, { ...last, current_workout: null })) {
    _updateMemory(userId, m => { m.profileChangedAt = Date.now(); });
  }
  if (_profileQueued || !_canUpload(userId)) return;
  _profileQueued = true;
  _enqueueWrite(async () => {
    _profileQueued = false;
    if (!_canUpload(userId)) return;
    // Every entered set changes only the running workout: no need to read first.
    const base = _readMemory(userId).profile;
    const local = _clone(_localProfile());
    if (base && Object.keys(local).every(col => col === 'current_workout' || _same(local[col], base[col]))) {
      _rememberProfile(userId, local, await _writeProfile(userId, local, ['current_workout']));
    } else {
      await syncUserProfile(userId);
    }
  }).catch(e => console.error('[Sync Background Error] Profile update failed:', e));
}

// =============================================
// AUTOMATIC CHANGE DETECTION & RE-SYNC
// =============================================

window._lastSyncedDb = null;
window._lastSyncedAiChats = null;

function initChangeDetection() {
  window._lastSyncedDb = JSON.parse(JSON.stringify(db || null));
  
  let localChats = {};
  const savedChats = localStorage.getItem('gym_ai_chats');
  if (savedChats) {
    try {
      localChats = JSON.parse(savedChats) || {};
    } catch (e) {
      localChats = {};
    }
  }
  window._lastSyncedAiChats = JSON.parse(JSON.stringify(localChats));
  console.log('[Sync] Change detection initialized.');
}

// Finds what changed since the last save, stamps it and sends it. The stamps are
// set without an account or connection too, so a later sync knows what is newer.
function detectAndSyncChanges() {
  if (_syncPaused) return;
  if (!window._lastSyncedDb) {
    initChangeDetection();
    return;
  }

  // 1. Sync regular tables
  const comparable = item => JSON.stringify({ ...item, updated_at: undefined });
  let stamped = false;
  for (const table in SYNC_MAPPINGS) {
    if (table === 'ai_chats') continue;

    const localKey = LOCAL_DB_KEYS[table];
    const currentArray = db[localKey] || [];
    const lastArray = window._lastSyncedDb[localKey] || [];

    const currentIds = new Set(currentArray.map(item => item.id));
    const lastMap = new Map(lastArray.map(item => [item.id, item]));

    const deletedItems = lastArray.filter(item => !currentIds.has(item.id));
    // Added or modified - compared without updated_at
    const changedItems = currentArray.filter(item => !lastMap.has(item.id) || comparable(item) !== comparable(lastMap.get(item.id)));
    const stampOf = item => (item ? SYNC_MAPPINGS[table].getTimestamp(item) : 0);
    changedItems.forEach(item => { item.updated_at = _nextStamp(Math.max(stampOf(item), stampOf(lastMap.get(item.id)))); });
    stamped = stamped || changedItems.length > 0;

    syncDeleteTableItems(table, deletedItems);
    syncTableItems(table, changedItems);
  }
  // save() stored the data before the stamps were set.
  if (stamped) _persistDb();

  // 2. Sync AI Chats
  let currentChats = {};
  const savedChats = localStorage.getItem('gym_ai_chats');
  if (savedChats) {
    try {
      currentChats = JSON.parse(savedChats) || {};
    } catch (e) {
      currentChats = {};
    }
  }

  if (window._lastSyncedAiChats) {
    // Check deletes
    for (const id in window._lastSyncedAiChats) {
      if (!currentChats[id]) {
        syncDeleteTableItems('ai_chats', [window._lastSyncedAiChats[id]]);
      }
    }

    // Check adds/mods
    let chatsChanged = false;
    for (const id in currentChats) {
      const currentChat = currentChats[id];
      const lastChat = window._lastSyncedAiChats[id];
      if (!lastChat) {
        currentChat.updated_at = Date.now();
        syncTableItems('ai_chats', [currentChat]);
        chatsChanged = true;
      } else {
        const currentCompare = { ...currentChat };
        const lastCompare = { ...lastChat };
        delete currentCompare.updated_at;
        delete lastCompare.updated_at;

        if (JSON.stringify(currentCompare) !== JSON.stringify(lastCompare)) {
          currentChat.updated_at = Date.now();
          syncTableItems('ai_chats', [currentChat]);
          chatsChanged = true;
        }
      }
    }
    
    // Save updated chats with timestamps if changes occurred
    if (chatsChanged) {
      localStorage.setItem('gym_ai_chats', JSON.stringify(currentChats));
    }
  }

  // Update snapshot copies
  window._lastSyncedDb = JSON.parse(JSON.stringify(db));
  window._lastSyncedAiChats = JSON.parse(JSON.stringify(currentChats));
}

// Register initialization on load
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(initChangeDetection, 200);
});
