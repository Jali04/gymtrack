# 04 · Git-Workflow, CI & Tests

> Ziel: `main` ist immer auslieferbar. Jede Änderung wurde automatisch geprüft, bevor sie live geht.

> Dieser Leitfaden beschreibt Web-App und Backend. Für `mobile/` gelten die Tests in [`CLAUDE.md`](../../CLAUDE.md#native-app-mobile), ohne Web-Versionsbump.

## Was schon gut ist

- Ein Branch pro Aufgabe, PR nach `main`, Branch nach Merge löschen.
- Kleine, beschreibende PRs mit Versionsnummer.
- Kein Build-Step: wenig, was kaputtgehen kann.

## Was fehlt

~~Es gibt keine CI~~ **CI ist da** (PR #66): `.github/workflows/ci.yml` mit `node --check`, Versions-/Cache-Check (`tools/check-version.mjs`) und `deno check` + `deno lint`. **Weiter offen:** Branch-Schutz auf `main` und automatische E2E-Tests. Da GitHub Pages `main` sofort ausliefert, ist jeder Merge ein Produktions-Deploy.

## 1. Branch Protection für `main`

Settings → Branches (bzw. Rulesets) → `main`:
- Pull Request erforderlich (kein direkter Push).
- Status-Checks müssen grün sein (sobald CI existiert).
- Force-Push und Löschen verbieten.
- „Require linear history" optional.

Auch als Solo-Entwickler sinnvoll: schützt vor versehentlichem Push und zwingt Agents in den PR-Weg.

## 2. CI mit GitHub Actions (kostenlos für öffentliche Repos)

Vorschlag `.github/workflows/ci.yml`, Schritt für Schritt einführen:

| Job | Was | Warum |
|---|---|---|
| **lint** | `npx eslint js/` mit einfacher Config (`no-undef`, `no-unused-vars`, `eqeqeq`) | fängt Tippfehler und vergessene Variablen |
| **syntax** | `node --check js/*.js` | billigster Schutz gegen kaputte Dateien |
| **version-check** | kleines Skript: `CACHE_VERSION` in `sw.js` == `CURRENT_VERSION` in `js/app.js` == alle `?v=` in `index.html`; jede `js/*.js` steht in `ASSETS_TO_CACHE` | genau die Fehler, die beim Versionsbump passieren |
| **deno** | `deno check` + `deno lint` für `supabase/functions/**` | TypeScript-Fehler im MCP-Server |
| **e2e-smoke** | Playwright: `index.html` laden, keine Konsolenfehler, Workout starten, Satz eintragen, beenden, Historie zeigt es | der wichtigste Nutzerfluss |
| **html** | optional `html-validate` | kaputtes Markup |

Für Dependabot zusätzlich `.github/dependabot.yml` mit `package-ecosystem: github-actions`.

## 3. Teststrategie (Testpyramide, pragmatisch)

Ohne Build-Step und mit globalen Funktionen sind Unit-Tests etwas umständlich, aber machbar:

1. **Reine Logik zuerst testen.** Kandidaten: Volumen-/Muskelberechnung (`getMuscleSets`, `normalizeMuscleMap`), Abwesenheiten (`absences.js`), Wochenwechsel, Einheitenumrechnung kg/lb, Sync-Mapping (`SYNC_MAPPINGS` hin und zurück = identisch). Mit `node --test` und `vm.runInContext`, um die Dateien ohne Module zu laden, oder schrittweise die Logik in kleine Dateien auslagern, die sowohl `globalThis` als auch Tests bedienen (wie schon bei `js/muscleData.js`).
2. **Sync-Tests** sind die wichtigsten: Datenverlust ist der schlimmste Bug einer Tracking-App. Konflikte (zwei Geräte, offline bearbeitet), `updated_at`-Logik, Löschungen.
3. **RLS-Tests** gegen das Dev-Projekt oder lokal (`supabase start`) mit [pgTAP](https://supabase.com/docs/guides/database/testing): User A darf Zeilen von User B weder lesen noch ändern, auch nicht `subscription_tier`.
4. **E2E-Smoke** mit Playwright bei 390×844 (iPhone-Größe), wie es Agents jetzt schon manuell tun, nur automatisiert.
5. **MCP-Tests**: Handler mit gemocktem Supabase-Client aufrufen, besonders Validierung der Schreib-Tools.

Faustregel: **Jeder Bugfix bekommt einen Test, der den Bug vorher gezeigt hätte.**

## 4. PR-Vorlage

`.github/pull_request_template.md`:

```markdown
## Was & warum

## Wie getestet
- [ ] Lokal / Playwright
- [ ] Mobile Viewport

## Checkliste
- [ ] Web-Dateien geändert? → Version gebumpt (sw.js, app.js, index.html ?v=)
- [ ] Neue JS-Datei in sw.js ASSETS_TO_CACHE
- [ ] Keine Nutzertexte unescaped in innerHTML
- [ ] Datenmodell geändert? → Migration + alter localStorage-Stand bleibt lesbar
- [ ] Prod-Schritte nötig (Migration, Function-Deploy)? → unten auflisten
- [ ] Diff auf unbeabsichtigte Löschungen geprüft (große Minus-Blöcke begründet)
```

## 5. Commits

- Aussagekräftige Commit-Messages im Imperativ, gerne [Conventional Commits](https://www.conventionalcommits.org/de/) (`feat:`, `fix:`, `chore:`), dann lässt sich der Changelog fast automatisch erzeugen.
- Squash-Merge für Feature-PRs hält die Historie lesbar.

## 6. Code-Review

### Lehre aus PR #72 (Dezember 2026)
Beim Umbau von „Sichern“ wurden in `js/sync.js` nebenbei die Mappings für `supplements` und `supplement_log` gelöscht. Die Commit-Nachricht erwähnte das nicht, CI war grün, und zwei Releases lang synchronisierten Supplements nicht mehr. Gefunden hat es erst ein Code-Review (behoben in PR #73). Daraus:
- **`tools/check-sync.mjs` läuft in CI.** Jede Tabelle in `LOCAL_DB_KEYS` braucht ein Mapping, oder sie steht mit Begründung in `NOT_SYNCED`. Wer eine Tabelle bewusst aus dem Sync nimmt, muss das dort eintragen, sichtbar im Review.
- **Diff vor dem Merge lesen**, besonders gelöschte Zeilen. „Ganze Datei neu schreiben“ ist die häufigste Ursache solcher Verluste; lieber gezielte Änderungen.
- Bei Sync, Auth, RLS, MCP und Datenformaten nie nur die kleine Prüfung: Es gilt die Stufe „Sensibel“ oder „Groß“ aus [`CLAUDE.md`](../../CLAUDE.md#prüfungen-nach-größe-pflicht).
- Mittelfristig: Round-Trip-Tests je Mapping (siehe Checkliste P1).


Solo ohne Reviewer: vor dem Merge den Diff einmal selbst auf GitHub lesen (man sieht dort Dinge, die im Editor untergehen), oder `/code-review` bzw. `security-review` mit Claude Code laufen lassen, besonders bei Auth, Sync, RLS und MCP.
