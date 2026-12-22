/* =============================================
   GYMTRACK — Calendar
   ============================================= */

let calYear  = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-indexed

function calPrevMonth() {
  calMonth--;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  renderCalendar();
}

function calNextMonth() {
  calMonth++;
  if (calMonth > 11) { calMonth = 0; calYear++; }
  renderCalendar();
}

function getWorkoutsOnDay(year, month, day) {
  const source = (typeof progressWorkouts === 'function') ? progressWorkouts() : db.workouts;
  return source.filter(w => {
    const d = new Date(w.date || w.startTime);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day;
  });
}

function formatTime(ts) {
  const d = new Date(ts);
  return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
}

function formatDuration(ms) {
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return totalMin + ' min';
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

function calcStreak() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let streak = 0;
  const checking = new Date(today);
  while (true) {
    const y = checking.getFullYear(), mo = checking.getMonth(), d = checking.getDate();
    const hasWorkout = db.workouts.some(w => {
      const wd = new Date(w.date || w.startTime);
      return wd.getFullYear() === y && wd.getMonth() === mo && wd.getDate() === d;
    });
    if (!hasWorkout) {
      if (streak === 0 && checking.getTime() === today.getTime()) {
        checking.setDate(checking.getDate() - 1); continue;
      }
      break;
    }
    streak++;
    checking.setDate(checking.getDate() - 1);
  }
  return streak;
}

function renderCalendar() {
  const months    = t('calMonths');
  const dayLabels = t('calDayShort');
  document.getElementById('calMonthLabel').textContent = months[calMonth] + ' ' + calYear;

  // Day labels
  const labelsEl = document.getElementById('calDayLabels');
  labelsEl.innerHTML = dayLabels.map(d => `<div class="cal-day-label">${d}</div>`).join('');

  // Streak & month stats
  const streak       = calcStreak();
  const monthWorkouts = db.workouts.filter(w => {
    const d = new Date(w.date || w.startTime);
    return d.getFullYear() === calYear && d.getMonth() === calMonth;
  });
  const streakEl = document.getElementById('calStreak');
  streakEl.innerHTML = `
    <div style="text-align:center;">
      <div style="font-family:'Bebas Neue',sans-serif;font-size:32px;color:var(--accent);line-height:1;">${streak}</div>
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px;">${t('calStreak')} ${streak > 0 ? '🔥' : ''}</div>
    </div>
    <div style="text-align:center;">
      <div style="font-family:'Bebas Neue',sans-serif;font-size:32px;color:var(--accent);line-height:1;">${monthWorkouts.length}</div>
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px;">${t('calThisMonth')}</div>
    </div>
    <div style="text-align:center;">
      <div style="font-family:'Bebas Neue',sans-serif;font-size:32px;color:var(--accent);line-height:1;">${db.workouts.length}</div>
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px;">${t('calWorkouts')}</div>
    </div>`;

  // Build calendar grid (Monday-first)
  const firstDay    = new Date(calYear, calMonth, 1);
  const lastDay     = new Date(calYear, calMonth + 1, 0);
  const today       = new Date();
  const startOffset = (firstDay.getDay() + 6) % 7; // 0=Mon

  const grid = document.getElementById('calGrid');
  let html = '';

  for (let i = 0; i < startOffset; i++) html += `<div class="cal-day empty"></div>`;

  for (let day = 1; day <= lastDay.getDate(); day++) {
    const isToday = today.getFullYear() === calYear && today.getMonth() === calMonth && today.getDate() === day;
    const workouts = getWorkoutsOnDay(calYear, calMonth, day);
    const hasW     = workouts.length > 0;

    let dots = '';
    if (hasW) {
      const types = new Set();
      workouts.forEach(w => w.exercises.forEach(e => {
        if (e.isCustom || getEx(e.exId)) types.add(getEntryType(e));
      }));
      dots = `<div class="cal-dot-row">${[...types].slice(0, 3).map(tp => `<div class="cal-dot ${esc(tp)}"></div>`).join('')}</div>`;
    }

    const iso = typeof absenceIso === 'function' ? absenceIso(new Date(calYear, calMonth, day)) : '';
    const ab  = iso && typeof absenceOnDay === 'function' ? absenceOnDay(iso) : null;
    let abAttr = '', abMark = '';
    if (ab) {
      const info = absenceModeInfo(ab.mode);
      abAttr = ` absence ab-${esc(ab.mode)}" style="--ab-color:${info.color};--ab-bg:${info.bg};--ab-border:${info.border};`;
      abMark = `<span class="cal-ab-emoji" title="${esc(info.label)}">${info.emoji}</span>`;
    }

    html += `<div class="cal-day${isToday ? ' today' : ''}${hasW ? ' has-workout' : ''}${abAttr}" onclick="openCalDay(${calYear},${calMonth},${day})">
      ${abMark}<span>${day}</span>
      ${dots}
    </div>`;
  }
  grid.innerHTML = html;
  _renderCalAbsenceLegend();
  renderMonthlyRecap();
}

