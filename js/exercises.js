/* =============================================
   GYMTRACK — Exercise Management
   ============================================= */

let editingExId = null;

/* Rendert die Übungsliste BEIDER Abteilungen in einem Durchgang: Gym nach
   #exercisesList, Mobility nach #mobilityExercisesList. Dadurch bleibt jeder
   bestehende Aufruf von renderExercises() unverändert gültig und hält trotzdem
   beide Abteilungen aktuell. Fehlt ein Container, wird er still übersprungen. */
function renderExercises(searchQuery = '', categoryFilter = 'all') {
  _renderExercisesInto('exercisesList', DOMAIN_GYM, searchQuery, categoryFilter);
  _renderExercisesInto('mobilityExercisesList', DOMAIN_MOBILITY,
                       window._mobilitySearchQuery || '', window._mobilityCategoryFilter || 'all');
}

function _renderExercisesInto(listId, domain, searchQuery = '', categoryFilter = 'all') {
  const list = document.getElementById(listId);
  if (!list) return;
  
  const q = searchQuery.toLowerCase().trim();
  let filteredExercises = activeExercises().filter(e => getExerciseDomain(e) === domain);
  
  if (q) {
    filteredExercises = filteredExercises.filter(e => e.name.toLowerCase().includes(q));

    const getRelevanceScore = (name, query) => {
      const n = name.toLowerCase();
      const qy = query.toLowerCase();
      if (n === qy) return 100;
      if (n.startsWith(qy)) return 80;
      const words = n.split(/[\s_-]+/);
      if (words.some(w => w.startsWith(qy))) return 60;
      if (n.includes(qy)) return 40;
      return 0;
    };

    filteredExercises.sort((a, b) => {
      const scoreA = getRelevanceScore(a.name, q);
      const scoreB = getRelevanceScore(b.name, q);
      return scoreB - scoreA;
    });
  }
  if (categoryFilter !== 'all') {
    filteredExercises = filteredExercises.filter(e => e.category === categoryFilter);
  }
  
  const archivedHtml = _renderArchivedExercises(q, categoryFilter, domain);

  if (filteredExercises.length === 0) {
    list.innerHTML = `<div style="text-align:center;padding:32px 16px;color:var(--muted);font-size:14px;">${t('noSearchResults') || 'Keine Übungen gefunden.'}</div>` + archivedHtml;
    return;
  }
  
  const categories = [...new Set(filteredExercises.map(e => e.category))];
  const CAT_ORDER = ['Brust', 'Rücken', 'Beine', 'Schultern', 'Arme', 'Core', 'Cardio', 'Dehnen'];
  categories.sort((a, b) => {
    const ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
  
  list.innerHTML = categories.map(cat => {
    const catLabel = t('cats')[cat] || cat;
    const type     = getCatType(cat);
    const catClass = getCatClass(type);
    const exs      = filteredExercises.filter(e => e.category === cat);
    return `<div style="margin-bottom:6px; margin-top: 10px;"><span class="cat-badge ${catClass}" style="font-size:11px;">${esc(catLabel)}</span></div>` +
      exs.map(e => `<div class="exercise-card" onclick="openEditExercise(${jsArg(e.id)})">
        <div class="exercise-name">${esc(e.name)}</div>
        <div class="exercise-meta" style="margin-top:4px;">${getProgressSummary(e.id)}</div>
        ${e.notes ? `<div style="margin-top:8px;font-size:12px;color:var(--muted);background:var(--surface2);border-radius:8px;padding:8px 10px;">📝 ${esc(e.notes)}</div>` : ''}
      </div>`).join('') + '<div class="divider" style="margin: 12px 0;"></div>';
  }).join('') + archivedHtml;
}

/* Archived exercises keep every set they were ever part of — they are only
   taken out of the pickers. They stay listed here so they can be brought back
   (or looked up) at any time. */
function _renderArchivedExercises(q, categoryFilter, domain) {
  let archived = (db.exercises || []).filter(e => isArchivedEx(e.id));
  if (domain) archived = archived.filter(e => getExerciseDomain(e) === domain);
  if (q) archived = archived.filter(e => e.name.toLowerCase().includes(q));
  if (categoryFilter && categoryFilter !== 'all') archived = archived.filter(e => e.category === categoryFilter);
  if (archived.length === 0) return '';

  const open  = !!window._showArchivedEx;
  const label = lang === 'en' ? 'Archived' : 'Archiviert';
  const head  = `<div class="cat-manage-row" style="margin-top:14px;" onclick="toggleArchivedExercises()">
      <div class="cat-manage-main">
        <div class="cat-manage-name">📦 ${label} <span style="font-size:11px;color:var(--muted);">(${archived.length})</span></div>
      </div>
      <div class="cat-manage-chevron">${open ? '⌄' : '›'}</div>
    </div>`;
  if (!open) return head;

  return head + archived.sort((a, b) => a.name.localeCompare(b.name)).map(e => {
    const type = getCatType(e.category);
    return `<div class="exercise-card archived-ex-card" onclick="openEditExercise(${jsArg(e.id)})">
      <div class="exercise-name">${esc(e.name)} <span class="cat-badge ${getCatClass(type)}" style="font-size:10px;">${esc(t('cats')[e.category] || e.category)}</span></div>
      <div class="exercise-meta" style="margin-top:4px;">${getProgressSummary(e.id)}</div>
    </div>`;
  }).join('');
}

function toggleArchivedExercises() {
  window._showArchivedEx = !window._showArchivedEx;
  renderExercises(window._gymlabSearchQuery || '', window._gymlabCategoryFilter || 'all');
  haptic('light');
}

function getProgressSummary(exId) {
  const workouts = db.workouts
    .filter(w => w.exercises.some(e => e.exId === exId && e.sets && e.sets.length))
    .sort((a, b) => b.date - a.date);
  if (workouts.length === 0) return t('noTrainingYet');
  const last = workouts[0].exercises.find(e => e.exId === exId && e.sets && e.sets.length);
  // The units the entry was logged in — not necessarily today's category type.
  const type = getEntryType(last);
  if (type === 'cardio') {
    const maxKm = Math.max(...last.sets.map(s => s.km));
    return `${t('lastTime')}: ${maxKm}km max`;
  } else if (type === 'stretch') {
    const total = last.sets.reduce((a, s) => a + s.minutes, 0);
    return `${t('lastTime')}: ${total} ${t('colMin')}`;
  } else if (type === 'isometric') {
    const maxSecs = Math.max(0, ...last.sets.map(s => Number(s.secs) || 0));
    return `${t('lastTime')}: ${maxSecs}s max`;
  } else if (type === 'time') {
    const total = last.sets.reduce((a, s) => a + (Number(s.secs) || 0), 0);
    return `${t('lastTime')}: ${fmtDurSec(total)}`;
  } else {
    const maxW = Math.max(...last.sets.map(s => s.weight));
    return `${t('lastTime')}: ${maxW}kg max`;
  }
}

function populateCategoryDropdown(selectedValue) {
  const select = document.getElementById('exCategory');
  if (!select) return;

  const standardCategories = ['Brust', 'Rücken', 'Schultern', 'Arme', 'Beine', 'Core', 'Cardio', 'Dehnen'];
  
  if (selectedValue && selectedValue !== 'new_custom' && !standardCategories.includes(selectedValue)) {
    if (!db.customCategories) db.customCategories = {};
    if (!db.customCategories[selectedValue]) {
      db.customCategories[selectedValue] = 'strength';
    }
  }
  
  let html = '';
  // Predefined categories
  standardCategories.forEach(cat => {
    html += `<option value="${esc(cat)}">${esc(t('cats')[cat] || cat)}</option>`;
  });
  
  // Custom categories
  if (db.customCategories) {
    const sortedCustom = Object.keys(db.customCategories).sort();
    sortedCustom.forEach(cat => {
      if (!standardCategories.includes(cat)) {
        html += `<option value="${esc(cat)}">${esc(cat)}</option>`;
      }
    });
  }
  
  // Custom category trigger
  html += `<option value="new_custom">${t('cats')['new_custom'] || '+ Neue Kategorie...'}</option>`;
  
  select.innerHTML = html;
  select.value = selectedValue;
}

function onCategoryChange() {
  const select = document.getElementById('exCategory');
  const customGroup = document.getElementById('customCategoryGroup');
  const hintGroup = document.getElementById('categoryHint');
  if (!select) return;
  
  if (select.value === 'new_custom') {
    if (customGroup) customGroup.style.display = 'block';
    if (hintGroup) hintGroup.style.display = 'none';
    const customNameInput = document.getElementById('customCategoryName');
    if (customNameInput) {
      customNameInput.value = '';
      customNameInput.focus();
    }
    const customTypeSelect = document.getElementById('customCategoryType');
    if (customTypeSelect) customTypeSelect.value = 'strength';
  } else {
    if (customGroup) customGroup.style.display = 'none';
    if (hintGroup) hintGroup.style.display = 'block';
  }
  
  updateCategoryHint();
}

function _localizeBodyweightLabel() {
  if (typeof lang === 'undefined' || lang !== 'en') return;
  const l = document.getElementById('lblExBodyweight');
  const d = document.getElementById('lblExBodyweightDesc');
  if (l) l.textContent = 'Bodyweight exercise';
  if (d) d.textContent = 'Weight field = added weight; body weight counts toward volume';
}

/* Archiving is the safe alternative to deleting: the exercise leaves the
   pickers, every set it was part of stays in the history. Only offered while
   editing — a brand-new exercise has nothing to retire. */
function _setupArchiveRow(exId) {
  const row = document.getElementById('exArchivedRow');
  const box = document.getElementById('exArchived');
  if (!row || !box) return;
  row.style.display = exId ? 'flex' : 'none';
  box.checked = !!(exId && isArchivedEx(exId));
  const l = document.getElementById('lblExArchived');
  const d = document.getElementById('lblExArchivedDesc');
  if (l) l.textContent = lang === 'en' ? 'Archive exercise' : 'Übung archivieren';
  if (d) d.textContent = lang === 'en'
    ? 'Hidden from the pickers — the logged history is kept'
    : 'Wird in der Auswahl ausgeblendet — der aufgezeichnete Verlauf bleibt erhalten';
}

function openAddExercise() {
  editingExId = null;
  document.getElementById('addExerciseTitle').textContent = t('newExercise');
  document.getElementById('exName').value     = '';
  
  populateCategoryDropdown('Brust');
  
  document.getElementById('exNotes').value    = '';
  const bwEl = document.getElementById('exBodyweight'); if (bwEl) bwEl.checked = false;
  _localizeBodyweightLabel();
  _setupArchiveRow(null);
  document.getElementById('deleteExBtn').style.display = 'none';

  const container = document.getElementById('exerciseAiAnalysisContainer');
  if (container) container.style.display = 'none';

  const customGroup = document.getElementById('customCategoryGroup');
  if (customGroup) customGroup.style.display = 'none';
  const hintGroup = document.getElementById('categoryHint');
  if (hintGroup) hintGroup.style.display = 'block';

  _initExerciseMusclePicker(null);

  updateCategoryHint();
  openModal('addExerciseModal');
}

/* Die Auswahl zeigt die Übersteuerung dieser Übung. Leer heisst: die Kategorie
   entscheidet. Das Etikett sagt, was gerade greift, damit niemand glaubt, eine
   leere Auswahl bedeute "zählt nirgends". */
function _initExerciseMusclePicker(ex) {
  const lbl = document.getElementById('lblExMuscles');
  const flags = ex ? (db.exerciseFlags || {})[ex.id] : null;
  const own = (flags && flags.muscles) ? flags.muscles : {};

  if (lbl) {
    const en = (typeof lang !== 'undefined' && lang === 'en');
    let inherited = '';
    if (!Object.keys(own).length && ex) {
      const eff = (typeof getExerciseMuscles === 'function') ? getExerciseMuscles(ex) : {};
      const names = Object.entries(eff)
        .sort((a, b) => b[1] - a[1])
        .map(([m, w]) => muscleLabel(m) + (w < 1 ? ' (½)' : '')).join(', ');
      inherited = names
        ? (en ? ` — automatic: ${names}` : ` — automatisch: ${names}`)
        : (en ? ' — not assigned yet' : ' — noch nicht zugeordnet');
    }
    lbl.textContent = (en ? 'Muscle groups (optional)' : 'Muskelgruppen (optional)') + inherited;
  }
  if (typeof initMusclePicker === 'function') {
    initMusclePicker('exMusclePicker', own, (ex && typeof guessExerciseMuscles === 'function') ? guessExerciseMuscles(ex) : null);
  }
}

function openEditExercise(id) {
  const ex = getEx(id); if (!ex) return;
  editingExId = id;
  document.getElementById('addExerciseTitle').textContent = t('editExercise');
  document.getElementById('exName').value     = ex.name;
  
  populateCategoryDropdown(ex.category);
  
  document.getElementById('exNotes').value    = ex.notes || '';
  const bwEl = document.getElementById('exBodyweight'); if (bwEl) bwEl.checked = (typeof isBodyweightEx === 'function') && isBodyweightEx(id);
  _localizeBodyweightLabel();
  _setupArchiveRow(id);
  document.getElementById('deleteExBtn').style.display = 'block';
  
  const customGroup = document.getElementById('customCategoryGroup');
  if (customGroup) customGroup.style.display = 'none';
  const hintGroup = document.getElementById('categoryHint');
  if (hintGroup) hintGroup.style.display = 'block';

  _initExerciseMusclePicker(ex);

  updateCategoryHint();
  _updateExerciseAiAnalysis(id);
  openModal('addExerciseModal');
}

async function saveExercise() {
  const name     = document.getElementById('exName').value.trim();
  let category   = document.getElementById('exCategory').value;
  const notes    = document.getElementById('exNotes').value.trim();
  if (!name) { showAlert(t('enterName')); return; }

  // F7: warn on duplicate name when creating a new exercise.
  if (!editingExId) {
    const dup = db.exercises.find(e => (e.name || '').trim().toLowerCase() === name.toLowerCase());
    if (dup) {
      const proceed = await showConfirm(
        lang === 'en' ? `"${dup.name}" already exists — create it anyway?` : `„${dup.name}" existiert bereits — trotzdem anlegen?`,
        { danger: false, confirmText: lang === 'en' ? 'Create' : 'Anlegen' }
      );
      if (!proceed) return;
    }
  }

  if (category === 'new_custom') {
    const customName = document.getElementById('customCategoryName').value.trim();
    const customType = document.getElementById('customCategoryType').value;
    if (!customName) {
      showAlert(lang === 'de' ? 'Bitte Namen für die neue Kategorie eingeben!' : 'Please enter a name for the new category!');
      return;
    }
    const standardCategories = ['Brust', 'Rücken', 'Schultern', 'Arme', 'Beine', 'Core', 'Cardio', 'Dehnen'];
    if (standardCategories.includes(customName)) {
      category = customName;
    } else {
      if (!db.customCategories) db.customCategories = {};
      db.customCategories[customName] = customType;
      category = customName;
    }
  }
  
  const bwEl = document.getElementById('exBodyweight');
  const bodyweight = !!(bwEl && bwEl.checked);
  const archEl = document.getElementById('exArchived');
  const archived = !!(archEl && archEl.checked);
  let newId = null;
  let decision = null;

  if (editingExId) {
    const ex = getEx(editingExId);
    const oldType = getCatType(ex.category);
    const newType = getCatType(category);

    // Moving to a category of a different type would re-read every set that
    // was ever logged here (kg suddenly meaning seconds). Ask first — and only
    // when there is actually something logged that could be misread.
    if (oldType !== newType) {
      const affected = countLoggedEntries(matchExerciseEntry(editingExId));
      if (affected > 0) {
        decision = await askTrackingDecision(affected, oldType, newType, { allowNew: true, title: t('editExercise') });
        if (!decision) return; // cancelled → nothing changes at all
      }
    }

    if (decision === 'new') {
      // The old exercise keeps its category, its type and its whole history;
      // it just moves out of the way into the archive.
      setArchivedEx(editingExId, true);
      newId = uid();
      db.exercises.push({ id: newId, name, category, notes });
      if (typeof setBodyweightEx === 'function') setBodyweightEx(newId, bodyweight);
    } else {
      // Must run before the category moves — 'convert' reads the old type off it.
      if (decision) applyTrackingDecision(decision, matchExerciseEntry(editingExId), oldType, newType);
      ex.name = name; ex.category = category; ex.notes = notes;
      if (typeof setBodyweightEx === 'function') setBodyweightEx(editingExId, bodyweight);
      setArchivedEx(editingExId, archived);
    }
  } else {
    newId = uid();
    db.exercises.push({ id: newId, name, category, notes });
    if (typeof setBodyweightEx === 'function') setBodyweightEx(newId, bodyweight);
  }
  // Muskel-Übersteuerung dieser Übung. Leer = löschen, dann entscheidet wieder
  // die Kategorie; sonst bliebe eine einmal gesetzte Auswahl für immer kleben.
  if (typeof getMusclePickerValue === 'function') {
    const picked = getMusclePickerValue();
    const targetId = newId || editingExId;
    if (targetId) {
      if (!db.exerciseFlags) db.exerciseFlags = {};
      const flags = Object.assign({}, db.exerciseFlags[targetId]);
      if (Object.keys(picked).length) flags.muscles = picked;
      else delete flags.muscles;
      db.exerciseFlags[targetId] = flags;
    }
  }

  const context = window._openedFromPickerContext || (window._openedFromPicker ? 'workout' : null);
  window._openedFromPickerContext = null;
  window._openedFromPicker = false;

  save();
  closeModal('addExerciseModal');
  if (typeof renderGymLabCategoryChips === 'function') {
    renderGymLabCategoryChips();
  }
  renderExercises();
  showToast(decision === 'new'
    ? (lang === 'en' ? 'New exercise created · old one archived ✓' : 'Neue Übung angelegt · alte archiviert ✓')
    : t('save') + ' ✓');

  if (newId) {
    if (context === 'workout') {
      addExerciseToWorkout(newId);
    } else if (context === 'template') {
      if (typeof tmplExercises !== 'undefined' && !tmplExercises.includes(newId)) {
        tmplExercises.push(newId);
        renderTmplExerciseList();
      }
    }
  }
}

function openAddExerciseFromPicker() {
  window._openedFromPickerContext = 'workout';
  openAddExercise();
}

function openAddExerciseFromTmplPicker() {
  window._openedFromPickerContext = 'template';
  openAddExercise();
}

async function deleteExercise() {
  const logged = countLoggedEntries(matchExerciseEntry(editingExId));

  // Deleting an exercise that has been trained cuts its sets out of the
  // history for good, so the archive is offered as the first way out.
  if (logged > 0) {
    const choice = await showChoice(
      lang === 'en'
        ? `This exercise carries ${logged} logged ${logged === 1 ? 'entry' : 'entries'}.`
        : `An dieser Übung hängen ${logged} aufgezeichnete ${logged === 1 ? 'Eintrag' : 'Einträge'}.`,
      [
        { key: 'archive', label: lang === 'en' ? 'Archive' : 'Archivieren',
          desc: lang === 'en'
            ? 'Out of the pickers, history untouched — can be brought back any time.'
            : 'Raus aus der Auswahl, Verlauf bleibt komplett erhalten — jederzeit reaktivierbar.' },
        { key: 'delete', label: lang === 'en' ? 'Delete permanently' : 'Endgültig löschen',
          desc: lang === 'en'
            ? 'The exercise and its sets disappear from every past workout.'
            : 'Die Übung und ihre Sätze verschwinden aus allen vergangenen Trainings.',
          style: 'danger' }
      ],
      { title: t('deleteExercise') }
    );
    if (!choice) return;
    if (choice === 'archive') {
      setArchivedEx(editingExId, true);
      save();
      closeModal('addExerciseModal');
      renderExercises();
      showToast(lang === 'en' ? 'Archived ✓' : 'Archiviert ✓');
      return;
    }
  } else if (!await showConfirm(t('confirmDeleteExercise'))) {
    return;
  }

  db.exercises = db.exercises.filter(e => e.id !== editingExId);
  save();
  closeModal('addExerciseModal');
  if (typeof renderGymLabCategoryChips === 'function') {
    renderGymLabCategoryChips();
  }
  renderExercises();
}

function _updateExerciseAiAnalysis(exId) {
  const container = document.getElementById('exerciseAiAnalysisContainer');
  const textEl = document.getElementById('exerciseAiAnalysisText');
  if (!container || !textEl) return;

  const ex = getEx(exId);
  if (!ex) {
    container.style.display = 'none';
    return;
  }

  // Support responsive updates when dropdown changes value
  const catSelect = document.getElementById('exCategory');
  const activeCategory = catSelect ? catSelect.value : ex.category;
  const type = getCatType(activeCategory);
  const unit = type === 'cardio' ? ' km' : type === 'stretch' ? ' Min' : (type === 'isometric' || type === 'time') ? ' s' : ' kg';

  // Filter workouts that contain this exercise, sorted oldest to newest
  const exerciseWorkouts = (db.workouts || [])
    .filter(w => w.exercises && w.exercises.some(e => e.exId === exId))
    .sort((a, b) => (a.date || a.startTime || 0) - (b.date || b.startTime || 0));

  if (exerciseWorkouts.length === 0) {
    textEl.innerHTML = `Du hast diese Übung noch nicht trainiert. Logge dein erstes Workout, um die KI-Analyse freizuschalten! 🏋️`;
    container.style.display = 'block';
    return;
  }

  if (exerciseWorkouts.length < 3) {
    const remaining = 3 - exerciseWorkouts.length;
    textEl.innerHTML = `Logge noch mindestens <strong>${remaining}</strong> weitere Einheit${remaining > 1 ? 'en' : ''}, damit der AI Coach deinen Fortschritt und Plateau-Trends analysieren kann. 📈`;
    container.style.display = 'block';
    return;
  }

  // Extract the max performance per session
  const metrics = exerciseWorkouts.map(w => {
    const se = w.exercises.find(e => e.exId === exId);
    if (!se || !se.sets || se.sets.length === 0) return 0;
    if (type === 'cardio') {
      return Math.max(...se.sets.map(s => Number(s.km) || 0));
    } else if (type === 'stretch') {
      return se.sets.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
    } else if (type === 'time') {
      return se.sets.reduce((sum, s) => sum + (Number(s.secs) || 0), 0);
    } else if (type === 'isometric') {
      return Math.max(0, ...se.sets.map(s => Number(s.secs) || 0));
    } else {
      return Math.max(...se.sets.map(s => Number(s.weight) || 0));
    }
  });

  const len = metrics.length;
  const m3 = metrics[len - 3];
  const m2 = metrics[len - 2];
  const m1 = metrics[len - 1]; // Latest session

  // Plateau Check (last 3 sessions flat or decreasing)
  if (m1 <= m2 && m2 <= m3) {
    if (type === 'strength') {
      textEl.innerHTML = `<strong>Plateau-Warnung</strong>: Deine Leistung stagniert bei <strong>${m1}${unit}</strong>. Der AI Coach empfiehlt: Erhöhe die Pause auf 3 Min, steigere die Wiederholungszahl bei leicht reduziertem Gewicht oder plane eine Deload-Woche, um neue Reize zu setzen. 🔄`;
    } else if (type === 'cardio') {
      textEl.innerHTML = `<strong>Plateau-Warnung</strong>: Deine Ausdauerleistung stagniert bei <strong>${m1}${unit}</strong>. Tipp: Baue Intervallläufe ein oder variiere das Tempo, um dein Herz-Kreislauf-System neu herauszufordern. 🏃‍♂️`;
    } else if (type === 'time') {
      textEl.innerHTML = `<strong>Plateau-Warnung</strong>: Deine Gesamtzeit stagniert bei <strong>${m1}${unit}</strong>. Tipp: Verlängere die Sätze schrittweise um 10-15 Sek oder häng einen weiteren Satz dran, um den Reiz zu erhöhen. ⏱`;
    } else if (type === 'isometric') {
      textEl.innerHTML = `<strong>Plateau-Warnung</strong>: Deine Haltezeit stagniert bei <strong>${m1}${unit}</strong>. Tipp: Erhöhe die Last leicht oder verlängere den Halt schrittweise um 5-10 Sek, um neue Spannungsreize zu setzen. 🧱`;
    } else {
      textEl.innerHTML = `<strong>Plateau-Warnung</strong>: Deine Dehnungsdauer stagniert bei <strong>${m1}${unit}</strong>. Tipp: Konzentriere dich auf tiefere Atmung und halte die Positionen passiv für 10-15 Sek länger. 🧘`;
    }
  } else if (m1 > m3) {
    const initial = m3 || 1;
    const diff = m1 - m3;
    const pct = Math.round((diff / initial) * 100);
    
    if (type === 'strength') {
      textEl.innerHTML = `<strong>Progressive Overload!</strong> Du hast dich um <strong>+${pct}%</strong> gesteigert (von ${m3}${unit} auf ${m1}${unit}). Empfehlung: Versuche in der nächsten Einheit ein kleines Gewicht-Upgrade (+1.25kg bis 2.5kg) oder 1-2 Wiederholungen mehr! 🚀`;
    } else if (type === 'cardio') {
      textEl.innerHTML = `<strong>Ausdauer gesteigert!</strong> Du hast dich um <strong>+${pct}%</strong> gesteigert (von ${m3}${unit} auf ${m1}${unit}). Tolle Pace! Versuche beim nächsten Mal die Distanz leicht zu erhöhen oder die Zeit zu unterbieten. 🏃‍♂️`;
    } else if (type === 'time') {
      textEl.innerHTML = `<strong>Mehr Zeit unter Spannung!</strong> Du hast dich um <strong>+${pct}%</strong> gesteigert (von ${m3}${unit} auf ${m1}${unit}). Stark – halte die Steigerung klein und stetig. ⏱`;
    } else if (type === 'isometric') {
      textEl.innerHTML = `<strong>Stärkere Haltekraft!</strong> Du hast dich um <strong>+${pct}%</strong> gesteigert (von ${m3}${unit} auf ${m1}${unit}). Stark! Setz beim nächsten Mal etwas mehr Last drauf oder halte noch ein paar Sekunden länger. 🧱`;
    } else {
      textEl.innerHTML = `<strong>Flexibilität verbessert!</strong> Du hast dich um <strong>+${pct}%</strong> gesteigert (von ${m3}${unit} auf ${m1}${unit}). Sehr gut! Behalte diese Routine bei, um deine Gelenkgesundheit weiter zu fördern. 🧘`;
    }
  } else {
    // Normal stability/fluctuations
    if (type === 'strength') {
      textEl.innerHTML = `<strong>Konstanz zahlt sich aus</strong>: Du hältst deine Leistung stabil bei <strong>${m1}${unit}</strong>. Tipp: Konzentriere dich auf eine saubere Ausführung und versuche im letzten Satz ans Muskelversagen zu gehen, um Muskelwachstum anzuregen! 💪`;
    } else if (type === 'cardio') {
      textEl.innerHTML = `<strong>Ausdauer stabil</strong>: Du bist solide <strong>${m1}${unit}</strong> gelaufen. Versuche beim nächsten Training, die ersten 10 Minuten etwas ruhiger anzugehen, um am Ende mehr Energie für einen Schlusssprint zu haben! 🏃‍♂️`;
    } else if (type === 'time') {
      textEl.innerHTML = `<strong>Zeit stabil</strong>: Du kommst konstant auf <strong>${m1}${unit}</strong>. Tipp: Setz dir für die nächste Einheit ein konkretes Ziel, z.B. 15 Sek mehr pro Satz. ⏱`;
    } else if (type === 'isometric') {
      textEl.innerHTML = `<strong>Haltekraft stabil</strong>: Du hältst konstant <strong>${m1}${unit}</strong>. Tipp: Achte auf maximale Körperspannung und volle Kontrolle – teste im letzten Satz bewusst deine Grenze, um neue Reize zu setzen. 🧱`;
    } else {
      textEl.innerHTML = `<strong>Flexibilität stabil</strong>: Du hast <strong>${m1}${unit}</strong> gedehnt. Versuche, die Übung nach einem warmen Bad oder am Ende eines Krafttrainings durchzuführen, wenn die Muskeln maximal durchblutet sind. 🧘`;
    }
  }

  container.style.display = 'block';
}
