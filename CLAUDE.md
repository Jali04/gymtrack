# CLAUDE.md · Verbindliche Regeln für Claude in diesem Repo

DSCPLN ist eine Trainings-/Mobility-Tracking-PWA: vanilla HTML/CSS/JS **ohne Build-Step**, gehostet auf GitHub Pages (`main` = sofort live unter https://jali04.github.io/gymtrack/), Backend Supabase (Auth, Postgres mit RLS, Edge Functions, OAuth-Server für den Claude-Connector). Die App speichert **Gesundheitsdaten echter Nutzer** (Training, Körpergewicht, Maße, Fotos, Ernährung, Krankheitszeiten). Sorgfalt geht vor Tempo.

- Der Inhaber (Jali) schreibt Deutsch: Antworten, PR-Texte, Doku und UI-Texte auf Deutsch (UI immer DE **und** EN über `js/i18n.js` bzw. `lang`). Code-Kommentare dürfen Englisch sein.
- Ausführliche Begründungen und Empfehlungen: [`docs/best-practices/`](docs/best-practices/README.md), offene Punkte: [`00-release-checkliste.md`](docs/best-practices/00-release-checkliste.md).
- Spezialisierte Agents für Reviews und Fachfragen: [`AGENTS.md`](AGENTS.md) bzw. `.claude/agents/`.

---

## 🚫 Niemals

1. **Produktion ohne ausdrückliches OK von Jali ändern.** Das betrifft: SQL/Migrationen gegen das Prod-Projekt (`delftllxvzpkbdarqdpd`), Edge-Function-Deploys, Auth-/Dashboard-Einstellungen, Secrets. Jede Aktion einzeln bestätigen lassen; ein OK gilt nur für das, was benannt wurde. Lesen (Advisors, Logs, `select`) ist erlaubt.
2. **Nutzerdaten zerstören oder umschreiben.** Kein Löschen, kein Massen-Update, kein Umbau gespeicherter Formate in `localStorage` oder Supabase. Alte Formate werden beim **Lesen** übersetzt (Vorbild: `normalizeMuscleMap`), nie in den Daten.
3. **Nutzertexte unescaped ins HTML.** Alles, was von Nutzern, Claude (MCP) oder externen APIs (Open Food Facts) kommt, geht durch `esc()`; Werte in Inline-Handlern durch `jsArg()` (beide in `js/escape.js`). Lieber `textContent` verwenden.
4. **Secrets committen.** Erlaubt sind nur Supabase-URL und Anon-/Publishable-Key in `js/config.js`. Service-Role-Key, DB-Passwort, Signing-Keys: nie ins Repo, nie in Logs.
5. **Neue Tracker, Analytics, Werbe-SDKs oder Drittanbieter-Skripte** ohne Rücksprache einbauen (Datenschutz, Gesundheitsdaten).
6. **KI-Kosten verursachen.** Kein eingebauter KI-Coach mit API-Key, kein Gemini. Nutzer verbinden ihr eigenes Claude über den MCP-Connector (`supabase/functions/mcp`).
7. **Löschfunktionen im MCP-Connector.** Der Connector legt an und ändert, er löscht nie. Konto-Löschung nur über `delete-account` mit Passwort; OAuth-Tokens (Claim `client_id`) dürfen dort nie durch.
8. **Direkt auf `main` pushen**, Force-Push auf fremde Branches, Tests abschalten, um grün zu werden.
9. **Auf einem veralteten Stand arbeiten.** Der lokale PC-Ordner hing schon weit hinter `origin/main`; immer von frischem `origin/main` starten.

## ✅ Immer

### Arbeitsablauf
- Ein Branch pro Aufgabe, PR nach `main`, Branch nach dem Merge löschen. Alles pushen, bevor ein PR als fertig gemeldet wird (Jali merged schnell).
- PR-Beschreibung: **Was & warum · Wie getestet (inkl. Agent-Reviews, siehe unten) · Prod-Schritte** (Migration, Function-Deploy, Dashboard). Keine Prod-Schritte → „Keine“.
- Kleine, fokussierte PRs. Sicherheits-/Datenänderungen in eigene PRs.

### Versionsbump (jeder PR, der App-Dateien ändert)
Eine Minor-Stufe hoch (z. B. 5.46 → 5.47), an **allen** Stellen:
- `CACHE_VERSION` in `sw.js`
- `CURRENT_VERSION` in `js/app.js`
- **alle** `?v=`-Query-Strings in `index.html`
- neue JS-/CSS-Dateien zusätzlich in `ASSETS_TO_CACHE` (`sw.js`) und als `<script>` in `index.html` an der richtigen Stelle (Reihenfolge = Abhängigkeiten; `js/escape.js` zuerst)

Reine Doku-/SQL-/Function-PRs brauchen keinen Bump.

### Datenmodell
- Änderungen **additiv**: neue Felder optional, alte bleiben lesbar. Alte App-Versionen laufen tagelang weiter (Service Worker) und syncen gegen dieselbe DB.
- Jede Schemaänderung als Migration in `supabase/migrations/` (Zeitstempel-Name, idempotent mit `if not exists`), `supabase/schema.sql` angleichen.
- **Neue Tabelle = `enable row level security` + Policies (`using` und `with check` auf `auth.uid()`) in derselben Migration.**
- `security definer`-Funktionen immer mit `set search_path = ''` und voll qualifizierten Namen.
- `profiles.subscription_tier` ist per Trigger geschützt; nur Service Role darf es ändern.
- Zusatzfelder in `weekStatus` (`absences`, `comeback`, `lastPause` …) müssen `setWeekMode` und den Wochenwechsel überleben. Supplement-Extras kommen in den `weekdays`-jsonb-Blob.

### Testen vor dem PR
- `node --check js/*.js`.
- UI mit Playwright bei **390×844** (Handy) prüfen; `file:///…/index.html` funktioniert. Keine Konsolenfehler, Kernfluss: Workout starten → Satz eintragen → beenden → Historie.
- Bei Escaping-/Sicherheitsänderungen einen Test mit bösartigen Namen (`<img src=x onerror=…>`, Kategorie mit `'`) laufen lassen.
- SQL/Migrationen lokal gegen Postgres 16 testen (im Container unter `/usr/lib/postgresql/16/bin`, Supabase-Rollen `anon`/`authenticated`/`service_role` und `auth.uid()` nachbauen).
- Edge Functions: `deno check` + `deno lint` (Deno per `npm i --prefix /tmp/x deno`).
- Im PR ehrlich schreiben, was **nicht** getestet wurde.

### UX
- Mobile first, wenig Scrollen, primäre Aktionen immer erreichbar (sticky Modal-Footer `.modal-sticky-footer`, schwebender „+ Übung“-Button, sticky Workout-Header, Helfer in `js/ux.js`).
- Touch-Ziele ≥ 44 px, Icon-Buttons mit `aria-label`, Information nie nur über Farbe.
- `.page.active`-Animation darf kein bleibendes `transform` hinterlassen (`animation-fill-mode: backwards`), sonst brechen `position: fixed`-Kinder.

### Edge Functions & MCP
- `mcp` läuft ohne Gateway-JWT (`--no-verify-jwt`), weil es das Token selbst prüft und `401` mit `WWW-Authenticate` liefern muss. Alle anderen Functions **mit** JWT-Prüfung.
- `mcp` ist in Prod ein Stub, der den Handler per jsDelivr auf einen **festen Commit-Hash** importiert. Nach Änderungen: mergen, Hash pinnen, Redeploy nur mit OK.
- `js/muscleData.js` ist absichtlich ohne `import`/`export` (App lädt es als `<script>`, Deno importiert es); `supabase/functions/mcp/muscles.ts` spiegelt die JS-Logik, beides synchron halten.
- Schreib-Tools: Eingaben validieren (Länge, Typ, Bereich), Fehler ohne interne Details, nie Gesundheitsdaten loggen.

## Agent-Reviews (Pflicht)

**Ablauf:** Eine Session mit vollem Kontext setzt die Aufgabe um (kein Aufteilen jeder Aufgabe auf Agents im Voraus; das kostet Kontext und Tokens und führt zu widersprüchlichen Änderungen). **Bevor der PR als fertig gemeldet wird**, prüfen die passenden Agents aus `.claude/agents/` den fertigen Diff:

1. Für jeden Bereich, den der Diff berührt (Tabelle unten), den Agent starten. Mehrere Bereiche = mehrere Agents, gern parallel. `qa-engineer` bei jedem PR mit App-Code, `release-manager` bei jedem PR mit Prod-Schritten oder Versionsbump.
2. Befunde beheben oder begründet ablehnen.
3. In der PR-Beschreibung unter **Wie getestet** je Agent eine Zeile: Agent · Urteil · was geändert/abgelehnt wurde.
4. Reine Doku-PRs ohne Regel-, Datenschutz- oder Rechtstext-Bezug brauchen kein Review; das im PR so vermerken.

Diese Regel ist eine ausdrückliche Anweisung des Inhabers, Agents zu verwenden. Für Fachfragen (Training, Ernährung, Architektur) kann der passende Agent auch **vor** der Umsetzung befragt werden.

| Änderung betrifft | Agent |
|---|---|
| Auth, RLS, Escaping, Secrets, MCP/OAuth, Edge Functions | `security-reviewer` |
| neue Datenarten, Export/Löschung, Drittanbieter, Texte zu Datenschutz | `privacy-officer` |
| Schema, Migrationen, Sync, localStorage-Format | `database-engineer` |
| UI, Modals, Formulare, Barrierefreiheit | `frontend-ux` |
| Tests, Playwright, Bugfixes | `qa-engineer` |
| Versionen, Service Worker, Deploy, CI, Prod-Schritte | `release-manager` |
| Struktur, große Dateien, Refactorings | `architect` |
| Native Apps, App Stores | `mobile-release` |
| Trainingsinhalte, Muskeln, Progression, Coach-Tipps | `personal-trainer` |
| Ernährung, Kalorien/Makros, Supplements | `nutritionist` |