function renderMonthlyRecap() {
  const container = document.getElementById('monthlyRecap');
  if (!container) return;

  const now = new Date();
  // Use currently displayed month
  const y = calYear, m = calMonth;
  const prevM = m === 0 ? 11 : m - 1;
  const prevY = m === 0 ? y - 1 : y;

  const inMonth = (w, yr, mo) => { const d = new Date(w.date || w.startTime); return d.getFullYear() === yr && d.getMonth() === mo; };
  const thisMonthWos  = db.workouts.filter(w => inMonth(w, y, m));
  const lastMonthWos  = db.workouts.filter(w => inMonth(w, prevY, prevM));

  // Volume = sum of weight × reps for non-warmup strength sets
  const calcVol = wos => wos.reduce((total, w) => {
    return total + w.exercises.reduce((wt, e) => {
      return wt + e.sets.reduce((st, s) => {
        return (s.type !== 'W' && s.weight && s.reps) ? st + s.weight * s.reps : st;
      }, 0);
    }, 0);
  }, 0);

  const thisVol = Math.round(calcVol(thisMonthWos));
  const lastVol = Math.round(calcVol(lastMonthWos));

  // Training time
  const calcTime = wos => wos.reduce((total, w) => {
    return (w.endTime && w.startTime) ? total + Math.round((w.endTime - w.startTime) / 60000) : total;
  }, 0);
  const thisMins = calcTime(thisMonthWos);

  // PRs this month: exercises where max weight is the all-time highest
  const prThisMonth = [];
  const exIds = [...new Set(thisMonthWos.flatMap(w => w.exercises.map(e => e.exId).filter(Boolean)))];
  exIds.forEach(exId => {
    const ex = getEx(exId);
    if (!ex) return;
    let allTimeMax = 0, thisMonthMax = 0;
    db.workouts.forEach(w => {
      const match = w.exercises.find(e => e.exId === exId);
      // Only sessions actually logged as kg × reps can hold a weight record.
      if (!match || getEntryType(match) !== 'strength') return;
      const mx = Math.max(...match.sets.filter(s => s.type !== 'W' && s.weight).map(s => s.weight), 0);
      if (mx > allTimeMax) allTimeMax = mx;
      if (inMonth(w, y, m) && mx > thisMonthMax) thisMonthMax = mx;
    });
    if (thisMonthMax > 0 && thisMonthMax >= allTimeMax) prThisMonth.push({ name: ex.name, weight: thisMonthMax });
  });

  const delta = (curr, prev) => {
    if (prev === 0) return '';
    const pct = Math.round(((curr - prev) / prev) * 100);
    if (pct > 0) return `<span style="color:var(--accent);font-weight:700;font-size:12px;"> ↑ +${pct}%</span>`;
    if (pct < 0) return `<span style="color:var(--accent2);font-weight:700;font-size:12px;"> ↓ ${pct}%</span>`;
    return `<span style="color:var(--muted);font-size:12px;"> = gleich</span>`;
  };

  const h = thisMins >= 60 ? `${Math.floor(thisMins/60)}h ${thisMins%60}min` : `${thisMins} min`;

  const prHtml = prThisMonth.length > 0
    ? prThisMonth.slice(0, 3).map(p => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:13px;">
        <span>${esc(p.name)}</span><span style="color:var(--accent);font-weight:700;">🏆 ${fmtWeight(p.weight)}</span>
      </div>`).join('')
    : `<div style="color:var(--muted);font-size:13px;text-align:center;padding:8px 0;">Noch keine PRs diesen Monat</div>`;

  const months = t('calMonths') || [];
  const monthLabel = (months[m] || '') + ' ' + y;

  container.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:12px;">
      <div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center;">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:28px;color:var(--accent);line-height:1;">${thisMonthWos.length}</div>
        <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-top:2px;">Workouts</div>
        ${delta(thisMonthWos.length, lastMonthWos.length)}
      </div>
      <div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center;">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:28px;color:var(--accent);line-height:1;">${thisVol >= 1000 ? (thisVol/1000).toFixed(1)+'t' : thisVol+'kg'}</div>
        <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-top:2px;">Volumen</div>
        ${delta(thisVol, lastVol)}
      </div>
      <div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center;">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:28px;color:var(--accent);line-height:1;">${thisMins > 0 ? h : '–'}</div>
        <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-top:2px;">Zeit</div>
      </div>
    </div>
    ${prThisMonth.length > 0 ? `
    <div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:12px;">
      <div style="font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">🏆 Neue PRs diesen Monat</div>
      ${prHtml}
    </div>` : ''}
  `;
}

function openCalDay(year, month, day) {
  const workouts = getWorkoutsOnDay(year, month, day);
  const locale   = lang === 'de' ? 'de-DE' : 'en-GB';
  const dateStr  = new Date(year, month, day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  document.getElementById('calDayTitle').textContent = dateStr;

  const content = document.getElementById('calDayContent');
  const abHtml = _calDayAbsenceHtml(year, month, day);
  if (workouts.length === 0) {
    const ab = typeof absenceOnDay === 'function' ? absenceOnDay(absenceIso(new Date(year, month, day))) : null;
    content.innerHTML = abHtml + (ab ? '' : `<div class="empty-state" style="padding:20px 0;"><div class="empty-icon">😴</div><div class="empty-text">${t('calRestDay')}</div></div>`);
    openModal('calDayModal'); return;
  }

  content.innerHTML = abHtml + workouts.map(w => {
    const startTime = formatTime(w.startTime || w.date);
    const totalSets = w.exercises.reduce((a, e) => a + e.sets.length, 0);
    const endTs     = w.endTime || (w.startTime + totalSets * 45000 + 300000);
    const endTime   = formatTime(endTs);
    const durMs     = endTs - (w.startTime || w.date);
    const durStr    = formatDuration(durMs);

    const exHtml = w.exercises.map(e => {
      const ex       = getEx(e.exId);
      const type     = getEntryType(e);
      const catClass = getTypeClass(type);
      const catLabel = entryBadgeLabel(e);
      let setsHtml   = '';
      if (type === 'cardio')        setsHtml = e.sets.map(s => `<span class="set-badge">${esc(s.km)}km ${esc(s.time)} (${esc(s.pace)})</span>`).join('');
      else if (type === 'stretch')  setsHtml = e.sets.map(s => `<span class="set-badge">${esc(s.minutes)} ${t('colMin')}</span>`).join('');
      else if (type === 'isometric') setsHtml = e.sets.map(s => `<span class="set-badge">${_fmtIsoSet(s)}</span>`).join('');
      else if (type === 'time')      setsHtml = e.sets.map(s => `<span class="set-badge">⏱ ${fmtDurSec(s.secs)}</span>`).join('');
      else                         setsHtml = e.sets.map(s => `<span class="set-badge">${fmtWeight(s.weight)}×${esc(s.reps)}</span>`).join('');
      // Show both note kinds saved on the exercise: 📌 permanent (carries across
      // all workouts, stored on the exercise) and 💬 session (this workout only).
      const permNote = (!e.isCustom && ex && ex.notes) ? ex.notes : '';
      const notesHtml =
        (permNote ? `<div style="margin-top:6px;font-size:12px;color:var(--muted);">📌 ${esc(permNote)}</div>` : '') +
        (e.note   ? `<div style="margin-top:6px;font-size:12px;color:var(--muted);">💬 ${esc(e.note)}</div>` : '');
      return `<div style="margin-bottom:10px;">
        <div style="font-weight:600;font-size:14px;margin-bottom:6px;">${esc(getExName(e.exId))} <span class="cat-badge ${catClass}" style="font-size:10px;">${esc(catLabel)}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">${setsHtml}</div>
        ${notesHtml}
      </div>`;
    }).join('');

    const woName = typeof _resolveWorkoutName === 'function' ? _resolveWorkoutName(w) : '';

    return `<div class="cal-detail-workout" style="margin-bottom:16px; border: 1px solid var(--border); padding: 12px; border-radius: 12px; background: var(--card);">
      ${woName ? `<div style="font-weight:700;font-size:15px;margin-bottom:8px;">${esc(woName)}</div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;">
        <div class="cal-time-badge" style="margin:0;">🕐 ${startTime} – ${endTime} &nbsp;·&nbsp; ${durStr}</div>
        <div style="display:flex;gap:6px;">
          <button style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:4px 8px;color:var(--text);font-size:12px;font-weight:600;cursor:pointer;font-family:'DM Sans',sans-serif;" onclick="closeModal('calDayModal');openEditWorkout(${jsArg(w.id)})">✏️</button>
          <button class="close-btn" onclick="closeModal('calDayModal');deleteLogWorkout(${jsArg(w.id)})" style="color:var(--accent2);border-color:rgba(255,77,77,0.3);margin-left:0px;padding:4px 8px;font-size:12px;">🗑</button>
        </div>
      </div>
      ${exHtml}
    </div>`;
  }).join('');

  openModal('calDayModal');
}

/* ---- Abwesenheiten im Kalender ---- */

function openCalDayIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  openCalDay(y, m - 1, d);
}

function _calDayAbsenceHtml(year, month, day) {
  if (typeof absenceOnDay !== 'function') return '';
  const en = lang === 'en';
  const iso = absenceIso(new Date(year, month, day));
  const ab = absenceOnDay(iso);
  if (ab) {
    const info = absenceModeInfo(ab.mode);
    return `<div class="cal-ab-card" style="background:${info.bg};border-color:${info.border};">
      <span style="font-size:20px;">${info.emoji}</span>
      <div style="flex:1;min-width:0;"><div style="font-weight:700;color:${info.color};">${esc(info.label)}</div>
        <div style="color:var(--muted);font-size:12px;">${absenceRangeLabel(ab)}</div></div>
      <button class="cal-ab-del" onclick="deleteAbsence(${jsArg(ab.id)},${jsArg(iso)})">${en ? 'Remove' : 'Entfernen'}</button>
    </div>`;
  }
  return `<button class="btn btn-secondary btn-sm cal-ab-add" onclick="openAbsenceEditor('${iso}')">＋ ${en ? 'Add absence (sick, vacation …)' : 'Abwesenheit eintragen (krank, Urlaub …)'}</button>`;
}

function _renderCalAbsenceLegend() {
  const host = document.getElementById('calAbsenceLegend');
  if (!host || typeof absencesInMonth !== 'function') return;
  const en = lang === 'en';
  const list = absencesInMonth(calYear, calMonth);
  const items = list.map(a => {
    const info = absenceModeInfo(a.mode);
    return `<div class="cal-ab-item" style="border-color:${info.border};background:${info.bg};" onclick="openCalDayIso(${jsArg(a.from)})">${info.emoji} <b style="color:${info.color};">${esc(info.label)}</b> <span>${absenceRangeLabel(a)}</span></div>`;
  }).join('');
  host.innerHTML = `${items}<button class="cal-ab-new" onclick="openAbsenceEditor()">＋ ${en ? 'Add absence' : 'Abwesenheit eintragen'}</button>`;
}

window.openCalDayIso = openCalDayIso;
