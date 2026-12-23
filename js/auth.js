/* =============================================
   GYMTRACK / DSCPLN — Authentication & Client
   ============================================= */

window.supabaseClient = null;
window.currentSession = null;

// Did this page load come from an email link (sign-up confirmation or password
// reset)? Read before supabase-js consumes and clears the URL.
const _authArrivedViaEmailLink = /(?:^|[#&?])(access_token|code|token_hash)=|type=(recovery|signup|magiclink|invite|email_change)/
  .test((location.hash || '') + '&' + (location.search || ''));
// The account whose data this device last merged with the cloud.
const LAST_ACCOUNT_KEY = 'dscpln_last_account';
// Signed in through an email link, the question in runPostSignInSync is not
// answered with yes yet. Survives a reload.
const UNCONFIRMED_ACCOUNT_KEY = 'dscpln_unconfirmed_account';

// A request that never answers would keep the sync (one run at a time) blocked
// until the next app start, so every request, body included, ends after 60 s.
const SUPABASE_TIMEOUT_MS = 60000;
function _fetchWithTimeout(input, init) {
  const ctrl = new AbortController();
  const outer = init && init.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort(outer.reason);
    else outer.addEventListener('abort', () => ctrl.abort(outer.reason), { once: true });
  }
  setTimeout(() => ctrl.abort(), SUPABASE_TIMEOUT_MS);
  return fetch(input, Object.assign({}, init, { signal: ctrl.signal }));
}

function initSupabase() {
  if (SUPABASE_CONFIG.url && SUPABASE_CONFIG.url !== 'YOUR_SUPABASE_URL' &&
      SUPABASE_CONFIG.anonKey && SUPABASE_CONFIG.anonKey !== 'YOUR_SUPABASE_ANON_KEY') {
    try {
      window.supabaseClient = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, { global: { fetch: _fetchWithTimeout } });
      console.log('[Supabase] Initialized client successfully');
    } catch (e) {
      console.error('[Supabase] Failed to initialize client:', e);
    }
  } else {
    console.warn('[Supabase] Project URL and Anon Key are not configured. Cloud sync is disabled.');
  }
}

// Initialise auth and listeners on page load
document.addEventListener('DOMContentLoaded', () => {
  initSupabase();
  setupAuthListeners();
});

function setupAuthListeners() {
  if (!window.supabaseClient) {
    updateSettingsAccountButton(null);
    return;
  }

  window.supabaseClient.auth.onAuthStateChange(async (event, session) => {
    window.currentSession = session;
    console.log(`[Supabase Auth Event] ${event}`);

    const user = session?.user;
    updateSettingsAccountButton(user);
    updateAuthModalUI(user);

    if (user && _authArrivedViaEmailLink && localStorage.getItem(LAST_ACCOUNT_KEY) !== user.id) {
      try { localStorage.setItem(UNCONFIRMED_ACCOUNT_KEY, user.id); } catch (e) { /* storage full: asked anyway, just not after a reload */ }
    }

    // The user opened the reset link from the email: the client is now signed
    // in with a short-lived recovery session. Only ask for the new password
    // here. Consent prompt and sync wait until it is saved (afterPasswordRecovery):
    // a reset link can belong to someone else's account (login CSRF), and the
    // consent modal must not cover the password form.
    if (event === 'PASSWORD_RECOVERY') {
      openPasswordModal('recovery');
      return;
    }

    // A session that already existed on this device before this update counts
    // as the device's account (no extra question for existing users).
    if (event === 'INITIAL_SESSION' && user && !_authArrivedViaEmailLink && !localStorage.getItem(LAST_ACCOUNT_KEY) &&
        localStorage.getItem(UNCONFIRMED_ACCOUNT_KEY) !== user.id) {
      localStorage.setItem(LAST_ACCOUNT_KEY, user.id);
    }

    // Existing accounts without a recorded health-data consent are asked once
    // per page load; until then sync.js neither reads nor writes cloud data.
    if (user && !hasHealthConsent(user)) {
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') promptHealthConsent();
      return;
    }

    if (event === 'SIGNED_IN') {
      // signInWithPassword() is also used to verify the current password when
      // changing it; that must not show a "signed in" toast.
      if (!window._authReauthInProgress) {
        showToast(lang === 'de' ? 'Erfolgreich angemeldet!' : 'Successfully signed in!');
      }
      await runPostSignInSync(user);
    } else if (event === 'SIGNED_OUT') {
      showToast(lang === 'de' ? 'Abgemeldet.' : 'Signed out.');
      // Allow the next real sign-in to run a full sync again.
      window._syncedUserId = null;
    }
  });
}

function _deviceHasLocalData() {
  return !!((db.workouts && db.workouts.length) || (db.exercises && db.exercises.length > 10) ||
            (db.measurements && db.measurements.length) || (db.templates && db.templates.length) ||
            (db.supplements && db.supplements.length) || (db.nutritionLog && db.nutritionLog.length));
}

