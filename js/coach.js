/* =============================================
   GYMTRACK / DSCPLN — Coach (free, on-device)

   Looks at the user's own data every time the app opens and shows short
   feedback in the coach bubble: praise, things to improve, warnings. It runs
   entirely in the browser, so it costs nothing. "Mit Claude vertiefen" opens
   the Claude prompt window with the findings prefilled.
   ============================================= */

const _COACH_DAY = 24 * 60 * 60 * 1000;
const COACH_MAX_ITEMS = 3;

function _coEn() { return typeof lang !== 'undefined' && lang === 'en'; }
function _coWoTime(w) { return Number(w.startTime || w.date || 0); }
function _coIsGym(w) { return (w.domain || 'gym') !== 'mobility'; }
function _coEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function _coFmtW(v) { return (typeof fmtWeight === 'function') ? fmtWeight(v) : `${v} kg`; }
function _coDayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Each rule returns null or { prio, tone: 'praise'|'tip'|'warn', icon, html, text }.
// html is shown in the bubble, text goes into the Claude prompt.
function _coItem(prio, tone, icon, html) {
  const text = html.replace(/<[^>]+>/g, '');
  return { prio, tone, icon, html, text };
}

/* ---------- Rules ---------- */

function _coWeekMode() {
  const mode = (db.weekStatus && db.weekStatus.mode) || 'normal';
  const en = _coEn();
  const m = {
    sick: en ? ['🤒', '<strong>Get well soon.</strong> No training while you are sick. Rest, drink plenty and sleep. When you are back, Claude can set up a warm-up for you.']
             : ['🤒', '<strong>Gute Besserung.</strong> Trainier nicht, solange du krank bist. Ruh dich aus, trink viel und schlaf genug. Danach legt dir Claude über „Wiedereinstieg mit Claude“ eine Aufwärm-Einheit an.'],
    deload: en ? ['😴', '<strong>Deload week:</strong> cut volume and intensity by 30 to 40 %. Tendons, joints and nerves recover, and you come back stronger.']
               : ['😴', '<strong>Deload-Woche:</strong> Fahr Volumen und Intensität um 30 bis 40 % runter. Sehnen, Gelenke und Nervensystem erholen sich, danach bist du stärker.'],
    vacation: en ? ['🏖️', '<strong>Enjoy your holiday.</strong> Walks, swimming or a little stretching keep you moving without stress.']
                 : ['🏖️', '<strong>Genieß den Urlaub.</strong> Spaziergänge, Schwimmen oder etwas Dehnen halten dich in Bewegung, ganz ohne Druck.'],
    travel: en ? ['✈️', '<strong>On the road?</strong> No gym nearby: a short bodyweight session or some stretching in the hotel room is enough.']
               : ['✈️', '<strong>Unterwegs?</strong> Kein Gym in der Nähe: Eine kurze Bodyweight-Einheit oder etwas Dehnen im Hotelzimmer reicht völlig.'],
  }[mode];
  return m ? _coItem(100, 'tip', m[0], m[1]) : null;
}

function _coComeback() {
  if (typeof getComebackState !== 'function') return null;
  let st = null;
  try { st = getComebackState(); } catch (_) { return null; }
  if (!st || st.kind !== 'active') return null;
  const en = _coEn();
  return _coItem(90, 'tip', '🔁', en
    ? `<strong>Comeback session ${st.session} of ${st.sessions}.</strong> Weights are lighter on purpose. Focus on clean technique, the strength comes back quickly.`
    : `<strong>Wiedereinstieg, Einheit ${st.session} von ${st.sessions}.</strong> Die Gewichte sind bewusst leichter. Konzentrier dich auf saubere Technik, die Kraft kommt schnell zurück.`);
}

function _coLastGymWorkout() {
  const gym = (db.workouts || []).filter(_coIsGym).sort((a, b) => _coWoTime(b) - _coWoTime(a));
  return { last: gym[0] || null, sorted: gym };
}

function _coInactivity(mode) {
  if (mode !== 'normal') return null;
  const { last } = _coLastGymWorkout();
  if (!last) return null;
  const days = Math.floor((Date.now() - _coWoTime(last)) / _COACH_DAY);
  if (days < 4) return null;
  const en = _coEn();
  if (days >= 14) {
    return _coItem(85, 'warn', '⏳', en
      ? `Your last workout was <strong>${days} days</strong> ago. Start with an easier session: tap “Warm-up with Claude” on the start page.`
      : `Dein letztes Training ist <strong>${days} Tage</strong> her. Steig mit einer leichteren Einheit ein: Tipp auf der Startseite auf „Wiedereinstieg mit Claude“.`);
  }
  return _coItem(80, 'tip', '🏋️', en
    ? `Your last workout was <strong>${days} days</strong> ago. A short session today keeps your rhythm going.`
    : `Dein letztes Training ist <strong>${days} Tage</strong> her. Eine kurze Einheit heute hält dich im Rhythmus.`);
}

