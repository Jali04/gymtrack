/* =============================================
   DSCPLN — Comeback nach Pause
   Nach einer längeren Pause (Krank, Urlaub, Unterwegs oder einfach lange kein
   Training) schlägt die App ein paar Aufwärm-Sessions vor, statt direkt mit
   vollem Gewicht und vollem Volumen einzusteigen.

   Zustand liegt in db.weekStatus (wird schon mit dem Profil synchronisiert):
     weekStatus.lastPause = { mode, at }          letzte Pausen-Markierung
     weekStatus.comeback  = { key, status, startedAt, sessions, gapDays, reason }
       key       – Zeitpunkt des letzten Trainings VOR der Pause; daran wird
                   erkannt, ob für diese Pause schon entschieden wurde
       status    – 'active' | 'dismissed' | 'done'
   Alles additiv: fehlen die Felder, verhält sich die App wie bisher.
   ============================================= */

const COMEBACK_PAUSE_MODES = ['sick', 'vacation', 'travel'];
const COMEBACK_MIN_GAP_PLAIN  = 14; // Tage ohne Training ohne Pausen-Modus
const COMEBACK_MIN_GAP_PAUSED = 7;  // Tage ohne Training mit Krank/Urlaub/Unterwegs
const COMEBACK_EXPIRE_DAYS    = 21; // aktiver Comeback ohne Training → neu bewerten
const _DAY_MS = 24 * 60 * 60 * 1000;

function _cbEn() { return typeof lang !== 'undefined' && lang === 'en'; }
function _cbWs() { return db.weekStatus || (db.weekStatus = { weekKey: 0, mode: 'normal' }); }
function _cbWoTime(w) { return Number(w.startTime || w.date || 0); }
function _cbIsGym(w) { return (w.domain || 'gym') !== 'mobility'; }

// Merkt sich eine Pause, sobald Krank/Urlaub/Unterwegs gesetzt ist.
function comebackNotePause(mode) {
  if (!COMEBACK_PAUSE_MODES.includes(mode)) return;
  _cbWs().lastPause = { mode, at: Date.now() };
}

function _cbLastWorkoutTime(beforeTs) {
  let last = 0;
  (db.workouts || []).forEach(w => {
    if (!_cbIsGym(w)) return;
    const t = _cbWoTime(w);
    if (t > last && (beforeTs == null || t < beforeTs)) last = t;
  });
  return last;
}

// Plan je Pausenlänge: Gewichts- und Satz-Faktor pro Session.
function comebackPlan(gapDays, reason) {
  let w, s;
  if (gapDays < 21)      { w = [0.75, 0.9];             s = [0.6, 0.8]; }
  else if (gapDays < 42) { w = [0.65, 0.8, 0.9];        s = [0.5, 0.7, 0.85]; }
  else                   { w = [0.55, 0.7, 0.8, 0.9];   s = [0.5, 0.6, 0.75, 0.85]; }
  if (reason === 'sick') w = w.map(x => Math.round((x - 0.05) * 100) / 100);
  return { weight: w, sets: s };
}

// Erkennt, ob gerade ein Comeback angeboten werden sollte.
function _cbDetect() {
  const last = _cbLastWorkoutTime();
  if (!last) return null;
  const gapDays = Math.floor((Date.now() - last) / _DAY_MS);
  const ws = _cbWs();
  let reason = null;
  if (COMEBACK_PAUSE_MODES.includes(ws.mode)) reason = ws.mode;
  else if (typeof pauseAbsencesSince === 'function' && pauseAbsencesSince(last).length) {
    // Im Kalender eingetragene Pause (auch rückwirkend): die längste zählt als Grund.
    const list = pauseAbsencesSince(last).slice().sort((a, b) => _abDays(b) - _abDays(a));
    reason = list[0].mode;
  }
  else if (ws.lastPause && Number(ws.lastPause.at) > last && COMEBACK_PAUSE_MODES.includes(ws.lastPause.mode)) reason = ws.lastPause.mode;
  const minGap = reason ? COMEBACK_MIN_GAP_PAUSED : COMEBACK_MIN_GAP_PLAIN;
  if (gapDays < minGap) return null;
  return { key: last, gapDays, reason: reason || 'break' };
}

