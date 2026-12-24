/* =============================================
   GYMTRACK — Modal System
   ============================================= */

const SUB_MODALS = ['logSetsModal', 'exercisePickerModal', 'addExerciseModal'];

function isEditOpen() {
  return document.getElementById('editWorkoutModal').classList.contains('open');
}

function isTimerLogOpen() {
  return document.getElementById('hiitLogModal').classList.contains('open') || 
         document.getElementById('logTimerModal').classList.contains('open');
}

// C3 — back-button / history integration.
// Each opened modal pushes a history entry so the Android/browser Back button
// (or back-swipe) closes the top-most modal instead of exiting the PWA.
let _modalPopSuppress = false;

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const wasOpen = el.classList.contains('open');

  // Dynamic Z-Index for nested modals
  const openModals = document.querySelectorAll('.modal-overlay.open');
  let maxZ = 1000;
  openModals.forEach(m => {
    const z = parseInt(window.getComputedStyle(m).zIndex, 10);
    if (!isNaN(z) && z > maxZ) maxZ = z;
  });

  el.style.zIndex = maxZ + 1;
  el.classList.add('open');

  // Prevent background scrolling
  document.body.classList.add('modal-open');

  // Push a history entry only when the modal newly opens.
  if (!wasOpen) {
    try { history.pushState({ dscplnModal: id }, ''); } catch (e) {}
  }
}

function closeModal(id, fromPop) {
  const el = document.getElementById(id);
  if (!el) return;
  const wasOpen = el.classList.contains('open');
  el.classList.remove('open');
  el.style.zIndex = '';

  if (id === 'addExerciseModal') {
    window._openedFromPicker = false;
  }

  if (id === 'legalModal' && wasOpen) onLegalClosed();

  // Closing the picker while in swap mode must reset it, otherwise the
  // next normal "add exercise" would silently replace an exercise.
  if (id === 'exercisePickerModal' && window._pickerMode === 'replace') {
    window._pickerMode = null;
    window._swapIdx    = null;
  }

  // Restore background scrolling if no other modals are open
  const openModals = document.querySelectorAll('.modal-overlay.open');
  if (openModals.length === 0) {
    document.body.classList.remove('modal-open');
  }

  // Balance the history entry we pushed on open — unless this close was itself
  // triggered by the Back button (popstate). Guard on our own state so we can
  // never accidentally navigate the PWA away.
  if (wasOpen && !fromPop && !_modalPopSuppress &&
      history.state && history.state.dscplnModal) {
    _modalPopSuppress = true;
    try { history.back(); } catch (e) { _modalPopSuppress = false; }
  }
}

window.addEventListener('popstate', () => {
  // A close we initiated via history.back() — consume and reset the flag.
  if (_modalPopSuppress) { _modalPopSuppress = false; return; }
  // Back pressed with a modal open → close the top-most one (consume the pop).
  const open = document.querySelectorAll('.modal-overlay.open');
  if (!open.length) return;
  let top = null, maxZ = -Infinity;
  open.forEach(m => {
    const z = parseInt(window.getComputedStyle(m).zIndex, 10) || 0;
    if (z >= maxZ) { maxZ = z; top = m; }
  });
  if (!top) return;
  if (typeof SUB_MODALS !== 'undefined' && SUB_MODALS.includes(top.id)) closeSubModal(top.id, true);
  else closeModal(top.id, true);
});

/* ---- Styled confirm / alert (replace native confirm()/alert()) ---- */
let _confirmResolver = null;

function showConfirm(message, opts = {}) {
  // Returns a Promise<boolean>. Usage: if (!await showConfirm(msg)) return;
  return new Promise(resolve => {
    const modal = document.getElementById('confirmModal');
    // Fallback to native confirm if the styled modal isn't in the DOM.
    if (!modal) { resolve(window.confirm(message)); return; }

    const titleEl = document.getElementById('confirmModalTitle');
    const textEl  = document.getElementById('confirmModalText');
    const yesBtn  = document.getElementById('confirmModalYes');
    const noBtn   = document.getElementById('confirmModalNo');

    const danger = opts.danger !== false; // destructive by default
    titleEl.textContent = opts.title || t('confirmTitle');
    textEl.textContent  = message || '';
    yesBtn.textContent  = opts.confirmText || t(danger ? 'confirmDeleteYes' : 'confirmYes');
    noBtn.textContent   = opts.cancelText || t('confirmNo');
    yesBtn.className     = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');

    // Resolve exactly once, then tear down listeners.
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      _confirmResolver = null;
      yesBtn.removeEventListener('click', onYes);
      noBtn.removeEventListener('click', onNo);
      modal.removeEventListener('click', onBackdrop);
      closeModal('confirmModal');
      try { haptic(result ? 'medium' : 'light'); } catch (e) {}
      resolve(result);
    };
    const onYes = () => finish(true);
    const onNo  = () => finish(false);
    const onBackdrop = (e) => { if (e.target === modal) finish(false); };

    _confirmResolver = onNo; // let a global "back"/escape cancel it

    yesBtn.addEventListener('click', onYes);
    noBtn.addEventListener('click', onNo);
    modal.addEventListener('click', onBackdrop);

    openModal('confirmModal');
  });
}

/* A confirm with more than two ways out. Options are
   [{ key, label, desc, style }] — the first one is rendered as the primary
   action, "Abbrechen" always resolves to null. */
