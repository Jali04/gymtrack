/* =============================================
   GYMTRACK / DSCPLN — Claude Connector
   Replaces the old in-app AI coach. Users add the DSCPLN MCP server
   (Supabase edge function "mcp") as a custom connector in their own
   Claude account; Claude then reads their data with their permission.
   ============================================= */

const CLAUDE_CONNECTORS_URL = 'https://claude.ai/customize/connectors';
const CLAUDE_NEW_CHAT_URL   = 'https://claude.ai/new';

function _ccEn() { return (typeof lang !== 'undefined' && lang === 'en'); }

function getClaudeConnectorUrl() {
  if (typeof SUPABASE_CONFIG === 'undefined' || !SUPABASE_CONFIG.url) return '';
  return SUPABASE_CONFIG.url.replace(/\/$/, '') + '/functions/v1/mcp';
}

// Opens a new Claude chat with the prompt filled in. The hint at the end makes
// Claude use the DSCPLN connector instead of answering without the data.
// The prompt is also copied, in case Claude (e.g. the mobile app) does not
// take it over from the link.
function askClaude(prompt) {
  const hint = _ccEn()
    ? '\n\n(Use my DSCPLN connector for my data.)'
    : '\n\n(Nutze meinen DSCPLN-Connector für meine Daten.)';
  const full = prompt + hint;
  const url = CLAUDE_NEW_CHAT_URL + '?q=' + encodeURIComponent(full);
  // Open synchronously (popup blockers), copy in the background.
  const win = window.open(url, '_blank');
  if (win) { try { win.opener = null; } catch (_) {} }
  else window.location.href = url; // popup blocked: open in the same tab
  try { navigator.clipboard && navigator.clipboard.writeText(full).catch(() => {}); } catch (_) {}
}

function sendClaudePrompt() {
  const input = document.getElementById('claudePromptInput');
  const text = input ? input.value.trim() : '';
  if (!text) { if (input) input.focus(); return; }
  askClaude(text);
}

function updateClaudeSendState() {
  const input = document.getElementById('claudePromptInput');
  const btn = document.getElementById('btnClaudeSend');
  if (btn) btn.disabled = !(input && input.value.trim());
}

function markClaudeConnected() {
  localStorage.setItem('dscpln_claude_connected', '1');
  const d = document.getElementById('claudeSetup');
  if (d) d.open = false;
  if (typeof showToast === 'function') showToast(_ccEn() ? 'Great, just ask away!' : 'Super, frag einfach los!');
}

function _claudePrompts() {
  const en = _ccEn();
  return en ? [
    { label: '📅 Weekly review', text: 'Review my training of the last 7 days: what went well, what should I change next week?' },
    { label: '📈 Progress check', text: 'How are my main lifts developing over the last 3 months? Where am I stalling?' },
    { label: '🗓️ New plan', text: 'Build me a new training plan based on my history, my active program and my weekly goal.' },
    { label: '🔁 Comeback', text: 'I have not trained for a while. Plan easy warm-up sessions so I can ease back in safely.' },
    { label: '💊 Supplements', text: 'Look at my supplement stack and intake. Is anything missing, redundant or running low?' },
    { label: '🥗 Nutrition', text: 'Compare my nutrition of the last 7 days with my goals and my weight trend. What should I adjust?' },
  ] : [
    { label: '📅 Wochenrückblick', text: 'Schau dir mein Training der letzten 7 Tage an: Was lief gut, was sollte ich nächste Woche ändern?' },
    { label: '📈 Fortschritt', text: 'Wie entwickeln sich meine Hauptübungen in den letzten 3 Monaten? Wo stagniere ich?' },
    { label: '🗓️ Neuer Plan', text: 'Erstell mir einen neuen Trainingsplan auf Basis meiner Historie, meines aktiven Plans und meines Wochenziels.' },
    { label: '🔁 Wiedereinstieg', text: 'Ich habe eine Weile nicht trainiert. Plan mir leichte Aufwärm-Einheiten, damit ich sicher wieder einsteige.' },
    { label: '💊 Supplements', text: 'Schau dir meine Supplements und die Einnahme an. Fehlt etwas, ist etwas doppelt oder geht etwas bald aus?' },
    { label: '🥗 Ernährung', text: 'Vergleich meine Ernährung der letzten 7 Tage mit meinen Zielen und meinem Gewichtsverlauf. Was sollte ich anpassen?' },
  ];
}

