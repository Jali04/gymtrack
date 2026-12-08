/* =============================================
   GYMTRACK — MUSKELKATALOG

   Die feine Ebene unter den 16 Muskelgruppen (js/muscles.js): alle Muskeln,
   die man gezielt trainieren kann und die einen gängigen Namen haben. Jeder
   Katalogmuskel gehört fest zu genau einer Gruppe — was auf ihn einzahlt,
   zählt automatisch auch für die Gruppe.

   Beim Zuordnen tippt der Nutzer einen Namen. searchMuscles() findet den
   passenden Eintrag über deutsche, englische und lateinische Namen samt
   Umgangssprache und verzeiht Tippfehler. So entstehen keine Duplikate wie
   "Rear Delts" neben "hintere Schulter".

   Was der Katalog nicht kennt, legt der Nutzer als eigenen Muskel an
   (db.settings.customMuscles). Eine Obergruppe ist dabei Pflicht, sonst
   würde der Muskel auf der Karte still durchfallen.

   Ids: Katalog = "m_…", eigene = "c_…". Gruppen-Ids haben kein Präfix.
   ============================================= */

// [id, Gruppe, Deutsch, Englisch, Latein, weitere Namen …]
const _CATALOG_ROWS = [
  // Brust
  ['m_pec_major',      'chest', 'Großer Brustmuskel', 'Pectoralis major', 'Musculus pectoralis major', 'pecs', 'pec', 'brustmuskel'],
  ['m_pec_upper',      'chest', 'Obere Brust', 'Upper chest', 'Pars clavicularis', 'clavicular head', 'schlüsselbeinanteil', 'obere brustmuskulatur'],
  ['m_pec_lower',      'chest', 'Untere Brust', 'Lower chest', 'Pars abdominalis', 'sternal head', 'mittlere brust', 'brustbeinanteil'],
  ['m_pec_minor',      'chest', 'Kleiner Brustmuskel', 'Pectoralis minor', 'Musculus pectoralis minor', 'pec minor'],

  // Schultern
  ['m_delt_front',     'delts_front', 'Vorderer Deltamuskel', 'Anterior deltoid', 'Pars clavicularis deltoidei', 'front delt', 'vordere schulter'],
  ['m_subscapularis',  'delts_front', 'Unterschulterblattmuskel', 'Subscapularis', 'Musculus subscapularis', 'innenrotator', 'innenrotation'],
  ['m_delt_side',      'delts_side',  'Seitlicher Deltamuskel', 'Lateral deltoid', 'Pars acromialis', 'side delt', 'medial deltoid', 'seitliche schulter'],
  ['m_supraspinatus',  'delts_side',  'Obergrätenmuskel', 'Supraspinatus', 'Musculus supraspinatus'],
  ['m_delt_rear',      'delts_rear',  'Hinterer Deltamuskel', 'Posterior deltoid', 'Pars spinalis', 'rear delt', 'rear delts', 'hintere schulter'],
  ['m_rotator_cuff',   'delts_rear',  'Rotatorenmanschette', 'Rotator cuff', 'Cuff', 'rotatoren', 'außenrotator', 'aussenrotation', 'external rotators'],
  ['m_infraspinatus',  'delts_rear',  'Untergrätenmuskel', 'Infraspinatus', 'Musculus infraspinatus'],
  ['m_teres_minor',    'delts_rear',  'Kleiner Rundmuskel', 'Teres minor', 'Musculus teres minor'],

  // Arme
  ['m_biceps_long',    'biceps',  'Bizeps langer Kopf', 'Biceps long head', 'Caput longum bicipitis', 'bizepssehne', 'biceps tendon'],
  ['m_biceps_short',   'biceps',  'Bizeps kurzer Kopf', 'Biceps short head', 'Caput breve bicipitis'],
  ['m_brachialis',     'biceps',  'Oberarmmuskel', 'Brachialis', 'Musculus brachialis', 'armbeuger'],
  ['m_triceps_long',   'triceps', 'Trizeps langer Kopf', 'Triceps long head', 'Caput longum tricipitis', 'trizepssehne', 'triceps tendon'],
  ['m_triceps_lat',    'triceps', 'Trizeps seitlicher Kopf', 'Triceps lateral head', 'Caput laterale tricipitis', 'äußerer trizeps'],
  ['m_triceps_med',    'triceps', 'Trizeps mittlerer Kopf', 'Triceps medial head', 'Caput mediale tricipitis', 'innerer trizeps'],
  ['m_anconeus',       'triceps', 'Ellenbogenmuskel', 'Anconeus', 'Musculus anconeus'],
  ['m_brachioradialis','forearms', 'Oberarmspeichenmuskel', 'Brachioradialis', 'Musculus brachioradialis', 'speichenmuskel'],
  ['m_wrist_flexors',  'forearms', 'Unterarmbeuger', 'Wrist flexors', 'Flexor carpi', 'handgelenkbeuger', 'handgelenk flexion'],
  ['m_wrist_extensors','forearms', 'Unterarmstrecker', 'Wrist extensors', 'Extensor carpi', 'handgelenkstrecker', 'handgelenk extension', 'tennisarm'],
  ['m_finger_flexors', 'forearms', 'Fingerbeuger', 'Finger flexors', 'Flexor digitorum', 'griffkraft', 'grip', 'griff'],
  ['m_pronator',       'forearms', 'Runder Einwärtsdreher', 'Pronator teres', 'Musculus pronator teres', 'pronator', 'pronation'],
  ['m_supinator',      'forearms', 'Auswärtsdreher', 'Supinator', 'Musculus supinator', 'supination'],

  // Rücken
  ['m_lats',           'lats',       'Breiter Rückenmuskel', 'Latissimus dorsi', 'Musculus latissimus dorsi', 'lat', 'latissimus'],
  ['m_teres_major',    'lats',       'Großer Rundmuskel', 'Teres major', 'Musculus teres major'],
  ['m_traps_upper',    'upper_back', 'Oberer Trapez', 'Upper trapezius', 'Pars descendens trapezii', 'nacken', 'upper traps', 'trapez oben'],
  ['m_traps_mid',      'upper_back', 'Mittlerer Trapez', 'Middle trapezius', 'Pars transversa trapezii', 'mid traps'],
  ['m_traps_lower',    'upper_back', 'Unterer Trapez', 'Lower trapezius', 'Pars ascendens trapezii', 'lower traps'],
  ['m_rhomboids',      'upper_back', 'Rhomboiden', 'Rhomboids', 'Musculi rhomboidei', 'rhomboideus', 'rautenmuskel', 'rautenmuskeln'],
  ['m_levator_scap',   'upper_back', 'Schulterblattheber', 'Levator scapulae', 'Musculus levator scapulae'],
  ['m_neck_ext',       'upper_back', 'Nackenstrecker', 'Neck extensors', 'Splenius', 'nackenmuskulatur'],
  ['m_neck_flex',      'upper_back', 'Halsbeuger', 'Neck flexors', 'Sternocleidomastoideus', 'kopfwender', 'scm'],
  ['m_erector',        'lower_back', 'Rückenstrecker', 'Erector spinae', 'Musculus erector spinae', 'lower back', 'unterer rücken', 'rückenstreckermuskulatur'],
  ['m_multifidus',     'lower_back', 'Vielgespaltener Muskel', 'Multifidus', 'Musculus multifidus', 'tiefe rückenmuskulatur'],
  ['m_ql',             'lower_back', 'Quadratischer Lendenmuskel', 'Quadratus lumborum', 'Musculus quadratus lumborum', 'ql', 'lendenmuskel'],

  // Rumpf
  ['m_rectus_abd',     'abs', 'Gerader Bauchmuskel', 'Rectus abdominis', 'Musculus rectus abdominis', 'sixpack', 'six pack', 'bauchmuskeln'],
  ['m_abs_upper',      'abs', 'Oberer Bauch', 'Upper abs', 'Rectus abdominis pars superior', 'obere bauchmuskeln'],
  ['m_abs_lower',      'abs', 'Unterer Bauch', 'Lower abs', 'Rectus abdominis pars inferior', 'untere bauchmuskeln'],
  ['m_obliques',       'abs', 'Schräge Bauchmuskeln', 'Obliques', 'Musculus obliquus abdominis', 'seitliche bauchmuskeln', 'external oblique', 'internal oblique'],
  ['m_transversus',    'abs', 'Querer Bauchmuskel', 'Transversus abdominis', 'Musculus transversus abdominis', 'tva', 'tiefe bauchmuskulatur', 'core'],
  ['m_serratus',       'abs', 'Sägemuskel', 'Serratus anterior', 'Musculus serratus anterior', 'serratus', 'boxermuskel'],

  // Beine vorne
  ['m_rectus_fem',     'quads', 'Gerader Schenkelmuskel', 'Rectus femoris', 'Musculus rectus femoris'],
  ['m_vastus_lat',     'quads', 'Äußerer Schenkelmuskel', 'Vastus lateralis', 'Musculus vastus lateralis', 'outer quad'],
  ['m_vastus_med',     'quads', 'Innerer Schenkelmuskel', 'Vastus medialis', 'Musculus vastus medialis', 'vmo', 'teardrop', 'tropfen'],
  ['m_vastus_int',     'quads', 'Mittlerer Schenkelmuskel', 'Vastus intermedius', 'Musculus vastus intermedius'],
  ['m_hip_flexors',    'quads', 'Hüftbeuger', 'Hip flexors', 'Iliopsoas', 'psoas', 'hüftbeugemuskel'],
  ['m_sartorius',      'quads', 'Schneidermuskel', 'Sartorius', 'Musculus sartorius'],

  // Beine hinten
  ['m_biceps_fem',     'hamstrings', 'Zweiköpfiger Schenkelmuskel', 'Biceps femoris', 'Musculus biceps femoris', 'beinbizeps', 'äußerer beinbeuger'],
  ['m_semitendinosus', 'hamstrings', 'Halbsehnenmuskel', 'Semitendinosus', 'Musculus semitendinosus', 'innerer beinbeuger'],
  ['m_semimembran',    'hamstrings', 'Plattsehnenmuskel', 'Semimembranosus', 'Musculus semimembranosus'],
  ['m_glute_max',      'glutes', 'Großer Gesäßmuskel', 'Gluteus maximus', 'Musculus gluteus maximus', 'glute max', 'po'],
  ['m_glute_med',      'glutes', 'Mittlerer Gesäßmuskel', 'Gluteus medius', 'Musculus gluteus medius', 'glute med', 'abduktoren', 'hüftabduktoren'],
  ['m_glute_min',      'glutes', 'Kleiner Gesäßmuskel', 'Gluteus minimus', 'Musculus gluteus minimus', 'glute min'],
  ['m_tfl',            'glutes', 'Schenkelbindenspanner', 'Tensor fasciae latae', 'Musculus tensor fasciae latae', 'tfl'],
  ['m_hip_rotators',   'glutes', 'Tiefe Hüftrotatoren', 'Deep hip rotators', 'Piriformis', 'birnenförmiger muskel', 'hüftrotatoren'],
  ['m_add_longus',     'adductors', 'Langer Schenkelanzieher', 'Adductor longus', 'Musculus adductor longus'],
  ['m_add_brevis',     'adductors', 'Kurzer Schenkelanzieher', 'Adductor brevis', 'Musculus adductor brevis'],
  ['m_add_magnus',     'adductors', 'Großer Schenkelanzieher', 'Adductor magnus', 'Musculus adductor magnus'],
  ['m_gracilis',       'adductors', 'Schlanker Muskel', 'Gracilis', 'Musculus gracilis'],
  ['m_pectineus',      'adductors', 'Kammmuskel', 'Pectineus', 'Musculus pectineus'],

  // Unterschenkel
  ['m_gastrocnemius',  'calves', 'Zwillingswadenmuskel', 'Gastrocnemius', 'Musculus gastrocnemius', 'gastro', 'wadenmuskel', 'achillessehne'],
  ['m_soleus',         'calves', 'Schollenmuskel', 'Soleus', 'Musculus soleus', 'tiefe wade'],
  ['m_tibialis_ant',   'calves', 'Vorderer Schienbeinmuskel', 'Tibialis anterior', 'Musculus tibialis anterior', 'tibialis', 'schienbein', 'shin'],
  ['m_tibialis_post',  'calves', 'Hinterer Schienbeinmuskel', 'Tibialis posterior', 'Musculus tibialis posterior'],
  ['m_peroneus',       'calves', 'Peroneus', 'Peroneals', 'Musculi fibulares', 'wadenbeinmuskeln', 'fibularis']
];

