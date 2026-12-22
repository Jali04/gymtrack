/* =============================================
   GYMTRACK / DSCPLN — Nutrition & Calorie Tracker
   ============================================= */

let currentNutritionDate = new Date();
let editingLoggedFoodId = null;
let isEditingMealPlan = false;

// Global exports
Object.defineProperty(window, 'currentNutritionDate', {
  get() { return currentNutritionDate; },
  set(v) { currentNutritionDate = v; }
});

function _todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function _dateKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// D3: grams of protein still open toward today's goal (null if goal unknown).
function _proteinRemainingToday() {
  const goal = db.nutritionGoals && Number(db.nutritionGoals.protein);
  if (!goal || goal <= 0) return null;
  const key = _todayKey();
  const consumed = (db.nutritionLog || [])
    .filter(l => l.date === key)
    .reduce((a, l) => a + (Number(l.protein) || 0), 0);
  return { goal, consumed: Math.round(consumed), remaining: Math.max(0, Math.round(goal - consumed)) };
}
window._proteinRemainingToday = _proteinRemainingToday;

// ---------------------------------------------
// SUBTAB ROUTING
// ---------------------------------------------
function switchNutritionSubTab(subTabId) {
  // Update class active on buttons
  document.querySelectorAll('.nutrition-subtab').forEach(btn => {
    const isTarget = (subTabId === 'calories' && btn.id === 'tabNutriCalories') ||
                     (subTabId === 'meal-plans' && btn.id === 'tabNutriMealPlans') ||
                     (subTabId === 'supplements' && btn.id === 'tabNutriSupplements') ||
                     (subTabId === 'food-library' && btn.id === 'tabNutriFoodLibrary');
    btn.classList.toggle('active', isTarget);
    if (isTarget) {
      btn.style.background = 'var(--accent)';
      btn.style.color = '#0a0a0a';
    } else {
      btn.style.background = 'transparent';
      btn.style.color = 'var(--muted)';
    }
  });

  // Toggle subpages display
  document.querySelectorAll('.nutrition-subpage-content').forEach(div => {
    div.style.display = div.id === 'nutri-subpage-' + subTabId ? 'block' : 'none';
  });

  // Render contents
  if (subTabId === 'calories') {
    renderCalories();
  } else if (subTabId === 'meal-plans') {
    renderMealPlans();
  } else if (subTabId === 'supplements') {
    if (typeof renderSupplements === 'function') {
      renderSupplements();
    }
  } else if (subTabId === 'food-library') {
    renderFoodLibrary();
  }

  localStorage.setItem('gymtrack_nutrition_subtab', subTabId);
}
window.switchNutritionSubTab = switchNutritionSubTab;

// ---------------------------------------------
// CALORIE TRACKER
// ---------------------------------------------
function renderCalories() {
  const page = document.getElementById('page-supps');
  if (!page) return;
  const container = page.querySelector('.calories-content');
  if (!container) return;

  const targetDateKey = _dateKey(currentNutritionDate);
  const isTargetToday = targetDateKey === _todayKey();
  const maxDate = _todayKey();

  // Date navigation
  let dateNavHtml = `
    <div class="supp-date-nav" style="display:flex;align-items:center;justify-content:space-between;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:8px 12px;margin-bottom:16px;">
      <button class="cal-nav" onclick="changeNutritionDate(-1)" style="font-family:'DM Sans',sans-serif;font-weight:bold;">‹</button>
      <div style="position:relative;font-weight:600;font-size:15px;display:flex;align-items:center;gap:8px;cursor:pointer;padding:6px 14px;background:var(--surface2);border:1px solid var(--border);border-radius:10px;user-select:none;">
        <span style="font-size:14px;color:var(--accent);">📅</span>
        <span id="nutritionDateLabel">${_formatNutritionDate(currentNutritionDate)}</span>
        <input type="date" id="nutritionDatePicker" value="${targetDateKey}" max="${maxDate}" onchange="onNutritionDatePickerChange(this.value)" style="position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;">
      </div>
      <button class="cal-nav" id="nutritionDateNextBtn" onclick="changeNutritionDate(1)" ${isTargetToday ? 'disabled style="opacity:0.25;cursor:default;"' : ''} style="font-family:'DM Sans',sans-serif;font-weight:bold;">›</button>
    </div>
  `;

  // Macro target & consumption math
  const goals = db.nutritionGoals || { calories: 2000, protein: 150, carbs: 200, fat: 70 };
  const targetKcal = Number(goals.calories || 2000);
  const targetProt = Number(goals.protein || 150);
  const targetCarb = Number(goals.carbs || 200);
  const targetFat = Number(goals.fat || 70);

  const logs = db.nutritionLog || [];
  const todayLogs = logs.filter(l => l.date === targetDateKey);

  let totalKcal = 0;
  let totalProt = 0;
  let totalCarb = 0;
  let totalFat = 0;

  todayLogs.forEach(l => {
    totalKcal += Number(l.calories || 0);
    totalProt += Number(l.protein || 0);
    totalCarb += Number(l.carbs || 0);
    totalFat += Number(l.fat || 0);
  });

  totalKcal = Math.round(totalKcal);
  totalProt = Math.round(totalProt * 10) / 10;
  totalCarb = Math.round(totalCarb * 10) / 10;
  totalFat = Math.round(totalFat * 10) / 10;

  const remainingKcal = targetKcal - totalKcal;
  const kcalColor = remainingKcal >= 0 ? 'var(--accent)' : 'var(--accent2)';
  const kcalPercent = Math.min(100, Math.round((totalKcal / targetKcal) * 100));

  const protPercent = Math.min(100, Math.round((totalProt / targetProt) * 100));
  const carbPercent = Math.min(100, Math.round((totalCarb / targetCarb) * 100));
  const fatPercent = Math.min(100, Math.round((totalFat / targetFat) * 100));

  const isDe = (lang === 'de');

  let dashboardHtml = `
    <div class="macro-dashboard">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <div style="font-size:28px; font-weight:800; font-family:'Orbitron', sans-serif; color:${kcalColor};">${totalKcal} / ${targetKcal} <span style="font-size:14px; font-weight:600; color:var(--muted);">kcal</span></div>
          <div style="font-size:12px; color:var(--muted); margin-top:2px;">
            ${remainingKcal >= 0 
              ? (isDe ? `${remainingKcal} kcal übrig` : `${remainingKcal} kcal remaining`)
              : (isDe ? `${Math.abs(remainingKcal)} kcal über Ziel` : `${Math.abs(remainingKcal)} kcal over target`)
            }
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="openQuickKcal()" style="margin:0; font-family:'DM Sans', sans-serif; font-size:11px; font-weight:600; padding:6px 12px; border-radius:10px; color:var(--accent);">⚡ ${isDe ? 'Quick kcal' : 'Quick kcal'}</button>
          <button class="btn btn-secondary btn-sm" onclick="openNutritionGoalsModal()" style="margin:0; font-family:'DM Sans', sans-serif; font-size:11px; font-weight:600; padding:6px 12px; border-radius:10px;">⚙️ ${isDe ? 'Ziele' : 'Goals'}</button>
        </div>
      </div>

      <div class="macro-bar-container" style="height:8px; margin-top:14px; margin-bottom:4px;">
        <div class="macro-bar-fill" style="width:${kcalPercent}%; background:${kcalColor};"></div>
      </div>

      <div class="macro-progress-row">
        <div class="macro-progress-box">
          <div style="font-size:11px; color:var(--muted); font-weight:700;">PROT</div>
          <div style="font-size:14px; font-weight:700; font-family:'Orbitron', sans-serif; margin-top:2px; color:var(--text);">${totalProt}g</div>
          <div class="macro-bar-container">
            <div class="macro-bar-fill" style="width:${protPercent}%; background:#9B5CF6;"></div>
          </div>
          <div style="font-size:9.5px; color:var(--muted);">${targetProt}g</div>
        </div>

        <div class="macro-progress-box">
          <div style="font-size:11px; color:var(--muted); font-weight:700;">CARB</div>
          <div style="font-size:14px; font-weight:700; font-family:'Orbitron', sans-serif; margin-top:2px; color:var(--text);">${totalCarb}g</div>
          <div class="macro-bar-container">
            <div class="macro-bar-fill" style="width:${carbPercent}%; background:#38bdf8;"></div>
          </div>
          <div style="font-size:9.5px; color:var(--muted);">${targetCarb}g</div>
        </div>

        <div class="macro-progress-box">
          <div style="font-size:11px; color:var(--muted); font-weight:700;">FAT</div>
          <div style="font-size:14px; font-weight:700; font-family:'Orbitron', sans-serif; margin-top:2px; color:var(--text);">${totalFat}g</div>
          <div class="macro-bar-container">
            <div class="macro-bar-fill" style="width:${fatPercent}%; background:#f59e0b;"></div>
          </div>
          <div style="font-size:9.5px; color:var(--muted);">${targetFat}g</div>
        </div>
      </div>
    </div>
  `;

  // Grouped Meal logging sections
  const meals = {
    breakfast: { title: isDe ? '🥣 Frühstück' : '🥣 Breakfast', items: [] },
    lunch: { title: isDe ? '☀️ Mittagessen' : '☀️ Lunch', items: [] },
    dinner: { title: isDe ? '🌙 Abendessen' : '🌙 Dinner', items: [] },
    snack: { title: isDe ? '🍎 Snacks / Sonstiges' : '🍎 Snacks / Other', items: [] }
  };

  todayLogs.forEach(l => {
    const mealKey = l.timeOfDay || 'snack';
    if (meals[mealKey]) {
      meals[mealKey].items.push(l);
    } else {
      meals['snack'].items.push(l);
    }
  });

  let foodLogHtml = '';
  Object.entries(meals).forEach(([key, meal]) => {
    foodLogHtml += `
      <div class="food-list-section">
        <div class="food-section-header">
          <div class="food-section-title">${meal.title}</div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button class="food-section-copy-btn" title="${isDe ? 'Von gestern kopieren' : 'Copy from yesterday'}" onclick="copyMealFromPrevDay('${key}')">📋</button>
            <button class="food-section-add-btn" onclick="openNutritionFoodModal('${key}')">+</button>
          </div>
        </div>
    `;

    if (meal.items.length > 0) {
      meal.items.forEach(item => {
        const foodMacrosStr = `${Math.round(item.protein)}P · ${Math.round(item.carbs)}C · ${Math.round(item.fat)}F`;
        let sizeStr = '';
        if (item.loggedAmount && item.loggedUnit) {
          const uLabel = (lang === 'de') ? 
            (item.loggedUnit === 'pcs' ? 'Stück' : item.loggedUnit === 'tbsp' ? 'EL' : item.loggedUnit === 'tsp' ? 'TL' : item.loggedUnit === 'portion' ? 'Portion(en)' : item.loggedUnit) :
            (item.loggedUnit === 'pcs' ? 'pcs' : item.loggedUnit === 'tbsp' ? 'tbsp' : item.loggedUnit === 'tsp' ? 'tsp' : item.loggedUnit === 'portion' ? 'serving(s)' : item.loggedUnit);
          sizeStr = `${item.loggedAmount} ${uLabel} (${Math.round(item.grams)}g)`;
        } else {
          sizeStr = item.grams ? `${item.grams}g` : '1 Portion';
        }
        foodLogHtml += `
          <div class="food-log-item" onclick="openEditLoggedFood(${jsArg(item.id)})">
            <div>
              <div class="food-log-title">${esc(item.name)}</div>
              <div class="food-log-meta">${esc(sizeStr)} · ${foodMacrosStr}</div>
            </div>
            <div class="food-log-macros">${Math.round(item.calories)} <span style="font-size:10px; font-weight:600; color:var(--muted);">kcal</span></div>
          </div>
        `;
      });
    } else {
      foodLogHtml += `
        <div style="font-size:12px; color:var(--muted); text-align:center; padding:12px; border:1px dashed var(--border); border-radius:12px; margin-bottom:8px; cursor:pointer;" onclick="openNutritionFoodModal('${key}')">
          ${isDe ? '+ Lebensmittel hinzufügen' : '+ Add food'}
        </div>
      `;
    }
    foodLogHtml += `</div>`;
  });

  container.innerHTML = `
    ${dateNavHtml}
    ${dashboardHtml}
    ${foodLogHtml}
  `;
}
window.renderCalories = renderCalories;