function showChoice(message, options, opts = {}) {
  return new Promise(resolve => {
    const modal = document.getElementById('choiceModal');
    if (!modal || !options || !options.length) { resolve(null); return; }

    const titleEl = document.getElementById('choiceModalTitle');
    const textEl  = document.getElementById('choiceModalText');
    const listEl  = document.getElementById('choiceModalOptions');
    const cancel  = document.getElementById('choiceModalCancel');

    titleEl.textContent = opts.title || t('confirmTitle');
    textEl.textContent  = message || '';
    cancel.textContent  = opts.cancelText || t('cancel');

    listEl.innerHTML = options.map((o, i) => `
      <button class="choice-option${i === 0 ? ' primary' : ''}${o.style === 'danger' ? ' danger' : ''}" type="button" data-key="${o.key}">
        <span class="choice-option-label">${o.label}</span>
        ${o.desc ? `<span class="choice-option-desc">${o.desc}</span>` : ''}
      </button>`).join('');

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      _confirmResolver = null;
      listEl.removeEventListener('click', onPick);
      cancel.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      closeModal('choiceModal');
      try { haptic(result ? 'medium' : 'light'); } catch (e) {}
      resolve(result);
    };
    const onPick = (e) => {
      const btn = e.target.closest('.choice-option');
      if (btn) finish(btn.dataset.key);
    };
    const onCancel   = () => finish(null);
    const onBackdrop = (e) => { if (e.target === modal) finish(null); };

    _confirmResolver = onCancel;

    listEl.addEventListener('click', onPick);
    cancel.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);

    openModal('choiceModal');
  });
}

// Non-blocking replacement for alert() — informational toast.
function showAlert(message) {
  if (typeof showToast === 'function') showToast(message);
  else window.alert(message);
}

function closeSubModal(id, fromPop) {
  closeModal(id, fromPop);
  if (typeof editingWorkoutCopy !== 'undefined' && editingWorkoutCopy && isEditOpen()) {
    if (id === 'logSetsModal') editWorkoutSetIdx = null;
    if (id === 'exercisePickerModal') window._pickerMode = null;
    openModal('editWorkoutModal');
    renderEditWorkout();
  }
  if (isTimerLogOpen()) {
    if (id === 'exercisePickerModal' || id === 'addExerciseModal') {
      window._pickerMode = null;
      // Triggers a re-render of the timer modal via a global callback if defined
      if (typeof window._reRenderTimerLog === 'function') window._reRenderTimerLog();
    }
  }
}

/* ---- Compression helpers for share codes ---- */
async function compressPayload(obj) {
  const json = JSON.stringify(obj);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs     = new CompressionStream('gzip');
      const stream = new Blob([json], { type: 'application/json' }).stream().pipeThrough(cs);
      const buf    = await new Response(stream).arrayBuffer();
      const bytes  = new Uint8Array(buf);
      let binary   = '';
      for (let b of bytes) binary += String.fromCharCode(b);
      return 'gz:' + btoa(binary);
    } catch(e) {}
  }
  return btoa(unescape(encodeURIComponent(json)));
}

async function decompressPayload(code) {
  if (code.startsWith('gz:')) {
    const bin   = atob(code.slice(3));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof DecompressionStream !== 'undefined') {
      const ds     = new DecompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      return JSON.parse(await new Response(stream).text());
    }
  }
  return JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
}

/* ---- Export / Import ---- */
function openSettingsHub() {
  // Sync training-setting toggles with current db state
  const wl = document.getElementById('settingWakeLock');
  if (wl) wl.checked = !(db.settings && db.settings.wakeLock === false);
  const rs = document.getElementById('settingRestSound');
  const _restCfg = (typeof _getRestCfg === 'function') ? _getRestCfg() : (db.settings && db.settings.restTimer) || {};
  if (rs) rs.checked = _restCfg.sound !== false;
  const rir = document.getElementById('settingRir');
  if (rir) rir.checked = !!(db.settings && db.settings.rir);
  const unitBtn = document.getElementById('btnSettingsUnit');
  if (unitBtn) unitBtn.textContent = (db.settings && db.settings.unit === 'lbs') ? 'lbs' : 'kg';
  // C4: localize the training-settings labels added this session for EN users.
  if (typeof lang !== 'undefined' && lang === 'en') {
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    set('lblSettingsWakeLock', 'Keep screen on during training');
    set('lblSettingsWakeLockDesc', 'Screen stays on during workouts & HIIT');
    set('lblSettingsRestSound', 'Rest-timer sound');
    set('lblSettingsRestSoundDesc', 'Beep at the end of a rest period');
    set('lblSettingsRir', 'Show RPE as RIR');
    set('lblSettingsRirDesc', 'Reps in Reserve instead of RPE (RIR = 10 − RPE)');
    set('lblSettingsUnit', 'Unit');
    set('lblSettingsUnitDesc', 'Show weights in kilograms or pounds');
    set('lblAutoBackup', 'Backup on this device');
    set('btnCreateBackup', '💾 Back up now');
    set('btnRestoreAutoBackup', 'Restore');
    set('lblBackupHint', 'Switching phones: with an account, the new phone gets your data after signing in, except progress photos and the calorie calculator details. Save a file for those with "Save as file".');
  }
  if (typeof _refreshAutoBackupUI === 'function') _refreshAutoBackupUI();
  openModal('settingsHubModal');
}

function copyExport() {
  const text = document.getElementById('exportText');
  text.select();
  try { navigator.clipboard.writeText(text.value).catch(() => document.execCommand('copy')); }
  catch(e) { document.execCommand('copy'); }
  document.getElementById('copyConfirm').textContent = t('copied');
  document.getElementById('copyConfirm').style.display = 'block';
  showToast(t('copied'));
}

