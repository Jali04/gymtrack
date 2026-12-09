/* =============================================
   GYMTRACK — Übungstypen & Gruppen

   Seit v5.47 gibt es keine Übungskategorien mehr. Eine Übung hat
     - einen Typ (Kraft, Cardio, Dehnen, Isometrie, Zeit), der die Satzfelder
       bestimmt (getExType in db.js), und
     - Muskeln (js/muscles.js).
   Listen werden nach der Körperregion ihres Hauptmuskels gruppiert
   (getExGroup). Cardio bildet eine eigene Gruppe; Übungen ohne Muskeln
   landen unter "Mobility" (Mobility-Abteilung) oder "Ohne Muskelgruppe".

   Ändert sich der Typ einer Übung mit Verlauf, fragt askTrackingDecision,
   was mit den schon geloggten Sätzen passieren soll.
   ============================================= */

function _L(de, en) { return (typeof lang !== 'undefined' && lang === 'en') ? en : de; }

const EX_TYPE_LABELS = {
  strength:  { de: '🏋️ Kraft (Gewicht & Wiederholungen)', en: '🏋️ Strength (weight & reps)' },
  cardio:    { de: '🏃 Ausdauer / Cardio (Kilometer & Zeit)', en: '🏃 Cardio (distance & time)' },
  stretch:   { de: '🧘 Dehnen (Minuten)', en: '🧘 Stretching (minutes)' },
  isometric: { de: '🧱 Isometrie (Last & Haltezeit)', en: '🧱 Isometric (load & hold time)' },
  time:      { de: '⏱ Zeit (nur Dauer stoppen)', en: '⏱ Time (duration only)' }
};
const EX_TYPE_SHORT = {
  strength:  { de: 'Kraft', en: 'Strength' },
  cardio:    { de: 'Cardio', en: 'Cardio' },
  stretch:   { de: 'Dehnen', en: 'Stretching' },
  isometric: { de: 'Isometrie', en: 'Isometric' },
  time:      { de: 'Zeit', en: 'Time' }
};
function exTypeLabel(type) { const e = EX_TYPE_LABELS[type] || EX_TYPE_LABELS.strength; return _L(e.de, e.en); }
function exTypeShort(type) { const e = EX_TYPE_SHORT[type]  || EX_TYPE_SHORT.strength;  return _L(e.de, e.en); }

function exTypeOptionsHtml(selected) {
  return EX_TYPES
    .map(k => `<option value="${k}"${k === selected ? ' selected' : ''}>${exTypeLabel(k)}</option>`)
    .join('');
}

/* =============================================
   Gruppen (Körperregionen)
   ============================================= */