// D1: copy the previous day's entries for one meal into the current day.
function copyMealFromPrevDay(mealKey) {
  const isDe = (lang === 'de');
  const prev = new Date(currentNutritionDate);
  prev.setDate(prev.getDate() - 1);
  const prevKey = _dateKey(prev);
  const targetKey = _dateKey(currentNutritionDate);
  const items = (db.nutritionLog || []).filter(l => l.date === prevKey && (l.timeOfDay || 'snack') === mealKey);
  if (items.length === 0) {
    showToast(isDe ? 'Gestern nichts in dieser Mahlzeit' : 'Nothing logged there yesterday');
    return;
  }
  if (!db.nutritionLog) db.nutritionLog = [];
  items.forEach(src => {
    db.nutritionLog.push({
      ...src,
      id: uid(),
      date: targetKey,
      updated_at: Date.now()
    });
  });
  save();
  renderCalories();
  if (typeof haptic === 'function') haptic('success');
  showToast(isDe ? `${items.length}× von gestern kopiert` : `Copied ${items.length} from yesterday`);
}
window.copyMealFromPrevDay = copyMealFromPrevDay;

// D1: quick-add a calories-only entry (optionally with protein).
function openQuickKcal() {
  const de = (lang === 'de');
  document.getElementById('quickKcalCal').value = '';
  document.getElementById('quickKcalProt').value = '';
  document.getElementById('quickKcalName').value = '';
  const mealSel = document.getElementById('quickKcalMeal');
  if (mealSel) {
    // Default to the meal matching the current time of day.
    const h = new Date().getHours();
    mealSel.value = h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
  }
  if (de === false) { // C4: EN labels
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    set('lblQuickKcalTitle', '⚡ Quick-Add kcal');
    set('lblQuickKcalCal', 'Calories (kcal)');
    set('lblQuickKcalProt', 'Protein (g, optional)');
    set('lblQuickKcalName', 'Label (optional)');
    set('lblQuickKcalMeal', 'Meal');
    const b = document.getElementById('btnSaveQuickKcal'); if (b) b.textContent = 'Log';
  }
  openModal('quickKcalModal');
  setTimeout(() => { const el = document.getElementById('quickKcalCal'); if (el) el.focus(); }, 150);
}
window.openQuickKcal = openQuickKcal;

function saveQuickKcal() {
  const de = (lang === 'de');
  const cal = parseFloat((document.getElementById('quickKcalCal').value || '').replace(',', '.'));
  if (isNaN(cal) || cal <= 0) {
    showAlert(de ? 'Bitte Kalorien eingeben.' : 'Please enter calories.');
    return;
  }
  const prot = parseFloat((document.getElementById('quickKcalProt').value || '').replace(',', '.'));
  const name = (document.getElementById('quickKcalName').value || '').trim() || (de ? 'Schnell-Eintrag' : 'Quick entry');
  const meal = document.getElementById('quickKcalMeal').value || 'snack';
  if (!db.nutritionLog) db.nutritionLog = [];
  db.nutritionLog.push({
    id: uid(),
    date: _dateKey(currentNutritionDate),
    timeOfDay: meal,
    name,
    calories: Math.round(cal),
    protein: isNaN(prot) ? 0 : Math.round(prot * 10) / 10,
    carbs: 0, fat: 0, grams: 0,
    quickAdd: true,
    updated_at: Date.now()
  });
  save();
  closeModal('quickKcalModal');
  renderCalories();
  if (typeof haptic === 'function') haptic('success');
  showToast(de ? '✓ Eingetragen' : '✓ Logged');
}
window.saveQuickKcal = saveQuickKcal;

function changeNutritionDate(offset) {
  const d = new Date(currentNutritionDate);
  d.setDate(d.getDate() + offset);
  const today = new Date(); today.setHours(0,0,0,0);
  const checkDate = new Date(d); checkDate.setHours(0,0,0,0);
  if (checkDate > today) return; // Prevent future dates
  currentNutritionDate = d;
  renderCalories();
  if (typeof haptic === 'function') haptic('light');
}
window.changeNutritionDate = changeNutritionDate;

function onNutritionDatePickerChange(val) {
  if (!val) return;
  const parts = val.split('-');
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = new Date(); today.setHours(0,0,0,0);
  if (d > today) return; // Prevent future dates
  currentNutritionDate = d;
  renderCalories();
  if (typeof haptic === 'function') haptic('light');
}
window.onNutritionDatePickerChange = onNutritionDatePickerChange;

function _formatNutritionDate(date) {
  const today = new Date(); today.setHours(0,0,0,0);
  const target = new Date(date); target.setHours(0,0,0,0);
  const diffTime = today - target;
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) {
    return typeof lang !== 'undefined' && lang === 'en' ? 'Today' : 'Heute';
  } else if (diffDays === 1) {
    return typeof lang !== 'undefined' && lang === 'en' ? 'Yesterday' : 'Gestern';
  } else {
    return target.toLocaleDateString(typeof lang !== 'undefined' && lang === 'de' ? 'de-DE' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  }
}

// ---------------------------------------------
// NUTRITION GOALS MODAL ACTIONS
// ---------------------------------------------
function openNutritionGoalsModal() {
  const goals = db.nutritionGoals || { calories: 2000, protein: 150, carbs: 200, fat: 70 };
  document.getElementById('nutriGoalCal').value = goals.calories || 2000;
  document.getElementById('nutriGoalProt').value = goals.protein || 150;
  document.getElementById('nutriGoalCarb').value = goals.carbs || 200;
  document.getElementById('nutriGoalFat').value = goals.fat || 70;

  // Pre-fill the calculator fields from stored values
  if (document.getElementById('calcWeight')) {
    document.getElementById('calcWeight').value = goals.weight || '';
  }
  if (document.getElementById('calcHeight')) {
    document.getElementById('calcHeight').value = goals.height || '';
  }
  if (document.getElementById('calcAge')) {
    document.getElementById('calcAge').value = goals.age || '';
  }
  if (document.getElementById('calcGender')) {
    document.getElementById('calcGender').value = goals.gender || 'male';
  }
  if (document.getElementById('calcActivity')) {
    document.getElementById('calcActivity').value = goals.activity || 'sedentary';
  }
  if (document.getElementById('calcGoal')) {
    document.getElementById('calcGoal').value = goals.goal || '-500';
    if (typeof onCalcGoalChange === 'function') {
      onCalcGoalChange(goals.goal || '-500');
    }
    if (goals.goal === 'custom' && document.getElementById('calcGoalCustom')) {
      document.getElementById('calcGoalCustom').value = goals.customGoalOffset || '';
    }
  }

  openModal('nutritionGoalsModal');
}
window.openNutritionGoalsModal = openNutritionGoalsModal;