// Gesamtzustand für die UI:
//   { kind: 'offer', gapDays, reason, plan }
//   { kind: 'active', session, sessions, weightPct, setsPct, cb }
//   null
function getComebackState() {
  if (!db || !Array.isArray(db.workouts)) return null;
  const ws = _cbWs();
  const cb = ws.comeback;

  if (cb && cb.status === 'active') {
    const done = (db.workouts || []).filter(w => _cbIsGym(w) && _cbWoTime(w) >= cb.startedAt).length;
    const sessions = Number(cb.sessions) || 0;
    const lastActivity = Math.max(cb.startedAt, _cbLastWorkoutTime());
    const expired = (Date.now() - lastActivity) > COMEBACK_EXPIRE_DAYS * _DAY_MS;
    if (done >= sessions || expired) {
      // Comeback vorbei: der vorübergehende Plan wird entfernt, das Trainingslog bleibt.
      _cbFinish(cb);
      if (typeof save === 'function') save();
    } else {
      const plan = comebackPlan(cb.gapDays, cb.reason);
      return {
        kind: 'active', session: done + 1, sessions,
        weightPct: plan.weight[done] || 0.9, setsPct: plan.sets[done] || 0.85, cb
      };
    }
  }

  const det = _cbDetect();
  if (!det) return null;
  if (cb && Number(cb.key) === det.key && cb.status !== 'active') return null; // für diese Pause schon entschieden
  return { kind: 'offer', gapDays: det.gapDays, reason: det.reason, key: det.key, plan: comebackPlan(det.gapDays, det.reason) };
}

function _cbFinish(cb) {
  cb.status = 'done';
  cb.endedAt = Date.now();
  if (cb.plan) { delete cb.plan; cb.hadClaudePlan = true; }
}

function startComeback() {
  const st = getComebackState();
  if (!st || st.kind !== 'offer') return;
  _cbWs().comeback = {
    key: st.key, status: 'active', startedAt: Date.now(),
    sessions: st.plan.weight.length, gapDays: st.gapDays, reason: st.reason
  };
  save();
  if (typeof haptic === 'function') haptic('success');
  if (typeof showToast === 'function') showToast(_cbEn() ? '🌱 Comeback mode on' : '🌱 Comeback-Modus aktiv');
  renderComebackBanner();
  if (db.currentWorkout && typeof renderActiveWorkout === 'function') renderActiveWorkout();
}

function dismissComeback() {
  const st = getComebackState();
  if (!st) return;
  const ws = _cbWs();
  if (st.kind === 'offer') {
    ws.comeback = { key: st.key, status: 'dismissed', startedAt: Date.now(), sessions: 0, gapDays: st.gapDays, reason: st.reason };
  } else if (st.kind === 'active') {
    _cbFinish(ws.comeback);
  }
  save();
  renderComebackBanner();
  if (db.currentWorkout && typeof renderActiveWorkout === 'function') renderActiveWorkout();
}

/* ---- Gewichte / Sätze für die laufende Einheit ---- */

// Aktiver Comeback-Faktor für die laufende Einheit, sonst null.
function comebackActiveFactor() {
  if (!db.currentWorkout) return null;
  const st = getComebackState();
  return st && st.kind === 'active' ? st : null;
}

function _cbRound(kg) {
  const step = kg >= 20 ? 2.5 : 1;
  return Math.max(step, Math.round(kg / step) * step);
}

// Letzte Leistung dieser Übung VOR der Pause (nicht die leichteren Comeback-Sessions).
function comebackBaseline(we, startedAt) {
  if (!we) return null;
  const type = getEntryType(we);
  const match = e => (we.isCustom
    ? (e.isCustom && e.customName === we.customName && e.customCategory === we.customCategory)
    : (!e.isCustom && e.exId === we.exId)) && getEntryType(e) === type;
  const src = (db.workouts || [])
    .filter(w => _cbWoTime(w) < startedAt && w.exercises && w.exercises.some(match))
    .sort((a, b) => _cbWoTime(b) - _cbWoTime(a))[0];
  if (!src) return null;
  const entry = src.exercises.find(match);
  return entry && Array.isArray(entry.sets) && entry.sets.length
    ? Object.assign({}, entry, { _srcDate: _cbWoTime(src) })
    : null;
}

