# DSCPLN

Trainings- und Mobility-Tracker als Progressive Web App: Workouts, Vorlagen und Programme, Muskelvolumen, Körpergewicht und Maße, Ernährung, Supplements, Abwesenheiten und Wiedereinstieg. Optional verbinden Nutzer ihr eigenes Claude über einen MCP-Connector.

**Live:** https://jali04.github.io/gymtrack/ (Branch `main` wird sofort über GitHub Pages ausgeliefert)

## Aufbau

- **Web-App:** vanilla HTML/CSS/JS ohne Build-Step (`index.html`, `css/`, `js/`), Service Worker `sw.js` für Offline-Betrieb, Schriften lokal in `fonts/`.
- **Native App (im Aufbau):** `mobile/`, React Native mit Expo und TypeScript, iPhone zuerst, Android danach. Regeln in [`CLAUDE.md`](CLAUDE.md#native-app-mobile), Entscheidungen in [`docs/native-app-entscheidungen.md`](docs/native-app-entscheidungen.md).
- **Backend:** Supabase (Auth, Postgres mit RLS, Edge Functions). Schema in `supabase/schema.sql`, Änderungen als Migrationen in `supabase/migrations/`.
- **Edge Functions:** `supabase/functions/mcp` (Claude-Connector, OAuth) und `supabase/functions/delete-account` (Konto löschen).
- **OAuth-Zustimmungsseite:** `oauth/consent/`.

## Lokal starten

Kein Build nötig. `index.html` direkt im Browser öffnen oder einen statischen Server im Repo-Ordner starten, zum Beispiel `python3 -m http.server`.

## Prüfen

```sh
for f in js/*.js sw.js; do node --check "$f"; done
node tools/check-version.mjs          # Version überall gleich, Assets im SW-Cache
node tools/check-sync.mjs             # keine Tabelle still aus dem Sync gefallen
deno check supabase/functions/*/index.ts && deno lint supabase/functions
```

Dieselben Prüfungen laufen in GitHub Actions bei jedem PR (`.github/workflows/ci.yml`).

## Mitarbeiten

Verbindliche Regeln stehen in [`CLAUDE.md`](CLAUDE.md), Hintergründe und die Release-Checkliste in [`docs/best-practices/`](docs/best-practices/README.md). Kurz: ein Branch pro Aufgabe, PR nach `main`, Versionsbump bei Änderungen an der Web-App, nichts an Produktion ohne ausdrückliches OK.

## Lizenz

Proprietär, alle Rechte vorbehalten, siehe [`LICENSE`](LICENSE). Drittanbieter-Lizenzen in [`LICENSES/`](LICENSES/).