/* Im Gym heißen viele Muskeln auch auf Deutsch lateinisch ("Brachialis",
   nicht "Oberarmmuskel"). Für diese wird der gängige Name angezeigt; der
   deutsche Fachname bleibt als Suchbegriff erhalten. */
const _GYM_NAME_FIRST = new Set([
  'm_subscapularis', 'm_supraspinatus', 'm_infraspinatus', 'm_teres_minor', 'm_teres_major',
  'm_brachialis', 'm_anconeus', 'm_brachioradialis', 'm_pronator', 'm_supinator',
  'm_levator_scap', 'm_multifidus', 'm_ql', 'm_serratus',
  'm_rectus_fem', 'm_vastus_lat', 'm_vastus_med', 'm_vastus_int', 'm_sartorius',
  'm_biceps_fem', 'm_semitendinosus', 'm_semimembran',
  'm_glute_max', 'm_glute_med', 'm_glute_min', 'm_tfl',
  'm_add_longus', 'm_add_brevis', 'm_add_magnus', 'm_gracilis', 'm_pectineus',
  'm_gastrocnemius', 'm_soleus', 'm_tibialis_ant', 'm_tibialis_post'
]);

const MUSCLE_CATALOG = _CATALOG_ROWS.map(([id, group, de, en, la, ...syn]) => (
  _GYM_NAME_FIRST.has(id)
    ? { id, group, de: en, en, la, syn: [de].concat(syn) }
    : { id, group, de, en, la, syn }));
