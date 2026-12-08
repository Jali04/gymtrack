/* =============================================
   GYMTRACK — MUSKELKARTE

   Beantwortet zwei Fragen, die man beim Training tatsächlich hat:
     1. Welche Muskeln treffe ich oft genug?  (Frequenz)
     2. Wo werde ich wirklich stärker?        (Kraftentwicklung)

   Die Zuordnung Übung -> Muskel passiert ohne Zutun des Nutzers: erst eine
   ausdrückliche Übersteuerung, sonst Schlagwörter im Übungsnamen, sonst die
   Kategorie. Sekundäre Muskeln zählen anteilig mit (Bankdrücken trifft eben
   auch den Trizeps) — sonst wäre die Karte unehrlich.
   ============================================= */

/* Die 16 Muskelgruppen. Feste Liste: Karte, Wochenvolumen und Kraftentwicklung
   rechnen alle damit. Kategorien (Brust, Beine, eigene …) sind davon getrennt:
   sie sortieren Übungen und bestimmen den Typ, sind aber keine Muskelgruppen. */
const MUSCLES = [
  { id: 'chest',       de: 'Brust',             en: 'Chest' },
  { id: 'delts_front', de: 'Schulter vorne',    en: 'Front delts' },
  { id: 'delts_side',  de: 'Schulter seitlich', en: 'Side delts' },
  { id: 'delts_rear',  de: 'Schulter hinten',   en: 'Rear delts' },
  { id: 'biceps',      de: 'Bizeps',            en: 'Biceps' },
  { id: 'triceps',     de: 'Trizeps',           en: 'Triceps' },
  { id: 'forearms',    de: 'Unterarme',         en: 'Forearms' },
  { id: 'lats',        de: 'Lat',               en: 'Lats' },
  { id: 'upper_back',  de: 'Oberer Rücken',     en: 'Upper back' },
  { id: 'lower_back',  de: 'Unterer Rücken',    en: 'Lower back' },
  { id: 'abs',         de: 'Bauch',             en: 'Abs' },
  { id: 'quads',       de: 'Quadrizeps',        en: 'Quads' },
  { id: 'hamstrings',  de: 'Beinbeuger',        en: 'Hamstrings' },
  { id: 'glutes',      de: 'Gesäß',             en: 'Glutes' },
  { id: 'adductors',   de: 'Adduktoren',        en: 'Adductors' },
  { id: 'calves',      de: 'Waden',             en: 'Calves' }
];
const MUSCLE_IDS = MUSCLES.map(m => m.id);

/* Zählregel — überall dieselbe:
     primär   = 1 Satz
     sekundär = 0,5 Satz
     Aufwärmsätze zählen nie.
   Eine Einheit (ein Trainingstag) zählt für einen Muskel, sobald er an dem Tag
   mindestens MUSCLE_SESSION_MIN_SETS gewichtete Sätze bekommen hat. So zählt
   ein Muskel, der nur nebenbei mitläuft, nicht schon als "trainiert". */
const MUSCLE_WEIGHT_PRIMARY = 1;
const MUSCLE_WEIGHT_SECONDARY = 0.5;
const MUSCLE_SESSION_MIN_SETS = 2;

function muscleLabel(id) {
  const m = MUSCLES.find(x => x.id === id);
  if (!m) return id;
  return (typeof lang !== 'undefined' && lang === 'en') ? m.en : m.de;
}

/* ---------------------------------------------
   ALTE ZUORDNUNGEN (bis v5.37: 12 Gruppen)

   Gespeicherte Zuordnungen werden nie umgeschrieben, sondern beim Lesen
   übersetzt. Erst wenn der Nutzer eine Übung oder Kategorie selbst wieder
   speichert, landen die neuen Ids im Speicher.
   --------------------------------------------- */
const LEGACY_MUSCLE_MAP = {
  shoulders: ['delts_front', 'delts_side'],
  back:      ['lats', 'upper_back'],
  traps:     ['upper_back']
};

/* Eine gespeicherte Auswahl lesbar machen: alte Gruppen-Ids übersetzen,
   Einzelmuskeln (Katalog "m_…", eigene "c_…") behalten, Unbekanntes verwerfen.
   `hint` = automatisch erkannte Zuordnung derselben Übung. Steht dort schon
   ein bestimmter Schulterkopf (z.B. hinten bei Reverse Butterfly), wird die
   alte "Schultern"-Angabe auf genau diesen Kopf übersetzt. */
function normalizeMuscleSelection(map, hint) {
  if (!map || typeof map !== 'object') return {};
  const out = {};
  const put = (id, w) => {
    const known = MUSCLE_IDS.includes(id) || (typeof isSpecificMuscle === 'function' && isSpecificMuscle(id));
    if (known && w > 0) out[id] = Math.max(out[id] || 0, w);
  };
  Object.entries(map).forEach(([id, w]) => {
    const weight = Number(w) || 0;
    if (!LEGACY_MUSCLE_MAP[id]) { put(id, weight); return; }
    let targets = LEGACY_MUSCLE_MAP[id];
    if (id === 'shoulders' && hint) {
      const heads = ['delts_front', 'delts_side', 'delts_rear'].filter(h => hint[h]);
      if (heads.length) targets = heads;
    }
    targets.forEach(tid => put(tid, weight));
  });
  return out;
}

/* Auswahl -> Gruppenanteile. Ein Einzelmuskel zahlt mit seinem Gewicht auf
   seine Gruppe ein; treffen mehrere dieselbe Gruppe, zählt das höchste
   Gewicht (Brachialis primär + Bizeps sekundär = Bizeps-Gruppe primär). */
function normalizeMuscleMap(map, hint) {
  const out = {};
  Object.entries(normalizeMuscleSelection(map, hint)).forEach(([id, w]) => {
    const g = MUSCLE_IDS.includes(id) ? id : (typeof muscleGroupOf === 'function' ? muscleGroupOf(id) : null);
    if (g) out[g] = Math.max(out[g] || 0, w);
  });
  return out;
}