function renderClaudeConnect() {
  const en = _ccEn();
  const set = (id, de, enTxt) => { const el = document.getElementById(id); if (el) el.textContent = en ? enTxt : de; };

  set('lblClaudeTitle', 'Claude fragen', 'Ask Claude');
  set('btnClaudeSend', 'An Claude senden ↗', 'Send to Claude ↗');
  set('lblClaudeNote',
    'Claude öffnet sich mit deiner Frage und liest dafür deine DSCPLN-Daten. Mit dem Senden oder Antippen einer Schnellfrage willigst du ausdrücklich ein, dass die Frage samt Gesundheitsangaben darin an Anthropic in den USA geht. Dort ist der Datenschutz möglicherweise schwächer als in der EU. Die Frage wird auch kopiert, falls sie dort nicht schon drinsteht.',
    'Claude opens with your question and reads your DSCPLN data for it. By sending or tapping a quick question, you explicitly consent to the question, including any health details in it, going to Anthropic in the USA. Data protection there may be weaker than in the EU. The question is also copied in case it is not filled in there.');
  set('lblClaudeIdeas', 'Schnellfragen', 'Quick questions');
  set('lblClaudeSetupSummary', 'Noch nicht verbunden? Einmal einrichten (2 Minuten)', 'Not connected yet? One-time setup (2 minutes)');
  set('lblClaudeIntro',
    'Damit Claude deine Daten sieht, verbindest du DSCPLN einmal als Connector in Claude. Du brauchst nur ein Claude-Konto, das kostenlose reicht. Es kostet weder dich noch die App etwas.',
    'So Claude can see your data, connect DSCPLN once as a connector in Claude. All you need is a Claude account, the free one works. It costs nothing, neither for you nor for the app.');
  set('lblClaudeUrl', 'Connector-URL', 'Connector URL');
  set('btnClaudeCopy', 'Kopieren', 'Copy');
  set('lblClaudeStepsTitle', "So geht's", 'How it works');
  set('btnClaudeOpenSettings', 'Claude-Connectors öffnen ↗', 'Open Claude connectors ↗');
  set('btnClaudeMarkConnected', '✓ Ich habe Claude verbunden', '✓ I have connected Claude');
  set('lblClaudeGrants', 'Verbundene Apps', 'Connected apps');

  const promptInput = document.getElementById('claudePromptInput');
  if (promptInput) promptInput.setAttribute('aria-label', en ? 'Your question to Claude' : 'Deine Frage an Claude');
  if (promptInput) promptInput.placeholder = en
    ? 'What do you want to know? For example: How was my training week?'
    : 'Was willst du wissen? Zum Beispiel: Wie war meine Trainingswoche?';
  updateClaudeSendState();

  const setup = document.getElementById('claudeSetup');
  if (setup && !setup.dataset.init) {
    setup.open = localStorage.getItem('dscpln_claude_connected') !== '1';
    setup.dataset.init = '1';
  }

  const urlInput = document.getElementById('claudeConnectorUrl');
  if (urlInput) urlInput.value = getClaudeConnectorUrl();

  const steps = en ? [
    'Copy the connector URL above.',
    'In Claude open <strong>Customize → Connectors</strong> and tap <strong>Add custom connector</strong>.',
    'Name it <strong>DSCPLN</strong>, paste the URL and add it.',
    'Tap <strong>Connect</strong>, sign in with your DSCPLN account and tap <strong>Allow</strong>.',
    'Done. Ask your questions here or in any Claude chat.',
  ] : [
    'Kopier oben die Connector-URL.',
    'Öffne in Claude <strong>Anpassen → Connectors</strong> und tippe auf <strong>Eigenen Connector hinzufügen</strong>.',
    'Gib als Namen <strong>DSCPLN</strong> ein, füg die URL ein und bestätige.',
    'Tippe auf <strong>Verbinden</strong>, melde dich mit deinem DSCPLN-Konto an und tippe auf <strong>Erlauben</strong>.',
    'Fertig. Stell deine Fragen hier oder in jedem Claude-Chat.',
  ];
  const ol = document.getElementById('claudeSteps');
  if (ol) ol.innerHTML = steps.map(s => `<li>${s}</li>`).join('');

  const box = document.getElementById('claudePrompts');
  if (box) {
    box.innerHTML = '';
    _claudePrompts().forEach(p => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'claude-prompt-chip';
      b.textContent = p.label;
      b.title = p.text;
      b.onclick = () => askClaude(p.text);
      box.appendChild(b);
    });
  }

  _renderClaudeLoginHint();
  _renderClaudeGrants();
}

async function _getClaudeSession() {
  if (!window.supabaseClient) return null;
  try {
    const { data } = await window.supabaseClient.auth.getSession();
    return data && data.session ? data.session : null;
  } catch (_) { return null; }
}

