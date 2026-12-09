# AGENTS.md · Regeln für KI-Agents (Claude Code, Codex, …)

DSCPLN ist eine Trainings-/Mobility-Tracking-PWA: vanilla HTML/CSS/JS ohne Build-Step, gehostet auf GitHub Pages (`main` = live unter https://jali04.github.io/gymtrack/), Backend Supabase (Auth, Postgres mit RLS, Edge Functions). Die App speichert **Gesundheitsdaten** echter Nutzer. Sorgfalt vor Geschwindigkeit.

Der Projektinhaber schreibt Deutsch. Antworten, UI-Texte (über `js/i18n.js`, DE und EN) und Doku auf Deutsch, Code-Kommentare dürfen Englisch sein.

Ausführliche Best Practices: [`docs/best-practices/`](docs/best-practices/README.md), Release-Checkliste: [`00-release-checkliste.md`](docs/best-practices/00-release-checkliste.md).

## Aufbau

| Pfad | Inhalt |
|---|---|
| `index.html` | gesamte App-Shell, alle Seiten und Modals, lädt alle Skripte in fester Reihenfolge |
| `css/styles.css` | alle Styles |
| `js/*.js` | Feature-Module als globale Funktionen (keine ES-Module). Reihenfolge der `<script>`-Tags = Abhängigkeiten |
| `js/db.js` | lokales Datenmodell in `localStorage` (`gymdb`) |
| `js/sync.js` | Sync localStorage ↔ Supabase (`SYNC_MAPPINGS`, `updated_at`-basiert) |
| `js/muscleData.js` | geteilte Muskeldaten, auch von `supabase/functions/mcp/muscles.ts` importiert (beide synchron halten) |
| `sw.js` | Service Worker, Precache-Liste `ASSETS_TO_CACHE` |
| `oauth/consent/` | OAuth-Consent-Seite für den Claude-Connector |
| `supabase/functions/mcp/` | MCP-Server (Claude-Connector), siehe dessen README |
| `supabase/migrations/` | DB-Migrationen; `supabase/schema.sql` = Grundschema |

## Arbeitsablauf

1. **Immer von frischem `origin/main` starten.** Lokale Ordner können weit hinterherhängen.
2. Ein Branch pro Aufgabe, PR nach `main`, Branch nach dem Merge löschen. Nie direkt auf `main` pushen.
3. Jeder PR, der App-Dateien ändert, **bumpt die Version** (eine Minor-Stufe, z. B. 5.44 → 5.45):
   - `CACHE_VERSION` in `sw.js`
   - `CURRENT_VERSION` in `js/app.js`
   - **alle** `?v=`-Query-Strings in `index.html`
   - neue JS-/CSS-Dateien zusätzlich in `ASSETS_TO_CACHE` in `sw.js` eintragen
4. Alles pushen, bevor ein PR als fertig gemeldet wird (der Inhaber merged schnell).
5. PR-Beschreibung: was, warum, wie getestet, und **welche Prod-Schritte nötig sind** (Migration, Function-Deploy, Dashboard-Einstellung).

## Testen

- Kein Build nötig. Lokal `index.html` per `file://` oder kleinem HTTP-Server öffnen und mit Playwright bei **390×844** (Handy) prüfen.
- Keine Konsolenfehler, Kernfluss funktioniert: Workout starten → Satz eintragen → beenden → Historie.
- Edge Functions: `deno check` / `deno lint` (Deno lässt sich per `npm i --prefix /tmp/x deno` installieren).

## Harte Regeln

- **Produktion nur mit ausdrücklichem OK des Inhabers anfassen:** keine Migration, kein Function-Deploy, keine Auth-/Dashboard-Änderung, kein SQL gegen Prod ohne Zustimmung im Chat. Das gilt für jede einzelne Aktion.
- **Nutzerdaten nie zerstören.** `localStorage`-Schema und Supabase-Daten nur additiv ändern; alte Datenformate weiter lesen können (Beispiel: `normalizeMuscleMap` übersetzt Legacy-IDs beim Lesen, ohne gespeicherte Daten umzuschreiben). Neue Felder dürfen fehlen.
- **Nutzertexte nie unescaped in `innerHTML`.** Namen, Notizen, Kategorien, Lebensmittel und alles, was über MCP von Claude kommt, escapen oder `textContent` nutzen.
- **Neue Tabelle = RLS an + Policies** in derselben Migration.
- **Keine Secrets ins Repo.** Nur URL und Anon-Key in `js/config.js` sind erlaubt.
- **Keine neuen Drittanbieter-Skripte, Tracker oder Analytics** ohne Rücksprache (Datenschutz).
- MCP-Tools legen an und ändern, **löschen aber nie**.
- Keine KI-Kosten für Inhaber oder Nutzer: kein eingebauter KI-Coach mit API-Key; Nutzer verbinden ihr eigenes Claude über den MCP-Connector.

## UX-Leitlinien

- Möglichst wenig Scrollen, primäre Aktionen immer erreichbar (sticky Modal-Footer `.modal-sticky-footer`, schwebender „+ Übung"-Button, sticky Workout-Header, Helfer in `js/ux.js`).
- Mobile first, Touch-Ziele mindestens 44 px.

## Bekannte Stolperfallen

- `.page.active`-Animation darf kein bleibendes `transform` hinterlassen (`animation-fill-mode: backwards`), sonst brechen `position: fixed`-Kinder.
- Zusätzliche Felder in `weekStatus` (z. B. `lastPause`, `comeback`, `absences`) müssen `setWeekMode` und den Wochenwechsel überleben.
- Supplements: Zusatzfelder kommen in den `weekdays`-jsonb-Blob (keine Migration nötig).
- `js/muscleData.js` hat absichtlich kein `import`/`export` (wird als `<script>` geladen und von Deno importiert).
- Edge Function `mcp` ist in Prod ein kleiner Stub, der den Handler von jsDelivr auf einen **festen Commit-Hash** gepinnt importiert. Nach Änderungen am MCP-Code: mergen, Hash pinnen, Redeploy nur mit OK.
- Die Edge Function `mcp` läuft ohne Gateway-JWT-Prüfung (`--no-verify-jwt`), weil sie das Token selbst prüft und `401` mit `WWW-Authenticate` liefern muss.