function saveNutritionGoals() {
  const kcal = parseInt(document.getElementById('nutriGoalCal').value) || 2000;
  const prot = parseInt(document.getElementById('nutriGoalProt').value) || 150;
  const carb = parseInt(document.getElementById('nutriGoalCarb').value) || 200;
  const fat = parseInt(document.getElementById('nutriGoalFat').value) || 70;

  const weight = document.getElementById('calcWeight') ? parseFloat(document.getElementById('calcWeight').value) : null;
  const height = document.getElementById('calcHeight') ? parseFloat(document.getElementById('calcHeight').value) : null;
  const age = document.getElementById('calcAge') ? parseInt(document.getElementById('calcAge').value) : null;
  const gender = document.getElementById('calcGender') ? document.getElementById('calcGender').value : null;
  const activity = document.getElementById('calcActivity') ? document.getElementById('calcActivity').value : null;
  const goal = document.getElementById('calcGoal') ? document.getElementById('calcGoal').value : null;

  db.nutritionGoals = {
    calories: kcal,
    protein: prot,
    carbs: carb,
    fat: fat
  };

  if (weight) db.nutritionGoals.weight = weight;
  if (height) db.nutritionGoals.height = height;
  if (age) db.nutritionGoals.age = age;
  if (gender) db.nutritionGoals.gender = gender;
  if (activity) db.nutritionGoals.activity = activity;
  if (goal) {
    db.nutritionGoals.goal = goal;
    if (goal === 'custom' && document.getElementById('calcGoalCustom')) {
      db.nutritionGoals.customGoalOffset = parseInt(document.getElementById('calcGoalCustom').value) || 0;
    }
  }

  save();
  renderCalories();
  
  const activeSub = localStorage.getItem('gymtrack_nutrition_subtab') || 'calories';
  if (activeSub === 'meal-plans') {
    renderMealPlans();
  }
  
  closeModal('nutritionGoalsModal');
  if (typeof haptic === 'function') haptic('success');
}
window.saveNutritionGoals = saveNutritionGoals;

// ---------------------------------------------
// FOOD LOG MODAL ACTIONS & AUTOCOMPLETE
// ---------------------------------------------
function _getUnitWeightInGrams(foodName, unit) {
  const nameLower = (foodName || '').toLowerCase();
  switch (unit) {
    case 'g':
    case 'ml':
      return 1;
    case 'kg':
      return 1000;
    case 'tbsp': // Esslöffel
      return 15;
    case 'tsp': // Teelöffel
      return 5;
    case 'portion':
      return 100;
    case 'pcs': // Stück
      if (nameLower.includes('ei') && !nameLower.includes('eiweiß') && !nameLower.includes('eis')) {
        return 60; // 1 Ei = 60g
      }
      if (nameLower.includes('egg')) {
        return 60;
      }
      if (nameLower.includes('banan')) {
        return 120; // Banane
      }
      if (nameLower.includes('apfel') || nameLower.includes('apple')) {
        return 150; // Apfel
      }
      if (nameLower.includes('scheibe') || nameLower.includes('slice')) {
        return 35; // Brot / Käsescheibe
      }
      if (nameLower.includes('tomate')) {
        return 80;
      }
      if (nameLower.includes('kartoffel') || nameLower.includes('potato')) {
        return 100;
      }
      return 50; // Default piece weight
    default:
      return 1;
  }
}
window._getUnitWeightInGrams = _getUnitWeightInGrams;

function renderRecentFoodsInModal() {
  const section = document.getElementById('recentFoodsSection');
  const listContainer = document.getElementById('recentFoodsList');
  if (!section || !listContainer) return;

  const logs = db.nutritionLog || [];
  if (logs.length === 0) {
    section.style.display = 'none';
    return;
  }

  // Get unique foods by name, sorted by recency
  const uniqueFoods = [];
  const namesSeen = new Set();
  
  const sortedLogs = [...logs].sort((a, b) => {
    const timeA = a.updated_at || 0;
    const timeB = b.updated_at || 0;
    return timeB - timeA;
  });

  for (const log of sortedLogs) {
    const nameNorm = log.name.trim().toLowerCase();
    if (!namesSeen.has(nameNorm)) {
      namesSeen.add(nameNorm);
      uniqueFoods.push(log);
    }
  }

  const foodsToShow = uniqueFoods;

  if (foodsToShow.length === 0) {
    section.style.display = 'none';
    return;
  }

  let html = '';
  foodsToShow.forEach(food => {
    const grams = food.grams || 100;
    const factor = grams / 100;
    const cal100 = Math.round(food.calories / factor);
    const prot100 = Math.round((food.protein / factor) * 10) / 10;
    const carb100 = Math.round((food.carbs / factor) * 10) / 10;
    const fat100 = Math.round((food.fat / factor) * 10) / 10;
    const unit = food.loggedUnit || 'g';
    const amount = food.loggedAmount || grams;

    const payload = {
      name: food.name,
      cal100,
      prot100,
      carb100,
      fat100,
      unit,
      amount
    };

    const payloadStr = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    html += `
      <div class="recent-food-chip" onclick="selectRecentFood('${payloadStr}')" style="background:var(--surface2); border:1px solid var(--border); border-radius:18px; padding:6px 12px; font-size:12px; color:var(--text); cursor:pointer; font-weight:600; display:flex; align-items:center; gap:4px; transition:all 0.2s; white-space:nowrap;" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border)'">
        <span>🕒</span> ${esc(food.name)}
      </div>
    `;
  });

  listContainer.innerHTML = html;
  section.style.display = 'block';
}
window.renderRecentFoodsInModal = renderRecentFoodsInModal;

function selectRecentFood(payloadStr) {
  try {
    const food = JSON.parse(decodeURIComponent(escape(atob(payloadStr))));
    document.getElementById('nutriFoodName').value = food.name;
    document.getElementById('nutriFoodCal100').value = food.cal100;
    document.getElementById('nutriFoodProt100').value = food.prot100;
    document.getElementById('nutriFoodCarb100').value = food.carb100;
    document.getElementById('nutriFoodFat100').value = food.fat100;
    document.getElementById('nutriFoodUnit').value = food.unit || 'g';
    document.getElementById('nutriFoodAmount').value = food.amount || 100;
    recalcFoodModalMacros();
  } catch(e) {
    console.error("Failed to parse recent food", e);
  }
}
window.selectRecentFood = selectRecentFood;

function openNutritionFoodModal(mealKey) {
  editingLoggedFoodId = null;
  
  document.getElementById('nutriFoodMeal').value = mealKey || 'breakfast';
  document.getElementById('nutriFoodName').value = '';
  document.getElementById('nutriFoodAmount').value = '100';
  document.getElementById('nutriFoodUnit').value = 'g';
  document.getElementById('nutriFoodCal100').value = '';
  document.getElementById('nutriFoodProt100').value = '';
  document.getElementById('nutriFoodCarb100').value = '';
  document.getElementById('nutriFoodFat100').value = '';
  
  const label = document.getElementById('lblNutriFoodTitle');
  if (label) {
    label.textContent = (lang === 'de') ? 'Essen eintragen' : 'Log Food';
  }

  const delBtn = document.getElementById('btnDeleteLoggedFood');
  if (delBtn) delBtn.style.display = 'none';

  const dropdown = document.getElementById('foodAutocompleteResults');
  if (dropdown) {
    dropdown.innerHTML = '';
    dropdown.style.display = 'none';
  }

  renderRecentFoodsInModal();
  recalcFoodModalMacros();
  openModal('nutritionFoodModal');
}
window.openNutritionFoodModal = openNutritionFoodModal;

function openEditLoggedFood(logId) {
  const logs = db.nutritionLog || [];
  const logItem = logs.find(l => l.id === logId);
  if (!logItem) return;

  editingLoggedFoodId = logId;

  document.getElementById('nutriFoodMeal').value = logItem.timeOfDay || 'breakfast';
  document.getElementById('nutriFoodName').value = logItem.name;
  
  const amount = logItem.loggedAmount || logItem.grams || 100;
  const unit = logItem.loggedUnit || 'g';
  const libItem = (db.foodLibrary || []).find(f => f.name.toLowerCase() === logItem.name.toLowerCase());
  
  let perCal = 0;
  let perProt = 0;
  let perCarb = 0;
  let perFat = 0;

  if (libItem) {
    perCal = libItem.calories;
    perProt = libItem.protein;
    perCarb = libItem.carbs;
    perFat = libItem.fat;
  } else {
    const unitWeight = _getUnitWeightInGrams(logItem.name, unit);
    const totalGrams = amount * unitWeight;
    const factor = totalGrams / 100;
    if (factor > 0) {
      perCal = Math.round(logItem.calories / factor);
      perProt = Math.round((logItem.protein / factor) * 10) / 10;
      perCarb = Math.round((logItem.carbs / factor) * 10) / 10;
      perFat = Math.round((logItem.fat / factor) * 10) / 10;
    } else {
      perCal = logItem.calories;
      perProt = logItem.protein;
      perCarb = logItem.carbs;
      perFat = logItem.fat;
    }
  }

  document.getElementById('nutriFoodAmount').value = amount;
  document.getElementById('nutriFoodUnit').value = unit;
  document.getElementById('nutriFoodCal100').value = perCal;
  document.getElementById('nutriFoodProt100').value = perProt;
  document.getElementById('nutriFoodCarb100').value = perCarb;
  document.getElementById('nutriFoodFat100').value = perFat;

  const label = document.getElementById('lblNutriFoodTitle');
  if (label) {
    label.textContent = (lang === 'de') ? 'Eintrag bearbeiten' : 'Edit Log';
  }

  const delBtn = document.getElementById('btnDeleteLoggedFood');
  if (delBtn) delBtn.style.display = 'inline-flex';

  const dropdown = document.getElementById('foodAutocompleteResults');
  if (dropdown) {
    dropdown.innerHTML = '';
    dropdown.style.display = 'none';
  }

  // Hide recent foods section when editing
  const recentSec = document.getElementById('recentFoodsSection');
  if (recentSec) recentSec.style.display = 'none';

  recalcFoodModalMacros();
  openModal('nutritionFoodModal');
}
window.openEditLoggedFood = openEditLoggedFood;