function _coBestE1rm(sets) {
  let best = 0;
  (sets || []).forEach(s => {
    if (s.type === 'W') return;
    const w = Number(s.weight) || 0, r = Number(s.reps) || 0;
    if (w <= 0 || r <= 0) return;
    const e = r === 1 ? w : w * (1 + r / 30);
    if (e > best) best = e;
  });
  return best;
}

function _coRecentPR() {
  const { last, sorted } = _coLastGymWorkout();
  if (!last || (Date.now() - _coWoTime(last)) > 3 * _COACH_DAY) return null;
  let best = null;
  for (const we of last.exercises || []) {
    if (we.isCustom || (typeof getEntryType === 'function' && getEntryType(we) !== 'strength')) continue;
    const now = _coBestE1rm(we.sets);
    if (now <= 0) continue;
    let prior = 0;
    sorted.slice(1).forEach(pw => (pw.exercises || []).forEach(pe => {
      if (pe.exId === we.exId) prior = Math.max(prior, _coBestE1rm(pe.sets));
    }));
    if (prior > 0 && now > prior * 1.005) {
      const gain = (now - prior) / prior;
      if (!best || gain > best.gain) best = { exId: we.exId, now, prior, gain };
    }
  }
  if (!best) return null;
  const ex = typeof getEx === 'function' ? getEx(best.exId) : null;
  const name = _coEsc(ex ? ex.name : best.exId);
  const en = _coEn();
  return _coItem(78, 'praise', '🏆', en
    ? `<strong>New best on ${name}!</strong> Estimated 1RM now ${_coFmtW(Math.round(best.now))} (before ${_coFmtW(Math.round(best.prior))}). Great progress.`
    : `<strong>Neuer Bestwert bei ${name}!</strong> Geschätztes 1RM jetzt ${_coFmtW(Math.round(best.now))} (vorher ${_coFmtW(Math.round(best.prior))}). Starker Fortschritt.`);
}

function _coWeeklyGoal(mode) {
  if (mode !== 'normal' || typeof getWeeklyGoal !== 'function' || typeof weeklyWorkoutsThisWeek !== 'function') return null;
  const goal = getWeeklyGoal();
  const done = weeklyWorkoutsThisWeek();
  const en = _coEn();
  if (done >= goal) {
    return _coItem(70, 'praise', '✅', en
      ? `<strong>Weekly goal reached:</strong> ${done} of ${goal} workouts. Well done, recovery counts too now.`
      : `<strong>Wochenziel erreicht:</strong> ${done} von ${goal} Trainings. Stark, jetzt zählt auch die Erholung.`);
  }
  const dow = new Date().getDay();            // 0 = Sunday
  const daysLeft = dow === 0 ? 1 : 8 - dow;   // including today, week ends Sunday
  const missing = goal - done;
  if (missing > daysLeft) return null;        // not reachable anymore, no point nagging
  if (missing >= daysLeft - 1) {
    return _coItem(62, 'tip', '🎯', en
      ? `<strong>${missing} more workout${missing > 1 ? 's' : ''}</strong> for your weekly goal, ${daysLeft} day${daysLeft > 1 ? 's' : ''} left. Plan ${missing > 1 ? 'them' : 'it'} in now.`
      : `Noch <strong>${missing} Training${missing > 1 ? 's' : ''}</strong> bis zum Wochenziel, ${daysLeft} Tag${daysLeft > 1 ? 'e' : ''} übrig. Plan ${missing > 1 ? 'sie' : 'es'} am besten gleich ein.`);
  }
  return null;
}

function _coStagnation() {
  if (typeof getStagnatingExercises !== 'function') return null;
  let list = [];
  try { list = getStagnatingExercises(); } catch (_) { return null; }
  if (!list.length) return null;
  const { ex, stag } = list[0];
  const en = _coEn();
  return _coItem(64, 'tip', '📉', en
    ? `<strong>${_coEsc(ex.name)}</strong> has stalled for ${stag.sessions} sessions. Try a different rep range, a variation or one more set.`
    : `<strong>${_coEsc(ex.name)}</strong> stagniert seit ${stag.sessions} Einheiten. Probier einen anderen Wiederholungsbereich, eine Variante oder einen Satz mehr.`);
}