async function _renderClaudeLoginHint() {
  const el = document.getElementById('claudeLoginHint');
  if (!el) return;
  const session = await _getClaudeSession();
  if (session) { el.style.display = 'none'; return; }
  const en = _ccEn();
  el.innerHTML = (en
    ? 'Claude can only see data that is synced to your DSCPLN account.'
    : 'Claude sieht nur Daten, die mit deinem DSCPLN-Konto synchronisiert sind.')
    + ` <button type="button" class="claude-inline-btn" onclick="closeModal('aiCoachModal'); if (typeof openAuthModal === 'function') openAuthModal();">${en ? 'Sign in now' : 'Jetzt anmelden'}</button>`;
  el.style.display = 'block';
}

// Lists apps the user has allowed (OAuth grants) so they can disconnect them.
async function _renderClaudeGrants() {
  const box = document.getElementById('claudeGrantsBox');
  const list = document.getElementById('claudeGrantsList');
  if (!box || !list) return;
  const oauth = window.supabaseClient && window.supabaseClient.auth && window.supabaseClient.auth.oauth;
  const session = await _getClaudeSession();
  if (!session || !oauth || typeof oauth.listGrants !== 'function') { box.style.display = 'none'; return; }
  let grants = [];
  try {
    const { data, error } = await oauth.listGrants();
    if (error) throw error;
    grants = data || [];
  } catch (_) { box.style.display = 'none'; return; }
  if (!grants.length) { box.style.display = 'none'; return; }

  const en = _ccEn();
  list.innerHTML = '';
  grants.forEach(g => {
    const row = document.createElement('div');
    row.className = 'claude-grant-row';
    const name = document.createElement('span');
    name.textContent = (g.client && g.client.name) || 'App';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-danger btn-sm';
    btn.style.marginTop = '0';
    btn.textContent = en ? 'Disconnect' : 'Trennen';
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const { error } = await oauth.revokeGrant({ clientId: g.client.id });
        if (error) throw error;
        if (typeof showToast === 'function') showToast(en ? 'Disconnected' : 'Verbindung getrennt');
      } catch (e) {
        if (typeof showToast === 'function') showToast((en ? 'Failed: ' : 'Fehlgeschlagen: ') + (e.message || e));
      }
      _renderClaudeGrants();
    };
    row.appendChild(name);
    row.appendChild(btn);
    list.appendChild(row);
  });
  box.style.display = 'block';
}

async function copyClaudeConnectorUrl() {
  const url = getClaudeConnectorUrl();
  const en = _ccEn();
  try {
    await navigator.clipboard.writeText(url);
  } catch (_) {
    const input = document.getElementById('claudeConnectorUrl');
    if (input) { input.select(); document.execCommand && document.execCommand('copy'); }
  }
  if (typeof showToast === 'function') showToast(en ? 'URL copied' : 'URL kopiert');
}

function openClaudeConnectorSettings() {
  window.open(CLAUDE_CONNECTORS_URL, '_blank', 'noopener');
}

// Kept under the old name: the header button, the guide and other modules call it.
function openAiCoach() {
  if (typeof openModal === 'function') openModal('aiCoachModal');
  const input = document.getElementById('claudePromptInput');
  if (input) {
    // A filled-in question must not come up again the next time; an own draft stays.
    if (input.value === _ccPrefilled) input.value = _ccDraft;
    _ccPrefilled = null;
    input.rows = 4;
  }
  renderClaudeConnect();
  const title = document.getElementById('lblClaudeTitle');
  if (title) title.focus({ preventScroll: true }); // for screen readers; not the field, that opens the keyboard
}

// Opens the prompt window with a question filled in. Questions built from the
// person's entries go this way: they can contain health data, so they are read
// first and only leave the device with "Send to Claude".
let _ccPrefilled = null;
let _ccDraft = '';
function openClaudeWith(prompt) {
  openAiCoach();
  const input = document.getElementById('claudePromptInput');
  if (!input) return;
  _ccDraft = input.value; // comes back the next time the window is opened
  input.value = _ccPrefilled = prompt;
  input.rows = 7;
  input.scrollTop = 0;
  updateClaudeSendState();
}

function askCoachAboutNutrition() {
  openClaudeWith(_ccEn()
    ? 'Analyse my nutrition and meal plan against my goals and weight trend, and suggest a better plan.'
    : 'Analysier meine Ernährung und meinen Ernährungsplan im Vergleich zu meinen Zielen und meinem Gewichtsverlauf und schlag mir einen besseren Plan vor.');
}

window.openAiCoach = openAiCoach;
window.askClaude = askClaude;
window.openClaudeWith = openClaudeWith;
window.askCoachAboutNutrition = askCoachAboutNutrition;
window.copyClaudeConnectorUrl = copyClaudeConnectorUrl;
window.openClaudeConnectorSettings = openClaudeConnectorSettings;
window.renderClaudeConnect = renderClaudeConnect;
window.sendClaudePrompt = sendClaudePrompt;
window.updateClaudeSendState = updateClaudeSendState;
window.markClaudeConnected = markClaudeConnected;
