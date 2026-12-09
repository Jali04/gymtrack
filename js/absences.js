/* =============================================
   DSCPLN — Abwesenheiten (Krank, Urlaub, Unterwegs, Deload)
   Zeiträume, die im Kalender eingetragen werden können, auch rückwirkend.
   Der Wochen-Modus auf der Startseite schreibt ebenfalls hier hinein, damit
   Kalender, Rahmenfarbe und Comeback-Erkennung dieselbe Quelle nutzen.

   Gespeichert additiv in db.weekStatus.absences (synct mit dem Profil):
     { id, mode, from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' | null }
     to = null  → läuft noch (bis heute)
   db.weekStatus.mode bleibt als "aktueller Modus" erhalten, damit ältere
   Teile der App (Coach, Connector) unverändert weiterlesen können.
   ============================================= */

const ABSENCE_MODES = ['sick', 'vacation', 'travel', 'deload'];
const ABSENCE_MAX = 300;
const _AB_OPEN_END = '9999-12-31';

function _abEn() { return typeof lang !== 'undefined' && lang === 'en'; }
function _abWs() { return db.weekStatus || (db.weekStatus = { weekKey: 0, mode: 'normal' }); }
function _abList() {
  const ws = _abWs();
  if (!Array.isArray(ws.absences)) ws.absences = [];
  return ws.absences;
}