function onFoodNameInput(val) {
  const dropdown = document.getElementById('foodAutocompleteResults');
  if (!dropdown) return;

  const query = val.trim().toLowerCase();
  if (!query) {
    dropdown.innerHTML = '';
    dropdown.style.display = 'none';
    return;
  }

  const library = db.foodLibrary || [];
  const matches = library.filter(f => f.name.toLowerCase().includes(query)).slice(0, 5);

  if (matches.length === 0) {
    dropdown.innerHTML = '';
    dropdown.style.display = 'none';
    return;
  }

  let html = '';
  matches.forEach(item => {
    const macrosStr = `${Math.round(item.calories)} kcal · ${Math.round(item.protein)}P · ${Math.round(item.carbs)}C · ${Math.round(item.fat)}F`;
    const itemStr = btoa(unescape(encodeURIComponent(JSON.stringify(item))));
    html += `
      <div class="autocomplete-suggestion" onclick="selectAutocompleteFood('${itemStr}')">
        <div style="font-weight:600;">${esc(item.name)}</div>
        <div style="font-size:11px; color:var(--muted); margin-top:2px;">${macrosStr} (${esc(item.servingSize || 100)}g)</div>
      </div>
    `;
  });

  dropdown.innerHTML = html;
  dropdown.style.display = 'block';
}
window.onFoodNameInput = onFoodNameInput;

