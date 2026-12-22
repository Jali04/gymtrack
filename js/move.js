/* =============================================
   DSCPLN — Umzug auf eine eigene Domain
   Browser storage belongs to one address: workouts of people without an
   account and progress photos do not appear at the new address by themselves.
   Old address: notice + dialog to take the data along as a file.
   New address: notice on an unused device to sign in and import that file.
   Off while APP_MOVE.newUrl (js/config.js) is empty. Plan: docs/umzug-domain.md
   ============================================= */

const MOVE_SAVED_KEY     = 'dscpln_move_saved_at';
const MOVE_DISMISSED_KEY = 'dscpln_move_dismissed';
// Set once the new address greeted an unused device. Keeps the notice after
// signing in (cloud data arrives, photos do not) until import or dismissal.
const MOVE_PENDING_KEY   = 'dscpln_move_pending';

let _moveFile = null; // prepared when the dialog opens: iOS only shares right after a tap

// 'old' | 'new' | null (no move configured, or neither address)
function moveSide() {
  if (typeof APP_MOVE === 'undefined' || !APP_MOVE.newUrl) return null;
  let target;
  try { target = new URL(APP_MOVE.newUrl); } catch (e) { return null; }
  if (target.protocol !== 'https:') return null;
  if (location.origin === target.origin) return 'new';
  return APP_MOVE.oldOrigins.includes(location.origin) ? 'old' : null;
}

function _isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function _isInstalled() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function renderMoveNotice() {
  const box = document.getElementById('moveNotice');
  if (!box) return;
  box.textContent = '';
  const side = moveSide();
  if (!side || db.currentWorkout) return; // never in the way of a running workout
  const en = lang === 'en';

  const card = (title, text, buttons, compact) => {
    const el = document.createElement('section');
    el.className = 'move-card' + (compact ? ' compact' : '');
    const h = document.createElement('h2');
    h.className = 'move-card-title';
    h.textContent = title;
    el.appendChild(h);
    if (text) {
      const p = document.createElement('p');
      p.className = 'move-card-text';
      p.textContent = text;
      el.appendChild(p);
    }
    const row = document.createElement('div');
    row.className = 'move-card-actions';
    buttons.forEach(([label, cls, fn]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + cls;
      b.textContent = label;
      b.addEventListener('click', fn);
      row.appendChild(b);
    });
    el.appendChild(row);
    box.appendChild(el);
  };

  if (side === 'old') {
    if (localStorage.getItem(MOVE_SAVED_KEY) || _isFreshDevice()) {
      card(en ? 'DSCPLN has moved' : 'DSCPLN ist umgezogen', '', [[en ? 'Show steps' : 'Schritte zeigen', 'btn-secondary', startMove]], true);
    } else {
      card(en ? 'DSCPLN is moving' : 'DSCPLN zieht um',
        en ? 'The app has a new address. Take your data along, it takes about 2 minutes.'
           : 'Die App hat eine neue Adresse. Nimm deine Daten mit, das dauert etwa 2 Minuten.',
        [[en ? 'Take data along' : 'Daten mitnehmen', 'btn-primary', startMove]]);
    }
    return;
  }

  if (localStorage.getItem(MOVE_DISMISSED_KEY) || !(localStorage.getItem(MOVE_PENDING_KEY) || _isFreshDevice())) return;
  localStorage.setItem(MOVE_PENDING_KEY, '1');
  const title = en ? 'Coming from the old address?' : 'Kommst du von der alten Adresse?';
  const skip = [en ? 'No, I am new' : 'Nein, ich bin neu', 'btn-secondary', () => {
    moveImportDone(false);
    showToast(en ? 'Import stays in the settings' : 'Import bleibt in den Einstellungen');
  }];
  if (_isIos() && !_isInstalled()) {
    // Safari and the Home Screen app do not share storage: importing here would be in vain.
    card(title,
      en ? 'First add DSCPLN to your Home Screen: Share → Add to Home Screen. Then open it from there and import your file. Data imported here in Safari does not show up in that app.'
         : 'Leg DSCPLN zuerst auf den Home-Bildschirm: Teilen → Zum Home-Bildschirm. Öffne es dann von dort und importiere deine Datei. Was du hier in Safari importierst, erscheint nicht in dieser App.',
      [[en ? 'Import here anyway' : 'Trotzdem hier importieren', 'btn-secondary', openImportModal], skip]);
    return;
  }
  const signedIn = !!window.currentSession;
  const buttons = [[en ? 'Import file' : 'Datei importieren', 'btn-primary', openImportModal], skip];
  if (!signedIn && typeof openAuthModal === 'function') buttons.unshift([en ? 'Sign in' : 'Anmelden', 'btn-secondary', openAuthModal]);
  card(title,
    signedIn
      ? (en ? 'You are signed in. Now import your file so your photos are here too.'
            : 'Du bist angemeldet. Importiere jetzt deine Datei, damit auch deine Fotos hier sind.')
      : (en ? 'With an account: sign in first, then import your file for the photos. Without an account: just import the file.'
            : 'Mit Konto: erst anmelden, dann die Datei für deine Fotos importieren. Ohne Konto: einfach die Datei importieren.'),
    buttons);
}

