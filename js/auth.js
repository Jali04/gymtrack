/* =============================================
   GYMTRACK / DSCPLN — Authentication & Client
   ============================================= */

window.supabaseClient = null;
window.currentSession = null;

function initSupabase() {
  if (SUPABASE_CONFIG.url && SUPABASE_CONFIG.url !== 'YOUR_SUPABASE_URL' &&
      SUPABASE_CONFIG.anonKey && SUPABASE_CONFIG.anonKey !== 'YOUR_SUPABASE_ANON_KEY') {
    try {
      window.supabaseClient = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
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

    if (event === 'SIGNED_IN') {
      showToast(lang === 'de' ? 'Erfolgreich angemeldet!' : 'Successfully signed in!');
      // E2: before the very first merge, take a safety backup and let the user
      // know local + cloud data will be merged (last-write-wins per item).
      try {
        const firstMerge = !localStorage.getItem('dscpln_merge_warned');
        const hasLocalData = (db.workouts && db.workouts.length) || (db.exercises && db.exercises.length > 10) ||
                             (db.measurements && db.measurements.length) || (db.templates && db.templates.length);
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
        try {
          await syncAll();
        } catch (e) {
          console.error('[Sync] Post-login sync failed:', e);
        }
      }
    } else if (event === 'SIGNED_OUT') {
      showToast(lang === 'de' ? 'Abgemeldet.' : 'Signed out.');
      // Allow the next real sign-in to run a full sync again.
      window._syncedUserId = null;
    }
  });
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
  } else {
    if (loggedInPanel) loggedInPanel.style.display = 'none';
    if (tabSwitcher) tabSwitcher.style.display = 'flex';
    if (title) title.textContent = isDe ? 'ANMELDEN' : 'SIGN IN';

    switchAuthTab('login');
  }
}

function openAuthModal() {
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
    const { error } = await window.supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    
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

  showAuthMessage(isDe ? 'Erstelle Konto...' : 'Creating account...', 'var(--accent)');

  try {
    const { data, error } = await window.supabaseClient.auth.signUp({ 
      email, 
      password,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) throw error;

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

async function triggerManualSync() {
  const syncBtn = document.getElementById('btnAuthManualSync');
  const statusText = document.getElementById('authLoggedInSyncStatus');
  const isDe = (lang === 'de');

  if (syncBtn) syncBtn.disabled = true;
  if (statusText) statusText.textContent = isDe ? 'Synchronisiere...' : 'Syncing data...';

  try {
    if (typeof syncAll === 'function') {
      await syncAll();
      showToast(isDe ? 'Synchronisierung abgeschlossen!' : 'Sync completed successfully!');
      if (statusText) statusText.textContent = isDe ? 'Synchronisierung erfolgreich abgeschlossen.' : 'Sync completed successfully.';
    } else {
      throw new Error('Sync module not loaded');
    }
  } catch (e) {
    console.error('[Manual Sync Failed]', e);
    showToast(isDe ? 'Sync fehlgeschlagen' : 'Sync failed');
    if (statusText) statusText.textContent = isDe ? `Synchronisierung fehlgeschlagen: ${e.message}` : `Sync failed: ${e.message}`;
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
    'Dein Konto und alle Daten in der Cloud (Trainings, Übungen, Vorlagen, Programme, Körperdaten, Fotos, Supplements, Ernährung) werden endgültig gelöscht. Das lässt sich nicht rückgängig machen. Eine Verbindung mit Claude wird damit ebenfalls getrennt.',
    'Your account and all cloud data (workouts, exercises, templates, programs, body data, photos, supplements, nutrition) will be deleted permanently. This cannot be undone. A connection to Claude is removed as well.');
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
  else showToast(en ? 'Account deleted.' : 'Konto gelöscht.');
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
  location.reload();
}