// Builds the full backup file. Returns { blob, name }.
async function buildExportFile() {
  // Ensure photo dataUrls are hydrated back into db so the backup includes them.
  if (typeof _ensurePhotosReady === 'function') await _ensurePhotosReady();
  // Chats of the former in-app AI coach live outside db (and still sync to
  // the cloud), so add them for a complete export (Art. 15/20 GDPR). Import
  // ignores this key.
  const exportObj = Object.assign({}, db);
  try {
    const chats = JSON.parse(localStorage.getItem('gym_ai_chats') || 'null');
    if (chats && (Array.isArray(chats) ? chats.length : Object.keys(chats).length)) exportObj.aiCoachChats = chats;
  } catch (e) { /* unreadable: leave out */ }
  const json = JSON.stringify(exportObj);
  const date = new Date().toISOString().split('T')[0];
  const blob = new Blob([json], { type: 'application/json' });
  if (typeof CompressionStream === 'undefined') return { blob, name: `gymtrack_${date}.gymdata` };
  const stream = blob.stream().pipeThrough(new CompressionStream('gzip'));
  return { blob: await new Response(stream).blob(), name: `gymtrack_${date}.gymdata.gz` };
}

async function exportAsFile() {
  try {
    const file = await buildExportFile();
    _triggerDownload(file.blob, file.name);
    showToast(t('exportFileSuccess'));
  } catch(e) { showToast(t('exportFileError')); }
}