// Called after the new password from a reset link was saved.
async function afterPasswordRecovery() {
  const user = window.currentSession?.user;
  if (!user) return;
  if (!hasHealthConsent(user)) { promptHealthConsent(true); return; }
  await runPostSignInSync(user);
}

// Runs once per real sign-in: safety backup before the first merge, then a full sync.
async function runPostSignInSync(user) {
  if (!user) return;
  const interactive = !!window._interactiveLogin;
  window._interactiveLogin = false;
  // Login CSRF guard: an email link (sign-up confirmation, password reset) can
  // sign this browser into an account the user does not own. Before this
  // device's data is merged into an account it was not merged with before,
  // and the user did not type the credentials here, show the account and ask.
  if (window._syncedUserId !== user.id && !interactive && _deviceHasLocalData() &&
      localStorage.getItem(LAST_ACCOUNT_KEY) !== user.id) {
    const de = (typeof lang === 'undefined' || lang !== 'en');
    const email = user.email || '?';
    try { localStorage.setItem(UNCONFIRMED_ACCOUNT_KEY, user.id); } catch (e) { /* storage full */ }
    const ok = typeof showConfirm === 'function' && await showConfirm(de
      ? `Du bist jetzt als ${email} angemeldet. Die Daten auf diesem Gerät mit diesem Konto zusammenführen? Nur bestätigen, wenn das dein Konto ist.`
      : `You are now signed in as ${email}. Merge the data on this device with this account? Only confirm if this is your account.`,
      { confirmText: de ? 'Ja, mein Konto' : 'Yes, my account' });
    if (!ok) {
      try { await window.supabaseClient.auth.signOut({ scope: 'local' }); } catch (e) { /* stays local anyway */ }
      showToast(de ? 'Abgemeldet. Deine Daten bleiben auf diesem Gerät.' : 'Signed out. Your data stays on this device.');
      return;
    }
  }
  // E2: before the very first merge, take a safety backup and let the user
  // know local + cloud data will be merged (last-write-wins per item).
  try {
    const firstMerge = !localStorage.getItem('dscpln_merge_warned');
    const hasLocalData = _deviceHasLocalData();
    if (firstMerge && hasLocalData) {
      if (typeof maybeAutoBackup === 'function') await maybeAutoBackup(true);
      showToast(lang === 'de'
        ? 'Lokale und Cloud-Daten werden zusammengeführt (Backup erstellt).'
        : 'Local and cloud data are being merged (backup created).');
      localStorage.setItem('dscpln_merge_warned', '1');
    }
  } catch (e) { console.warn('[Sync] pre-merge backup failed:', e); }
  // Trigger data migration & sync — but only ONCE per actual sign-in.
  // Supabase re-emits SIGNED_IN on every tab refocus/token refresh; running
  // the full syncAll() again there calls initUI() → renderActiveWorkout(),
  // which rebuilds the DOM mid-typing (keyboard drops, input resets). Ongoing
  // changes still push via the per-save background sync, so skipping the
  // redundant re-sync loses no data.
  if (typeof syncAll === 'function' && window._syncedUserId !== user?.id) {
    window._syncedUserId = user?.id;
    localStorage.removeItem(UNCONFIRMED_ACCOUNT_KEY);
    try { localStorage.setItem(LAST_ACCOUNT_KEY, user.id); } catch (e) { /* storage full */ }
    try {
      await syncAll();
    } catch (e) {
      console.error('[Sync] Post-login sync failed:', e);
    }
  }
}

function updateSettingsAccountButton(user) {
  const btn = document.getElementById('btnSettingsAccount');
  const desc = document.getElementById('btnSettingsAccountDesc') || document.getElementById('lblSettingsAccountDesc');
  if (!btn) return;

  const isDe = (lang === 'de');
  if (user) {
    btn.textContent = isDe ? 'Verwalten' : 'Manage';
    btn.style.color = 'var(--accent)';
    if (desc) desc.textContent = isDe ? `Verbunden mit ${user.email}` : `Connected as ${user.email}`;
  } else {
    btn.textContent = isDe ? 'Verbinden' : 'Connect';
    btn.style.color = 'var(--accent2)';
    if (desc) desc.textContent = isDe ? 'Konto verbinden für automatische Sicherung' : 'Connect account for cloud backups';
  }
}