function absenceIso(d) {
  const x = d instanceof Date ? d : new Date(d);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function _abDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
function _abShift(iso, days) { const d = _abDate(iso); d.setDate(d.getDate() + days); return absenceIso(d); }
function _abToday() { return absenceIso(new Date()); }
function _abEnd(a) { return a.to || _AB_OPEN_END; }
function _abValidIso(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

function absenceModeInfo(mode) {
  const m = (typeof WEEK_MODES !== 'undefined' && WEEK_MODES[mode]) || null;
  const en = _abEn();
  const labelsEn = { sick: 'Sick', vacation: 'Vacation', travel: 'Travelling', deload: 'Deload', normal: 'Normal' };
  return {
    emoji: m ? m.emoji : '•',
    label: en ? (labelsEn[mode] || mode) : (m ? m.label : mode),
    color: m ? m.color : 'var(--muted)',
    bg: m ? m.bg : 'transparent',
    border: m ? m.border : 'var(--border)'
  };
}

// Abwesenheit an einem Tag (die zuletzt begonnene gewinnt). Laufende zählen nur bis heute.
function absenceOnDay(iso) {
  const today = _abToday();
  let hit = null;
  _abList().forEach(a => {
    if (!a || !_abValidIso(a.from)) return;
    const end = a.to || today;
    if (a.from <= iso && iso <= end && (!hit || a.from > hit.from)) hit = a;
  });
  return hit;
}

function currentAbsence() { return absenceOnDay(_abToday()); }

// Aktueller Modus aus den Zeiträumen; "normal" wenn heute nichts eingetragen ist.
function effectiveWeekMode() {
  const a = currentAbsence();
  return a ? a.mode : 'normal';
}

// Hält weekStatus.mode in Übereinstimmung mit den Zeiträumen.
// Einmalige Übernahme: ein vor diesem Update gesetzter Modus wird zum Zeitraum.
function syncWeekModeFromAbsences() {
  const ws = _abWs();
  let migrated = false;
  if (!ws.absencesMigrated) {
    ws.absencesMigrated = true;
    migrated = true;
    const legacy = ws.mode;
    if (ABSENCE_MODES.includes(legacy) && !currentAbsence() && typeof _currentWeekKey === 'function' && ws.weekKey === _currentWeekKey()) {
      let from = _abToday();
      if (ws.lastPause && ws.lastPause.mode === legacy && ws.lastPause.at) from = absenceIso(ws.lastPause.at);
      _abList().push({ id: _abId(), mode: legacy, from, to: legacy === 'deload' ? _abShift(absenceIso(ws.weekKey), 6) : null });
    }
  }
  const mode = effectiveWeekMode();
  const changed = ws.mode !== mode;
  ws.mode = mode;
  return changed || migrated;
}

function _abId() { return 'ab' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

// Trägt einen Zeitraum ein. Überlappende Einträge werden an der Stelle ersetzt.
function addAbsence(mode, from, to) {
  if (!ABSENCE_MODES.includes(mode) || !_abValidIso(from)) return null;
  if (to != null && (!_abValidIso(to) || to < from)) return null;
  const list = _abList();
  const newEnd = to || _AB_OPEN_END;
  const out = [];
  list.forEach(a => {
    if (!a || !_abValidIso(a.from)) return;
    const aEnd = _abEnd(a);
    if (aEnd < from || a.from > newEnd) { out.push(a); return; }   // keine Überlappung
    if (a.from < from) out.push(Object.assign({}, a, { id: a.id, to: _abShift(from, -1) }));
    if (aEnd > newEnd) out.push(Object.assign({}, a, { id: a.from < from ? _abId() : a.id, from: _abShift(newEnd, 1) }));
  });
  const entry = { id: _abId(), mode, from, to: to || null };
  out.push(entry);
  out.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
  _abWs().absences = out.slice(-ABSENCE_MAX);
  if (COMEBACK_PAUSE_MODES_SAFE().includes(mode) && typeof comebackNotePause === 'function' && from <= _abToday() && (!to || to >= _abToday())) comebackNotePause(mode);
  return entry;
}

function COMEBACK_PAUSE_MODES_SAFE() {
  return typeof COMEBACK_PAUSE_MODES !== 'undefined' ? COMEBACK_PAUSE_MODES : ['sick', 'vacation', 'travel'];
}

function removeAbsence(id) {
  const ws = _abWs();
  ws.absences = _abList().filter(a => a.id !== id);
}

// Beendet die heute laufende Abwesenheit (gestern als letzter Tag; heute begonnen → entfernen).
function endCurrentAbsence() {
  const today = _abToday();
  const ws = _abWs();
  ws.absences = _abList().filter(a => {
    if (!a || a.from > today || (a.to && a.to < today)) return true;
    if (a.from === today) return false;
    a.to = _abShift(today, -1);
    return true;
  });
}

// Wird vom Wochen-Modus (Startseite) aufgerufen.
function applyWeekModeToAbsences(mode) {
  const cur = currentAbsence();
  if (mode === 'normal') { endCurrentAbsence(); return; }
  if (cur && cur.mode === mode) return;
  const today = _abToday();
  let to = null;
  if (mode === 'deload' && typeof _currentWeekKey === 'function') to = _abShift(absenceIso(_currentWeekKey()), 6); // Deload gilt bis Sonntag
  addAbsence(mode, today, to);
}

// Pausen-Zeiträume nach einem Zeitpunkt (für die Comeback-Erkennung).
function pauseAbsencesSince(ts) {
  const fromIso = absenceIso(ts);
  return _abList().filter(a => a && COMEBACK_PAUSE_MODES_SAFE().includes(a.mode) && (a.to || _abToday()) >= fromIso && a.from <= _abToday());
}

function absencesInMonth(year, month) {
  const first = absenceIso(new Date(year, month, 1));
  const last = absenceIso(new Date(year, month + 1, 0));
  return _abList().filter(a => a && a.from <= last && (a.to || _abToday()) >= first);
}

function _abDays(a) {
  const end = a.to || _abToday();
  return Math.round((_abDate(end) - _abDate(a.from)) / 86400000) + 1;
}

function absenceRangeLabel(a) {
  const locale = _abEn() ? 'en-GB' : 'de-DE';
  const f = iso => _abDate(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const days = _abDays(a);
  const range = a.from === (a.to || '') ? f(a.from) : `${f(a.from)} – ${a.to ? f(a.to) : (_abEn() ? 'ongoing' : 'läuft')}`;
  return `${range} · ${days} ${_abEn() ? (days === 1 ? 'day' : 'days') : (days === 1 ? 'Tag' : 'Tage')}`;
}

/* ---- Farbiger App-Rahmen je Modus ---- */

function applyModeFrame() {
  const mode = effectiveWeekMode();
  const b = document.body;
  if (!b) return;
  ABSENCE_MODES.forEach(m => b.classList.remove('mode-frame-' + m));
  if (mode !== 'normal') b.classList.add('mode-frame-' + mode);
}

/* ---- Eintragen-Dialog ---- */

let _abSel = { mode: 'sick', from: null, to: null, open: false };

function openAbsenceEditor(fromIso) {
  const today = _abToday();
  const from = _abValidIso(fromIso) ? fromIso : today;
  _abSel = { mode: 'sick', from, to: from, open: false };
  if (typeof closeModal === 'function') closeModal('calDayModal');
  renderAbsenceEditor();
  if (typeof openModal === 'function') openModal('absenceModal');
}

function _abSetMode(m) { _abSel.mode = m; renderAbsenceEditor(); }
function _abSetOpen(v) { _abSel.open = !!v; renderAbsenceEditor(); }
function _abSetDate(which, v) {
  if (!_abValidIso(v)) return;
  _abSel[which] = v;
  if (which === 'from' && _abSel.to && _abSel.to < v) _abSel.to = v;
  if (which === 'to' && _abSel.from > v) _abSel.from = v;
  renderAbsenceEditor();
}

function renderAbsenceEditor() {
  const host = document.getElementById('absenceEditor');
  if (!host) return;
  const en = _abEn();
  const today = _abToday();
  const chips = ABSENCE_MODES.map(m => {
    const i = absenceModeInfo(m), on = _abSel.mode === m;
    return `<button type="button" class="ab-chip${on ? ' on' : ''}" style="${on ? `background:${i.color};border-color:${i.color};color:#fff;` : ''}" onclick="_abSetMode('${m}')">${i.emoji} ${i.label}</button>`;
  }).join('');
  const canOpen = _abSel.from <= today;
  if (!canOpen) _abSel.open = false;
  const title = document.getElementById('absenceModalTitle');
  if (title) title.textContent = en ? 'Add absence' : 'Abwesenheit eintragen';
  document.querySelectorAll('.ab-save-lbl').forEach(el => { el.textContent = en ? 'Save' : 'Speichern'; });
  host.innerHTML = `
    <div class="ab-label">${en ? 'Type' : 'Art'}</div>
    <div class="ab-chips">${chips}</div>
    <div class="ab-dates">
      <label><span class="ab-label">${en ? 'From' : 'Von'}</span>
        <input type="date" class="form-input" value="${_abSel.from}" onchange="_abSetDate('from', this.value)"></label>
      <label><span class="ab-label">${en ? 'To' : 'Bis'}</span>
        <input type="date" class="form-input" value="${_abSel.to || _abSel.from}" ${_abSel.open ? 'disabled' : ''} onchange="_abSetDate('to', this.value)"></label>
    </div>
    ${canOpen ? `<label class="ab-open"><input type="checkbox" ${_abSel.open ? 'checked' : ''} onchange="_abSetOpen(this.checked)"> ${en ? 'Still ongoing (ends when you switch back to Normal)' : 'Läuft noch (endet, wenn du wieder auf Normal stellst)'}</label>` : ''}
    <div class="ab-hint">${en
      ? 'Works for past days too. Sick, vacation and travel count as a break: afterwards the app suggests easier comeback sessions.'
      : 'Geht auch rückwirkend. Krank, Urlaub und Unterwegs zählen als Pause: danach schlägt die App leichtere Comeback-Einheiten vor.'}</div>`;
}

function saveAbsenceFromEditor() {
  const to = _abSel.open ? null : (_abSel.to || _abSel.from);
  const entry = addAbsence(_abSel.mode, _abSel.from, to);
  if (!entry) return;
  _afterAbsenceChange();
  if (typeof closeModal === 'function') closeModal('absenceModal');
  if (typeof haptic === 'function') haptic('success');
  if (typeof showToast === 'function') showToast(`${absenceModeInfo(entry.mode).emoji} ${_abEn() ? 'Saved' : 'Eingetragen'}`);
}

function deleteAbsence(id, reopenIso) {
  removeAbsence(id);
  _afterAbsenceChange();
  if (typeof haptic === 'function') haptic('light');
  if (reopenIso && typeof openCalDayIso === 'function') openCalDayIso(reopenIso);
}

function _afterAbsenceChange() {
  syncWeekModeFromAbsences();
  if (typeof save === 'function') save();
  if (typeof renderCalendar === 'function') { try { renderCalendar(); } catch (e) {} }
  if (typeof renderWeekStatusBanner === 'function') renderWeekStatusBanner();
  if (typeof renderComebackBanner === 'function') renderComebackBanner();
  applyModeFrame();
}

window.openAbsenceEditor = openAbsenceEditor;
window.saveAbsenceFromEditor = saveAbsenceFromEditor;
window.deleteAbsence = deleteAbsence;
window._abSetMode = _abSetMode;
window._abSetOpen = _abSetOpen;
window._abSetDate = _abSetDate;
