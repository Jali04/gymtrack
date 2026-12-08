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
const _CATALOG_ROWS = DSCPLN_MUSCLE_DATA.catalog;   // Daten: js/muscleData.js

/* Im Gym heißen viele Muskeln auch auf Deutsch lateinisch ("Brachialis",
   nicht "Oberarmmuskel"). Für diese wird der gängige Name angezeigt; der
   deutsche Fachname bleibt als Suchbegriff erhalten. */
const _GYM_NAME_FIRST = new Set(DSCPLN_MUSCLE_DATA.gymNameFirst);

const MUSCLE_CATALOG = _CATALOG_ROWS.map(([id, group, de, en, la, ...syn]) => (
  _GYM_NAME_FIRST.has(id)
    ? { id, group, de: en, en, la, syn: [de].concat(syn) }
    : { id, group, de, en, la, syn }));
const _CATALOG_BY_ID = Object.fromEntries(MUSCLE_CATALOG.map(m => [m.id, m]));

// Zusätzliche Suchbegriffe für die Gruppen selbst (Gruppennamen kommen aus MUSCLES).
const _GROUP_SYNONYMS = DSCPLN_MUSCLE_DATA.groupSynonyms;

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