function updateAuthModalUI(user) {
  const loginForm = document.getElementById('authLoginForm');
  const registerForm = document.getElementById('authRegisterForm');
  const loggedInPanel = document.getElementById('authLoggedInPanel');
  const tabSwitcher = document.getElementById('authTabSwitcher');
  const title = document.getElementById('authModalTitle');

  const isDe = (lang === 'de');

  if (user) {
    if (loginForm) loginForm.style.display = 'none';
    if (registerForm) registerForm.style.display = 'none';
    if (tabSwitcher) tabSwitcher.style.display = 'none';
    if (loggedInPanel) loggedInPanel.style.display = 'flex';
    if (title) title.textContent = isDe ? 'KONTO VERWALTEN' : 'MANAGE ACCOUNT';

    const emailDisplay = document.getElementById('authLoggedInEmail');
    if (emailDisplay) emailDisplay.textContent = user.email;
    const changePwBtn = document.getElementById('btnOpenChangePassword');
    if (changePwBtn) changePwBtn.textContent = isDe ? 'Passwort ändern' : 'Change password';
    const syncNowBtn = document.getElementById('btnAuthManualSync');
    if (syncNowBtn) syncNowBtn.textContent = isDe ? '💾 Jetzt sichern' : '💾 Back up now';
    // Without health-data consent nothing syncs: say so instead of claiming it does.
    const consentOk = hasHealthConsent(user);
    const statusEl = document.getElementById('authLoggedInSyncStatus');
    if (statusEl) statusEl.textContent = consentOk
      ? (isDe ? 'Konto ist verbunden. Deine Daten werden automatisch mit der Cloud synchronisiert.' : 'Account connected. Your data syncs to the cloud automatically.')
      : (isDe ? 'Sync pausiert: Deine Einwilligung für Gesundheitsdaten fehlt. Deine Daten bleiben nur auf diesem Gerät.' : 'Sync paused: your consent for health data is missing. Your data stays on this device only.');
    const giveBtn = document.getElementById('btnGiveHealthConsent');
    if (giveBtn) { giveBtn.style.display = consentOk ? 'none' : ''; giveBtn.textContent = isDe ? 'Einwilligung erteilen' : 'Give consent'; }
  } else {
    if (loggedInPanel) loggedInPanel.style.display = 'none';
    if (tabSwitcher) tabSwitcher.style.display = 'flex';
    if (title) title.textContent = isDe ? 'ANMELDEN' : 'SIGN IN';

    switchAuthTab('login');
  }
}

function openAuthModal() {
  renderConsentTexts();
  openModal('authModal');
  const msgEl = document.getElementById('authMessage');
  if (msgEl) msgEl.style.display = 'none';
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById('authLoginForm');
  const registerForm = document.getElementById('authRegisterForm');
  const tabLogin = document.getElementById('tabAuthLogin');
  const tabRegister = document.getElementById('tabAuthRegister');
  const title = document.getElementById('authModalTitle');

  const isDe = (lang === 'de');

  const forgotBtn = document.getElementById('btnForgotPassword');
  if (forgotBtn) forgotBtn.textContent = isDe ? 'Passwort vergessen?' : 'Forgot password?';

  if (tab === 'login') {
    if (loginForm) loginForm.style.display = 'flex';
    if (registerForm) registerForm.style.display = 'none';
    if (title) title.textContent = isDe ? 'ANMELDEN' : 'SIGN IN';

    if (tabLogin) {
      tabLogin.className = 'btn btn-sm';
      tabLogin.style.background = 'var(--accent)';
      tabLogin.style.color = '#000';
    }
    if (tabRegister) {
      tabRegister.className = 'btn btn-sm btn-secondary';
      tabRegister.style.background = '';
      tabRegister.style.color = '';
    }
  } else {
    if (loginForm) loginForm.style.display = 'none';
    if (registerForm) registerForm.style.display = 'flex';
    if (title) title.textContent = isDe ? 'REGISTRIEREN' : 'REGISTER';

    if (tabRegister) {
      tabRegister.className = 'btn btn-sm';
      tabRegister.style.background = 'var(--accent)';
      tabRegister.style.color = '#000';
    }
    if (tabLogin) {
      tabLogin.className = 'btn btn-sm btn-secondary';
      tabLogin.style.background = '';
      tabLogin.style.color = '';
    }
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  if (!window.supabaseClient) return;

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const msgEl = document.getElementById('authMessage');

  const isDe = (lang === 'de');
  showAuthMessage(isDe ? 'Melde an...' : 'Logging in...', 'var(--accent)');

  try {
    window._interactiveLogin = true; // the user typed these credentials here
    const { error } = await window.supabaseClient.auth.signInWithPassword({ email, password });
    if (error) { window._interactiveLogin = false; throw error; }
    
    closeModal('authModal');
    // Session state trigger handles the rest
  } catch (error) {
    console.error('[Auth Error]', error);
    showAuthMessage(error.message, 'var(--accent2)');
  }
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  if (!window.supabaseClient) return;

  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const confirmPassword = document.getElementById('registerPasswordConfirm').value;
  const msgEl = document.getElementById('authMessage');

  const isDe = (lang === 'de');

  if (password !== confirmPassword) {
    showAuthMessage(isDe ? 'Passwörter stimmen nicht überein.' : 'Passwords do not match.', 'var(--accent2)');
    return;
  }

  const ageOk = document.getElementById('registerAge18')?.checked;
  const consentOk = document.getElementById('registerHealthConsent')?.checked;
  if (!ageOk || !consentOk) {
    showAuthMessage(isDe
      ? 'Bitte bestätige, dass du mindestens 18 bist, und willige in die Speicherung deiner Gesundheitsdaten ein.'
      : 'Please confirm that you are at least 18 and consent to storing your health data.', 'var(--accent2)');
    return;
  }

  showAuthMessage(isDe ? 'Erstelle Konto...' : 'Creating account...', 'var(--accent)');

  try {
    window._interactiveLogin = true; // typed here; only matters if sign-up returns a session
    const { data, error } = await window.supabaseClient.auth.signUp({ 
      email, 
      password,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname,
        data: healthConsentMetadata()
      }
    });
    if (error) { window._interactiveLogin = false; throw error; }
    if (!data.session) window._interactiveLogin = false;

    // Check if user is auto-confirmed or needs email confirmation
    if (data.session) {
      closeModal('authModal');
    } else {
      showAuthMessage(
        isDe 
          ? 'Konto erstellt! Bitte überprüfe deine E-Mails, um dein Konto zu aktivieren.' 
          : 'Account created! Please check your email to activate your account.', 
        'var(--accent)'
      );
    }
  } catch (error) {
    console.error('[Register Error]', error);
    showAuthMessage(error.message, 'var(--accent2)');
  }
}