// New address: a full backup was imported, or the person has nothing to bring.
async function moveImportDone(imported) {
  localStorage.setItem(MOVE_DISMISSED_KEY, '1');
  localStorage.removeItem(MOVE_PENDING_KEY);
  renderMoveNotice();
  if (!imported) return;
  const en = lang === 'en';
  const offerPin = (db.progressPics || []).length > 0 && !localStorage.getItem('gymtrack_pics_pin');
  const setPin = await showConfirm(
    (en ? 'Check that everything is there. Then delete the file, it is not encrypted (also in "Recently deleted").'
        : 'Prüf, ob alles da ist. Lösch danach die Datei, sie ist nicht verschlüsselt (auch unter „Zuletzt gelöscht“).') +
    (offerPin ? (en ? ' A photo PIN from before does not come along.' : ' Eine frühere Foto-PIN kommt nicht mit.') : ''),
    { danger: false, title: en ? '✓ Data imported' : '✓ Daten importiert',
      confirmText: offerPin ? (en ? 'Set photo PIN' : 'Foto-PIN einrichten') : 'OK',
      cancelText: en ? 'Close' : 'Schließen' });
  if (setPin && offerPin) openPinModal('setup', null);
}

/* ---- Old address: dialog ---- */

let _moveState = 'idle'; // idle | preparing | ready | failed | shareFailed

function renderMoveModal() {
  const en = lang === 'en';
  const set = (id, de, enText) => { document.getElementById(id).textContent = en ? enText : de; };
  const url = new URL(APP_MOVE.newUrl);
  const ios = _isIos();
  set('moveTitle', 'Umzug auf die neue Adresse', 'Moving to the new address');
  document.getElementById('btnMoveClose').setAttribute('aria-label', en ? 'Close' : 'Schließen');
  set('moveIntro',
    `DSCPLN läuft ab jetzt unter ${url.host}. Dein Gerät speichert Daten pro Adresse, deshalb nimmst du sie einmal als Datei mit.`,
    `DSCPLN now runs at ${url.host}. Your device stores data per address, so you take it along once as a file.`);
  const steps = en ? [
    ios ? 'Tap "Save file", then "Save to Files". It contains everything on this device, including progress photos.'
        : 'Save the file. It contains everything on this device, including your progress photos.',
    ios ? `Open ${url.host} in Safari and tap Share → Add to Home Screen.` : 'Open the new address and install the app there.',
    'From now on open DSCPLN only with the new icon. Got an account? Sign in there first.',
    'In the new app: Settings → Import data → choose the file.',
    'Check that everything is there. Only then remove the old app.'
  ] : [
    ios ? 'Tippe auf „Datei sichern“ und dann auf „In Dateien sichern“. Sie enthält alles auf diesem Gerät, auch Fortschrittsfotos.'
        : 'Sichere die Datei. Sie enthält alles auf diesem Gerät, auch deine Fortschrittsfotos.',
    ios ? `Öffne ${url.host} in Safari und tippe auf Teilen → Zum Home-Bildschirm.` : 'Öffne die neue Adresse und installier die App dort.',
    'Öffne DSCPLN ab jetzt nur über das neue Symbol. Du hast ein Konto? Melde dich dort zuerst an.',
    'In der neuen App: Einstellungen → Daten importieren → Datei auswählen.',
    'Prüf, ob alles da ist. Entferne erst dann die alte App.'
  ];
  const ol = document.getElementById('moveSteps');
  ol.textContent = '';
  steps.forEach(s => { const li = document.createElement('li'); li.textContent = s; ol.appendChild(li); });

  let chats = false;
  try { chats = Object.keys(JSON.parse(localStorage.getItem('gym_ai_chats') || '{}') || {}).length > 0; } catch (e) { /* unreadable */ }
  set('moveFileHint',
    'Die Datei ist nicht verschlüsselt. Verschick sie nicht und lösch sie nach dem Umzug.' +
      (chats ? ' Alte KI-Chats stehen in der Datei, erscheinen aber nicht in der neuen App.' : ''),
    'The file is not encrypted. Do not send it to anyone and delete it after the move.' +
      (chats ? ' Old AI chats are in the file but do not appear in the new app.' : ''));

  const at = Number(localStorage.getItem(MOVE_SAVED_KEY) || 0);
  const when = at ? new Date(at).toLocaleString(en ? 'en-GB' : 'de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const status = {
    failed: ['Die Datei konnte nicht erstellt werden. Versuch es noch einmal.', 'The file could not be created. Please try again.'],
    shareFailed: ['Teilen hat nicht geklappt, deshalb wurde ein Download gestartet. Prüf, ob die Datei angekommen ist, sonst versuch es noch einmal.',
      'Sharing did not work, so a download was started. Check that the file arrived, otherwise try again.']
  }[_moveState] || (at ? [`✓ Datei erstellt am ${when}. Prüf kurz, dass du sie findest.`, `✓ File created on ${when}. Check that you can find it.`] : ['', '']);
  set('moveStatus', status[0], status[1]);

  const btn = document.getElementById('btnMoveSave');
  btn.disabled = _moveState === 'preparing' || _moveState === 'sharing';
  if (_moveState === 'preparing') btn.textContent = en ? 'Preparing file …' : 'Wird vorbereitet …';
  else if (_moveState === 'failed') btn.textContent = en ? 'Try again' : 'Erneut versuchen';
  else btn.textContent = at ? (en ? 'Save again' : 'Neu sichern') : (en ? 'Save file' : 'Datei sichern');
  const link = document.getElementById('lnkMoveOpen');
  link.href = url.href;
  link.textContent = en ? 'New address ↗' : 'Neue Adresse ↗';

  const wipe = document.getElementById('btnMoveWipe');
  wipe.style.display = at ? '' : 'none';
  wipe.textContent = en ? 'Everything arrived? Delete data here' : 'Alles angekommen? Daten hier löschen';
}