// Nur die Einzelmuskeln einer Übung (aus ihrer eigenen oder der Kategorie-Zuordnung).
function getExerciseSpecificMuscles(ex) {
  if (!ex) return {};
  const pick = sel => Object.fromEntries(Object.entries(sel).filter(([id]) => !MUSCLE_IDS.includes(id)));
  const flags = ex.id ? (db.exerciseFlags || {})[ex.id] : null;
  if (flags && flags.muscles && Object.keys(normalizeMuscleMap(flags.muscles)).length) {
    return pick(normalizeMuscleSelection(flags.muscles));
  }
  const map = (db.settings && db.settings.categoryMuscles) || {};
  return pick(normalizeMuscleSelection(map[ex.category]));
}

/* ---------------------------------------------
   ERKENNUNG aus dem Namen

   Der Name wird erst vereinheitlicht: klein, Bindestriche/Unterstriche/Schrägstriche
   werden zu Leerzeichen. Sonst fand "leg curl" die Übung "Leg-Curls-Machine"
   nicht — und das allgemeine "curl" machte daraus eine Bizeps-Übung.
   Reihenfolge zählt: der erste Treffer gewinnt, deshalb stehen spezifische
   Begriffe vor allgemeinen.
   --------------------------------------------- */
function _normName(s) {
  return ' ' + String(s || '').toLowerCase()
    .replace(/[-_/.,()+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() + ' ';
}

const MUSCLE_KEYWORDS = [
  // Beinbeuger vor allem mit "curl"
  [['beinbeuger', 'leg curl', 'beincurl', 'hamstring', 'beinbizeps', 'nordic'], { hamstrings: 1 }],
  // Unterarm-spezifisch vor Bizeps-Curls; Planks/Unterarmstütz sind Bauch
  [['plank', 'planke', 'unterarmstütz', 'crunch', 'sit up', 'situp', 'beinheben', 'leg raise', 'knee raise',
    'russian twist', 'ab wheel', 'ab roller', 'hollow', 'pallof', 'dead bug', 'bauch'], { abs: 1 }],
  [['wrist curl', 'handgelenk', 'unterarmcurl', 'unterarm curl', 'forearm', 'reverse curl', 'griffkraft',
    'farmer', 'dead hang', 'hang ', 'suitcase', 'carry'], { forearms: 1 }],
  [['bizeps', 'biceps', 'curl', 'hammer curl', 'preacher', 'scott'], { biceps: 1, forearms: 0.5 }],
  [['trizeps', 'triceps', 'pushdown', 'push down', 'skull', 'french', 'kickback', 'overhead extension'], { triceps: 1 }],
  [[' dip'], { triceps: 1, chest: 0.5, delts_front: 0.5 }],

  // Hintere Schulter vor Brust-Butterfly und vor Rudern
  [['reverse butterfly', 'reverse fly', 'reverse pec', 'rear delt', 'face pull', 'vorgebeugtes seitheben',
    'archer pull', 'hintere schulter'], { delts_rear: 1, upper_back: 0.5 }],
  [['aufrechtes rudern', 'upright row'], { delts_side: 1, upper_back: 0.5 }],
  [['seitheben', 'lateral raise', 'side raise', 'seitliche schulter'], { delts_side: 1 }],
  [['frontheben', 'front raise'], { delts_front: 1 }],
  [['schulterdrücken', 'shoulder press', 'overhead press', 'military', 'arnold', 'nackendrücken', 'ohp'],
   { delts_front: 1, delts_side: 0.5, triceps: 0.5 }],

  // Beine
  [['wade', 'calf', 'calves', 'tibialis'], { calves: 1 }],
  [['adduktor', 'adductor', 'copenhagen'], { adductors: 1 }],
  [['abduktor', 'abductor', 'abduction'], { glutes: 1 }],
  [['hip thrust', 'glute', 'gesäß', 'bridge', 'brücke'], { glutes: 1, hamstrings: 0.5 }],
  [['rumänisch', 'romanian', 'rdl', 'good morning', 'gestreckte', 'stiff leg'], { hamstrings: 1, glutes: 1, lower_back: 0.5 }],
  [['back extension', 'hyperextension', 'rückenstrecker', 'rückenstrecken'], { lower_back: 1, glutes: 0.5, hamstrings: 0.5 }],
  [['trap bar', 'trapbar', 'kreuzheben', 'deadlift'],
   { hamstrings: 1, glutes: 1, lower_back: 1, quads: 0.5, upper_back: 0.5, forearms: 0.5 }],
  [['beinstrecker', 'leg extension'], { quads: 1 }],
  [['beinpresse', 'leg press', 'hackenschmidt', 'hack squat'], { quads: 1, glutes: 0.5, adductors: 0.5 }],
  [['kniebeuge', 'squat', 'ausfallschritt', 'lunge', 'step up', 'bulgar', 'split squat'], { quads: 1, glutes: 1, adductors: 0.5 }],
  [['jump', 'sprung', 'sprünge'], { quads: 1, glutes: 0.5, calves: 0.5 }],

  // Rücken
  [['klimmz', 'pull up', 'pullup', 'chin up', 'chinup', 'latzug', 'lat pull', 'pulldown', 'pull down'],
   { lats: 1, upper_back: 0.5, biceps: 0.5 }],
  [['pullover'], { lats: 1, chest: 0.5 }],
  [['shrug', 'nackenheben', 'trapez'], { upper_back: 1 }],
  [['rudern', ' row'], { upper_back: 1, lats: 1, biceps: 0.5, delts_rear: 0.5 }],

  // Brust
  [['butterfly', 'fliegende', ' fly', 'flys', 'flyes', 'cable cross', 'crossover', 'pec deck'], { chest: 1, delts_front: 0.5 }],
  [['bankdrücken', 'bench', 'brustpresse', 'chest press', 'incline press', 'decline press', 'schrägbank',
    'liegestütz', 'push up', 'pushup'], { chest: 1, triceps: 0.5, delts_front: 0.5 }]
];

function _matchMuscleKeywords(text) {
  const n = _normName(text);
  for (const [keys, muscles] of MUSCLE_KEYWORDS) {
    if (keys.some(k => n.includes(k))) return muscles;
  }
  return null;
}

// Wenn weder Name noch Kategoriename etwas hergeben: grobe Zuordnung der
// Standard-Kategorie. Cardio und Dehnen zahlen bewusst nicht ein.
const CATEGORY_MUSCLES = {
  'Brust':     { chest: 1, triceps: 0.5, delts_front: 0.5 },
  'Rücken':    { lats: 1, upper_back: 1, biceps: 0.5 },
  'Schultern': { delts_front: 1, delts_side: 1 },
  'Arme':      { biceps: 1, triceps: 1 },
  'Beine':     { quads: 1, glutes: 0.5, hamstrings: 0.5 },
  'Core':      { abs: 1 }
};

/* Vom Nutzer gesetzte Zuordnung einer (eigenen) Kategorie.
   Liegt in db.settings und wandert damit über profiles.settings in die Cloud. */
function getCategoryMuscles(category) {
  const map = (db.settings && db.settings.categoryMuscles) || {};
  const m = normalizeMuscleMap(map[category]);
  return Object.keys(m).length ? m : null;
}

function setCategoryMuscles(category, muscles) {
  if (!db.settings) db.settings = {};
  if (!db.settings.categoryMuscles) db.settings.categoryMuscles = {};
  if (muscles && Object.keys(muscles).length) {
    db.settings.categoryMuscles[category] = muscles;
  } else {
    delete db.settings.categoryMuscles[category];
  }
  save();
}

// Eine umbenannte Kategorie darf ihre Zuordnung nicht verlieren.
function renameCategoryMuscles(oldName, newName) {
  const map = db.settings && db.settings.categoryMuscles;
  if (!map || !map[oldName] || oldName === newName) return;
  map[newName] = map[oldName];
  delete map[oldName];
}

// Was die App ohne Zutun des Nutzers vermutet: Name, dann Kategoriename
// (fängt eigene Kategorien wie "Trizeps" oder "Rear Delts"), dann Standard-Kategorie.
function guessExerciseMuscles(ex) {
  if (!ex) return {};
  return _matchMuscleKeywords(ex.name)
      || _matchMuscleKeywords(ex.category)
      || CATEGORY_MUSCLES[ex.category]
      || {};
}

/* Die Muskelanteile einer Übung.

   Rangfolge: Ausdrückliches schlägt Geratenes.
     1. Zuordnung an dieser Übung          (der Nutzer meinte genau sie)
     2. Zuordnung ihrer Kategorie          (der Nutzer hat die Kategorie zugeordnet)
     3. Erkennung aus Name / Kategoriename / Standard-Kategorie */
function getExerciseMuscles(ex) {
  if (!ex) return {};
  const guess = guessExerciseMuscles(ex);

  const flags = ex.id ? (db.exerciseFlags || {})[ex.id] : null;
  if (flags && flags.muscles && typeof flags.muscles === 'object') {
    const own = normalizeMuscleMap(flags.muscles, guess);
    if (Object.keys(own).length) return own;
  }

  const fromCategory = getCategoryMuscles(ex.category);
  if (fromCategory) return fromCategory;

  return guess;
}

// Die Übung hinter einem Log-Eintrag — auch für frei eingetragene Übungen.
function _entryExercise(e) {
  if (!e) return null;
  if (e.isCustom) return { id: null, name: e.customName, category: e.customCategory };
  return getEx(e.exId);
}

function _isStrengthEntry(e) {
  return typeof getEntryType !== 'function' || getEntryType(e) === 'strength';
}

function _workSetCount(e) {
  return (e.sets || []).filter(s => s.type !== 'W').length;
}

/* Gewichtete Arbeitssätze je Muskel im Zeitraum [since, until).
   Gemeinsame Grundlage für Karte und Wochenvolumen. */
function getMuscleSets(since, until = Infinity) {
  const sets = {};
  MUSCLE_IDS.forEach(id => { sets[id] = 0; });
  (db.workouts || []).forEach(w => {
    const ts = w.startTime || w.date;
    if (!ts || ts < since || ts >= until) return;
    (w.exercises || []).forEach(e => {
      if (!_isStrengthEntry(e)) return;
      const n = _workSetCount(e);
      if (!n) return;
      Object.entries(getExerciseMuscles(_entryExercise(e))).forEach(([mid, weight]) => {
        if (sets[mid] !== undefined) sets[mid] += n * weight;
      });
    });
  });
  return sets;
}

// Gewichtete Arbeitssätze je Einzelmuskel im Zeitraum — für die Aufschlüsselung
// unter einer Gruppe ("davon Brachialis 3 Sätze").
function getSpecificMuscleSets(since, until = Infinity) {
  const sets = {};
  (db.workouts || []).forEach(w => {
    const ts = w.startTime || w.date;
    if (!ts || ts < since || ts >= until) return;
    (w.exercises || []).forEach(e => {
      if (!_isStrengthEntry(e)) return;
      const n = _workSetCount(e);
      if (!n) return;
      Object.entries(getExerciseSpecificMuscles(_entryExercise(e))).forEach(([id, weight]) => {
        sets[id] = (sets[id] || 0) + n * weight;
      });
    });
  });
  return sets;
}

/* Übungen, die auf der Karte nirgends einzahlen. Cardio und Mobility zählen
   nicht dazu — die sollen bewusst nicht auf die Muskelkarte einzahlen. */
function getUnmappedExercises() {
  return (db.exercises || [])
    .filter(ex => !(typeof isArchivedEx === 'function' && isArchivedEx(ex.id)))
    .filter(ex => typeof getExerciseDomain !== 'function' || getExerciseDomain(ex) === DOMAIN_GYM)
    .filter(ex => {
      const type = (typeof getCatType === 'function') ? getCatType(ex.category) : 'strength';
      if (type === 'cardio' || type === 'stretch') return false;
      return Object.keys(getExerciseMuscles(ex)).length === 0;
    });
}

function setExerciseMuscles(exId, muscles) {
  if (!db.exerciseFlags) db.exerciseFlags = {};
  db.exerciseFlags[exId] = Object.assign({}, db.exerciseFlags[exId], { muscles: muscles || undefined });
  save();
}

/* ---------------------------------------------
   FREQUENZ — wie oft wird eine Muskelgruppe getroffen?

   Fenster von 14 Tagen, auf die Woche heruntergerechnet. Ein 7-Tage-Fenster
   wäre zu zappelig: eine einzige verpasste Einheit färbte die halbe Karte grau.
   --------------------------------------------- */
const MUSCLE_FREQ_WINDOW_DAYS = 14;
const MUSCLE_FREQ_TARGET = 2;          // Einheiten pro Woche und Muskel

function getMuscleFrequency(windowDays = MUSCLE_FREQ_WINDOW_DAYS) {
  const since = Date.now() - windowDays * 86400000;
  const weeks = windowDays / 7;

  const perDay = {};     // dayKey -> muscleId -> gewichtete Sätze
  const sets = {};       // muscleId -> gewichtete Sätze gesamt
  MUSCLE_IDS.forEach(id => { sets[id] = 0; });

  (db.workouts || []).forEach(w => {
    const ts = w.startTime || w.date;
    if (!ts || ts < since) return;
    const dayKey = new Date(ts).toDateString();
    const day = perDay[dayKey] || (perDay[dayKey] = {});

    (w.exercises || []).forEach(e => {
      if (!_isStrengthEntry(e)) return;
      const n = _workSetCount(e);
      if (!n) return;
      Object.entries(getExerciseMuscles(_entryExercise(e))).forEach(([mid, weight]) => {
        if (sets[mid] === undefined) return;
        sets[mid] += n * weight;
        day[mid] = (day[mid] || 0) + n * weight;
      });
    });
  });

  const out = {};
  MUSCLE_IDS.forEach(id => {
    const days = Object.values(perDay).filter(d => (d[id] || 0) >= MUSCLE_SESSION_MIN_SETS).length;
    const perWeek = days / weeks;
    out[id] = {
      sessionsPerWeek: perWeek,
      setsPerWeek: sets[id] / weeks,
      // 0..1 gemessen am Ziel; 5 Stufen für die Farbskala
      ratio: Math.min(1, perWeek / MUSCLE_FREQ_TARGET),
      step: Math.round(Math.min(1, perWeek / MUSCLE_FREQ_TARGET) * 4)
    };
  });
  return out;
}

/* ---------------------------------------------
   KRAFTENTWICKLUNG — wo wächst tatsächlich etwas?

   Vergleicht den besten geschätzten 1RM (Epley) der letzten 4 Wochen mit dem
   der 4 Wochen davor. Nur Übungen, die primär auf den Muskel gehen, zählen —
   sonst verwässerte jede Bankdrück-Steigerung auch den Trizeps-Wert.
   --------------------------------------------- */
const MUSCLE_GROWTH_WINDOW_DAYS = 28;

function getMuscleStrengthChange(windowDays = MUSCLE_GROWTH_WINDOW_DAYS) {
  const now = Date.now();
  const recentFrom = now - windowDays * 86400000;
  const priorFrom  = now - windowDays * 2 * 86400000;

  // Bester e1RM je Übung, getrennt nach Zeitfenster
  const best = {};  // key -> { recent, prior, sets, ex }
  (db.workouts || []).forEach(w => {
    const ts = w.startTime || w.date;
    if (!ts || ts < priorFrom) return;
    const bucket = ts >= recentFrom ? 'recent' : 'prior';

    (w.exercises || []).forEach(e => {
      if (!_isStrengthEntry(e)) return;
      const e1rm = (typeof _bestE1rm === 'function') ? _bestE1rm(e.sets) : 0;
      if (!e1rm) return;
      const ex = _entryExercise(e);
      if (!ex) return;
      const key = e.isCustom ? 'custom:' + _normName(e.customName) : e.exId;
      if (!best[key]) best[key] = { recent: 0, prior: 0, sets: 0, ex };
      if (e1rm > best[key][bucket]) best[key][bucket] = e1rm;
      best[key].sets += _workSetCount(e);
    });
  });

  const acc = {};
  MUSCLE_IDS.forEach(id => { acc[id] = { sum: 0, weight: 0, exercises: 0 }; });

  Object.values(best).forEach(b => {
    if (!b.recent || !b.prior) return;          // ohne beide Fenster kein Vergleich
    const pct = ((b.recent - b.prior) / b.prior) * 100;
    Object.entries(getExerciseMuscles(b.ex)).forEach(([mid, weight]) => {
      if (!acc[mid] || weight < MUSCLE_WEIGHT_PRIMARY) return;   // nur primäre Zuordnung
      acc[mid].sum += pct * b.sets;
      acc[mid].weight += b.sets;
      acc[mid].exercises++;
    });
  });

  const out = {};
  MUSCLE_IDS.forEach(id => {
    const a = acc[id];
    out[id] = a.weight > 0
      ? { pct: a.sum / a.weight, exercises: a.exercises, hasData: true }
      : { pct: 0, exercises: 0, hasData: false };
  });
  return out;
}

window.MUSCLES                  = MUSCLES;
window.MUSCLE_IDS               = MUSCLE_IDS;
window.muscleLabel              = muscleLabel;
window.getExerciseMuscles       = getExerciseMuscles;
window.getCategoryMuscles       = getCategoryMuscles;
window.setCategoryMuscles       = setCategoryMuscles;
window.renameCategoryMuscles    = renameCategoryMuscles;
window.getUnmappedExercises     = getUnmappedExercises;
window.setExerciseMuscles       = setExerciseMuscles;
window.getMuscleFrequency       = getMuscleFrequency;
window.getMuscleStrengthChange  = getMuscleStrengthChange;
window.getMuscleSets            = getMuscleSets;
window.guessExerciseMuscles     = guessExerciseMuscles;
window.normalizeMuscleMap       = normalizeMuscleMap;
window.normalizeMuscleSelection = normalizeMuscleSelection;
window.getSpecificMuscleSets    = getSpecificMuscleSets;
window.getExerciseSpecificMuscles = getExerciseSpecificMuscles;
window.MUSCLE_FREQ_TARGET       = MUSCLE_FREQ_TARGET;

/* =============================================
   KÖRPERGRAFIK

   Eine Körperhälfte wird gezeichnet und für die Gegenseite gespiegelt: das hält
   die Pfade kurz und die Figur garantiert symmetrisch. Jede Region trägt
   data-m="<muskelId>", damit beide Hälften in einem Zug eingefärbt werden.
   ============================================= */

// Sequenziell (Frequenz): EINE Farbe, monoton in der Helligkeit. Auf dunklem
// Grund läuft die Rampe von "nah an der Oberfläche" (nicht trainiert) zu hell.
const MUSCLE_RAMP_DARK  = ['#1c1c20', '#38441a', '#5c7523', '#8fb62b', '#c8f135'];
const MUSCLE_RAMP_LIGHT = ['#ececee', '#dbe9b4', '#b6d071', '#8ab434', '#4e7d00'];

// Divergierend (Kraftentwicklung): zwei Pole + neutraler grauer Mittelpunkt.
// Lime/Rot ist das Markenpaar der App und besteht die Farbsehschwächen-Prüfung
// (ΔE 22,3 dunkel / 11,5 hell bei Deuteranopie, Ziel ≥ 8).
const MUSCLE_DIVERGING = {
  dark:  { pos: '#c8f135', mid: '#383835', neg: '#ff4d4d' },
  light: { pos: '#4e7d00', mid: '#d4d4d8', neg: '#cc2200' }
};

function _isLightMode() {
  return typeof document !== 'undefined' && document.body && document.body.classList.contains('light-mode');
}

function muscleRampColor(step) {
  const ramp = _isLightMode() ? MUSCLE_RAMP_LIGHT : MUSCLE_RAMP_DARK;
  return ramp[Math.max(0, Math.min(ramp.length - 1, step | 0))];
}

/* Farbe für eine prozentuale Kraftveränderung. ±10 % ist der Anschlag — darüber
   hinaus wird nicht weiter gesättigt, sonst dominiert ein einzelner Ausreißer. */
function muscleDivergingColor(pct, hasData) {
  const c = MUSCLE_DIVERGING[_isLightMode() ? 'light' : 'dark'];
  if (!hasData) return _isLightMode() ? '#ececee' : '#1c1c20';
  const t = Math.max(-1, Math.min(1, (pct || 0) / 10));
  if (Math.abs(t) < 0.08) return c.mid;
  return _mixHex(c.mid, t > 0 ? c.pos : c.neg, Math.abs(t));
}

function _mixHex(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [ar, ag, ab] = p(a), [br, bg, bb] = p(b);
  const m = (x, y) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${m(ar, br)}${m(ag, bg)}${m(ab, bb)}`;
}

/* =============================================
   ZUORDNUNG: anatomische Region -> Muskelgruppe

   Die Grafik (js/bodyPaths.js) kennt 89 einzelne Regionen, die App rechnet mit
   16 Gruppen. Hier wird beides verbunden. Regionen, die nicht auftauchen —
   Kopf, Hände, Füße, Knie, Wirbelsäule — bleiben dauerhaft neutral eingefärbt;
   sie sind keine trainierbaren Gruppen und dürfen nicht so aussehen.
   ============================================= */
const REGION_TO_MUSCLE = {};
const _mapRegions = (muscleId, ids) => ids.forEach(id => { REGION_TO_MUSCLE[id] = muscleId; });

_mapRegions('chest', ['chest-upper-left', 'chest-upper-right', 'chest-lower-left', 'chest-lower-right']);
_mapRegions('delts_front', ['shoulder-front-left', 'shoulder-front-right']);
_mapRegions('delts_side',  ['shoulder-side-left', 'shoulder-side-right']);
_mapRegions('delts_rear',  ['deltoid-rear-left', 'deltoid-rear-right']);
_mapRegions('biceps', ['biceps-left', 'biceps-right']);
_mapRegions('triceps', ['triceps-long-left', 'triceps-long-right', 'triceps-lateral-left', 'triceps-lateral-right']);
_mapRegions('forearms', ['forearm-left', 'forearm-right',
                         'forearm-flexors-left', 'forearm-flexors-right',
                         'forearm-extensors-left', 'forearm-extensors-right']);
// Serratus und Obliques laufen bei den Bauchübungen mit.
_mapRegions('abs', ['abs-upper-left', 'abs-upper-right', 'abs-lower-left', 'abs-lower-right',
                    'obliques-left', 'obliques-right',
                    'serratus-anterior-left', 'serratus-anterior-right']);
_mapRegions('lats', ['lats-upper-left', 'lats-upper-right', 'lats-mid-left', 'lats-mid-right',
                     'lats-lower-left', 'lats-lower-right']);
// Oberer Rücken = Trapez (oben, mittel, unten) samt der Rhomboiden darunter.
_mapRegions('upper_back', ['traps-upper-left', 'traps-upper-right', 'traps-mid-left', 'traps-mid-right',
                           'traps-lower-left', 'traps-lower-right']);
_mapRegions('lower_back', ['lower-back-erectors-left', 'lower-back-erectors-right',
                           'lower-back-ql-left', 'lower-back-ql-right']);
// Hüftbeuger laufen bei Kniebeugen und Beinpresse mit.
_mapRegions('quads', ['quads-left', 'quads-right', 'hip-flexor-left', 'hip-flexor-right']);
_mapRegions('adductors', ['adductors-left', 'adductors-right']);
_mapRegions('glutes', ['gluteus-maximus-left', 'gluteus-maximus-right',
                       'gluteus-medius-left', 'gluteus-medius-right']);
_mapRegions('hamstrings', ['hamstrings-medial-left', 'hamstrings-medial-right',
                           'hamstrings-lateral-left', 'hamstrings-lateral-right']);
// Schienbein gehört sichtbar zum Unterschenkel.
_mapRegions('calves', ['calves-gastroc-medial-left', 'calves-gastroc-medial-right',
                       'calves-gastroc-lateral-left', 'calves-gastroc-lateral-right',
                       'calves-soleus-left', 'calves-soleus-right',
                       'tibialis-anterior-left', 'tibialis-anterior-right']);

// Farbe für Regionen ohne Muskelgruppe (Kopf, Hände, Füße, Knie, Wirbelsäule).
function _neutralRegionColor() {
  return _isLightMode() ? '#e4e4e7' : '#232327';
}

/* Erzeugt eine Ansicht. `colorFor(muscleId)` liefert die Füllfarbe,
   `titleFor(muscleId)` den Tooltip-Text. */
function buildBodySvg(view, colorFor, titleFor) {
  const paths = view === 'back' ? BODY_PATHS_BACK : BODY_PATHS_FRONT;
  const en = (typeof lang !== 'undefined' && lang === 'en');

  const regions = paths.map(r => {
    const muscle = REGION_TO_MUSCLE[r.id];
    if (!muscle) {
      return `<path class="body-region-inert" d="${r.d}" fill="${_neutralRegionColor()}"/>`;
    }
    return `<path class="muscle-region" data-m="${muscle}" d="${r.d}" fill="${colorFor(muscle)}">` +
           `<title>${titleFor(muscle)}</title></path>`;
  }).join('');

  return `
    <svg viewBox="${BODY_VIEWBOX[view] || BODY_VIEWBOX.front}" class="body-map-svg" role="img"
         aria-label="${view === 'front'
            ? (en ? 'Front view muscle map' : 'Muskelkarte Vorderansicht')
            : (en ? 'Back view muscle map'  : 'Muskelkarte Rückansicht')}">
      ${regions}
    </svg>`;
}

window.buildBodySvg          = buildBodySvg;
window.REGION_TO_MUSCLE      = REGION_TO_MUSCLE;
window.muscleRampColor       = muscleRampColor;
window.muscleDivergingColor  = muscleDivergingColor;

/* =============================================
   ANSICHT "MUSKELN" in der Progress-Abteilung
   ============================================= */

function getMuscleMapMode() {
  const v = (db.settings && db.settings.muscleMapMode) || 'frequency';
  return v === 'growth' ? 'growth' : 'frequency';
}

function setMuscleMapMode(mode) {
  if (!db.settings) db.settings = {};
  db.settings.muscleMapMode = mode === 'growth' ? 'growth' : 'frequency';
  save();
  renderMuscleMap();
  if (typeof haptic === 'function') haptic('light');
}

function _fmtNum(n, digits = 1) {
  const v = Number(n) || 0;
  const s = v.toFixed(digits).replace('.', (typeof lang !== 'undefined' && lang === 'en') ? '.' : ',');
  return s.replace(/[.,]0$/, '');
}

function renderMuscleMap() {
  const host = document.getElementById('muscleMapSection');
  if (!host) return;
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const mode = getMuscleMapMode();

  const freq   = getMuscleFrequency();
  const growth = getMuscleStrengthChange();

  // Aufschlüsselung nach Einzelmuskeln (nur wo welche zugeordnet sind),
  // im selben 14-Tage-Fenster wie die Frequenz, pro Woche.
  const specificByGroup = {};
  const specSets = getSpecificMuscleSets(Date.now() - MUSCLE_FREQ_WINDOW_DAYS * 86400000);
  Object.entries(specSets).forEach(([id, n]) => {
    const g = typeof muscleGroupOf === 'function' ? muscleGroupOf(id) : null;
    if (g && n > 0) (specificByGroup[g] = specificByGroup[g] || []).push([id, n / (MUSCLE_FREQ_WINDOW_DAYS / 7)]);
  });

  const colorFor = mode === 'frequency'
    ? (mid => muscleRampColor(freq[mid] ? freq[mid].step : 0))
    : (mid => muscleDivergingColor(growth[mid] ? growth[mid].pct : 0, growth[mid] && growth[mid].hasData));

  const titleFor = mid => {
    const label = muscleLabel(mid);
    if (mode === 'frequency') {
      const f = freq[mid];
      return `${label}: ${_fmtNum(f ? f.sessionsPerWeek : 0)}× ${en ? 'per week' : 'pro Woche'}`;
    }
    const g = growth[mid];
    if (!g || !g.hasData) return `${label}: ${en ? 'not enough data' : 'zu wenig Daten'}`;
    return `${label}: ${g.pct >= 0 ? '+' : ''}${_fmtNum(g.pct)} %`;
  };

  // Legende — die Farbe allein darf die Aussage nie tragen.
  const legend = mode === 'frequency'
    ? `<div class="muscle-legend">
         <span class="muscle-legend-label">${en ? 'rarely' : 'selten'}</span>
         ${[0,1,2,3,4].map(i => `<span class="muscle-legend-swatch" style="background:${muscleRampColor(i)};"></span>`).join('')}
         <span class="muscle-legend-label">${en ? `${MUSCLE_FREQ_TARGET}×/week` : `${MUSCLE_FREQ_TARGET}×/Woche`}</span>
       </div>`
    : `<div class="muscle-legend">
         <span class="muscle-legend-label">−10 %</span>
         ${[-10,-5,0,5,10].map(v => `<span class="muscle-legend-swatch" style="background:${muscleDivergingColor(v, true)};"></span>`).join('')}
         <span class="muscle-legend-label">+10 %</span>
       </div>`;

  // Rangliste: die Zahl steht schwarz auf weiss da, nicht nur als Farbe.
  const rows = MUSCLE_IDS
    .map(mid => ({ mid, f: freq[mid], g: growth[mid] }))
    .sort((a, b) => mode === 'frequency'
      ? a.f.sessionsPerWeek - b.f.sessionsPerWeek          // Vernachlässigtes zuerst
      : (b.g.hasData ? b.g.pct : -Infinity) - (a.g.hasData ? a.g.pct : -Infinity))
    .map(({ mid, f, g }) => {
      const swatch = `<span class="muscle-legend-swatch" style="background:${colorFor(mid)};"></span>`;
      let value, note = '';
      if (mode === 'frequency') {
        value = `${_fmtNum(f.sessionsPerWeek)}×`;
        note = `${_fmtNum(f.setsPerWeek, 1)} ${en ? 'sets/wk' : 'Sätze/Wo'}`;
        if (f.sessionsPerWeek === 0 && f.setsPerWeek === 0) note = en ? 'not trained' : 'nicht trainiert';
      } else if (g.hasData) {
        value = `${g.pct >= 0 ? '+' : ''}${_fmtNum(g.pct)} %`;
        note = `${g.exercises} ${en ? 'exercises' : 'Übungen'}`;
      } else {
        value = '–';
        note = en ? 'not enough data' : 'zu wenig Daten';
      }
      const below = mode === 'frequency' && f.setsPerWeek > 0 && f.sessionsPerWeek < MUSCLE_FREQ_TARGET;
      const missing = mode === 'frequency' && f.sessionsPerWeek === 0 && f.setsPerWeek === 0;
      return `<div class="muscle-row">
          <div class="muscle-row-name">${swatch}<span>${muscleLabel(mid)}${(mode === 'frequency' && specificByGroup[mid])
            ? `<span class="muscle-row-detail">${specificByGroup[mid].sort((a, b) => b[1] - a[1])
                .map(([id, n]) => `${_escMp(specificMuscleLabel(id))} ${_fmtNum(n, 1)}`).join(' · ')} ${en ? 'sets/wk' : 'Sätze/Wo'}</span>`
            : ''}</span></div>
          <div class="muscle-row-val${missing ? ' muscle-row-missing' : (below ? ' muscle-row-below' : '')}">${value}<span class="muscle-row-note">${note}</span></div>
        </div>`;
    }).join('');

  const hint = mode === 'frequency'
    ? (en ? `Sessions per week per muscle, averaged over the last 14 days. Target: ${MUSCLE_FREQ_TARGET}× per week.`
          : `Einheiten pro Woche und Muskel, gemittelt über 14 Tage. Ziel: ${MUSCLE_FREQ_TARGET}× pro Woche.`)
    : (en ? 'Change in estimated 1RM: last 4 weeks against the 4 weeks before.'
          : 'Veränderung des geschätzten 1RM: letzte 4 Wochen gegen die 4 Wochen davor.');

  /* Nicht zugeordnete Übungen sichtbar machen. Ohne diesen Hinweis bliebe die
     Lücke unbemerkt: die Übung wird geloggt, zählt im Volumen — und die Karte
     behauptet still, die Muskelgruppe werde nicht trainiert. */
  const unmapped = getUnmappedExercises();
  const unmappedHtml = unmapped.length ? `
    <div class="muscle-unmapped">
      <div class="muscle-unmapped-text">
        ⚠️ ${en
          ? `${unmapped.length} exercise${unmapped.length > 1 ? 's are' : ' is'} not assigned to a muscle group and ${unmapped.length > 1 ? 'do' : 'does'} not count on this map.`
          : `${unmapped.length} ${unmapped.length > 1 ? 'Übungen zählen' : 'Übung zählt'} auf dieser Karte nicht mit — noch keiner Muskelgruppe zugeordnet.`}
        <div style="color:var(--muted);margin-top:3px;font-size:11.5px;">${unmapped.slice(0, 4).map(e => e.name).join(', ')}${unmapped.length > 4 ? ' …' : ''}</div>
      </div>
      <button class="close-btn insight-row-btn" onclick="openCategoryManager()">${en ? 'Assign' : 'Zuordnen'}</button>
    </div>` : '';

  host.innerHTML = unmappedHtml + `
    <div class="muscle-mode-tabs">
      <button class="muscle-mode-tab ${mode === 'frequency' ? 'active' : ''}" onclick="setMuscleMapMode('frequency')">${en ? 'Frequency' : 'Frequenz'}</button>
      <button class="muscle-mode-tab ${mode === 'growth' ? 'active' : ''}" onclick="setMuscleMapMode('growth')">${en ? 'Strength' : 'Kraft'}</button>
    </div>

    <div class="card muscle-map-card">
      <div class="muscle-bodies">
        ${buildBodySvg('front', colorFor, titleFor)}
        ${buildBodySvg('back',  colorFor, titleFor)}
      </div>
      <div class="muscle-view-labels">
        <span>${en ? 'Front' : 'Vorne'}</span><span>${en ? 'Back' : 'Hinten'}</span>
      </div>
      ${legend}
    </div>

    <div class="muscle-hint">${hint}</div>
    <div class="muscle-rows">${rows}</div>`;
}

window.renderMuscleMap   = renderMuscleMap;
window.getMuscleMapMode  = getMuscleMapMode;
window.setMuscleMapMode  = setMuscleMapMode;

/* =============================================
   MUSKEL-AUSWAHL (Kategorie-Editor und Übungs-Editor)

   Zwei Ebenen in einem Bedienelement:
     - die 16 Gruppen als Umschalter (aus -> primär -> sekundär -> aus)
     - darunter eine Suche für Einzelmuskeln aus dem Katalog. Was der Katalog
       nicht kennt, kann als eigener Muskel angelegt werden — mit Pflicht-
       Obergruppe, damit er auf der Karte immer mitzählt.
   Das Eingabefeld wird nie neu gezeichnet, sonst verlöre es beim Tippen den Fokus.
   ============================================= */

// Arbeitsstand, während ein Editor offen ist: { gruppenId | m_… | c_… : Gewicht }
let _musclePickerState = {};

function _cycleMuscleWeight(w) {
  if (!w) return 1;          // aus  -> primär
  if (w === 1) return 0.5;   // primär -> sekundär
  return 0;                  // sekundär -> aus
}

function _muscleWeightLabel(w) {
  const en = (typeof lang !== 'undefined' && lang === 'en');
  if (w === 1) return en ? 'primary' : 'primär';
  if (w === 0.5) return en ? 'secondary' : 'sekundär';
  return '';
}

function _escMp(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _mpWeightClass(w) {
  return w === 1 ? ' mp-primary' : (w === 0.5 ? ' mp-secondary' : '');
}

function renderMusclePicker(hostId) {
  const host = document.getElementById(hostId);
  if (!host) return;
  const en = (typeof lang !== 'undefined' && lang === 'en');

  if (!host.querySelector('.mp-search-input')) {
    host.innerHTML = `
      <div class="mp-groups"></div>
      <div class="mp-specific"></div>
      <div class="mp-search">
        <input type="text" class="form-input mp-search-input" autocomplete="off" autocapitalize="off" spellcheck="false"
               placeholder="${en ? 'Add a specific muscle, e.g. brachialis' : 'Bestimmten Muskel hinzufügen, z.B. Brachialis'}">
        <div class="mp-suggest"></div>
      </div>
      <div class="muscle-pick-hint">${en
        ? 'Tap once for primary, twice for secondary (counts half), a third time to clear. Specific muscles count toward their group.'
        : 'Einmal tippen = primär, zweimal = sekundär (zählt halb), dreimal = aus. Einzelmuskeln zählen für ihre Gruppe mit.'}</div>`;
    const input = host.querySelector('.mp-search-input');
    input.addEventListener('input', () => _renderMuscleSuggest(hostId));
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const first = host.querySelector('.mp-suggest [data-mp-add]');
        if (first) first.click();
      }
    });
    host.addEventListener('click', ev => _onMusclePickerClick(ev, hostId));
  }

  // Gruppen
  const via = {};   // Gruppe -> Namen der Einzelmuskeln, die sie treffen
  Object.keys(_musclePickerState).forEach(id => {
    if (MUSCLE_IDS.includes(id)) return;
    const g = muscleGroupOf(id);
    if (g) (via[g] = via[g] || []).push(specificMuscleLabel(id));
  });
  host.querySelector('.mp-groups').innerHTML = MUSCLE_IDS.map(mid => {
    const w = _musclePickerState[mid] || 0;
    let cls = _mpWeightClass(w);
    let sub = _muscleWeightLabel(w);
    if (!w && via[mid]) { cls = ' mp-via'; sub = (en ? 'via ' : 'über ') + via[mid][0] + (via[mid].length > 1 ? ' …' : ''); }
    return `<button type="button" class="muscle-pick${cls}" data-mp-toggle="${mid}">
              ${_escMp(muscleLabel(mid))}${sub ? `<span class="muscle-pick-sub">${_escMp(sub)}</span>` : ''}
            </button>`;
  }).join('');

  // Einzelmuskeln
  const specific = Object.keys(_musclePickerState).filter(id => !MUSCLE_IDS.includes(id));
  host.querySelector('.mp-specific').innerHTML = specific.map(id => {
    const w = _musclePickerState[id];
    return `<button type="button" class="muscle-pick mp-specific-chip${_mpWeightClass(w)}" data-mp-toggle="${_escMp(id)}">
              ${_escMp(specificMuscleLabel(id))}
              <span class="muscle-pick-sub">${_escMp(_muscleWeightLabel(w))} · ${_escMp(muscleLabel(muscleGroupOf(id)))}</span>
            </button>`;
  }).join('');
}

function _renderMuscleSuggest(hostId) {
  const host = document.getElementById(hostId);
  if (!host) return;
  const box = host.querySelector('.mp-suggest');
  const input = host.querySelector('.mp-search-input');
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const q = (input.value || '').trim();
  if (!q) { box.innerHTML = ''; return; }

  const hits = searchMuscles(q, 6);
  const rows = hits.map(h => {
    const isGroup = h.kind === 'group';
    const label = isGroup ? muscleLabel(h.id) : specificMuscleLabel(h.id);
    const meta = isGroup ? (en ? 'muscle group' : 'Muskelgruppe')
                         : muscleLabel(h.group) + (h.kind === 'custom' ? (en ? ' · own' : ' · eigener') : '');
    const latin = h.kind === 'catalog' ? (MUSCLE_CATALOG.find(m => m.id === h.id) || {}).la : '';
    const on = _musclePickerState[h.id] ? ' mp-suggest-on' : '';
    return `<button type="button" class="mp-suggest-item${on}" data-mp-add="${_escMp(h.id)}">
              <span class="mp-suggest-name">${_escMp(label)}</span>
              <span class="mp-suggest-meta">${_escMp(meta)}${latin && latin !== label ? ' · ' + _escMp(latin) : ''}</span>
            </button>`;
  });

  // Eigener Muskel: nur wenn nichts genau passt — sonst entstünden Duplikate.
  if (q.length >= 3 && !hits.some(h => h.exact)) {
    const guess = hits.length ? hits[0].group : '';
    rows.push(`<div class="mp-create">
      <div class="mp-create-title">${en ? `Create “${_escMp(q)}” as your own muscle` : `„${_escMp(q)}“ als eigenen Muskel anlegen`}</div>
      <div class="mp-create-row">
        <select class="form-input mp-create-group">
          <option value="">${en ? 'Belongs to group …' : 'Gehört zur Gruppe …'}</option>
          ${MUSCLE_IDS.map(id => `<option value="${id}"${id === guess ? ' selected' : ''}>${_escMp(muscleLabel(id))}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-secondary btn-sm" data-mp-create="1">${en ? 'Create' : 'Anlegen'}</button>
      </div>
    </div>`);
  }
  box.innerHTML = rows.join('');
}

function _onMusclePickerClick(ev, hostId) {
  const host = document.getElementById(hostId);
  const el = ev.target.closest('[data-mp-toggle],[data-mp-add],[data-mp-create]');
  if (!el || !host) return;
  const input = host.querySelector('.mp-search-input');

  if (el.dataset.mpToggle) {
    const id = el.dataset.mpToggle;
    _musclePickerState[id] = _cycleMuscleWeight(_musclePickerState[id] || 0);
    if (!_musclePickerState[id]) delete _musclePickerState[id];
  } else if (el.dataset.mpAdd) {
    const id = el.dataset.mpAdd;
    if (!_musclePickerState[id]) _musclePickerState[id] = 1;
    input.value = '';
    _renderMuscleSuggest(hostId);
  } else if (el.dataset.mpCreate) {
    const sel = host.querySelector('.mp-create-group');
    const group = sel ? sel.value : '';
    if (!group) {
      if (sel) { sel.classList.add('mp-create-missing'); sel.focus(); }
      return;
    }
    const entry = addCustomMuscle(input.value, group);
    if (!entry) return;
    _musclePickerState[entry.id] = 1;
    input.value = '';
    _renderMuscleSuggest(hostId);
  }
  renderMusclePicker(hostId);
  if (typeof haptic === 'function') haptic('light');
}

// Für ältere Aufrufer (onclick im HTML) weiterhin vorhanden.
function toggleMusclePick(mid, hostId) {
  _musclePickerState[mid] = _cycleMuscleWeight(_musclePickerState[mid] || 0);
  if (!_musclePickerState[mid]) delete _musclePickerState[mid];
  renderMusclePicker(hostId);
}

function initMusclePicker(hostId, current, hint) {
  _musclePickerState = normalizeMuscleSelection(current || {}, hint);
  const host = document.getElementById(hostId);
  if (host) {
    const input = host.querySelector('.mp-search-input');
    if (input) { input.value = ''; _renderMuscleSuggest(hostId); }
  }
  renderMusclePicker(hostId);
}

function getMusclePickerValue() {
  return Object.assign({}, _musclePickerState);
}

window.renderMusclePicker = renderMusclePicker;
window.toggleMusclePick   = toggleMusclePick;
window.initMusclePicker   = initMusclePicker;
window.getMusclePickerValue = getMusclePickerValue;