async function handleLogout() {
  if (!window.supabaseClient) return;
  const isDe = (lang === 'de');

  if (!await showConfirm(isDe ? 'Möchtest du dich wirklich abmelden?' : 'Are you sure you want to log out?',
    { danger: false, confirmText: isDe ? 'Abmelden' : 'Log out' })) {
    return;
  }

  try {
    const { error } = await window.supabaseClient.auth.signOut();
    if (error) throw error;
    closeModal('authModal');
  } catch (error) {
    console.error('[Logout Error]', error);
    showToast(isDe ? 'Abmeldung fehlgeschlagen' : 'Logout failed');
  }
}

function showAuthMessage(text, color) {
  const msgEl = document.getElementById('authMessage');
  if (!msgEl) return;
  msgEl.textContent = text;
  msgEl.style.color = '#fff';
  msgEl.style.background = color === 'var(--accent2)' ? 'rgba(208,2,27,0.15)' : 'rgba(232,255,71,0.15)';
  msgEl.style.border = `1px solid ${color}`;
  msgEl.style.display = 'block';
}

// "Jetzt sichern" in the account panel = the same single action as in the
// settings (local snapshot + full cloud sync), so there is only one button
// concept. Kept under the old name for any cached HTML still calling it.
async function triggerManualSync() {
  const syncBtn = document.getElementById('btnAuthManualSync');
  if (syncBtn) syncBtn.disabled = true;
  try {
    if (typeof createManualBackup === 'function') await createManualBackup();
    else if (typeof syncAll === 'function') await syncAll();
  } finally {
    if (syncBtn) syncBtn.disabled = false;
  }
}

/* ---------------------------------------------
   Konto löschen (DSGVO Art. 17, App-Store-Pflicht)
   Die Edge Function `delete-account` prüft das Passwort und löscht den
   Nutzer; alle Tabellen hängen per `on delete cascade` daran.
   --------------------------------------------- */
function openDeleteAccountModal() {
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const set = (id, de, enTxt) => { const el = document.getElementById(id); if (el) el.textContent = en ? enTxt : de; };
  set('deleteAccountTitle', 'KONTO LÖSCHEN', 'DELETE ACCOUNT');
  set('deleteAccountText',
    'Dein Konto und alle Daten in der Cloud (Trainings, Übungen, Vorlagen, Programme, Körperdaten, Supplements, Ernährung) werden endgültig gelöscht. Das lässt sich nicht rückgängig machen. Eine Verbindung mit Claude wird damit ebenfalls getrennt; was Claude schon abgerufen hat, löschst du nur in Claude.',
    'Your account and all cloud data (workouts, exercises, templates, programs, body data, supplements, nutrition) will be deleted permanently. This cannot be undone. A connection to Claude is removed as well; data Claude already retrieved can only be deleted in Claude.');
  set('deleteAccountExportHint', 'Tipp: Exportiere deine Daten vorher unter Einstellungen → Daten exportieren.',
    'Tip: export your data first under Settings → Export data.');
  set('deleteAccountPwLabel', 'Zur Bestätigung dein Passwort', 'Enter your password to confirm');
  set('btnDeleteAccount', 'Endgültig löschen', 'Delete permanently');
  const pw = document.getElementById('deleteAccountPassword');
  if (pw) pw.value = '';
  const msg = document.getElementById('deleteAccountMessage');
  if (msg) msg.textContent = '';
  openModal('deleteAccountModal');
  if (pw) setTimeout(() => pw.focus(), 50);
}