const _CATALOG_BY_ID = Object.fromEntries(MUSCLE_CATALOG.map(m => [m.id, m]));

// Zusätzliche Suchbegriffe für die Gruppen selbst (Gruppennamen kommen aus MUSCLES).
const _GROUP_SYNONYMS = {
  chest:       ['brustmuskulatur', 'pectorals'],
  delts_front: ['front delts', 'vordere delts'],
  delts_side:  ['side delts', 'lateral delts'],
  delts_rear:  ['rear delts', 'hintere delts'],
  biceps:      ['bizeps', 'biceps brachii'],
  triceps:     ['trizeps', 'triceps brachii'],
  forearms:    ['unterarm', 'forearm'],
  lats:        ['latissimus'],
  upper_back:  ['trapez', 'traps', 'trapezius', 'nacken'],
  lower_back:  ['lendenbereich'],
  abs:         ['bauchmuskeln', 'rumpf', 'core'],
  quads:       ['quadrizeps', 'oberschenkel vorne', 'quadriceps', 'patellarsehne', 'patellasehne'],
  hamstrings:  ['oberschenkel hinten', 'ischiocrurale', 'hamstringsehne'],
  glutes:      ['po', 'hintern', 'gluteus', 'glute'],
  adductors:   ['innenschenkel', 'leiste', 'adduktoren', 'adductor'],
  calves:      ['wade', 'unterschenkel', 'calf', 'achillessehne']
};