// Reduzierte Ziel-Sätze für eine Übung, oder null wenn nichts anzupassen ist.
// Nur Gewichts-Übungen (Kraft, isometrisch mit Last) werden angepasst.
function comebackTarget(we) {
  const st = comebackActiveFactor();
  if (!st || !we) return null;
  const type = getEntryType(we);
  if (type !== 'strength' && type !== 'isometric') return null;
  const own = _cbClaudeTarget(we, st, type);
  if (own) return own;
  const base = comebackBaseline(we, st.cb.startedAt);
  if (!base) return null;
  const warm = base.sets.filter(s => s.type === 'W');
  const work = base.sets.filter(s => s.type !== 'W' && s.type !== 'D'); // Drop-Sätze beim Comeback weglassen
  if (!work.length) return null;
  const keep = Math.max(1, Math.round(work.length * st.setsPct));
  const scale = s => {
    const c = Object.assign({}, s, { done: false });
    delete c.rpe;
    const w = Number(s.weight) || 0;
    if (w > 0) c.weight = s.type === 'W' ? Math.min(w, _cbRound(w * st.weightPct)) : _cbRound(w * st.weightPct);
    return c;
  };
  return {
    base,
    sets: warm.map(scale).concat(work.slice(0, keep).map(scale)),
    weightPct: st.weightPct, setsPct: st.setsPct, session: st.session, sessions: st.sessions
  };
}

// Plan von Claude (über den Connector gespeichert): pro Übung und Session
// feste Ziele. Schlüssel ist die Übungs-ID bzw. "custom:<Name>".
function _cbPlanKey(we) {
  return we.isCustom ? 'custom:' + String(we.customName || '').trim().toLowerCase() : we.exId;
}
function _cbClaudeTarget(we, st, type) {
  const plan = st.cb && st.cb.plan;
  if (!plan || typeof plan !== 'object') return null;
  const p = plan[_cbPlanKey(we)];
  if (!p || !Array.isArray(p.sessions) || !p.sessions.length) return null;
  const s = p.sessions[Math.min(st.session, p.sessions.length) - 1];
  if (!s) return null;
  const n = Math.max(1, Math.min(10, Number(s.sets) || 1));
  const one = { type: 'N', done: false };
  const w = Number(s.weight);
  if (Number.isFinite(w) && w >= 0) one.weight = w;
  if (type === 'isometric') { if (Number(s.secs) > 0) one.secs = Number(s.secs); }
  else if (Number(s.reps) > 0) one.reps = Number(s.reps);
  const base = comebackBaseline(we, st.cb.startedAt) || { sets: [] };
  return {
    base, sets: Array.from({ length: n }, () => Object.assign({}, one)),
    weightPct: st.weightPct, setsPct: st.setsPct, session: st.session, sessions: st.sessions,
    fromClaude: true, note: p.note || ''
  };
}

function _cbEsc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function hasClaudeComebackPlan() {
  const cb = db.weekStatus && db.weekStatus.comeback;
  return !!(cb && cb.status === 'active' && cb.plan && Object.keys(cb.plan).length);
}

// Prompt für Claude: Comeback-Ziele pro Übung aus den bestehenden Plänen/Vorlagen.
function _cbClaudePrompt(st) {
  const en = _cbEn();
  const gap = st.kind === 'offer' ? st.gapDays : (st.cb && st.cb.gapDays);
  const reason = st.kind === 'offer' ? st.reason : (st.cb && st.cb.reason);
  const n = st.kind === 'offer' ? st.plan.weight.length : st.sessions;
  return en
    ? `I'm coming back after ${gap} days without training (${_cbReasonLabel(reason)}). Plan my comeback in DSCPLN:\n` +
      `1. Read get_overview, get_templates_and_programs (focus on my active program) and get_exercise_history for those exercises, to see what I lifted before the break.\n` +
      `2. Suggest ${n} easier comeback sessions with targets per exercise (sets × reps × weight), starting clearly lighter and building up. Only use my existing exercises, do not create new ones.\n` +
      `3. Show me the plan as a short table. After my OK, save it with set_comeback_plan, so the targets show up for each exercise in the app.`
    : `Ich steige nach ${gap} Tagen ohne Training wieder ein (${_cbReasonLabel(reason)}). Plan mir den Wiedereinstieg in DSCPLN:\n` +
      `1. Lies get_overview, get_templates_and_programs (vor allem meinen aktiven Plan) und get_exercise_history für diese Übungen, damit du siehst, was ich vor der Pause geschafft habe.\n` +
      `2. Schlag ${n} leichtere Comeback-Einheiten mit Zielen pro Übung vor (Sätze × Wdh × Gewicht), klar leichter beginnend und dann steigernd. Nutze nur meine bestehenden Übungen, leg keine neuen an.\n` +
      `3. Zeig mir den Plan als kurze Tabelle. Nach meinem OK speicherst du ihn mit set_comeback_plan, damit die Ziele in der App bei jeder Übung stehen.`;
}