async function handleDeleteAccount() {
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const msg = document.getElementById('deleteAccountMessage');
  const btn = document.getElementById('btnDeleteAccount');
  const pwEl = document.getElementById('deleteAccountPassword');
  const password = pwEl ? pwEl.value : '';
  const say = (de, enTxt) => { if (msg) msg.textContent = en ? enTxt : de; };

  if (!window.supabaseClient) { say('Keine Verbindung zum Server.', 'No connection to the server.'); return; }
  if (!password) { say('Bitte gib dein Passwort ein.', 'Please enter your password.'); return; }
  if (!navigator.onLine) { say('Du bist offline. Löschen geht nur mit Internet.', 'You are offline. Deleting needs an internet connection.'); return; }

  const ok = await showConfirm(
    en ? 'Really delete your account and all cloud data for good?' : 'Konto und alle Cloud-Daten wirklich endgültig löschen?',
    { danger: true, confirmText: en ? 'Delete' : 'Löschen' });
  if (!ok) return;

  if (btn) btn.disabled = true;
  say('Lösche Konto …', 'Deleting account …');
  try {
    const { data, error } = await window.supabaseClient.functions.invoke('delete-account', { body: { password } });
    if (error) {
      let code = '';
      try { code = (await error.context.json()).error; } catch (e) { /* no JSON body */ }
      if (code === 'wrong_password') say('Das Passwort stimmt nicht.', 'Wrong password.');
      else say('Löschen fehlgeschlagen. Bitte später erneut versuchen.', 'Deleting failed. Please try again later.');
      return;
    }
    if (!data || !data.deleted) { say('Löschen fehlgeschlagen. Bitte später erneut versuchen.', 'Deleting failed. Please try again later.'); return; }
  } catch (e) {
    console.error('[Delete account]', e && e.message);
    say('Löschen fehlgeschlagen. Bitte später erneut versuchen.', 'Deleting failed. Please try again later.');
    return;
  } finally {
    if (btn) btn.disabled = false;
    if (pwEl) pwEl.value = '';
  }

  // The account is gone on the server. Drop the local session without
  // another server call (the session no longer exists there).
  try { await window.supabaseClient.auth.signOut({ scope: 'local' }); } catch (e) { /* already invalid */ }
  window._syncedUserId = null;
  closeModal('deleteAccountModal');
  closeModal('authModal');

  const wipeHere = await showConfirm(
    en ? 'Your account was deleted. Also delete the data stored on this device? Otherwise the app keeps working offline with it.'
       : 'Dein Konto wurde gelöscht. Sollen auch die Daten auf diesem Gerät gelöscht werden? Sonst nutzt du die App offline damit weiter.',
    { danger: true, confirmText: en ? 'Delete on this device' : 'Auf diesem Gerät löschen', title: en ? 'Account deleted' : 'Konto gelöscht' });
  if (wipeHere) await wipeLocalData();
  else {
    if (typeof forgetSyncAccount === 'function') forgetSyncAccount();
    showToast(en ? 'Account deleted.' : 'Konto gelöscht.');
  }
}

// Removes every DSCPLN key from this device, keeps only language and theme.
async function wipeLocalData() {
  // A pending debounced note save would write the old data back on pagehide.
  try { if (_noteSaveTimer != null) { clearTimeout(_noteSaveTimer); _noteSaveTimer = null; } } catch (e) { /* not defined */ }
  const keep = { gymLang: localStorage.getItem('gymLang'), gymtrack_theme: localStorage.getItem('gymtrack_theme') };
  localStorage.clear();
  Object.entries(keep).forEach(([k, v]) => { if (v != null) localStorage.setItem(k, v); });
  try { sessionStorage.clear(); } catch (e) { /* ignore */ }
  try {
    await new Promise(resolve => {
      const req = indexedDB.deleteDatabase('dscpln_media');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  } catch (e) { /* no IndexedDB */ }
  // Cached responses (e.g. food lookups from older app versions) go too. Only
  // when online: the reload must be able to fetch the app files again (the
  // service worker then caches what it loads).
  try {
    if (typeof caches !== 'undefined' && navigator.onLine) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k.startsWith('dscpln-')).map(k => caches.delete(k)));
    }
  } catch (e) { /* no Cache Storage */ }
  location.reload();
}

/* =============================================
   Einwilligung Gesundheitsdaten (Art. 9 Abs. 2 lit. a DSGVO) + Mindestalter 18
   Stored in the auth user's metadata (no schema change):
     consent_health_version, consent_health_at, age_confirmed_18
   Raise HEALTH_CONSENT_VERSION when the consent text changes materially;
   every account is then asked again before the next sync.
   ============================================= */