function _coDeload(mode) {
  if (mode !== 'normal' || typeof getDeloadSignal !== 'function') return null;
  let sig = null;
  try { sig = getDeloadSignal(); } catch (_) { return null; }
  if (!sig) return null;
  const en = _coEn();
  if (sig.level === 'high') {
    return _coItem(76, 'warn', '⚠️', en
      ? `Your volume went up ${sig.volPct} % while performance dropped. <strong>Time for a deload week.</strong>`
      : `Dein Volumen ist um ${sig.volPct} % gestiegen, die Leistung aber gesunken. <strong>Zeit für eine Deload-Woche.</strong>`);
  }
  return _coItem(48, 'tip', '📈', en
    ? `Your volume has risen for ${sig.weeks} weeks in a row. Keep an eye on sleep and recovery.`
    : `Dein Volumen steigt seit ${sig.weeks} Wochen. Achte jetzt besonders auf Schlaf und Erholung.`);
}

function _coSupplements() {
  const supps = (db.supplements || []).filter(s => s.active !== false);
  if (!supps.length) return [];
  const en = _coEn();
  const out = [];

  // Low supply
  if (typeof getSupplyStatus === 'function') {
    const low = supps.map(s => ({ s, st: getSupplyStatus(s) }))
      .filter(x => x.st && (x.st.level === 'low' || x.st.level === 'empty'))
      .sort((a, b) => (a.st.daysLeft ?? 0) - (b.st.daysLeft ?? 0))[0];
    if (low) {
      const d = low.st.daysLeft;
      out.push(_coItem(58, 'tip', '🛒', en
        ? `<strong>${_coEsc(low.s.name)}</strong> is running low${d != null ? ` (about ${d} day${d === 1 ? '' : 's'} left)` : ''}. Time to reorder.`
        : `<strong>${_coEsc(low.s.name)}</strong> geht bald aus${d != null ? ` (noch etwa ${d} Tag${d === 1 ? '' : 'e'})` : ''}. Zeit nachzubestellen.`));
    }
  }

  // Missed intakes in the last 7 days
  if (typeof _getAdherence === 'function') {
    const rated = supps.map(s => ({ s, pct: _getAdherence(s.id, 7) }));
    const worst = rated.filter(x => x.pct < 60).sort((a, b) => a.pct - b.pct)[0];
    if (worst) {
      out.push(_coItem(55, 'tip', '💊', en
        ? `You took <strong>${_coEsc(worst.s.name)}</strong> on only ${worst.pct} % of the planned days this week. Linking it to a fixed habit (e.g. breakfast) helps.`
        : `<strong>${_coEsc(worst.s.name)}</strong> hast du diese Woche nur an ${worst.pct} % der geplanten Tage genommen. Häng es an eine feste Gewohnheit, z.B. ans Frühstück.`));
    } else if (rated.length >= 2 && rated.every(x => x.pct >= 90)) {
      out.push(_coItem(38, 'praise', '💊', en
        ? '<strong>Supplements on point:</strong> you took everything this week as planned.'
        : '<strong>Supps im Griff:</strong> Du hast diese Woche alles wie geplant genommen.'));
    }
  }
  return out;
}

function _coNutrition() {
  const goals = db.nutritionGoals;
  const logs = db.nutritionLog || [];
  if (!goals || !goals.protein || !logs.length) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const perDay = [];
  for (let i = 1; i <= 7; i++) {          // last 7 complete days
    const d = new Date(today); d.setDate(d.getDate() - i);
    const key = _coDayKey(d);
    const items = logs.filter(l => l.date === key);
    if (items.length) perDay.push(items.reduce((sum, l) => sum + (Number(l.protein) || 0), 0));
  }
  if (perDay.length < 3) return null;
  const avg = Math.round(perDay.reduce((a, b) => a + b, 0) / perDay.length);
  const ratio = avg / goals.protein;
  const en = _coEn();
  if (ratio < 0.8) {
    return _coItem(45, 'tip', '🥩', en
      ? `Protein averaged <strong>${avg} g</strong> per day, your goal is ${esc(goals.protein)} g. A shake or some quark closes the gap.`
      : `Im Schnitt hattest du <strong>${avg} g Protein</strong> pro Tag, dein Ziel sind ${esc(goals.protein)} g. Ein Shake oder etwas Quark schließt die Lücke.`);
  }
  if (ratio >= 0.95) {
    return _coItem(36, 'praise', '🥩', en
      ? `<strong>Protein goal hit:</strong> ${avg} g per day on average. Your muscles say thanks.`
      : `<strong>Proteinziel getroffen:</strong> im Schnitt ${avg} g pro Tag. Deine Muskeln sagen danke.`);
  }
  return null;
}