function askClaudeComeback() {
  const st = getComebackState();
  if (!st || typeof askClaude !== 'function') return;
  askClaude(_cbClaudePrompt(st));
}

/* ---- „Willkommen zurück“: einmal pro Pause von selbst anbieten ---- */

// Nur anbieten, wenn man wieder da ist (kein Krank/Urlaub/Unterwegs mehr aktiv).
function _cbShouldPrompt(st) {
  if (!st || st.kind !== 'offer') return false;
  const mode = typeof effectiveWeekMode === 'function' ? effectiveWeekMode() : ((db.weekStatus && db.weekStatus.mode) || 'normal');
  if (COMEBACK_PAUSE_MODES.includes(mode)) return false;
  return Number(_cbWs().comebackPrompted) !== Number(st.key);
}

let _cbPromptTimer = null;
function maybePromptComeback(delay, tries) {
  clearTimeout(_cbPromptTimer);
  tries = tries || 0;
  _cbPromptTimer = setTimeout(() => {
    const st = getComebackState();
    if (!_cbShouldPrompt(st) || db.currentWorkout) return;
    // Nicht über Splash oder andere offene Fenster legen: später nochmal versuchen.
    const splash = document.getElementById('splashScreen');
    const busy = (typeof _splashDismissed !== 'undefined' && !_splashDismissed) ||
      (splash && splash.style.display !== 'none' && splash.offsetParent !== null) ||
      document.querySelector('.modal-overlay.open');
    if (busy) { if (tries < 20) maybePromptComeback(3000, tries + 1); return; }
    _cbWs().comebackPrompted = st.key;
    save();
    renderComebackPrompt(st);
    if (typeof openModal === 'function') openModal('comebackModal');
  }, delay == null ? 1500 : delay);
}

function renderComebackPrompt(st) {
  const host = document.getElementById('comebackPromptBody');
  if (!host) return;
  const en = _cbEn();
  const n = st.plan.weight.length;
  const from = _cbPct(st.plan.weight[0]), to = _cbPct(st.plan.weight[n - 1]);
  const title = document.getElementById('comebackModalTitle');
  if (title) title.textContent = en ? 'Welcome back' : 'Willkommen zurück';
  host.innerHTML = `
    <div class="comeback-text" style="margin:0 0 14px;font-size:14px;">${en
      ? `${st.gapDays} days without training (${_cbReasonLabel(st.reason)}). Ease back in with <b>${n} warm-up sessions</b>: weights from ~${from} up to ~${to} of your pre-break numbers, fewer sets. The plan is temporary and disappears after these sessions.`
      : `${st.gapDays} Tage ohne Training (${_cbReasonLabel(st.reason)}). Steig mit <b>${n} Aufwärm-Einheiten</b> wieder ein: Gewichte von ~${from} bis ~${to} deiner Werte vor der Pause, weniger Sätze. Der Plan ist vorübergehend und verschwindet nach diesen Einheiten.`}</div>
    <button class="btn btn-primary" style="width:100%;margin:0 0 8px;" onclick="closeModal('comebackModal');startComeback()">🌱 ${en ? 'Start warm-up plan' : 'Aufwärmplan starten'}</button>
    <button class="btn btn-secondary" style="width:100%;margin:0 0 8px;" onclick="closeModal('comebackModal');askClaudeComeback()">✳️ ${en ? 'Plan per exercise with Claude ↗' : 'Plan pro Übung mit Claude ↗'}</button>
    <button class="comeback-end" style="display:block;margin:4px auto 0;" onclick="closeModal('comebackModal');dismissComeback()">${en ? 'No thanks, train normally' : 'Nein danke, normal trainieren'}</button>`;
}

window.maybePromptComeback = maybePromptComeback;

/* ---- UI ---- */

function _cbReasonLabel(reason) {
  const en = _cbEn();
  return ({
    sick:     en ? 'illness'  : 'Krankheit',
    vacation: en ? 'vacation' : 'Urlaub',
    travel:   en ? 'travel'   : 'Unterwegs',
    break:    en ? 'break'    : 'Trainingspause'
  })[reason] || (en ? 'break' : 'Trainingspause');
}