const EX_GROUPS = [
  { key: 'chest',     de: 'Brust',     en: 'Chest',     muscles: ['chest'] },
  { key: 'back',      de: 'Rücken',    en: 'Back',      muscles: ['lats', 'upper_back', 'lower_back'] },
  { key: 'legs',      de: 'Beine',     en: 'Legs',      muscles: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'] },
  { key: 'shoulders', de: 'Schultern', en: 'Shoulders', muscles: ['delts_front', 'delts_side', 'delts_rear'] },
  { key: 'arms',      de: 'Arme',      en: 'Arms',      muscles: ['biceps', 'triceps', 'forearms'] },
  { key: 'core',      de: 'Core',      en: 'Core',      muscles: ['abs'] },
  { key: 'cardio',    de: 'Cardio',    en: 'Cardio' },
  { key: 'mobility',  de: 'Mobility',  en: 'Mobility' },
  { key: 'other',     de: 'Ohne Muskelgruppe', en: 'No muscle group' }
];
const EX_GROUP_KEYS = EX_GROUPS.map(g => g.key);

function exGroupLabel(key) {
  const g = EX_GROUPS.find(x => x.key === key);
  return g ? _L(g.de, g.en) : key;
}

/* Die Region des Hauptmuskels. Höchstes Muskelgewicht gewinnt, bei Gleichstand
   die Region mit der größeren Summe, dann die Reihenfolge oben. */
function getExGroup(ex) {
  if (!ex) return 'other';
  const type = getExType(ex);
  if (type === 'cardio') return 'cardio';
  const m = (typeof getExerciseMuscles === 'function') ? getExerciseMuscles(ex) : {};
  let best = null, bestMax = 0, bestSum = 0;
  EX_GROUPS.forEach(g => {
    if (!g.muscles) return;
    let mx = 0, sum = 0;
    g.muscles.forEach(id => { const w = Number(m[id]) || 0; mx = Math.max(mx, w); sum += w; });
    if (mx > bestMax || (mx === bestMax && mx > 0 && sum > bestSum)) { best = g.key; bestMax = mx; bestSum = sum; }
  });
  if (best) return best;
  return (type === 'stretch' || getExerciseDomain(ex) === DOMAIN_MOBILITY) ? 'mobility' : 'other';
}

// Übungen nach Region gruppiert, in fester Reihenfolge: [{ key, label, exs }].
function groupExercises(list) {
  const buckets = {};
  (list || []).forEach(ex => {
    const k = getExGroup(ex);
    (buckets[k] = buckets[k] || []).push(ex);
  });
  return EX_GROUP_KEYS.filter(k => buckets[k]).map(k => ({ key: k, label: exGroupLabel(k), exs: buckets[k] }));
}

// Etikett einer Übung in Listen: ihre Region.
function exBadgeLabel(ex) { return exGroupLabel(getExGroup(ex)); }

// Etikett eines Log-Eintrags: Region der Übung, bei freiem Training der Typ.
function entryBadgeLabel(we) {
  if (!we) return '';
  if (we.isCustom) return exTypeShort(getEntryType(we));
  const ex = getEx(we.exId);
  return ex ? exBadgeLabel(ex) : '';
}

/* =============================================
   The tracking question

   Asked whenever a change would re-interpret sets that already exist. The
   answer decides what happens to them — never the change itself.
   ============================================= */
async function askTrackingDecision(count, oldType, newType, opts = {}) {
  const one = count === 1;
  const options = [{
    key: 'keep',
    label: _L('Tracking behalten', 'Keep tracking'),
    desc: _L(
      `${one ? 'Der bisherige Eintrag bleibt' : `Die ${count} bisherigen Einträge bleiben`} in „${exTypeShort(oldType)}“ gespeichert und ${one ? 'wird' : 'werden'} weiter so angezeigt. Ab jetzt wird in „${exTypeShort(newType)}“ aufgezeichnet.`,
      `${one ? 'The existing entry stays' : `The ${count} existing entries stay`} stored as "${exTypeShort(oldType)}" and keep${one ? 's' : ''} being shown that way. New sessions are logged as "${exTypeShort(newType)}".`)
  }];

  if (canConvertType(oldType, newType)) {
    options.push({
      key: 'convert',
      label: _L('Verlauf umrechnen', 'Convert history'),
      desc: _L(
        `Bisherige Einträge werden in „${exTypeShort(newType)}“ umgerechnet — ein durchgehender Verlauf, eine Kurve. Werte ohne Entsprechung (z.B. kg × Wdh) behalten ihre alte Einheit.`,
        `Existing entries are converted to "${exTypeShort(newType)}" — one continuous history and chart. Values with no counterpart (e.g. kg × reps) keep their old unit.`)
    });
  }

  if (opts.allowNew) {
    options.push({
      key: 'new',
      label: _L('Neu anfangen', 'Start fresh'),
      desc: _L(
        'Die Übung wird neu angelegt und startet bei null. Die alte bleibt mit ihrem kompletten Verlauf erhalten und wird archiviert.',
        'The exercise is created anew and starts from zero. The old one keeps its full history and is archived.')
    });
  }

  return showChoice(
    _L(`${one ? 'Ein aufgezeichneter Eintrag hängt' : `${count} aufgezeichnete Einträge hängen`} daran — bisher als „${exTypeShort(oldType)}“, künftig „${exTypeShort(newType)}“.\nWas soll mit dem Tracking passieren?`,
       `${one ? 'One logged entry belongs' : `${count} logged entries belong`} to this — recorded as "${exTypeShort(oldType)}", from now on "${exTypeShort(newType)}".\nWhat should happen to the tracking?`),
    options,
    { title: opts.title || _L('Typ ändern', 'Change type') }
  );
}

// Applies a 'keep' / 'convert' answer to the entries `match` selects.
function applyTrackingDecision(decision, match, oldType, newType) {
  if (decision === 'keep')    return stampEntryType(match, oldType);
  if (decision === 'convert') return convertEntrySets(match, newType);
  return 0;
}

window.askTrackingDecision   = askTrackingDecision;
window.applyTrackingDecision = applyTrackingDecision;
window.exTypeShort           = exTypeShort;
window.exTypeLabel           = exTypeLabel;
window.getExGroup            = getExGroup;
window.groupExercises        = groupExercises;