/* ---------------------------------------------
   Eigene Muskeln — liegen in db.settings und wandern damit über
   profiles.settings in die Cloud, ohne neue Spalte.
   --------------------------------------------- */
function getCustomMuscles() {
  const list = db.settings && Array.isArray(db.settings.customMuscles) ? db.settings.customMuscles : [];
  return list.filter(m => m && m.id && m.name && typeof MUSCLE_IDS !== 'undefined' && MUSCLE_IDS.includes(m.group));
}

function addCustomMuscle(name, group) {
  const clean = String(name || '').trim().slice(0, 40);
  if (!clean || !MUSCLE_IDS.includes(group)) return null;
  const existing = getCustomMuscles().find(m => _muscleNorm(m.name) === _muscleNorm(clean));
  if (existing) return existing;
  if (!db.settings) db.settings = {};
  if (!Array.isArray(db.settings.customMuscles)) db.settings.customMuscles = [];
  const entry = { id: 'c_' + (typeof uid === 'function' ? uid() : Date.now().toString(36)), name: clean, group };
  db.settings.customMuscles.push(entry);
  save();
  return entry;
}

// Gruppe hinter einer beliebigen Id (Gruppe, Katalog, eigener Muskel). Unbekannt -> null.
function muscleGroupOf(id) {
  if (typeof MUSCLE_IDS !== 'undefined' && MUSCLE_IDS.includes(id)) return id;
  if (_CATALOG_BY_ID[id]) return _CATALOG_BY_ID[id].group;
  if (typeof id === 'string' && id.startsWith('c_')) {
    const c = getCustomMuscles().find(m => m.id === id);
    return c ? c.group : null;
  }
  return null;
}