// The file contains the progress photos, so a set photo PIN is asked for first.
function startMove() {
  if (moveSide() !== 'old') return;
  if (localStorage.getItem('gymtrack_pics_pin')) openPinModal('access', openMoveModal);
  else openMoveModal();
}

async function openMoveModal() {
  renderMoveModal();
  openModal('moveModal');
  document.getElementById('moveTitle').focus();
  await _prepareMoveFile();
}

function closeMoveModal() {
  closeModal('moveModal');
  _moveFile = null;
  const b = document.querySelector('#moveNotice button');
  if (b) b.focus();
}

async function _prepareMoveFile() {
  _moveFile = null;
  _moveState = 'preparing';
  renderMoveModal();
  try { _moveFile = await buildExportFile(); _moveState = 'ready'; }
  catch (e) { console.error('[Move] export failed:', e && e.message); _moveState = 'failed'; }
  renderMoveModal();
}

async function saveMoveFile() {
  const file = _moveFile;
  if (!file) { await _prepareMoveFile(); return; }
  // Installed iOS apps handle downloads poorly; the share sheet offers "Save to Files".
  if (_isIos() && navigator.canShare) {
    const shared = { files: [new File([file.blob], file.name, { type: 'application/octet-stream' })] };
    if (navigator.canShare(shared)) {
      _moveState = 'sharing';
      renderMoveModal();
      try { await navigator.share(shared); _moveState = 'ready'; }
      catch (e) {
        const cancelled = e && (e.name === 'AbortError' || e.name === 'InvalidStateError');
        _moveState = cancelled ? 'ready' : 'shareFailed';
        if (!cancelled) _triggerDownload(file.blob, file.name);
        renderMoveModal();
        return; // not confirmed, so not marked as saved
      }
      _markMoveSaved();
      return;
    }
  }
  _triggerDownload(file.blob, file.name);
  _markMoveSaved();
}

function _markMoveSaved() {
  localStorage.setItem(MOVE_SAVED_KEY, String(Date.now()));
  renderMoveNotice();
  renderMoveModal();
}

// Data left behind at the old address stays readable there. Only on request.
async function wipeAfterMove() {
  const en = lang === 'en';
  const ok = await showConfirm(
    en ? 'Did you check workouts, nutrition and photos in the new app? This deletes everything DSCPLN stored on this device at the old address. Your account and the cloud are not affected. This cannot be undone.'
       : 'Hast du Trainings, Ernährung und Fotos in der neuen App geprüft? Hier wird alles gelöscht, was DSCPLN unter der alten Adresse auf diesem Gerät gespeichert hat. Dein Konto und die Cloud bleiben unberührt. Das lässt sich nicht rückgängig machen.',
    { danger: true, title: en ? 'Delete data at the old address' : 'Daten an der alten Adresse löschen', confirmText: en ? 'Delete here' : 'Hier löschen' });
  if (ok) await wipeLocalData();
}

document.addEventListener('keydown', e => {
  const m = document.getElementById('moveModal');
  if (e.key === 'Escape' && m && m.classList.contains('open') && !document.getElementById('confirmModal').classList.contains('open')) closeMoveModal();
});