// D1: online text search against Open Food Facts (in addition to barcode).
async function searchOpenFoodFacts() {
  const de = (lang === 'de');
  const input = document.getElementById('nutriFoodName');
  const dropdown = document.getElementById('foodAutocompleteResults');
  const query = (input.value || '').trim();
  if (query.length < 2) { showToast(de ? 'Bitte Suchbegriff eingeben' : 'Enter a search term'); return; }
  if (dropdown) {
    dropdown.style.display = 'block';
    dropdown.innerHTML = `<div class="autocomplete-suggestion" style="color:var(--muted);">${de ? '🌐 Suche online …' : '🌐 Searching …'}</div>`;
  }
  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=20&fields=product_name,product_name_de,product_name_en,brands,nutriments`;
    const res = await fetch(url);
    const data = await res.json();
    const products = (data && data.products) ? data.products : [];
    const items = [];
    products.forEach(p => {
      const name = p.product_name_de || p.product_name || p.product_name_en;
      if (!name) return;
      const nut = p.nutriments || {};
      let kcal = nut['energy-kcal_100g'] || nut['energy-kcal'] || 0;
      if (!kcal && nut['energy_100g']) kcal = Math.round(nut['energy_100g'] / 4.184);
      if (!kcal) return;
      items.push({
        name: p.brands ? `${name} (${String(p.brands).split(',')[0].trim()})` : name,
        calories: Math.round(kcal),
        protein: Math.round((nut.proteins_100g || nut.proteins || 0) * 10) / 10,
        carbs: Math.round((nut.carbohydrates_100g || nut.carbohydrates || 0) * 10) / 10,
        fat: Math.round((nut.fat_100g || nut.fat || 0) * 10) / 10,
        servingSize: 100
      });
    });
    if (!dropdown) return;
    if (items.length === 0) {
      dropdown.innerHTML = `<div class="autocomplete-suggestion" style="color:var(--muted);">${de ? 'Nichts gefunden' : 'No results'}</div>`;
      return;
    }
    dropdown.innerHTML = items.slice(0, 15).map(item => {
      const macrosStr = `${item.calories} kcal · ${item.protein}P · ${item.carbs}C · ${item.fat}F`;
      const itemStr = btoa(unescape(encodeURIComponent(JSON.stringify(item))));
      return `<div class="autocomplete-suggestion" onclick="selectAutocompleteFood('${itemStr}')">
        <div style="font-weight:600;">${esc(item.name)}</div>
        <div style="font-size:11px; color:var(--muted); margin-top:2px;">${macrosStr} (100g) 🌐</div>
      </div>`;
    }).join('');
  } catch (e) {
    console.error('OFF search failed', e);
    if (dropdown) dropdown.innerHTML = `<div class="autocomplete-suggestion" style="color:var(--accent2);">${de ? 'Suche fehlgeschlagen (Netzwerk?)' : 'Search failed (network?)'}</div>`;
  }
}
window.searchOpenFoodFacts = searchOpenFoodFacts;

function selectAutocompleteFood(itemStr) {
  try {
    const item = JSON.parse(decodeURIComponent(escape(atob(itemStr))));
    
    document.getElementById('nutriFoodName').value = item.name;
    document.getElementById('nutriFoodCal100').value = item.calories;
    document.getElementById('nutriFoodProt100').value = item.protein;
    document.getElementById('nutriFoodCarb100').value = item.carbs;
    document.getElementById('nutriFoodFat100').value = item.fat;
    document.getElementById('nutriFoodUnit').value = item.servingSize === 1 ? 'pcs' : 'g';
    
    const dropdown = document.getElementById('foodAutocompleteResults');
    if (dropdown) {
      dropdown.innerHTML = '';
      dropdown.style.display = 'none';
    }

    recalcFoodModalMacros();
  } catch(e) {
    console.error("Failed to parse autocomplete item", e);
  }
}
window.selectAutocompleteFood = selectAutocompleteFood;

function recalcFoodModalMacros() {
  const name = document.getElementById('nutriFoodName').value.trim();
  const amount = parseFloat(document.getElementById('nutriFoodAmount').value) || 0;
  const unit = document.getElementById('nutriFoodUnit').value;

  const cal100 = parseFloat(document.getElementById('nutriFoodCal100').value) || 0;
  const prot100 = parseFloat(document.getElementById('nutriFoodProt100').value) || 0;
  const carb100 = parseFloat(document.getElementById('nutriFoodCarb100').value) || 0;
  const fat100 = parseFloat(document.getElementById('nutriFoodFat100').value) || 0;

  const unitWeight = _getUnitWeightInGrams(name, unit);
  const totalGrams = amount * unitWeight;
  const factor = totalGrams / 100;

  const totalCals = Math.round(cal100 * factor);
  const totalProt = Math.round(prot100 * factor * 10) / 10;
  const totalCarb = Math.round(carb100 * factor * 10) / 10;
  const totalFat = Math.round(fat100 * factor * 10) / 10;

  const summary = document.getElementById('nutriFoodTotalSummary');
  if (summary) {
    const isDe = (lang === 'de');
    
    let unitLabel = unit;
    if (isDe) {
      if (unit === 'g') unitLabel = 'g';
      else if (unit === 'pcs') unitLabel = 'Stück';
      else if (unit === 'tbsp') unitLabel = 'EL';
      else if (unit === 'tsp') unitLabel = 'TL';
      else if (unit === 'ml') unitLabel = 'ml';
      else if (unit === 'portion') unitLabel = 'Portion(en)';
      else if (unit === 'kg') unitLabel = 'kg';
    } else {
      if (unit === 'pcs') unitLabel = 'pcs';
      else if (unit === 'tbsp') unitLabel = 'tbsp';
      else if (unit === 'tsp') unitLabel = 'tsp';
      else if (unit === 'portion') unitLabel = 'serving(s)';
    }

    let approxGramsText = '';
    if (unit !== 'g') {
      approxGramsText = ` (${amount} ${unitLabel} ≈ ${Math.round(totalGrams)}g)`;
    }

    summary.innerHTML = isDe 
      ? `Gesamt: <strong>${totalCals} kcal</strong>${approxGramsText} (${totalProt}g P · ${totalCarb}g K · ${totalFat}g F)`
      : `Total: <strong>${totalCals} kcal</strong>${approxGramsText} (${totalProt}g P · ${totalCarb}g C · ${totalFat}g F)`;
  }

  // Update per-unit header label (must always remain base reference 100g/100ml)
  const perLabel = document.getElementById('lblNutriMacrosPer100');
  if (perLabel) {
    const isDe2 = (lang === 'de');
    if (unit === 'ml') {
      perLabel.textContent = isDe2 ? 'Referenz-Nährwerte (Basis: 100ml)' : 'Reference values (Basis: 100ml)';
    } else {
      perLabel.textContent = isDe2 ? 'Referenz-Nährwerte (Basis: 100g)' : 'Reference values (Basis: 100g)';
    }
  }

  // Update contextual hint
  const hintEl = document.getElementById('nutriMacroHint');
  if (hintEl) {
    const isDe3 = (lang === 'de');
    if (unit === 'g' || unit === 'ml') {
      const baseUnit = unit === 'ml' ? '100ml' : '100g';
      hintEl.innerHTML = isDe3
        ? `💡 <strong>Referenz-Nährwerte (${baseUnit}):</strong> Trag hier die Werte von der Verpackung ein. Oben die Menge anpassen — das Ergebnis wird automatisch umgerechnet.`
        : `💡 <strong>Reference values (${baseUnit}):</strong> Enter the values from the package. Adjust the quantity above — totals are calculated automatically.`;
    } else {
      let unitLabel = unit;
      if (isDe3) {
        if (unit === 'pcs') unitLabel = 'Stück';
        else if (unit === 'tbsp') unitLabel = 'Esslöffel (EL)';
        else if (unit === 'tsp') unitLabel = 'Teelöffel (TL)';
        else if (unit === 'portion') unitLabel = 'Portion';
        else if (unit === 'kg') unitLabel = 'kg';
      } else {
        if (unit === 'pcs') unitLabel = 'piece(s)';
        else if (unit === 'tbsp') unitLabel = 'tablespoon(s)';
        else if (unit === 'tsp') unitLabel = 'teaspoon(s)';
        else if (unit === 'portion') unitLabel = 'serving(s)';
        else if (unit === 'kg') unitLabel = 'kg';
      }
      
      const unitW = _getUnitWeightInGrams(name, unit);
      hintEl.innerHTML = isDe3
        ? `💡 <strong>Automatische Umrechnung:</strong> Die Werte unten bleiben pro 100g. Oben hast du <strong>${unitLabel}</strong> gewählt. Die App rechnet das Gewicht (1 ${unitLabel} ≈ ${unitW}g) automatisch um!`
        : `💡 <strong>Automatic conversion:</strong> The values below remain per 100g. You selected <strong>${unitLabel}</strong> above. The app converts the weight (1 ${unitLabel} ≈ ${unitW}g) automatically!`;
    }
  }
}
window.recalcFoodModalMacros = recalcFoodModalMacros;

function saveLoggedFood() {
  const name = document.getElementById('nutriFoodName').value.trim();
  if (!name) {
    showAlert(lang === 'de' ? 'Bitte gib einen Namen ein.' : 'Please enter a name.');
    return;
  }

  const meal = document.getElementById('nutriFoodMeal').value;
  const amount = parseFloat(document.getElementById('nutriFoodAmount').value) || 100;
  const unit = document.getElementById('nutriFoodUnit').value;

  const cal100 = parseFloat(document.getElementById('nutriFoodCal100').value) || 0;
  const prot100 = parseFloat(document.getElementById('nutriFoodProt100').value) || 0;
  const carb100 = parseFloat(document.getElementById('nutriFoodCarb100').value) || 0;
  const fat100 = parseFloat(document.getElementById('nutriFoodFat100').value) || 0;

  const unitWeight = _getUnitWeightInGrams(name, unit);
  const totalGrams = amount * unitWeight;
  const factor = totalGrams / 100;

  const totalCals = Math.round(cal100 * factor);
  const totalProt = Math.round(prot100 * factor * 10) / 10;
  const totalCarb = Math.round(carb100 * factor * 10) / 10;
  const totalFat = Math.round(fat100 * factor * 10) / 10;

  const dateKey = _dateKey(currentNutritionDate);

  if (editingLoggedFoodId) {
    const logs = db.nutritionLog || [];
    const index = logs.findIndex(l => l.id === editingLoggedFoodId);
    if (index !== -1) {
      logs[index] = {
        ...logs[index],
        timeOfDay: meal,
        name: name,
        calories: totalCals,
        protein: totalProt,
        carbs: totalCarb,
        fat: totalFat,
        grams: totalGrams,
        loggedAmount: amount,
        loggedUnit: unit,
        updated_at: Date.now()
      };
    }
  } else {
    const newLog = {
      id: uid(),
      date: dateKey,
      timeOfDay: meal,
      name: name,
      calories: totalCals,
      protein: totalProt,
      carbs: totalCarb,
      fat: totalFat,
      grams: totalGrams,
      loggedAmount: amount,
      loggedUnit: unit,
      updated_at: Date.now()
    };
    if (!db.nutritionLog) db.nutritionLog = [];
    db.nutritionLog.push(newLog);
  }

  const library = db.foodLibrary || [];
  const existsInLib = library.some(f => f.name.toLowerCase() === name.toLowerCase());
  if (!existsInLib) {
    const newLibItem = {
      id: uid(),
      name: name,
      calories: cal100,
      protein: prot100,
      carbs: carb100,
      fat: fat100,
      servingSize: unit === 'pcs' ? 1 : 100,
      isCustom: true,
      updated_at: Date.now()
    };
    db.foodLibrary.push(newLibItem);
  }

  save();
  renderCalories();
  closeModal('nutritionFoodModal');
  if (typeof haptic === 'function') haptic('success');
}
window.saveLoggedFood = saveLoggedFood;

async function deleteLoggedFood() {
  if (!editingLoggedFoodId) return;

  const confirmMsg = lang === 'de' ? 'Diesen Eintrag wirklich löschen?' : 'Delete this entry?';
  if (!await showConfirm(confirmMsg)) return;

  const logs = db.nutritionLog || [];
  const index = logs.findIndex(l => l.id === editingLoggedFoodId);
  if (index !== -1) {
    logs.splice(index, 1);
    save();
  }

  renderCalories();
  closeModal('nutritionFoodModal');
  if (typeof haptic === 'function') haptic('warning');
}
window.deleteLoggedFood = deleteLoggedFood;

// ---------------------------------------------
// MEAL PLAN
// ---------------------------------------------
function renderMealPlans() {
  const container = document.querySelector('.meal-plans-content');
  if (!container) return;

  const goals = db.nutritionGoals || { calories: 2000, protein: 150, carbs: 200, fat: 70 };
  const mealPlanText = (typeof getActiveMealPlanText === 'function' ? getActiveMealPlanText() : '') || (lang === 'de' 
    ? 'Hier kannst du deinen Ernährungsplan festhalten. Tippe unten auf "Bearbeiten", um deinen eigenen Plan zu schreiben oder kopiere Vorschläge deines AI Coaches hierher.' 
    : 'You can write your meal plan here. Tap "Edit" below to write your own plan or copy suggestions from your AI Coach.');

  let targetSummaryHtml = `
    <div class="card" style="margin-bottom:16px; background:var(--surface); border:1px solid var(--border);">
      <div style="font-weight:700; font-size:15px; margin-bottom:10px; color:var(--accent);">${lang === 'de' ? 'Aktuelle Tagesziele' : 'Current Daily Goals'}</div>
      <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:8px; text-align:center;">
        <div style="background:var(--surface2); border:1px solid var(--border); border-radius:10px; padding:8px 4px;">
          <div style="font-size:10px; color:var(--muted); font-weight:700;">KCAL</div>
          <div style="font-size:15px; font-weight:700; font-family:'Orbitron', sans-serif; color:var(--text); margin-top:2px;">${esc(goals.calories)}</div>
        </div>
        <div style="background:var(--surface2); border:1px solid var(--border); border-radius:10px; padding:8px 4px;">
          <div style="font-size:10px; color:var(--muted); font-weight:700; color:#9B5CF6;">PROT</div>
          <div style="font-size:15px; font-weight:700; font-family:'Orbitron', sans-serif; color:var(--text); margin-top:2px;">${esc(goals.protein)}g</div>
        </div>
        <div style="background:var(--surface2); border:1px solid var(--border); border-radius:10px; padding:8px 4px;">
          <div style="font-size:10px; color:var(--muted); font-weight:700; color:#38bdf8;">CARB</div>
          <div style="font-size:15px; font-weight:700; font-family:'Orbitron', sans-serif; color:var(--text); margin-top:2px;">${esc(goals.carbs)}g</div>
        </div>
        <div style="background:var(--surface2); border:1px solid var(--border); border-radius:10px; padding:8px 4px;">
          <div style="font-size:10px; color:var(--muted); font-weight:700; color:#f59e0b;">FAT</div>
          <div style="font-size:15px; font-weight:700; font-family:'Orbitron', sans-serif; color:var(--text); margin-top:2px;">${esc(goals.fat)}g</div>
        </div>
      </div>
      <button class="btn btn-secondary btn-sm" onclick="openNutritionGoalsModal()" style="margin:12px 0 0 0; width:100%; font-size:12px;">Ziele anpassen</button>
    </div>
  `;

  let planEditorHtml = '';
  if (isEditingMealPlan) {
    planEditorHtml = `
      <div class="card" style="background:var(--surface); border:1px solid var(--border); padding:16px;">
        <div style="font-weight:700; font-size:15px; margin-bottom:12px;">${lang === 'de' ? 'Ernährungsplan bearbeiten' : 'Edit Meal Plan'}</div>
        <textarea id="mealPlanTextarea" class="form-input" style="width:100%; height:250px; resize:none; line-height:1.5; font-family:'DM Sans', sans-serif; font-size:13.5px; margin-bottom:12px; padding:12px; background:var(--surface2); border:1px solid var(--border); border-radius:12px; color:var(--text);" placeholder="${lang === 'de' ? 'Schreibe deinen Plan hier...' : 'Write your plan here...'}">${esc(mealPlanText)}</textarea>
        <div style="display:flex; gap:10px;">
          <button class="btn btn-secondary" onclick="cancelEditMealPlan()" style="margin:0; flex:1;">Abbrechen</button>
          <button class="btn btn-primary" onclick="saveMealPlan()" style="margin:0; flex:1;">Speichern</button>
        </div>
      </div>
    `;
  } else {
    const renderedText = mealPlanText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br>')
      .replace(/\* (.*?)(<br>|$)/g, '<div style="margin-left:14px; display:list-item; list-style-type:disc; margin-bottom:4px;">$1</div>')
      .replace(/- (.*?)(<br>|$)/g, '<div style="margin-left:14px; display:list-item; list-style-type:disc; margin-bottom:4px;">$1</div>');

    planEditorHtml = `
      <div class="card" style="background:var(--surface); border:1px solid var(--border); padding:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <div style="font-weight:700; font-size:15px; color:var(--accent);">${lang === 'de' ? 'Mein Ernährungsplan' : 'My Meal Plan'}</div>
          <button class="close-btn" onclick="startEditMealPlan()" style="width:auto; padding:4px 10px; border-radius:8px; font-size:11.5px; font-family:'DM Sans',sans-serif; font-weight:600;">✏️ Bearbeiten</button>
        </div>
        <div style="font-size:13.5px; line-height:1.6; color:var(--text); min-height:80px;">
          ${renderedText}
        </div>
      </div>
    `;
  }

  const aiCoachCardHtml = `
    <div class="card" style="margin-top:16px; background: linear-gradient(135deg, rgba(155,92,246,0.12), rgba(232,255,71,0.04)); border: 1px solid rgba(155,92,246,0.25); border-radius: 14px; padding: 14px; cursor:pointer;" onclick="askCoachAboutNutrition()">
      <div style="display:flex; gap:12px; align-items:flex-start;">
        <div style="font-size:24px; line-height:1; flex-shrink:0; filter:drop-shadow(0 2px 8px rgba(155,92,246,0.4));">🤖</div>
        <div>
          <div style="font-size:10px; text-transform:uppercase; font-weight:700; letter-spacing:0.8px; color:var(--accent2);">Claude · Ernährung</div>
          <p style="font-size:13px; line-height:1.45; color:var(--text); margin:6px 0 0 0; font-family:'DM Sans', sans-serif;">
            ${lang === 'de' 
              ? 'Lass Claude deinen Ernährungsplan analysieren und verbessern, passend zu deiner Gewichtsentwicklung.'
              : 'Let Claude analyze and improve your meal plan based on your weight progress.'}
          </p>
          <div style="font-size:11.5px; font-weight:600; color:var(--accent); margin-top:8px;">${lang === 'de' ? 'In Claude fragen ↗' : 'Ask Claude ↗'}</div>
        </div>
      </div>
    </div>
  `;

  container.innerHTML = `
    ${targetSummaryHtml}
    ${planEditorHtml}
    ${aiCoachCardHtml}
  `;
}
window.renderMealPlans = renderMealPlans;

function startEditMealPlan() {
  isEditingMealPlan = true;
  renderMealPlans();
  if (typeof haptic === 'function') haptic('light');
}
window.startEditMealPlan = startEditMealPlan;

function cancelEditMealPlan() {
  isEditingMealPlan = false;
  renderMealPlans();
  if (typeof haptic === 'function') haptic('light');
}
window.cancelEditMealPlan = cancelEditMealPlan;

function saveMealPlan() {
  const text = document.getElementById('mealPlanTextarea').value;
  setActiveMealPlanText(text);
  save();
  isEditingMealPlan = false;
  renderMealPlans();
  if (typeof haptic === 'function') haptic('success');
}
window.saveMealPlan = saveMealPlan;

// Hiding autocomplete list when clicking outside
document.addEventListener('click', (e) => {
  const dropdown = document.getElementById('foodAutocompleteResults');
  if (dropdown && !e.target.closest('#nutriFoodName') && !e.target.closest('#foodAutocompleteResults')) {
    dropdown.style.display = 'none';
  }
});

// ---------------------------------------------
// DAILY GOALS CALCULATOR (Harris-Benedict / Mifflin-St Jeor)
// ---------------------------------------------
function toggleGoalsCalculator() {
  const box = document.getElementById('goalsCalculatorBox');
  if (!box) return;
  const isVisible = box.style.display !== 'none';
  box.style.display = isVisible ? 'none' : 'block';
  
  const btn = document.getElementById('btnToggleGoalCalc');
  if (btn) {
    btn.textContent = isVisible ? '🤖 Kalorienbedarf berechnen' : '🤖 Berechner ausblenden';
  }

  // Pre-fill weight if available in db.measurements
  if (!isVisible && db.measurements && db.measurements.length > 0) {
    const sorted = [...db.measurements].sort((a,b) => new Date(b.date) - new Date(a.date));
    if (sorted[0] && !document.getElementById('calcWeight').value) {
      document.getElementById('calcWeight').value = sorted[0].weight;
    }
  }
}
window.toggleGoalsCalculator = toggleGoalsCalculator;

function onCalcGoalChange(val) {
  const customRow = document.getElementById('calcGoalCustomRow');
  if (customRow) {
    customRow.style.display = val === 'custom' ? 'block' : 'none';
  }
}
window.onCalcGoalChange = onCalcGoalChange;

function calculateAiGoals() {
  const weight = parseFloat(document.getElementById('calcWeight').value);
  const height = parseFloat(document.getElementById('calcHeight').value);
  const age = parseInt(document.getElementById('calcAge').value);
  const gender = document.getElementById('calcGender').value;
  const activity = document.getElementById('calcActivity').value;
  const goal = document.getElementById('calcGoal').value;

  if (!weight || !height || !age) {
    showAlert(lang === 'de' ? 'Bitte gib Gewicht, Größe und Alter ein.' : 'Please enter weight, height, and age.');
    return;
  }

  // Mifflin-St Jeor Formula
  let bmr = 0;
  if (gender === 'male') {
    bmr = 10 * weight + 6.25 * height - 5 * age + 5;
  } else {
    bmr = 10 * weight + 6.25 * height - 5 * age - 161;
  }

  // Activity multiplier
  const activityMultipliers = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725
  };
  const multiplier = activityMultipliers[activity] || 1.2;
  let tdee = bmr * multiplier;

  // Calorie deficit/surplus adjustment
  let offset = 0;
  if (goal === 'custom') {
    const customOffsetVal = document.getElementById('calcGoalCustom').value;
    offset = parseInt(customOffsetVal) || 0;
  } else {
    offset = parseInt(goal) || 0;
  }
  let targetCal = tdee + offset;

  targetCal = Math.max(1200, Math.round(targetCal)); // Floor floor limit

  // Macro split rules (fitness recommended)
  const targetProt = Math.round(weight * 2.0); // 2g per kg
  const targetFat = Math.round(weight * 0.9);   // 0.9g per kg

  const protKcal = targetProt * 4;
  const fatKcal = targetFat * 9;
  const remainingKcal = targetCal - (protKcal + fatKcal);
  const targetCarb = Math.max(50, Math.round(remainingKcal / 4)); // Carbs floor

  // Assign inputs
  document.getElementById('nutriGoalCal').value = targetCal;
  document.getElementById('nutriGoalProt').value = targetProt;
  document.getElementById('nutriGoalCarb').value = targetCarb;
  document.getElementById('nutriGoalFat').value = targetFat;

  toggleGoalsCalculator();
  if (typeof haptic === 'function') haptic('success');
  
  showAlert(lang === 'de' 
    ? `Empfehlungen berechnet!\nKalorien: ${targetCal} kcal\nProtein: ${targetProt}g\nKohlenhydrate: ${targetCarb}g\nFett: ${targetFat}g` 
    : `Recommendations calculated!\nCalories: ${targetCal} kcal\nProtein: ${targetProt}g\nCarbs: ${targetCarb}g\nFat: ${targetFat}g`
  );
}
window.calculateAiGoals = calculateAiGoals;

// ---------------------------------------------
// BARCODE SCANNER (html5-qrcode + Open Food Facts API)
// ---------------------------------------------
let html5QrScanner = null;
let barcodeScanTarget = 'nutrition'; // 'nutrition' or 'library'

// D2: native BarcodeDetector state (preferred over the html5-qrcode CDN lib).
let _nativeBarcodeStream = null;
let _nativeBarcodeRAF = null;
let _nativeBarcodeVideo = null;

// Shared success handler for both native + html5-qrcode scanners.
function _onBarcodeDetected(code) {
  stopBarcodeScanner();
  closeModal('barcodeScannerModal');
  if (barcodeScanTarget === 'library') openModal('libraryFoodModal');
  else openModal('nutritionFoodModal');
  if (typeof haptic === 'function') haptic('success');
  lookupBarcode(code);
}

// Try the native BarcodeDetector API. Returns true if it started scanning.
async function _startNativeBarcodeScanner(statusEl) {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
  try {
    let formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];
    try {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      formats = formats.filter(f => supported.includes(f));
      if (formats.length === 0) return false;
    } catch (e) { /* use defaults */ }

    const detector = new window.BarcodeDetector({ formats });
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    _nativeBarcodeStream = stream;

    const reader = document.getElementById('barcodeReader');
    const video = document.createElement('video');
    video.setAttribute('playsinline', 'true');
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    if (reader) { reader.innerHTML = ''; reader.appendChild(video); }
    _nativeBarcodeVideo = video;
    video.srcObject = stream;
    await video.play();

    if (statusEl) {
      statusEl.textContent = (lang === 'de') ? 'Kamera aktiv (nativ). Halte den Barcode in den Sucher.' : 'Camera active (native). Position the barcode.';
      statusEl.style.color = 'var(--accent)';
    }

    const scan = async () => {
      if (!_nativeBarcodeStream) return; // stopped
      try {
        const codes = await detector.detect(video);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          _onBarcodeDetected(codes[0].rawValue);
          return;
        }
      } catch (e) { /* transient detect error, keep looping */ }
      _nativeBarcodeRAF = requestAnimationFrame(scan);
    };
    _nativeBarcodeRAF = requestAnimationFrame(scan);
    return true;
  } catch (e) {
    console.warn('[Barcode] native detector failed, falling back:', e && e.message);
    _stopNativeBarcode();
    return false;
  }
}

function _stopNativeBarcode() {
  if (_nativeBarcodeRAF) { cancelAnimationFrame(_nativeBarcodeRAF); _nativeBarcodeRAF = null; }
  if (_nativeBarcodeStream) { try { _nativeBarcodeStream.getTracks().forEach(t => t.stop()); } catch (e) {} _nativeBarcodeStream = null; }
  if (_nativeBarcodeVideo) { try { _nativeBarcodeVideo.srcObject = null; } catch (e) {} _nativeBarcodeVideo = null; }
}

function openBarcodeScanner() {
  barcodeScanTarget = 'nutrition';
  _startBarcodeScannerWorkflow();
}
window.openBarcodeScanner = openBarcodeScanner;

function openLibBarcodeScanner() {
  barcodeScanTarget = 'library';
  _startBarcodeScannerWorkflow();
}
window.openLibBarcodeScanner = openLibBarcodeScanner;

function _startBarcodeScannerWorkflow() {
  if (barcodeScanTarget === 'library') {
    closeModal('libraryFoodModal');
  } else {
    closeModal('nutritionFoodModal');
  }
  openModal('barcodeScannerModal');
  
  const statusEl = document.getElementById('barcodeStatus');
  if (statusEl) {
    statusEl.textContent = (lang === 'de') ? 'Kamera wird gestartet...' : 'Starting camera...';
    statusEl.style.color = 'var(--muted)';
  }

  setTimeout(async () => {
    // Prefer the native BarcodeDetector (faster, no CDN); fall back to html5-qrcode.
    const usedNative = await _startNativeBarcodeScanner(statusEl);
    if (usedNative) return;

    if (typeof Html5Qrcode === 'undefined') {
      if (statusEl) {
        statusEl.textContent = (lang === 'de')
          ? 'Scanner-Bibliothek konnte nicht geladen werden. Bitte gib den Code manuell ein.'
          : 'Scanner library load failed. Please enter the barcode manually.';
        statusEl.style.color = 'var(--accent2)';
      }
      return;
    }

    try {
      html5QrScanner = new Html5Qrcode("barcodeReader");
      html5QrScanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 280, height: 160 } },
        (decodedText) => { _onBarcodeDetected(decodedText); },
        () => { /* Scan in progress */ }
      ).then(() => {
        if (statusEl) {
          statusEl.textContent = (lang === 'de')
            ? 'Kamera aktiv. Halte den Barcode im Sucher.'
            : 'Camera active. Position barcode in the viewfinder.';
          statusEl.style.color = 'var(--accent)';
        }
      }).catch(err => {
        console.error("Barcode start failed:", err);
        if (statusEl) {
          statusEl.textContent = (lang === 'de')
            ? 'Kamerafehler. Bitte gib den Code manuell ein.'
            : 'Camera error. Please enter the barcode manually.';
          statusEl.style.color = 'var(--accent2)';
        }
      });
    } catch(e) {
      console.error("Scanner setup failed", e);
    }
  }, 300);
}

function stopBarcodeScanner() {
  _stopNativeBarcode();
  if (html5QrScanner) {
    html5QrScanner.stop().then(() => {
      html5QrScanner = null;
    }).catch(err => {
      console.error("Error stopping scanner:", err);
      html5QrScanner = null;
    });
  }
}

function closeBarcodeScanner() {
  stopBarcodeScanner();
  closeModal('barcodeScannerModal');
  if (barcodeScanTarget === 'library') {
    openModal('libraryFoodModal');
  } else {
    openModal('nutritionFoodModal');
  }
}
window.closeBarcodeScanner = closeBarcodeScanner;

function lookupBarcodeDirect() {
  const code = document.getElementById('manualBarcodeVal').value.trim();
  if (!code) {
    showAlert(lang === 'de' ? 'Bitte gib einen Barcode ein.' : 'Please enter a barcode.');
    return;
  }
  closeModal('barcodeScannerModal');
  if (barcodeScanTarget === 'library') {
    openModal('libraryFoodModal');
  } else {
    openModal('nutritionFoodModal');
  }
  lookupBarcode(code);
}
window.lookupBarcodeDirect = lookupBarcodeDirect;

async function lookupBarcode(barcode) {
  const isDe = (lang === 'de');
  showToast(isDe ? 'Suche Produkt in Open Food Facts...' : 'Searching Open Food Facts...');

  try {
    const url = `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`;
    const res = await fetch(url);
    const data = await res.json();

    if (data && data.status === 1 && data.product) {
      const p = data.product;
      const name = p.product_name_de || p.product_name || p.product_name_en || (isDe ? 'Unbekanntes Produkt' : 'Unknown Product');
      
      const nut = p.nutriments || {};
      
      let kcal = nut['energy-kcal_100g'] || nut['energy-kcal'] || 0;
      if (!kcal && nut['energy_100g']) {
        kcal = Math.round(nut['energy_100g'] / 4.184);
      }
      
      const protein = nut.proteins_100g || nut.proteins || 0;
      const carbs = nut.carbohydrates_100g || nut.carbohydrates || 0;
      const fat = nut.fat_100g || nut.fat || 0;

      if (barcodeScanTarget === 'library') {
        document.getElementById('libFoodName').value = name;
        document.getElementById('libFoodCal').value = Math.round(kcal);
        document.getElementById('libFoodProt').value = Math.round(protein * 10) / 10;
        document.getElementById('libFoodCarb').value = Math.round(carbs * 10) / 10;
        document.getElementById('libFoodFat').value = Math.round(fat * 10) / 10;
        document.getElementById('libFoodServingType').value = '100';
      } else {
        // Fill modal inputs
        document.getElementById('nutriFoodName').value = name;
        document.getElementById('nutriFoodCal100').value = Math.round(kcal);
        document.getElementById('nutriFoodProt100').value = Math.round(protein * 10) / 10;
        document.getElementById('nutriFoodCarb100').value = Math.round(carbs * 10) / 10;
        document.getElementById('nutriFoodFat100').value = Math.round(fat * 10) / 10;
        document.getElementById('nutriFoodAmount').value = '100';
        document.getElementById('nutriFoodUnit').value = 'g';

        recalcFoodModalMacros();
      }
      showToast(isDe ? 'Produkt erfolgreich geladen!' : 'Product loaded successfully!');
      if (typeof haptic === 'function') haptic('success');
    } else {
      showAlert(isDe 
        ? `Produkt nicht gefunden (Code: ${barcode}). Bitte trage die Nährwerte manuell ein.` 
        : `Product not found (Code: ${barcode}). Please enter values manually.`
      );
    }
  } catch(e) {
    console.error("Failed to lookup barcode", e);
    showAlert(isDe 
      ? 'Fehler bei der Produktsuche. Netzwerkverbindung prüfen.' 
      : 'Product search failed. Check network connection.'
    );
  }
}
window.lookupBarcode = lookupBarcode;

// ---------------------------------------------
// FOOD LIBRARY MANAGER
// ---------------------------------------------
let editingLibraryFoodId = null;
let foodLibSearchQuery = '';

function renderFoodLibrary(searchQuery = '') {
  const container = document.querySelector('.food-library-content');
  if (!container) return;

  const library = db.foodLibrary || [];
  
  // Sort: custom items first, then alphabetical by name
  const sortedLibrary = [...library].sort((a, b) => {
    const aCustom = !!a.isCustom;
    const bCustom = !!b.isCustom;
    if (aCustom && !bCustom) return -1;
    if (!aCustom && bCustom) return 1;
    const nameA = a.name || '';
    const nameB = b.name || '';
    return nameA.localeCompare(nameB);
  });

  const query = searchQuery.trim().toLowerCase();
  const filtered = query 
    ? sortedLibrary.filter(f => f.name.toLowerCase().includes(query))
    : sortedLibrary;

  const searchVal = searchQuery || foodLibSearchQuery || '';

  // Synchronise input value without re-rendering the input element itself
  const searchInput = document.getElementById('foodLibSearch');
  if (searchInput && searchInput.value !== searchVal) {
    searchInput.value = searchVal;
  }

  let html = '';

  if (filtered.length === 0) {
    html += `
      <div class="empty-state" style="padding:40px 0;">
        <div class="empty-icon">🍎</div>
        <div class="empty-text">${t('noSearchResults')}</div>
      </div>
    `;
  } else {
    filtered.forEach(item => {
      const isDe = (lang === 'de');
      const unitText = item.servingSize === 1 
        ? (isDe ? '1 Stk.' : '1 pc')
        : (isDe ? '100g / 100ml' : '100g / 100ml');

      html += `
        <div class="card food-lib-card" style="margin-bottom:10px; padding:12px; border-left:3px solid ${item.isCustom ? 'var(--accent2)' : 'var(--border)'}; display:flex; justify-content:space-between; align-items:center; cursor:pointer; transition:border-color 0.2s;" onclick="openNutritionFoodModalFromLibrary(${jsArg(item.id)})" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='${item.isCustom ? 'var(--accent2)' : 'var(--border)'}'">
          <div style="flex:1; min-width:0; padding-right:8px;">
            <div style="font-weight:700; font-size:15px; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(item.name)}</div>
            <div style="font-size:12px; color:var(--muted); margin-top:2px;">
              ${Math.round(item.calories)} kcal · ${esc(item.protein)}g P · ${esc(item.carbs)}g ${isDe ? 'K' : 'C'} · ${esc(item.fat)}g F <span style="color:var(--muted); opacity:0.8;">(${esc(unitText)})</span>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            <button class="close-btn" onclick="openEditLibraryFood(${jsArg(item.id)}, event)" style="background:transparent; color:var(--accent); border:none; padding:8px; font-size:14px; display:flex; align-items:center; justify-content:center; border-radius:8px; width:36px; height:36px; min-width:36px;" title="${isDe ? 'Bearbeiten' : 'Edit'}">✏️</button>
            ${item.isCustom ? `
              <button class="close-btn" onclick="deleteLibraryFood(${jsArg(item.id)}, event)" style="background:transparent; color:var(--accent2); border:none; padding:8px; font-size:14px; display:flex; align-items:center; justify-content:center; border-radius:8px; width:36px; height:36px; min-width:36px;" title="${isDe ? 'Löschen' : 'Delete'}">🗑️</button>
            ` : `
              <span style="font-size:9px; color:var(--muted); background:var(--surface2); border:1px solid var(--border); padding:2px 6px; border-radius:4px; font-weight:700; text-transform:uppercase; letter-spacing:0.5px;">${t('libFoodStandardBadge')}</span>
            `}
          </div>
        </div>
      `;
    });
  }

  container.innerHTML = html;
}
window.renderFoodLibrary = renderFoodLibrary;

function onFoodLibSearch(val) {
  foodLibSearchQuery = val;
  renderFoodLibrary(val);
}
window.onFoodLibSearch = onFoodLibSearch;

function openCreateLibraryFoodModal() {
  editingLibraryFoodId = null;
  
  document.getElementById('libFoodName').value = '';
  document.getElementById('libFoodServingType').value = '100';
  document.getElementById('libFoodCal').value = '';
  document.getElementById('libFoodProt').value = '';
  document.getElementById('libFoodCarb').value = '';
  document.getElementById('libFoodFat').value = '';

  const titleEl = document.getElementById('lblLibFoodTitle');
  if (titleEl) {
    titleEl.textContent = t('lblLibFoodTitleNew');
  }

  openModal('libraryFoodModal');
  if (typeof haptic === 'function') haptic('light');
}
window.openCreateLibraryFoodModal = openCreateLibraryFoodModal;

function openEditLibraryFood(id, event) {
  if (event) {
    event.stopPropagation();
  }
  const library = db.foodLibrary || [];
  const item = library.find(f => f.id === id);
  if (!item) return;

  editingLibraryFoodId = id;

  document.getElementById('libFoodName').value = item.name;
  document.getElementById('libFoodServingType').value = item.servingSize === 1 ? '1' : '100';
  document.getElementById('libFoodCal').value = Math.round(item.calories);
  document.getElementById('libFoodProt').value = item.protein;
  document.getElementById('libFoodCarb').value = item.carbs;
  document.getElementById('libFoodFat').value = item.fat;

  const titleEl = document.getElementById('lblLibFoodTitle');
  if (titleEl) {
    titleEl.textContent = t('lblLibFoodTitleEdit');
  }

  openModal('libraryFoodModal');
  if (typeof haptic === 'function') haptic('light');
}
window.openEditLibraryFood = openEditLibraryFood;

function saveLibraryFood() {
  const name = document.getElementById('libFoodName').value.trim();
  if (!name) {
    showAlert(lang === 'de' ? 'Bitte gib einen Namen ein.' : 'Please enter a name.');
    return;
  }

  const servingSize = parseInt(document.getElementById('libFoodServingType').value) || 100;
  const calories = parseFloat(document.getElementById('libFoodCal').value) || 0;
  const protein = parseFloat(document.getElementById('libFoodProt').value) || 0;
  const carbs = parseFloat(document.getElementById('libFoodCarb').value) || 0;
  const fat = parseFloat(document.getElementById('libFoodFat').value) || 0;

  if (!db.foodLibrary) db.foodLibrary = [];

  if (editingLibraryFoodId) {
    const index = db.foodLibrary.findIndex(f => f.id === editingLibraryFoodId);
    if (index !== -1) {
      const existing = db.foodLibrary[index];
      db.foodLibrary[index] = {
        ...existing,
        name: name,
        calories: calories,
        protein: protein,
        carbs: carbs,
        fat: fat,
        servingSize: servingSize,
        isCustom: existing.hasOwnProperty('isCustom') ? existing.isCustom : true,
        updated_at: Date.now()
      };
    }
  } else {
    // Check duplicate name
    const exists = db.foodLibrary.some(f => f.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      showAlert(lang === 'de' 
        ? 'Ein Lebensmittel mit diesem Namen existiert bereits.' 
        : 'A food with this name already exists.'
      );
      return;
    }

    const newItem = {
      id: uid(),
      name: name,
      calories: calories,
      protein: protein,
      carbs: carbs,
      fat: fat,
      servingSize: servingSize,
      isCustom: true,
      updated_at: Date.now()
    };
    db.foodLibrary.push(newItem);
  }

  save();
  closeModal('libraryFoodModal');
  renderFoodLibrary(foodLibSearchQuery);
  if (typeof haptic === 'function') haptic('success');
}
window.saveLibraryFood = saveLibraryFood;

async function deleteLibraryFood(id, event) {
  if (event) {
    event.stopPropagation(); // prevent opening the edit modal
  }

  const library = db.foodLibrary || [];
  const item = library.find(f => f.id === id);
  if (!item) return;

  if (!item.isCustom) {
    showAlert(lang === 'de' ? 'Standard-Lebensmittel können nicht gelöscht werden.' : 'Standard foods cannot be deleted.');
    return;
  }

  const confirmMsg = t('libFoodConfirmDelete') || (lang === 'de' ? 'Lebensmittel wirklich aus der Bibliothek löschen?' : 'Really delete this food from library?');
  if (!await showConfirm(confirmMsg)) return;

  db.foodLibrary = library.filter(f => f.id !== id);
  save();

  renderFoodLibrary(foodLibSearchQuery);
  if (typeof haptic === 'function') haptic('warning');
}
window.deleteLibraryFood = deleteLibraryFood;

function openNutritionFoodModalFromLibrary(itemId) {
  const library = db.foodLibrary || [];
  const item = library.find(f => f.id === itemId);
  if (!item) return;

  editingLoggedFoodId = null;

  // Auto-detect meal type from current hour
  const hour = new Date().getHours();
  let defaultMeal = 'breakfast';
  if (hour >= 11 && hour < 15) defaultMeal = 'lunch';
  else if (hour >= 15 && hour < 18) defaultMeal = 'snack';
  else if (hour >= 18 || hour < 5) defaultMeal = 'dinner';

  const mealEl = document.getElementById('nutriFoodMeal');
  if (mealEl) {
    mealEl.value = defaultMeal;
  }
  
  const nameEl = document.getElementById('nutriFoodName');
  if (nameEl) {
    nameEl.value = item.name;
  }
  
  const isPcs = item.servingSize === 1;
  const unitEl = document.getElementById('nutriFoodUnit');
  if (unitEl) {
    unitEl.value = isPcs ? 'pcs' : 'g';
  }
  
  const amtEl = document.getElementById('nutriFoodAmount');
  if (amtEl) {
    amtEl.value = isPcs ? '1' : '100';
  }

  const calEl = document.getElementById('nutriFoodCal100');
  if (calEl) {
    calEl.value = Math.round(item.calories);
  }
  
  const protEl = document.getElementById('nutriFoodProt100');
  if (protEl) {
    protEl.value = item.protein;
  }
  
  const carbEl = document.getElementById('nutriFoodCarb100');
  if (carbEl) {
    carbEl.value = item.carbs;
  }
  
  const fatEl = document.getElementById('nutriFoodFat100');
  if (fatEl) {
    fatEl.value = item.fat;
  }

  const label = document.getElementById('lblNutriFoodTitle');
  if (label) {
    label.textContent = (lang === 'de') ? 'Essen eintragen' : 'Log Food';
  }

  const delBtn = document.getElementById('btnDeleteLoggedFood');
  if (delBtn) delBtn.style.display = 'none';

  const dropdown = document.getElementById('foodAutocompleteResults');
  if (dropdown) {
    dropdown.innerHTML = '';
    dropdown.style.display = 'none';
  }

  const recentSec = document.getElementById('recentFoodsSection');
  if (recentSec) {
    recentSec.style.display = 'none';
  }

  recalcFoodModalMacros();
  openModal('nutritionFoodModal');
  if (typeof haptic === 'function') haptic('light');
}
window.openNutritionFoodModalFromLibrary = openNutritionFoodModalFromLibrary;

