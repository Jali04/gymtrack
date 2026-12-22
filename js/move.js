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
  const side = moveSide();
  const en = lang === 'en';
  box.textContent = '';

  const card = (title, text, buttons) => {
    const el = document.createElement('section');
    el.className = 'move-card';
    el.setAttribute('aria-label', title);
    const h = document.createElement('div');
    h.className = 'move-card-title';
    h.textContent = title;
    const p = document.createElement('p');
    p.className = 'move-card-text';
    p.textContent = text;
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
    el.append(h, p, row);
    box.appendChild(el);
  };

  if (side === 'old') {
    const saved = !!localStorage.getItem(MOVE_SAVED_KEY);
    card(en ? 'DSCPLN is moving' : 'DSCPLN zieht um',
      saved
        ? (en ? 'Continue at the new address. What you enter here now no longer comes along by itself.'
              : 'Mach an der neuen Adresse weiter. Was du hier noch einträgst, kommt nicht von selbst mit.')
        : (en ? 'The app has a new address. Take your data along, it takes about 2 minutes.'
              : 'Die App hat eine neue Adresse. Nimm deine Daten mit, das dauert etwa 2 Minuten.'),
      [[saved ? (en ? 'Show steps' : 'Schritte zeigen') : (en ? 'Take data along' : 'Daten mitnehmen'), 'btn-primary', openMoveModal]]);
  } else if (side === 'new' && !localStorage.getItem(MOVE_DISMISSED_KEY) &&
             (localStorage.getItem(MOVE_PENDING_KEY) || _isFreshDevice())) {
    localStorage.setItem(MOVE_PENDING_KEY, '1');
    const inBrowser = _isIos() && !_isInstalled();
    const signedIn = !!window.currentSession;
    const buttons = [[en ? 'Import file' : 'Datei importieren', 'btn-primary', openImportModal]];
    if (!signedIn && typeof openAuthModal === 'function') buttons.unshift([en ? 'Sign in' : 'Anmelden', 'btn-secondary', openAuthModal]);
    buttons.push([en ? 'Not needed' : 'Nicht nötig', 'btn-secondary', moveImportDone]);
    card(en ? 'Coming from the old address?' : 'Kommst du von der alten Adresse?',
      inBrowser
        ? (en ? 'First add DSCPLN to your Home Screen (Share → Add to Home Screen) and open it there. Data imported here in Safari does not show up in the Home Screen app.'
              : 'Leg DSCPLN zuerst auf den Home-Bildschirm (Teilen → Zum Home-Bildschirm) und öffne es dort. Was du hier in Safari importierst, erscheint nicht in der App auf dem Home-Bildschirm.')
        : (en ? 'With an account: sign in first, then import your file for the photos. Without an account: just import the file.'
              : 'Mit Konto: erst anmelden, dann die Datei für deine Fotos importieren. Ohne Konto: einfach die Datei importieren.'),
      buttons);
  }
  if (document.getElementById('moveModal').classList.contains('open')) renderMoveModal();
}

// New address: a full backup was imported, or the person has nothing to bring.
function moveImportDone() {
  localStorage.setItem(MOVE_DISMISSED_KEY, '1');
  localStorage.removeItem(MOVE_PENDING_KEY);
  renderMoveNotice();
}

function renderMoveModal() {
  const en = lang === 'en';
  const set = (id, de, enText) => { document.getElementById(id).textContent = en ? enText : de; };
  const url = new URL(APP_MOVE.newUrl);
  set('moveTitle', 'Umzug auf die neue Adresse', 'Moving to the new address');
  document.getElementById('btnMoveClose').setAttribute('aria-label', en ? 'Close' : 'Schließen');
  set('moveIntro',
    `DSCPLN läuft ab jetzt unter ${url.host}. Dein Handy speichert Daten pro Adresse, deshalb nimmst du sie einmal als Datei mit.`,
    `DSCPLN now runs at ${url.host}. Your phone stores data per address, so you take it along once as a file.`);
  const steps = en ? [
    'Save the file. It contains everything on this device, including your progress photos.',
    'Open the new address and add it to your Home Screen, like you did with this app.',
    'Got an account? Sign in there first.',
    'There: Settings → Import data → choose the file.',
    'Check that everything is there. Only then remove the old app.'
  ] : [
    'Sichere die Datei. Sie enthält alles auf diesem Gerät, auch deine Fortschrittsfotos.',
    'Öffne die neue Adresse und leg sie auf den Home-Bildschirm, so wie diese App.',
    'Du hast ein Konto? Melde dich dort zuerst an.',
    'Dort: Einstellungen → Daten importieren → Datei auswählen.',
    'Prüf, ob alles da ist. Entferne erst dann die alte App.'
  ];
  const ol = document.getElementById('moveSteps');
  ol.textContent = '';
  steps.forEach(s => { const li = document.createElement('li'); li.textContent = s; ol.appendChild(li); });
  const pin = !!localStorage.getItem('gymtrack_pics_pin');
  set('moveFileHint',
    'Die Datei ist nicht verschlüsselt. Gib sie niemandem und lösch sie nach dem Umzug.' + (pin ? ' Die Foto-PIN kommt nicht mit, stell sie in der neuen App neu ein.' : ''),
    'The file is not encrypted. Do not share it and delete it after the move.' + (pin ? ' The photo PIN does not come along, set it again in the new app.' : ''));
  const at = Number(localStorage.getItem(MOVE_SAVED_KEY) || 0);
  const when = at ? new Date(at).toLocaleString(en ? 'en-GB' : 'de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
  set('moveStatus',
    at ? `✓ Datei erstellt am ${when}. Prüf kurz, dass du sie in deinen Dateien findest.` : '',
    at ? `✓ File created on ${when}. Check that you can find it in your files.` : '');
  set('btnMoveSave', at ? 'Datei neu sichern' : 'Datei sichern', at ? 'Save file again' : 'Save file');
  const link = document.getElementById('lnkMoveOpen');
  link.href = url.href;
  link.textContent = en ? 'New address ↗' : 'Neue Adresse ↗';
}

async function openMoveModal() {
  if (moveSide() !== 'old') return;
  renderMoveModal();
  openModal('moveModal');
  _moveFile = null;
  const btn = document.getElementById('btnMoveSave');
  btn.disabled = true;
  try { _moveFile = await buildExportFile(); }
  catch (e) { console.error('[Move] export failed:', e && e.message); showToast(t('exportFileError')); }
  finally { btn.disabled = false; }
}

async function saveMoveFile() {
  const file = _moveFile;
  if (!file) { openMoveModal(); return; }
  let done = false;
  // Installed iOS apps handle downloads poorly; the share sheet offers "Save to Files".
  if (_isIos() && navigator.canShare) {
    const shared = { files: [new File([file.blob], file.name, { type: 'application/octet-stream' })] };
    if (navigator.canShare(shared)) {
      try { await navigator.share(shared); done = true; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
  }
  if (!done) _triggerDownload(file.blob, file.name);
  localStorage.setItem(MOVE_SAVED_KEY, String(Date.now()));
  renderMoveNotice();
}