function isSpecificMuscle(id) {
  return !!_CATALOG_BY_ID[id] || (typeof id === 'string' && id.startsWith('c_') && !!muscleGroupOf(id));
}

function specificMuscleLabel(id) {
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const m = _CATALOG_BY_ID[id];
  if (m) return en ? m.en : m.de;
  const c = getCustomMuscles().find(x => x.id === id);
  return c ? c.name : id;
}

/* ---------------------------------------------
   SUCHE

   Vergleich auf vereinheitlichtem Text (klein, ohne Akzente, ß -> ss, nur
   Buchstaben/Ziffern/Leerzeichen). Treffer in absteigender Güte:
     ganzer Name  >  Name beginnt so  >  ein Wort beginnt so  >  enthält
     >  Tippfehler (Damerau-Levenshtein auf Wortanfängen).
   --------------------------------------------- */
function _muscleNorm(s) {
  return String(s || '').toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function _editDistance(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  const d = Array.from({ length: m + 1 }, (_, i) => [i].concat(new Array(n).fill(0)));
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

function _scoreName(q, name) {
  const n = _muscleNorm(name);
  if (!n) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 90;
  const words = n.split(' ');
  if (words.some(w => w.startsWith(q))) return 80;
  if (q.length >= 3 && n.includes(q)) return 70;
  if (q.length < 4) return 0;
  // Tippfehler: gegen jeden Wortanfang gleicher Länge und gegen den ganzen Namen
  const allowed = q.length >= 8 ? 2 : 1;
  let best = Infinity;
  const candidates = words.concat(n.length > q.length + 2 ? [] : [n]);
  candidates.forEach(w => {
    best = Math.min(best, _editDistance(q, w.slice(0, q.length)), _editDistance(q, w));
  });
  return best <= allowed ? 60 - best * 10 : 0;
}

function _muscleSearchEntries() {
  const groups = MUSCLES.map(g => ({
    id: g.id, group: g.id, kind: 'group',
    names: [g.de, g.en].concat(_GROUP_SYNONYMS[g.id] || [])
  }));
  const catalog = MUSCLE_CATALOG.map(m => ({ id: m.id, group: m.group, kind: 'catalog', names: [m.de, m.en, m.la].concat(m.syn) }));
  const custom = getCustomMuscles().map(m => ({ id: m.id, group: m.group, kind: 'custom', names: [m.name] }));
  return groups.concat(catalog, custom);
}

/* Liefert bis zu `limit` Vorschläge: { id, group, kind, score, exact }.
   `exact` heißt: der Text trifft einen Namen genau — dann gibt es keinen
   Grund, einen eigenen Muskel anzulegen. */
function searchMuscles(query, limit = 6) {
  const q = _muscleNorm(query);
  if (!q) return [];
  const hits = [];
  _muscleSearchEntries().forEach(e => {
    const score = Math.max(...e.names.map(n => _scoreName(q, n)));
    if (score > 0) hits.push({ id: e.id, group: e.group, kind: e.kind, score, exact: score === 100 });
  });
  // Gleichstand: Gruppen vor Einzelmuskeln (die Gruppe ist die übliche Absicht),
  // danach eigene Muskeln, dann Katalog.
  const kindRank = { group: 0, custom: 1, catalog: 2 };
  hits.sort((a, b) => b.score - a.score || kindRank[a.kind] - kindRank[b.kind]);
  return hits.slice(0, limit);
}

window.MUSCLE_CATALOG      = MUSCLE_CATALOG;
window.searchMuscles       = searchMuscles;
window.muscleGroupOf       = muscleGroupOf;
window.isSpecificMuscle    = isSpecificMuscle;
window.specificMuscleLabel = specificMuscleLabel;
window.getCustomMuscles    = getCustomMuscles;
window.addCustomMuscle     = addCustomMuscle;