// E4: CSV export of all logged sets (Datum, Übung, Satz, kg, Wdh, RPE, …).
function exportWorkoutsCsv() {
  const de = lang !== 'en';
  const esc = v => {
    const s = (v == null ? '' : String(v));
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = de
    ? ['Datum', 'Uhrzeit', 'Übung', 'Gruppe', 'Satz', 'Typ', 'kg', 'Wdh', 'RPE', 'km', 'Zeit', 'Minuten', 'Haltezeit (s)']
    : ['Date', 'Time', 'Exercise', 'Group', 'Set', 'Type', 'kg', 'Reps', 'RPE', 'km', 'Time', 'Minutes', 'Hold (s)'];
  const rows = [header.join(';')];
  const fmtDate = ts => { const d = new Date(ts); return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`; };
  const fmtTime = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };

  const sorted = [...(db.workouts || [])].sort((a, b) => (a.startTime || a.date || 0) - (b.startTime || b.date || 0));
  sorted.forEach(w => {
    const ts = w.startTime || w.date;
    (w.exercises || []).forEach(e => {
      const exObj = e.isCustom ? null : getEx(e.exId);
      const exName = e.isCustom ? e.customName : (exObj ? exObj.name : e.exId);
      const cat = entryBadgeLabel(e);
      (e.sets || []).forEach((s, i) => {
        rows.push([
          fmtDate(ts), fmtTime(ts), esc(exName), esc(cat), i + 1,
          s.type || 'N',
          s.weight != null ? s.weight : '',
          s.reps != null ? s.reps : '',
          s.rpe != null ? s.rpe : '',
          s.km != null ? s.km : '',
          s.time || '',
          s.minutes != null ? s.minutes : '',
          s.secs != null ? s.secs : ''
        ].join(';'));
      });
    });
  });

  if (rows.length <= 1) { showToast(de ? 'Keine Workouts zum Exportieren' : 'No workouts to export'); return; }
  const csv = '﻿' + rows.join('\r\n'); // BOM for Excel
  const date = new Date().toISOString().split('T')[0];
  _triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `dscpln_workouts_${date}.csv`);
  showToast(de ? '✓ CSV exportiert' : '✓ CSV exported');
}

function _triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function shareToNotes() {
  // Prepare backup code first (fills hidden textarea)
  if (typeof _ensurePhotosReady === 'function') await _ensurePhotosReady();
  const payload = await compressPayload(db);
  document.getElementById('exportText').value = payload;

  if (navigator.share) {
    try {
      await navigator.share({ title: 'GymTrack Backup', text: payload });
    } catch(e) {
      if (e.name !== 'AbortError') copyExport();
    }
  } else {
    copyExport();
  }
}

async function exportToNotesReadable() {
  const months = ['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
  const fmt = ts => {
    const d = new Date(ts);
    return `${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}`;
  };
  const fmtTime = ts => {
    if (!ts) return '';
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  };

  const sorted = [...db.workouts].sort((a, b) =>
    new Date(b.date || b.startTime) - new Date(a.date || a.startTime)
  );

  let lines = ['DSCPLN — Trainings-Verlauf', `Exportiert: ${fmt(Date.now())}`, ''];

  sorted.forEach(w => {
    const dateStr = fmt(w.date || w.startTime);
    const from = fmtTime(w.startTime);
    const to   = fmtTime(w.endTime);
    const dur  = (w.startTime && w.endTime)
      ? ` (${Math.round((w.endTime - w.startTime) / 60000)} min)`
      : '';
    lines.push(`▶ ${dateStr}${from ? '  ' + from + (to ? '–' + to : '') : ''}${dur}`);
    if (w.note) lines.push(`  Notiz: ${w.note}`);

    (w.exercises || []).forEach(ex => {
      const exObj = db.exercises.find(e => e.id === ex.exId);
      const exName = ex.isCustom ? ex.customName : (exObj ? exObj.name : ex.exId);
      lines.push(`  • ${exName}`);
      (ex.sets || []).forEach((st, si) => {
        let setLine = `    ${si + 1}.`;
        if (st.type && st.type !== 'N') setLine += ` [${st.type}]`;
        if (st.weight != null && st.reps != null) setLine += ` ${st.weight} kg × ${st.reps} Wdh`;
        else if (st.reps != null) setLine += ` ${st.reps} Wdh`;
        else if (st.km != null) setLine += ` ${st.km} km`;
        else if (st.minutes != null) setLine += ` ${st.minutes} min`;
        else if (st.secs != null) setLine += `${Number(st.weight) ? ` ${st.weight} kg` : ''} ${st.secs} s`;
        if (st.time) setLine += ` / ${st.time} min`;
        if (st.rpe != null) setLine += `  RPE ${st.rpe}`;
        lines.push(setLine);
      });
    });
    lines.push('');
  });

  const text = lines.join('\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Meine Trainings', text });
      return;
    } catch(e) {
      if (e.name === 'AbortError') return;
    }
  }
  // Fallback: copy to clipboard
  try {
    await navigator.clipboard.writeText(text);
    showToast(lang==='en'?'✓ History copied!':'✓ Verlauf kopiert!');
  } catch(e) { showToast('Fehler beim Kopieren'); }
}

function openImportModal() {
  document.getElementById('importText').value = '';
  const fi = document.getElementById('importFileInput');
  if (fi) fi.value = '';
  if (!_importRunning) document.getElementById('importStatus').textContent = '';
  openModal('importModal');
}

/* Typ einer importierten Übung aus einem alten Backup/Code, der nur eine
   Kategorie kennt: Typ-Tabelle des Imports, dann die eigene, dann eine
   Schätzung aus dem Kategorienamen. */
function _legacyImportType(category, importedCats) {
  if (importedCats && EX_TYPES.includes(importedCats[category])) return importedCats[category];
  if (LEGACY_CAT_TYPE[category] || (db.customCategories && db.customCategories[category])) return legacyCategoryType(category);
  const c = String(category || '').toLowerCase();
  if (/cardio|lauf|ausdauer|run|hiit|ausd/.test(c)) return 'cardio';
  if (/dehnen|stretch|yoga|flex/.test(c)) return 'stretch';
  if (/zeit|stopp|timer/.test(c)) return 'time';
  return 'strength';
}

/* Übernimmt eine importierte Übung, falls es sie noch nicht gibt. Bestehende
   Übungen und ihre Daten werden nie angefasst. Typ, Abteilung und Muskeln
   landen wie bei jeder Übung in exerciseFlags. */
function _adoptImportedExercise(ex, imported) {
  if (!ex || ex.id == null || db.exercises.find(e => e.id === ex.id)) return;
  const { type, muscles, ...rest } = ex;   // share codes carry these inline
  if (rest.category == null) rest.category = legacyCategoryForType(type, rest.domain);
  db.exercises.push(rest);

  const src   = imported && imported.exerciseFlags && imported.exerciseFlags[ex.id];
  const patch = Object.assign({}, src || {});
  if (EX_TYPES.includes(type)) patch.type = type;
  if (!EX_TYPES.includes(patch.type)) patch.type = _legacyImportType(ex.category, imported && imported.customCategories);
  if (!patch.domain && (rest.domain === DOMAIN_GYM || rest.domain === DOMAIN_MOBILITY)) patch.domain = rest.domain;
  if (muscles && typeof muscles === 'object' && !patch.muscles) patch.muscles = muscles;
  if (!db.exerciseFlags) db.exerciseFlags = {};
  db.exerciseFlags[ex.id] = Object.assign({}, db.exerciseFlags[ex.id], patch);
}

// Unchanged built-in entry (id and name as shipped)?
const _isBuiltIn = defaults => x => !!x && defaults.some(d => d.id === x.id && d.name === x.name);
const _isBuiltInExercise = x => _isBuiltIn(DEFAULT_EXERCISES)(x) || (!!x && x.id === 'e11' && x.name === 'Seilspringen'); // e11: migration 3
const _isBuiltInFood = x => _isBuiltIn(DEFAULT_FOODS)(x);

// True on a device nobody has used yet (only the built-in defaults). Only then
// may an import take over settings and defaults instead of just filling gaps.
function _isFreshDevice() {
  const used = ['workouts', 'templates', 'programs', 'measurements', 'progressPics', 'supplements',
    'supplementLog', 'nutritionLog', 'mealPlans', 'achievements'].some(k => db[k] && db[k].length);
  return !used && !db.currentWorkout &&
    (db.exercises || []).every(_isBuiltInExercise) && (db.foodLibrary || []).every(_isBuiltInFood);
}

const _isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Copies whole entries that dst lacks. Never mixes two versions of one entry.
function _addMissing(dst, src) {
  Object.keys(src).forEach(k => { if (dst[k] === undefined || dst[k] === null) dst[k] = src[k]; });
  return dst;
}

const _IMPORT_LISTS = ['exercises', 'workouts', 'templates', 'programs', 'measurements', 'progressPics', 'supplements',
  'nutritionLog', 'foodLibrary', 'mealPlans', 'achievements'];

// Ids end up in HTML attributes and handlers; no real one contains markup characters.
const _isSafeId = id => id != null && id !== '' && !/[<>"'&`]/.test(String(id));

const _cleanTemplate = x => { x.exerciseIds = (Array.isArray(x.exerciseIds) ? x.exerciseIds : []).filter(_isSafeId); };

function _dropProtoKeys(o) {
  Object.keys(o).forEach(k => {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') delete o[k];
    else if (o[k] && typeof o[k] === 'object') _dropProtoKeys(o[k]);
  });
}

/* A backup file can come from anywhere. Cleans the parsed file in place: broken
   records are skipped, values that are markup-free by nature are enforced.
   Output is escaped as well; this is the second line of defence. */
function _cleanBackup(data) {
  _dropProtoKeys(data);
  _IMPORT_LISTS.forEach(k => {
    if (data[k] === undefined) return;
    data[k] = Array.isArray(data[k]) ? data[k].filter(x => _isMap(x) && _isSafeId(x.id)) : [];
  });
  data.supplementLog = Array.isArray(data.supplementLog) ? data.supplementLog.filter(x => _isMap(x) && _isSafeId(x.supId) && (x.id == null || _isSafeId(x.id))) : [];
  ['exercises', 'templates', 'programs', 'supplements', 'foodLibrary', 'nutritionLog'].forEach(k => (data[k] || []).forEach(x => {
    x.name = x.name == null || x.name === '' ? '?' : String(x.name);
  }));

  const cleanSets = sets => {
    sets = Array.isArray(sets) ? sets.filter(_isMap) : [];
    sets.forEach(st => Object.keys(st).forEach(f => {
      if (typeof st[f] === 'string') st[f] = st[f].replace(/[<>"'`&]/g, '');
      else if (st[f] && typeof st[f] === 'object') delete st[f];
    }));
    return sets;
  };
  const cleanEntries = w => {
    w.exercises = Array.isArray(w.exercises) ? w.exercises.filter(_isMap) : [];
    w.exercises.forEach(e => {
      if (e.exType && !EX_TYPES.includes(e.exType)) delete e.exType;
      e.sets = cleanSets(e.sets);
      if (e.hiitSets !== undefined) e.hiitSets = cleanSets(e.hiitSets);
      if (e.timerSec !== undefined) e.timerSec = Number(e.timerSec) || 0;
    });
  };
  (data.workouts || []).forEach(cleanEntries);
  // History and sync need both times; one can stand in for the other.
  data.workouts = (data.workouts || []).filter(w => {
    const start = _toMs(w.startTime), date = _toMs(w.date);
    w.startTime = start || date;
    w.date = date || start;
    return w.date != null;
  });
  if (_isMap(data.currentWorkout)) cleanEntries(data.currentWorkout); else data.currentWorkout = null;

  if (data.progressPics) data.progressPics = data.progressPics.filter(p => !p.dataUrl || /^data:image\/[\w.+-]+;base64,/.test(p.dataUrl));
  const toNumbers = (o, fields) => fields.forEach(f => {
    if (o[f] == null || typeof o[f] === 'number') return;
    const n = Number(typeof o[f] === 'string' ? o[f].replace(',', '.') : o[f]);
    if (Number.isFinite(n)) o[f] = n; else delete o[f];
  });
  [...(data.foodLibrary || []), ...(data.nutritionLog || [])].forEach(f => toNumbers(f, ['calories', 'protein', 'carbs', 'fat', 'servingSize', 'grams']));
  (data.templates || []).forEach(_cleanTemplate);
  (data.measurements || []).forEach(m => toNumbers(m, ['weight', 'bf']));
  (data.supplements || []).forEach(s => {
    toNumbers(s, ['frequencyValue', 'supplySize', 'lastRefillTakenCount']);
    if (!['capsule', 'powder', 'liquid', 'tablet'].includes(s.form)) delete s.form;
    if (!['morgens', 'mittags', 'abends', 'vor_training', 'nach_training', 'egal'].includes(s.timeOfDay)) delete s.timeOfDay;
    if (s.frequencyDays != null) s.frequencyDays = (Array.isArray(s.frequencyDays) ? s.frequencyDays : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  });
  if (_isMap(data.nutritionGoals)) toNumbers(data.nutritionGoals, ['calories', 'protein', 'carbs', 'fat', 'weight', 'height', 'age']);

  if (_isMap(data.weekStatus)) {
    const ws = data.weekStatus;
    if (ws.mode !== 'normal' && !ABSENCE_MODES.includes(ws.mode)) ws.mode = 'normal';
    ws.absences = (Array.isArray(ws.absences) ? ws.absences : []).filter(a =>
      _isMap(a) && a.id != null && ABSENCE_MODES.includes(a.mode) && _abValidIso(a.from) && (a.to == null || _abValidIso(a.to)));
    if (_isMap(ws.comeback) && ws.comeback.units !== undefined) {
      ws.comeback.units = (Array.isArray(ws.comeback.units) ? ws.comeback.units : []).filter(u => _isMap(u) && Array.isArray(u.exercises));
      if (!ws.comeback.units.length) delete ws.comeback;
    }
  } else delete data.weekStatus;
  return data;
}

// Adds records of a list by id. Existing records are never touched.
function _addById(key, records) {
  if (!Array.isArray(records)) return;
  if (!Array.isArray(db[key])) db[key] = [];
  const known = new Set(db[key].map(x => x && String(x.id)));
  records.forEach(x => {
    if (known.has(String(x.id))) return;
    known.add(String(x.id));
    db[key].push(x);
  });
}

/* Merges a full backup into `db`. Synchronous on purpose: nothing else (sync,
   sign-in, a tap) can run in between. The caller hands in shallow copies. */
function _mergeBackup(imported, signedIn, photosReady) {
  // Settings that came from the account are not defaults, even if there is no training yet.
  const fresh = _isFreshDevice() &&
    (!signedIn || localStorage.getItem(NEW_PROFILE_KEY) === window.currentSession.user.id);
  // Alte Backups: die Typ-Tabelle ihrer Kategorien wird nur ergänzt (nie
  // überschrieben), damit ihre frei eingetragenen Workout-Einträge ihren Typ behalten.
  if (imported.customCategories && typeof imported.customCategories === 'object') {
    if (!db.customCategories) db.customCategories = {};
    Object.entries(imported.customCategories).forEach(([k, v]) => {
      if (db.customCategories[k] == null && EX_TYPES.includes(v)) db.customCategories[k] = v;
    });
  }

  // Untouched built-in entries make room for the imported version (renamed
  // exercises, own values). Signed in, the cloud already decided on them.
  const replaceBuiltIn = (key, isBuiltIn) => {
    const ids = new Set((imported[key] || []).map(x => String(x.id)));
    if (!ids.size || (signedIn && !fresh)) return;
    db[key] = (db[key] || []).filter(x => !isBuiltIn(x) ||
      (key === 'exercises' && !fresh && db.exerciseFlags && db.exerciseFlags[x.id]) ||
      (!fresh && !ids.has(String(x.id))));
  };
  replaceBuiltIn('exercises', _isBuiltInExercise);
  replaceBuiltIn('foodLibrary', _isBuiltInFood);

  imported.exercises.forEach(ex => _adoptImportedExercise(ex, imported));
  ['workouts', 'templates', 'programs', 'measurements', 'supplements', 'nutritionLog', 'foodLibrary', 'achievements']
    .forEach(k => _addById(k, imported[k]));
  if (!db.supplementLog) db.supplementLog = [];
  imported.supplementLog.forEach(l => {
    if (db.supplementLog.find(x => x.date === l.date && x.supId === l.supId)) return;
    if (!l.id) l.id = 'suplog_' + uid();
    db.supplementLog.push(l);
  });

  // Photos: an entry that lost its image gets it back from the file.
  (imported.progressPics || []).forEach(p => {
    const have = (db.progressPics || []).find(x => String(x.id) === String(p.id));
    if (photosReady && have && !have.dataUrl && p.dataUrl) have.dataUrl = p.dataUrl;
  });
  _addById('progressPics', imported.progressPics);
  if (db.progressPics) db.progressPics.sort((a, b) => new Date(b.date) - new Date(a.date));

  // Only one meal plan can be active; the one already active here stays it.
  if ((db.mealPlans || []).some(p => p && p.active)) (imported.mealPlans || []).forEach(p => { p.active = false; });
  _addById('mealPlans', imported.mealPlans);
  // Very old backups: plan text, turned into a plan by migration 5.
  if (!(db.mealPlans || []).length && typeof imported.mealPlanText === 'string' && !db.mealPlanText) db.mealPlanText = imported.mealPlanText;

  if (!db.exerciseFlags) db.exerciseFlags = {};
  if (_isMap(imported.exerciseFlags)) _addMissing(db.exerciseFlags, imported.exerciseFlags);

  if (_isMap(imported.settings)) {
    const src = imported.settings, dst = db.settings;
    // Own muscles and their category mapping are data, not preferences: always bring them along.
    if (!fresh && Array.isArray(src.customMuscles) && Array.isArray(dst.customMuscles)) {
      const known = new Set(dst.customMuscles.map(m => m && m.id));
      dst.customMuscles = dst.customMuscles.concat(src.customMuscles.filter(m => _isMap(m) && !known.has(m.id)));
    }
    if (!fresh && _isMap(src.categoryMuscles) && _isMap(dst.categoryMuscles)) dst.categoryMuscles = _addMissing(Object.assign({}, dst.categoryMuscles), src.categoryMuscles);
    if (fresh) Object.assign(dst, src); else _addMissing(dst, src);
  }
  if (!db.settings.restTimer && _isMap(imported.restTimer)) db.settings.restTimer = imported.restTimer;

  // Body details of the calorie calculator exist on the device only.
  if (_isMap(imported.nutritionGoals)) {
    db.nutritionGoals = fresh ? imported.nutritionGoals : _addMissing(Object.assign({}, db.nutritionGoals), imported.nutritionGoals);
  }

  if (imported.weekStatus) {
    if (fresh) db.weekStatus = imported.weekStatus;
    else {
      const ws = db.weekStatus = Object.assign({}, db.weekStatus);
      const known = new Set((ws.absences || []).map(a => a && String(a.id)));
      ws.absences = (ws.absences || []).concat(imported.weekStatus.absences.filter(a => !known.has(String(a.id))));
      if (!ws.lastPause && imported.weekStatus.lastPause) ws.lastPause = imported.weekStatus.lastPause;
    }
  }

  const ap = imported.activeProgram;
  const knownProgram = prog => _isMap(prog) && (db.programs || []).some(p => String(p.id) === String(prog.id));
  if (!knownProgram(db.activeProgram) && knownProgram(ap)) db.activeProgram = ap;

  // Running workout: same rules as taking it over from the cloud (js/sync.js).
  if (imported.currentWorkout) _adoptRemoteCurrentWorkout({ current_workout: imported.currentWorkout });
  runMigrations(db, true);
  return fresh;
}

const _withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// An error whose message is meant for the person.
function _importError(key) { const e = new Error(key); e.userKey = key; return e; }

async function _importBackup(raw) {
  const imported = _cleanBackup(raw);

  // With an account the cloud comes first: otherwise the save below would push
  // this device's still empty profile over the real one.
  const account = () => window.supabaseClient && window.currentSession && _syncConsentOk() ? window.currentSession.user.id : null;
  let syncedFor = null;
  const syncFirst = async () => {
    for (let i = 0; i < 3 && account() !== syncedFor; i++) {
      const user = account();
      if (user) {
        // Someone else's account? The sign-in dialog asks first (runPostSignInSync).
        if (window._syncedUserId !== user && !_isFreshDevice() && localStorage.getItem(LAST_ACCOUNT_KEY) !== user) throw _importError('importNeedsSync');
        let r = null;
        try { r = await syncAll(); } catch (e) { console.warn('[Import] sync failed:', e && e.message); }
        if (!r || r.failed.length) throw _importError('importNeedsSync');
      }
      syncedFor = user;
    }
    if (account() !== syncedFor) throw _importError('importNeedsSync');
  };
  await syncFirst();

  // Images go to IndexedDB first; inline they could exceed the localStorage quota.
  let photosReady = false;
  try { await _withTimeout(_ensurePhotosReady(), 4000); photosReady = _photosRead; } catch (e) { /* no IndexedDB: photos stay inline */ }
  const newPhotos = [];
  const ownPhoto = id => (db.progressPics || []).some(x => x && String(x.id) === String(id));
  for (const p of imported.progressPics || []) {
    // Until the store has been read, an own photo may be in there: never overwrite it.
    if (p.dataUrl && !_idbPhotoIds.has(p.id) && (photosReady || !ownPhoto(p.id))) {
      newPhotos.push(p.id);
      try { await _withTimeout(photoStorePut(p), 15000); } catch (e) { break; }
    }
  }

  // Photos nothing refers to, after a failed import. Own ones always stay.
  const dropNewPhotos = () => newPhotos.filter(id => !ownPhoto(id)).forEach(id => photoStoreDelete(id));

  // Signed in (or switched account) while the photos were written? No await
  // after this until the merge is stored.
  try { await syncFirst(); } catch (e) { dropNewPhotos(); throw e; }

  // Merge into a copy. Only a stored result counts, otherwise everything stays as it was.
  const before = db;
  const copy = Object.assign({}, before);
  Object.keys(copy).forEach(k => {
    if (k === 'currentWorkout' || !copy[k] || typeof copy[k] !== 'object') return;
    copy[k] = Array.isArray(copy[k]) ? copy[k].map(x => _isMap(x) ? Object.assign({}, x) : x) : Object.assign({}, copy[k]);
  });
  let fresh;
  try {
    db = copy;
    fresh = _mergeBackup(imported, !!syncedFor, photosReady);
    if (!_persistDb()) throw _importError('importStorageFull');
  } catch (e) {
    db = before;
    dropNewPhotos();
    throw e;
  }

  if (fresh) {
    if (db.settings.lang === 'de' || db.settings.lang === 'en') {
      lang = db.settings.lang;
      localStorage.setItem('gymLang', lang);
    }
    if (db.settings.theme) localStorage.setItem('gymtrack_theme', db.settings.theme);
    applyStoredTheme();
  }
  save(); // pushes to the cloud when signed in
  closeModal('importModal');
  applyTranslations();
  initUI(); renderStats(); renderHistory();
  if (typeof moveSide === 'function' && moveSide() === 'new') { await moveImportDone(true); return; }
  showToast(t(fresh ? 'importSuccess' : 'importSuccessKept'));
}

async function _mergeImportedDb(imported) {
  if (_isMap(imported) && Array.isArray(imported.exercises) && Array.isArray(imported.workouts)) return _importBackup(imported);

  // Share codes come from other people: same id and key rules as for backups.
  if (!_isMap(imported)) throw new Error('invalid');
  _dropProtoKeys(imported);
  const shared = list => (Array.isArray(list) ? list : []).filter(x => _isMap(x) && _isSafeId(x.id));
  if (imported.e) imported.e = shared(imported.e);
  if (imported.v === 'p' && imported.t) { imported.t = shared(imported.t); imported.t.forEach(_cleanTemplate); }
  if ([imported.v === 't' && imported.t, imported.v === 'p' && imported.p].some(x => x && !_isSafeId(x.id))) throw new Error('invalid');

  // Template-share format: {v:'t', t:{...}, e:[...]}
  if (imported.v === 't' && imported.t && imported.e) {
    imported.e.forEach(ex => _adoptImportedExercise(ex, imported));
    if (imported.t.id !== undefined && imported.t.id !== null) {
      imported.t.id = String(imported.t.id);
    }
    _cleanTemplate(imported.t);
    if (!db.templates.find(x => String(x.id) === String(imported.t.id))) db.templates.push(imported.t);
    if (typeof runMigrations === 'function') runMigrations(db, true);
    save(); closeModal('importModal'); renderTemplates(); renderExercises();
    showToast(t('tmplImportSuccess'));
    return;
  }
  // Program-share format: {v:'p', p:{...}, t:[...], e:[...]}
  if (imported.v === 'p' && imported.p && imported.t && imported.e) {
    imported.e.forEach(ex => _adoptImportedExercise(ex, imported));
    imported.t.forEach(tmpl => {
      if (tmpl.id !== undefined && tmpl.id !== null) {
        tmpl.id = String(tmpl.id);
      }
      if (!db.templates.find(x => String(x.id) === String(tmpl.id))) db.templates.push(tmpl);
    });
    if (imported.p.id !== undefined && imported.p.id !== null) {
      imported.p.id = String(imported.p.id);
    }
    if (imported.p.schedule) {
      for (let day in imported.p.schedule) {
        if (imported.p.schedule[day] !== undefined && imported.p.schedule[day] !== null) {
          imported.p.schedule[day] = String(imported.p.schedule[day]);
        }
      }
    }
    if (!db.programs) db.programs = [];
    if (!db.programs.find(x => String(x.id) === String(imported.p.id))) db.programs.push(imported.p);
    if (typeof runMigrations === 'function') runMigrations(db, true);
    save(); closeModal('importModal'); renderTemplates(); renderExercises();
    if (typeof renderPrograms === 'function') renderPrograms();
    showToast(lang==='en'?'✓ Program imported!':'✓ Programm importiert!');
    return;
  }
  throw new Error('invalid');
}

let _importRunning = false;
// One import at a time, visible while it runs, readable message when it fails.
async function _runImport(read) {
  if (_importRunning) return;
  _importRunning = true;
  const btn = document.getElementById('btnDoImport');
  const input = document.getElementById('importFileInput');
  const status = document.getElementById('importStatus');
  btn.disabled = input.disabled = true;
  status.textContent = t('importRunning');
  try {
    await _mergeImportedDb(await read());
    status.textContent = '';
  } catch (e) {
    console.warn('[Import] failed:', e && e.message);
    status.textContent = t((e && e.userKey) || 'importError');
  } finally {
    _importRunning = false;
    btn.disabled = input.disabled = false;
  }
}

async function doImport() {
  const raw = document.getElementById('importText').value.trim();
  if (!raw) { showAlert(t('enterExportCode')); return; }
  await _runImport(() => decompressPayload(raw));
}

async function importFromFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  await _runImport(async () => {
    let text;
    if (file.name.endsWith('.gz') && typeof DecompressionStream !== 'undefined') {
      const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
      text = await new Response(stream).text();
    } else {
      text = await file.text();
    }
    try { return JSON.parse(text); }
    catch { return JSON.parse(decodeURIComponent(escape(atob(text.trim())))); }
  });
  event.target.value = '';
}

/* ---- Template Share ---- */
// Was eine geteilte Übung mitnimmt: Typ, Abteilung und Muskeln (category nur
// noch für alte App-Versionen, die den Code importieren).
function _shareExercise(ex) {
  const flags = (db.exerciseFlags || {})[ex.id] || {};
  return {
    id: ex.id, name: ex.name, category: ex.category || '',
    type: getExType(ex), domain: getExerciseDomain(ex),
    ...(flags.muscles ? { muscles: flags.muscles } : {}),
    ...(ex.notes ? { notes: ex.notes } : {})
  };
}
window._shareExercise = _shareExercise;

async function openTemplateShare(tmplId) {
  const tmpl = db.templates.find(x => x.id === tmplId);
  if (!tmpl) return;
  const exercises = tmpl.exerciseIds
    .map(id => db.exercises.find(e => e.id === id))
    .filter(Boolean)
    .map(_shareExercise);
  const payload = { v: 't', t: { id: tmpl.id, name: tmpl.name, exerciseIds: tmpl.exerciseIds }, e: exercises };
  const code    = await compressPayload(payload);
  document.getElementById('tmplShareCode').value = code;
  document.getElementById('tmplShareName').textContent = tmpl.name;
  document.getElementById('tmplShareCopyConfirm').style.display = 'none';
  openModal('tmplShareModal');
}

function copyTemplateShare() {
  const text = document.getElementById('tmplShareCode');
  text.select();
  try { navigator.clipboard.writeText(text.value).catch(() => document.execCommand('copy')); }
  catch(e) { document.execCommand('copy'); }
  document.getElementById('tmplShareCopyConfirm').style.display = 'block';
  showToast(t('copied'));
}

async function shareTemplateNative() {
  const code = document.getElementById('tmplShareCode').value;
  const name = document.getElementById('tmplShareName').textContent;
  if (navigator.share) {
    try {
      await navigator.share({ title: `GymTrack: ${name}`, text: code });
    } catch(e) {
      if (e.name !== 'AbortError') copyTemplateShare();
    }
  } else {
    copyTemplateShare();
  }
}

// Swipe down to close gesture for all modals
document.addEventListener('DOMContentLoaded', () => {
  initSwipeToClose();
});

function initSwipeToClose() {
  const modals = document.querySelectorAll('.modal');
  modals.forEach(modal => {
    const handle = modal.querySelector('.modal-handle');
    if (!handle) return;
    
    const overlay = modal.closest('.modal-overlay');
    if (!overlay) return;
    const modalId = overlay.id;

    let startY = 0;
    let currentY = 0;
    let isDragging = false;

    handle.addEventListener('touchstart', e => {
      startY = e.touches[0].clientY;
      isDragging = true;
      modal.style.transition = 'none'; // Disable transition during active drag
    }, { passive: true });

    handle.addEventListener('touchmove', e => {
      if (!isDragging) return;
      currentY = e.touches[0].clientY;
      const diffY = currentY - startY;
      
      if (diffY > 0) {
        modal.style.transform = `translateY(${diffY}px)`;
      }
    }, { passive: true });

    handle.addEventListener('touchend', e => {
      if (!isDragging) return;
      isDragging = false;
      modal.style.transition = ''; // Reset transition style

      const diffY = currentY - startY;
      if (diffY > 120) {
        // Dragged down far enough - animate slide down and close
        modal.style.transition = 'transform 0.22s cubic-bezier(0.32, 0.72, 0, 1)';
        modal.style.transform = 'translateY(100%)';
        setTimeout(() => {
          if (SUB_MODALS.includes(modalId)) {
            closeSubModal(modalId);
          } else {
            closeModal(modalId);
          }
          // Reset styles after modal closing is triggered
          modal.style.transition = '';
          modal.style.transform = '';
        }, 220);
      } else {
        // Snap back up
        modal.style.transform = '';
      }
      startY = 0;
      currentY = 0;
    });
  });
}