function _cbPct(x) { return Math.round(x * 100) + ' %'; }

// Karte auf der Startseite (über „+ Neues Training").
function renderComebackBanner() {
  const host = document.getElementById('comebackBanner');
  if (!host) return;
  const st = getComebackState();
  const en = _cbEn();
  if (!st) { host.innerHTML = ''; return; }

  if (st.kind === 'offer') {
    if (_cbShouldPrompt(st)) maybePromptComeback();
    const n = st.plan.weight.length;
    const from = _cbPct(st.plan.weight[0]), to = _cbPct(st.plan.weight[n - 1]);
    host.innerHTML = `<div class="comeback-card">
      <div class="comeback-title">🌱 ${en ? `Comeback after ${st.gapDays} days` : `Comeback nach ${st.gapDays} Tagen`} <span class="comeback-reason">${_cbReasonLabel(st.reason)}</span></div>
      <div class="comeback-text">${en
        ? `Don't jump straight back into full sessions. Suggestion: <b>${n} warm-up sessions</b> — weights start at ~${from} of your pre-break numbers and build up to ~${to}, with fewer sets.`
        : `Steig nicht direkt mit vollen Einheiten ein. Vorschlag: <b>${n} Aufwärm-Sessions</b> – Gewichte starten bei ~${from} deiner Werte von vor der Pause und steigen bis ~${to}, mit weniger Sätzen.`}</div>
      <div class="comeback-actions">
        <button class="btn btn-primary btn-sm" onclick="startComeback()">${en ? 'Start comeback' : 'Comeback starten'}</button>
        <button class="btn btn-secondary btn-sm" onclick="dismissComeback()">${en ? 'Train normally' : 'Normal trainieren'}</button>
      </div>
      <button class="comeback-claude" onclick="askClaudeComeback()">✳️ ${en ? 'Plan per exercise with Claude ↗' : 'Aufwärmplan pro Übung mit Claude ↗'}</button>
    </div>`;
    return;
  }

  host.innerHTML = `<div class="comeback-card active">
    <div class="comeback-title">🌱 ${en ? 'Comeback' : 'Comeback'} · ${en ? 'Session' : 'Session'} ${st.session}/${st.sessions}${hasClaudeComebackPlan() ? ` <span class="comeback-reason">✳️ ${en ? 'plan by Claude' : 'Plan von Claude'}</span>` : ''}</div>
    <div class="comeback-text">${hasClaudeComebackPlan()
      ? (en ? 'Claude set targets for each exercise. Exercises without a target use ~' + _cbPct(st.weightPct) + ' of your weight.'
            : 'Claude hat Ziele pro Übung gesetzt. Übungen ohne Ziel nutzen ~' + _cbPct(st.weightPct) + ' deines Gewichts.')
      : (en
      ? `Today ~${_cbPct(st.weightPct)} weight and ~${_cbPct(st.setsPct)} of your sets. Targets show up for each exercise.`
      : `Heute ~${_cbPct(st.weightPct)} Gewicht und ~${_cbPct(st.setsPct)} der Sätze. Die Ziele stehen bei jeder Übung.`)}</div>
    ${hasClaudeComebackPlan() ? '' : `<button class="comeback-claude" onclick="askClaudeComeback()">✳️ ${en ? 'Targets per exercise from Claude ↗' : 'Ziele pro Übung von Claude ↗'}</button>`}
    <button class="comeback-end" onclick="dismissComeback()">${en ? 'End comeback early' : 'Comeback vorzeitig beenden'}</button>
  </div>`;
}

// Schmale Zeile im fixierten Workout-Kopf.
function renderComebackWorkoutSlot() {
  const slot = document.getElementById('comebackSlot');
  if (!slot) return;
  const st = comebackActiveFactor();
  if (!st) { slot.innerHTML = ''; return; }
  const en = _cbEn();
  slot.innerHTML = `<div class="comeback-pill">🌱 ${en ? 'Comeback session' : 'Comeback-Session'} ${st.session}/${st.sessions} · ~${_cbPct(st.weightPct)} ${en ? 'weight' : 'Gewicht'}</div>`;
}

window.startComeback = startComeback;
window.dismissComeback = dismissComeback;
window.renderComebackBanner = renderComebackBanner;
window.askClaudeComeback = askClaudeComeback;