// 2026-12-12: 'Fortschrittsfotos' removed from the text (photos are never
// synced). The scope only got smaller, so the version stays and nobody is asked again.
const HEALTH_CONSENT_VERSION = '2026-12-09';
const HEALTH_CONSENT_TEXT_DE = 'Ich willige ausdrücklich ein, dass DSCPLN meine Gesundheitsdaten (Trainings, Körpergewicht und Maße, Ernährung, Supplements, Krankheits- und Abwesenheitszeiten) bei Supabase auf Servern in der EU (Irland) speichert, um sie zwischen meinen Geräten zu synchronisieren. Ich kann die Einwilligung jederzeit per E-Mail oder durch Löschen meines Kontos widerrufen.';
const HEALTH_CONSENT_TEXT_EN = 'I explicitly consent to DSCPLN storing my health data (workouts, body weight and measurements, nutrition, supplements, illness and absence periods) with Supabase on servers in the EU (Ireland) to sync it between my devices. I can withdraw this consent at any time by email or by deleting my account.';

function hasHealthConsent(user) {
  const m = user && user.user_metadata;
  return !!(m && m.consent_health_version === HEALTH_CONSENT_VERSION && m.age_confirmed_18 === true);
}

function healthConsentMetadata() {
  return {
    consent_health_version: HEALTH_CONSENT_VERSION,
    consent_health_at: new Date().toISOString(),
    age_confirmed_18: true
  };
}

function _consentTexts() {
  const de = (typeof lang === 'undefined' || lang !== 'en');
  return de ? {
    age: 'Ich bin mindestens 18 Jahre alt.',
    health: HEALTH_CONSENT_TEXT_DE,
    privacy: 'Datenschutzerklärung',
    title: 'Einwilligung für den Cloud-Sync',
    intro: 'Damit deine Daten weiter synchronisiert werden, brauchen wir deine ausdrückliche Einwilligung. Bis dahin bleibt alles nur auf diesem Gerät.',
    accept: 'Einwilligen und synchronisieren',
    decline: 'Nicht einwilligen',
    declined: 'Abgemeldet. Deine Daten bleiben auf diesem Gerät.',
    missing: 'Bitte beide Punkte bestätigen.'
  } : {
    age: 'I am at least 18 years old.',
    health: HEALTH_CONSENT_TEXT_EN,
    privacy: 'Privacy policy',
    title: 'Consent for cloud sync',
    intro: 'To keep syncing your data we need your explicit consent. Until then everything stays on this device only.',
    accept: 'Consent and sync',
    decline: 'Do not consent',
    declined: 'Signed out. Your data stays on this device.',
    missing: 'Please confirm both points.'
  };
}

// Fills the (static, German) consent labels in the register form and the
// consent modal in the current language.
function renderConsentTexts() {
  const tx = _consentTexts();
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('lblRegisterAge18', tx.age);
  set('lblRegisterHealthConsent', tx.health);
  set('lnkRegisterPrivacy', tx.privacy);
  set('healthConsentTitle', tx.title);
  set('healthConsentIntro', tx.intro);
  set('lblConsentAge18', tx.age);
  set('lblConsentHealth', tx.health);
  set('lnkConsentPrivacy', tx.privacy);
  set('btnHealthConsentAccept', tx.accept);
  set('btnHealthConsentDecline', tx.decline);
}

let _healthConsentPrompted = false;
function promptHealthConsent(force) {
  if (_healthConsentPrompted && !force) return;
  _healthConsentPrompted = true;
  renderConsentTexts();
  const a = document.getElementById('consentAge18');
  const h = document.getElementById('consentHealth');
  if (a) a.checked = false;
  if (h) h.checked = false;
  const msg = document.getElementById('healthConsentMsg');
  if (msg) msg.textContent = '';
  if (typeof openModal === 'function') openModal('healthConsentModal');
}

async function acceptHealthConsent() {
  const tx = _consentTexts();
  const msg = document.getElementById('healthConsentMsg');
  if (!document.getElementById('consentAge18')?.checked || !document.getElementById('consentHealth')?.checked) {
    if (msg) msg.textContent = tx.missing;
    return;
  }
  try {
    const { data, error } = await window.supabaseClient.auth.updateUser({ data: healthConsentMetadata() });
    if (error) throw error;
    if (data && data.user && window.currentSession) window.currentSession.user = data.user;
  } catch (e) {
    console.error('[Consent] update failed:', e && e.message);
    if (msg) msg.textContent = (typeof lang !== 'undefined' && lang === 'en') ? 'Could not save. Please try again.' : 'Speichern fehlgeschlagen. Bitte erneut versuchen.';
    return;
  }
  closeModal('healthConsentModal');
  // Same path as a normal sign-in: pre-merge backup + account check, then sync.
  const user = window.currentSession?.user;
  if (user) {
    window._syncedUserId = null;
    await runPostSignInSync(user);
  }
}