function _coWeighIn() {
  const m = db.measurements || [];
  if (!m.length) return null;
  // date is an ISO string (progress.js) or ms (older synced rows)
  const last = Math.max(...m.map(x => new Date(x.date).getTime() || 0));
  const days = Math.floor((Date.now() - last) / _COACH_DAY);
  if (days < 14) return null;
  const en = _coEn();
  return _coItem(28, 'tip', '⚖️', en
    ? `Your last weigh-in was ${days} days ago. A quick entry keeps your progress trend accurate.`
    : `Dein letztes Wiegen ist ${days} Tage her. Ein kurzer Eintrag hält deinen Fortschrittsverlauf aktuell.`);
}

function _coStreak() {
  if (typeof calcWeeklyStreak !== 'function') return null;
  const s = calcWeeklyStreak();
  if (s < 2) return null;
  const en = _coEn();
  return _coItem(34, 'praise', '🔥', en
    ? `<strong>${s} weeks in a row</strong> you have hit your weekly goal. That consistency is what builds results.`
    : `<strong>${s} Wochen am Stück</strong> hast du dein Wochenziel geschafft. Genau diese Konstanz bringt Ergebnisse.`);
}

function _coDailyTip() {
  const tips = (typeof _coachTips === 'function') ? _coachTips() : [];
  if (!tips.length) return null;
  const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 1)) / _COACH_DAY);
  return _coItem(0, 'tip', '💡', _coEsc(tips[dayOfYear % tips.length]));
}

/* ---------- Public ---------- */

function getCoachInsights() {
  if (typeof db === 'undefined' || !db) return [];
  const mode = (db.weekStatus && db.weekStatus.mode) || 'normal';
  const rules = [
    () => _coWeekMode(),
    () => _coComeback(),
    () => _coInactivity(mode),
    () => _coRecentPR(),
    () => _coDeload(mode),
    () => _coWeeklyGoal(mode),
    () => _coStagnation(),
    () => _coSupplements(),
    () => _coNutrition(),
    () => _coStreak(),
    () => _coWeighIn(),
  ];
  let items = [];
  for (const r of rules) {
    try {
      const res = r();
      if (Array.isArray(res)) items.push(...res.filter(Boolean));
      else if (res) items.push(res);
    } catch (e) { console.warn('[Coach] rule failed', e); }
  }
  items.sort((a, b) => b.prio - a.prio);

  let top = items.slice(0, COACH_MAX_ITEMS);
  // Always end on something positive if there is anything to praise.
  if (top.length === COACH_MAX_ITEMS && !top.some(i => i.tone === 'praise')) {
    const praise = items.find(i => i.tone === 'praise');
    if (praise) top[COACH_MAX_ITEMS - 1] = praise;
  }
  if (!top.length) {
    const tip = _coDailyTip();
    if (tip) top = [tip];
  }
  return top;
}

function renderCoach() {
  const el = document.getElementById('coachTipText');
  if (!el) return;
  const items = getCoachInsights();
  const en = _coEn();
  const kicker = document.getElementById('lblCoachKicker');
  if (kicker) kicker.textContent = en ? 'Coach · Today' : 'Coach · Heute';

  el.innerHTML = items.map(i =>
    `<span class="coach-item coach-${i.tone}"><span class="coach-item-icon">${i.icon}</span><span>${i.html}</span></span>`
  ).join('');

  const note = document.getElementById('coachMedicalNote');
  if (note) note.textContent = en ? 'General training tips, not medical advice.' : 'Allgemeine Trainingstipps, kein medizinischer Rat.';

  const link = document.getElementById('btnCoachAskClaude');
  if (link) {
    link.textContent = en ? 'Dig deeper with Claude ↗' : 'Mit Claude vertiefen ↗';
    link.style.display = items.length ? '' : 'none';
  }
}

// Opens the Claude prompt window with the coach findings as a starting point.
function coachAskClaude() {
  const en = _coEn();
  const items = getCoachInsights();
  const lines = items.map(i => '- ' + i.text.trim()).join('\n');
  const prompt = en
    ? `My DSCPLN coach says today:\n${lines}\n\nLook at my data and tell me concretely what I should do this week.`
    : `Mein DSCPLN-Coach sagt heute:\n${lines}\n\nSchau dir meine Daten an und sag mir konkret, was ich diese Woche machen soll.`;
  if (typeof openAiCoach === 'function') openAiCoach();
  const input = document.getElementById('claudePromptInput');
  if (input) {
    input.value = prompt;
    if (typeof updateClaudeSendState === 'function') updateClaudeSendState();
  }
}

window.getCoachInsights = getCoachInsights;
window.renderCoach = renderCoach;
window.coachAskClaude = coachAskClaude;
