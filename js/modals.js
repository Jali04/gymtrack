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
    set('lblBackupHint', 'Switching phones: with an account, the new phone gets all your data automatically after signing in. To be safe, tap "Back up now" first and also "Save as file".');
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
      const exName = exObj ? exObj.name : ex.exId;
      lines.push(`  • ${exName}`);
      (ex.sets || []).forEach((st, si) => {
        let setLine = `    ${si + 1}.`;
        if (st.type && st.type !== 'N') setLine += ` [${st.type}]`;
        if (st.weight != null && st.reps != null) setLine += ` ${st.weight} kg × ${st.reps} Wdh`;
        else if (st.distance != null) setLine += ` ${st.distance} km`;
        if (st.time != null) setLine += ` / ${st.time} min`;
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

// True on a device nobody has used yet (only the built-in defaults). Only then
// may an import take over settings and defaults instead of just filling gaps.
// Signed in, the first sync must be done, otherwise "empty" only means "not loaded yet".
function _isFreshDevice() {
  if (window.currentSession && !localStorage.getItem('dscpln_last_cloud_sync')) return false;
  const used = ['workouts', 'templates', 'programs', 'measurements', 'progressPics', 'supplements',
    'supplementLog', 'nutritionLog', 'mealPlans', 'achievements'].some(k => db[k] && db[k].length);
  const builtIn = [...DEFAULT_EXERCISES, { id: 'e11', name: 'Seilspringen' }]; // e11: added by migration 3
  const isOwn = defaults => x => !defaults.some(d => d.id === x.id && d.name === x.name);
  const ownExercise = (db.exercises || []).some(isOwn(builtIn));
  const ownFood = (db.foodLibrary || []).some(isOwn(DEFAULT_FOODS));
  return !used && !ownExercise && !ownFood && !db.currentWorkout;
}

const _isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Copies keys from src that dst does not have yet (nested maps included).
function _fillGaps(dst, src) {
  Object.keys(src).forEach(k => {
    if (k === '__proto__') return;
    if (dst[k] === undefined || dst[k] === null) dst[k] = src[k];
    else if (_isMap(dst[k]) && _isMap(src[k])) _fillGaps(dst[k], src[k]);
  });
  return dst;
}

/* Everything of a full backup besides exercises, workouts, plans, body data and
   supplements: nutrition, achievements, settings, muscle/type flags, week status,
   active program, running workout. Records are only added, never replaced. */
function _mergeImportedExtras(imported, fresh) {
  const addById = key => {
    if (!Array.isArray(imported[key])) return;
    if (!Array.isArray(db[key])) db[key] = [];
    const known = new Set(db[key].map(x => x && String(x.id)));
    imported[key].forEach(x => {
      if (!x || x.id == null || known.has(String(x.id))) return;
      known.add(String(x.id));
      db[key].push(x);
    });
  };
  addById('nutritionLog');
  addById('foodLibrary');
  addById('achievements');

  // Only one meal plan can be active; the one already active here stays it.
  const hadActivePlan = (db.mealPlans || []).some(p => p && p.active);
  const knownPlans = new Set((db.mealPlans || []).map(p => p && p.id));
  addById('mealPlans');
  if (hadActivePlan) db.mealPlans.forEach(p => { if (p && !knownPlans.has(p.id)) p.active = false; });
  // Very old backups: plan text, turned into a plan by migration 5.
  if (!(db.mealPlans || []).length && typeof imported.mealPlanText === 'string' && !db.mealPlanText) db.mealPlanText = imported.mealPlanText;

  const mergeMap = key => {
    if (!_isMap(imported[key])) return;
    db[key] = fresh ? Object.assign({}, db[key], imported[key]) : _fillGaps(db[key] || {}, imported[key]);
  };
  mergeMap('settings');
  mergeMap('exerciseFlags');
  if (fresh && _isMap(imported.nutritionGoals)) db.nutritionGoals = imported.nutritionGoals;
  if (_isMap(imported.weekStatus)) {
    if (fresh) db.weekStatus = imported.weekStatus;
    else if (!(db.weekStatus && db.weekStatus.absences) && imported.weekStatus.absences) {
      db.weekStatus = Object.assign({}, db.weekStatus, { absences: imported.weekStatus.absences });
    }
  }

  const ap = imported.activeProgram;
  if (!db.activeProgram && ap && (db.programs || []).some(p => String(p.id) === String(ap.id))) db.activeProgram = ap;

  // Running workout: same rules as taking it over from the cloud (js/sync.js).
  if (imported.currentWorkout && typeof _adoptRemoteCurrentWorkout === 'function') {
    _adoptRemoteCurrentWorkout({ current_workout: imported.currentWorkout });
  }

  if (fresh) {
    if (db.settings.lang === 'de' || db.settings.lang === 'en') {
      lang = db.settings.lang;
      localStorage.setItem('gymLang', lang);
    }
    if (db.settings.theme) localStorage.setItem('gymtrack_theme', db.settings.theme);
    if (typeof applyStoredTheme === 'function') applyStoredTheme();
  }
}

async function _mergeImportedDb(imported) {
  // Alte Backups: die Typ-Tabelle ihrer Kategorien wird nur ergänzt (nie
  // überschrieben), damit ihre frei eingetragenen Workout-Einträge ihren Typ behalten.
  if (imported.customCategories && typeof imported.customCategories === 'object') {
    if (!db.customCategories) db.customCategories = {};
    Object.entries(imported.customCategories).forEach(([k, v]) => {
      if (db.customCategories[k] == null && EX_TYPES.includes(v)) db.customCategories[k] = v;
    });
  }

  // Template-share format: {v:'t', t:{...}, e:[...]}
  if (imported.v === 't' && imported.t && imported.e) {
    imported.e.forEach(ex => _adoptImportedExercise(ex, imported));
    if (imported.t.id !== undefined && imported.t.id !== null) {
      imported.t.id = String(imported.t.id);
    }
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
  if (!Array.isArray(imported.exercises) || !Array.isArray(imported.workouts)) throw new Error('invalid');
  if (typeof _ensurePhotosReady === 'function') await _ensurePhotosReady();
  const fresh = _isFreshDevice();
  // Untouched defaults make room for the imported versions (renamed exercises, notes, own values).
  if (fresh && imported.exercises.length) db.exercises = [];
  if (fresh && Array.isArray(imported.foodLibrary) && imported.foodLibrary.length) db.foodLibrary = [];
  imported.exercises.forEach(ex => _adoptImportedExercise(ex, imported));
  imported.workouts.forEach(w  => { if (!db.workouts.find(x  => x.id === w.id))  db.workouts.push(w); });
  if (imported.templates) {
    imported.templates.forEach(tmpl => { if (!db.templates.find(x => x.id === tmpl.id)) db.templates.push(tmpl); });
  }
  if (imported.programs) {
    if (!db.programs) db.programs = [];
    imported.programs.forEach(p => { if (!db.programs.find(x => x.id === p.id)) db.programs.push(p); });
  }
  if (imported.measurements) {
    if (!db.measurements) db.measurements = [];
    imported.measurements.forEach(m => { if (!db.measurements.find(x => x.id === m.id)) db.measurements.push(m); });
  }
  // Progress photos: restore image bytes into IndexedDB so they survive and
  // don't bloat the localStorage blob. (Previously photos were dropped on import.)
  if (imported.progressPics) {
    if (!db.progressPics) db.progressPics = [];
    // Wait for IndexedDB: a photo still inline at save() can exceed the
    // localStorage quota, and then nothing of the import would be stored.
    for (const p of imported.progressPics) {
      if (!p || db.progressPics.find(x => x.id === p.id)) continue;
      if (p.dataUrl && typeof photoStorePut === 'function') await photoStorePut(p);
      db.progressPics.push(p);
    }
    db.progressPics.sort((a, b) => new Date(b.date) - new Date(a.date));
  }
  if (imported.supplements) {
    if (!db.supplements) db.supplements = [];
    imported.supplements.forEach(s => { if (!db.supplements.find(x => x.id === s.id)) db.supplements.push(s); });
  }
  if (imported.supplementLog) {
    if (!db.supplementLog) db.supplementLog = [];
    imported.supplementLog.forEach(l => {
      if (!db.supplementLog.find(x => x.date === l.date && x.supId === l.supId)) {
        if (!l.id) l.id = 'suplog_' + uid();
        db.supplementLog.push(l);
      }
    });
  }
  _mergeImportedExtras(imported, fresh);
  if (typeof runMigrations === 'function') runMigrations(db, true);
  save();
  const stored = _persistDb(); // save() does not report a full storage
  closeModal('importModal');
  if (typeof applyTranslations === 'function') applyTranslations();
  if (typeof initUI === 'function') initUI();
  renderStats(); renderHistory();
  if (stored && typeof moveSide === 'function' && moveSide() === 'new') moveImportDone();
  if (stored) showToast(t('importSuccess'));
  else showAlert(t('importStorageFull'));
}

async function doImport() {
  const raw = document.getElementById('importText').value.trim();
  if (!raw) { showAlert(t('enterExportCode')); return; }
  try {
    const imported = await decompressPayload(raw);
    await _mergeImportedDb(imported);
  } catch(e) { showAlert(t('importError')); }
}

async function importFromFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    let text;
    if (file.name.endsWith('.gz') && typeof DecompressionStream !== 'undefined') {
      const buf = await file.arrayBuffer();
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([buf]).stream().pipeThrough(ds);
      text = await new Response(stream).text();
    } else {
      text = await file.text();
    }
    let imported;
    try { imported = JSON.parse(text); }
    catch { imported = JSON.parse(decodeURIComponent(escape(atob(text.trim())))); }
    await _mergeImportedDb(imported);
  } catch(e) { showAlert(t('importError')); }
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