// Declining stops all cloud sync. Data that an existing account already has
// in the cloud has no legal basis without consent, so offer deleting it
// right away; otherwise sign out (local data on this device stays).
async function declineHealthConsent() {
  closeModal('healthConsentModal');
  const de = (typeof lang === 'undefined' || lang !== 'en');
  const wantsDelete = typeof showConfirm === 'function' && await showConfirm(de
    ? 'Ohne Einwilligung wird nichts mehr synchronisiert. Möchtest du dein Konto und die Daten in der Cloud jetzt löschen? Die Daten auf diesem Gerät bleiben erhalten.'
    : 'Without consent nothing will sync. Do you want to delete your account and your cloud data now? Data on this device stays.',
    { danger: true, confirmText: de ? 'Konto löschen' : 'Delete account' });
  if (wantsDelete) { openDeleteAccountModal(); return; }
  // Only this device: declining here must not sign out the user's other devices.
  try { await window.supabaseClient.auth.signOut({ scope: 'local' }); } catch (e) { /* stays local anyway */ }
  if (typeof showToast === 'function') showToast(_consentTexts().declined);
}

/* ---------------------------------------------
   Passwort ändern / vergessen
   - 'change':   angemeldet, aktuelles Passwort wird per signInWithPassword
                 geprüft, dann updateUser({ password }).
   - 'forgot':   abgemeldet, resetPasswordForEmail() schickt einen Link.
   - 'recovery': Nutzer kam über den Link aus der Mail (Event
                 PASSWORD_RECOVERY), setzt nur das neue Passwort.
   --------------------------------------------- */
let _passwordMode = 'change';

function openPasswordModal(mode) {
  _passwordMode = mode;
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const t = (de, enTxt) => en ? enTxt : de;
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };

  const titles = {
    change: t('PASSWORT ÄNDERN', 'CHANGE PASSWORD'),
    forgot: t('PASSWORT VERGESSEN', 'FORGOT PASSWORD'),
    recovery: t('NEUES PASSWORT', 'NEW PASSWORD'),
  };
  const texts = {
    change: t('Gib dein aktuelles Passwort und ein neues ein.', 'Enter your current password and a new one.'),
    forgot: t('Wir schicken dir einen Link per E-Mail. Damit legst du ein neues Passwort fest. Deine Daten bleiben erhalten.',
              'We will email you a link to set a new password. Your data stays as it is.'),
    recovery: t('Lege jetzt ein neues Passwort für dein Konto fest.', 'Set a new password for your account now.'),
  };
  set('passwordModalTitle', titles[mode]);
  set('passwordModalText', texts[mode]);
  set('pwResetEmailLabel', t('E-Mail Adresse', 'Email address'));
  set('pwCurrentLabel', t('Aktuelles Passwort', 'Current password'));
  set('pwNewLabel', t('Neues Passwort (min. 6 Zeichen)', 'New password (min. 6 characters)'));
  set('pwConfirmLabel', t('Neues Passwort wiederholen', 'Repeat new password'));
  set('btnPasswordSubmit', mode === 'forgot' ? t('Link senden', 'Send link') : t('Passwort speichern', 'Save password'));
  const closeBtn = document.getElementById('passwordModalClose');
  if (closeBtn) closeBtn.setAttribute('aria-label', t('Schließen', 'Close'));

  show('pwGroupEmail', mode === 'forgot');
  show('pwGroupCurrent', mode === 'change');
  show('pwGroupNew', mode !== 'forgot');
  show('pwGroupConfirm', mode !== 'forgot');

  // `required` only on visible fields, otherwise the hidden ones block submit.
  const req = { pwResetEmail: mode === 'forgot', pwCurrent: mode === 'change', pwNew: mode !== 'forgot', pwConfirm: mode !== 'forgot' };
  Object.entries(req).forEach(([id, on]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.required = on;
    if (id !== 'pwResetEmail') el.value = '';
  });
  if (mode === 'forgot') {
    const emailEl = document.getElementById('pwResetEmail');
    const loginEmail = document.getElementById('loginEmail');
    if (emailEl && loginEmail && loginEmail.value.trim()) emailEl.value = loginEmail.value.trim();
  }

  const msg = document.getElementById('passwordMessage');
  if (msg) { msg.textContent = ''; msg.classList.remove('ok'); }
  const btn = document.getElementById('btnPasswordSubmit');
  if (btn) btn.disabled = false;

  openModal('passwordModal');
  const first = document.getElementById(mode === 'forgot' ? 'pwResetEmail' : mode === 'change' ? 'pwCurrent' : 'pwNew');
  if (first) setTimeout(() => first.focus(), 50);
}

// Maps Supabase Auth errors to short texts without internal details.
function passwordErrorText(error, en) {
  const code = (error && (error.code || '')) || '';
  const status = error && error.status;
  if (code === 'same_password') return en ? 'The new password must be different from the old one.' : 'Das neue Passwort muss sich vom alten unterscheiden.';
  if (code === 'weak_password') return en ? 'This password is too weak or appeared in a data leak. Please choose another one.' : 'Dieses Passwort ist zu schwach oder tauchte in einem Datenleck auf. Bitte wähle ein anderes.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || status === 429)
    return en ? 'Too many attempts. Please wait a few minutes and try again.' : 'Zu viele Versuche. Bitte warte ein paar Minuten und versuche es erneut.';
  if (code === 'reauthentication_needed' || code === 'session_not_found' || status === 401)
    return en ? 'Your session has expired. Please sign in again.' : 'Deine Sitzung ist abgelaufen. Bitte melde dich neu an.';
  return en ? 'That did not work. Please try again later.' : 'Das hat nicht geklappt. Bitte versuche es später erneut.';
}

async function handlePasswordSubmit() {
  const en = (typeof lang !== 'undefined' && lang === 'en');
  const msg = document.getElementById('passwordMessage');
  const btn = document.getElementById('btnPasswordSubmit');
  const say = (de, enTxt, ok) => { if (!msg) return; msg.textContent = en ? enTxt : de; msg.classList.toggle('ok', !!ok); };
  const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
  const mode = _passwordMode;

  if (!window.supabaseClient) { say('Keine Verbindung zum Server.', 'No connection to the server.'); return; }
  if (!navigator.onLine) { say('Du bist offline. Das geht nur mit Internet.', 'You are offline. This needs an internet connection.'); return; }

  if (mode === 'forgot') {
    const email = val('pwResetEmail').trim();
    if (!email) { say('Bitte gib deine E-Mail-Adresse ein.', 'Please enter your email address.'); return; }
    if (btn) btn.disabled = true;
    say('Sende Link …', 'Sending link …', true);
    try {
      const { error } = await window.supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname,
      });
      if (error) { say(passwordErrorText(error, false), passwordErrorText(error, true)); return; }
      // Same answer whether or not an account exists (no account probing).
      say('Falls ein Konto mit dieser Adresse existiert, ist jetzt eine E-Mail unterwegs. Öffne den Link darin auf diesem Gerät. Schau auch im Spam-Ordner nach.',
          'If an account with this address exists, an email is on its way. Open the link in it on this device. Check your spam folder too.', true);
    } catch (e) {
      console.error('[Password reset]', e && e.message);
      say('Das hat nicht geklappt. Bitte versuche es später erneut.', 'That did not work. Please try again later.');
    } finally {
      if (btn) btn.disabled = false;
    }
    return;
  }

  const current = val('pwCurrent');
  const pw = val('pwNew');
  const pw2 = val('pwConfirm');
  if (mode === 'change' && !current) { say('Bitte gib dein aktuelles Passwort ein.', 'Please enter your current password.'); return; }
  if (pw.length < 6) { say('Das neue Passwort braucht mindestens 6 Zeichen.', 'The new password needs at least 6 characters.'); return; }
  if (pw !== pw2) { say('Die neuen Passwörter stimmen nicht überein.', 'The new passwords do not match.'); return; }
  if (mode === 'change' && pw === current) { say('Das neue Passwort muss sich vom alten unterscheiden.', 'The new password must be different from the old one.'); return; }

  if (btn) btn.disabled = true;
  say('Speichere …', 'Saving …', true);
  try {
    if (mode === 'change') {
      const email = window.currentSession?.user?.email;
      if (!email) { say('Deine Sitzung ist abgelaufen. Bitte melde dich neu an.', 'Your session has expired. Please sign in again.'); return; }
      window._authReauthInProgress = true;
      let reauthError;
      try {
        ({ error: reauthError } = await window.supabaseClient.auth.signInWithPassword({ email, password: current }));
      } finally {
        window._authReauthInProgress = false;
      }
      if (reauthError) {
        if (reauthError.code === 'invalid_credentials' || reauthError.status === 400) say('Das aktuelle Passwort stimmt nicht.', 'The current password is wrong.');
        else say(passwordErrorText(reauthError, false), passwordErrorText(reauthError, true));
        return;
      }
    }
    const { error } = await window.supabaseClient.auth.updateUser({ password: pw });
    if (error) { say(passwordErrorText(error, false), passwordErrorText(error, true)); return; }
  } catch (e) {
    console.error('[Password change]', e && e.message);
    say('Das hat nicht geklappt. Bitte versuche es später erneut.', 'That did not work. Please try again later.');
    return;
  } finally {
    if (btn) btn.disabled = false;
    ['pwCurrent', 'pwNew', 'pwConfirm'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  }

  closeModal('passwordModal');
  showToast(en ? 'Password changed.' : 'Passwort geändert.');
  if (mode === 'recovery') await afterPasswordRecovery();
}
