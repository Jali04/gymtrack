# DSCPLN · Best-Practice-Leitfäden

Diese Leitfäden beschreiben, wie DSCPLN sicher, datenschutzkonform und wartbar veröffentlicht und betrieben wird. Jeder Leitfaden ist konkret auf dieses Repo bezogen: **was schon gut ist**, **was fehlt**, **wie man es behebt**.

Sie ersetzen keine Rechtsberatung. Bei Datenschutz und Recht sind sie eine Checkliste, keine fertigen Texte.

## Start hier

🤖 Für KI-Agents: verbindliche Regeln in [`CLAUDE.md`](../../CLAUDE.md), spezialisierte Agents in [`AGENTS.md`](../../AGENTS.md).

👉 **[00 · Checkliste vor dem Release](00-release-checkliste.md)**: alle Punkte priorisiert (P0/P1/P2) an einer Stelle.

## Leitfäden

| # | Thema | Worum es geht | Dringendster Punkt |
|---|---|---|---|
| 01 | [Security](01-security.md) | RLS, XSS, Secrets, Auth, OAuth/MCP, Abhängigkeiten | Nutzertexte in `innerHTML` escapen |
| 02 | [Datenschutz & DSGVO](02-datenschutz-dsgvo.md) | Gesundheitsdaten (Art. 9), Einwilligung, Löschen, Export | Konto-Löschung + Einwilligung + Datenschutzerklärung |
| 03 | [Umgebungen: Prod/Dev](03-umgebungen-prod-dev.md) | Zweites Supabase-Projekt, Config, Domain | Prod und Dev trennen |
| 04 | [Git-Workflow, CI & Tests](04-git-workflow-ci-tests.md) | Branch-Schutz, GitHub Actions, Teststrategie | Branch Protection + minimale CI |
| 05 | [Releases & Versionierung](05-releases-versionierung.md) | Versionsschema, Changelog, SW-Updates, Rollback | Eine Versionsquelle + CI-Check |
| 06 | [Datenbank: Migrationen & Backups](06-datenbank-migrationen-backups.md) | Supabase CLI, Expand/Contract, Backups testen | Pro-Plan + getestetes Backup |
| 07 | [Monitoring, Logging & Incidents](07-monitoring-logging-incidents.md) | Fehler sammeln, Uptime, 72-h-Meldepflicht, Support | Frontend-Fehler-Monitoring |
| 08 | [Performance & Offline](08-performance-offline.md) | Ladezeit, localStorage-Limits, Sync, Service Worker | Speicherlimit abfangen |
| 09 | [Accessibility](09-accessibility.md) | WCAG 2.2 AA, Screenreader, Kontrast, Touch-Ziele | Labels für Icon-Buttons, Modal-Fokus |
| 10 | [Native Apps & App Stores](10-native-apps-app-stores.md) | React Native in `mobile/`, Apple/Google-Anforderungen | Herzstück bauen, Dev/Prod trennen |
| 11 | [Rechtliches](11-rechtliches.md) | Impressum, AGB, Medizin-Abgrenzung, Lizenzen, Marke | Impressum + Repo-Lizenz |
| 12 | [Code-Qualität & Architektur](12-code-qualitaet-architektur.md) | Struktur ohne Rewrite, Typen, Doku, ADRs | Escape-Helfer, Logik von UI trennen |

## Grundprinzipien

1. **Nutzerdaten sind heilig.** Lieber ein Feature später als ein Datenverlust oder Leck. Gesundheitsdaten verdienen die höchste Sorgfalt.
2. **Prod wird nie zum Experimentieren benutzt.** Erst lokal/Dev, dann Prod.
3. **Alles, was Prod verändert, steht im Repo** (Code, Migrationen, Function-Code) oder in einer Checkliste (Dashboard-Einstellungen).
4. **Automatisieren, was man vergisst** (Versionsbump, Checks, Backups).
5. **Datensparsam:** nur erheben, was die App wirklich braucht; kein Tracking.
6. **Transparent:** Nutzer wissen, wo ihre Daten liegen, und können sie mitnehmen oder löschen.
7. **Schrittweise statt Rewrite.** Die native App entsteht Bereich für Bereich, die Web-App läuft weiter. Jede Änderung hinterlässt den Code ein bisschen besser.

## Pflege

Wenn ein Punkt umgesetzt ist, im jeweiligen Leitfaden und in der Checkliste aktualisieren. Externe Regeln (App-Store-Richtlinien, Supabase-Pläne, Gesetze) ändern sich; die Angaben haben den Stand Dezember 2026 und sollten vor dem Launch noch einmal gegengeprüft werden.

### Quellen (Auswahl)
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Backups](https://supabase.com/docs/guides/platform/backups) · [Projekt-Pausierung](https://supabase.com/docs/guides/platform/free-project-pausing) · [Pricing](https://supabase.com/pricing) · [Database Testing](https://supabase.com/docs/guides/database/testing)
- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [5.1.1(v) Account Deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
- [Google Play: Testanforderungen für neue private Entwicklerkonten](https://support.google.com/googleplay/android-developer/answer/14151465)
- [OWASP Cheat Sheet: XSS Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [DSGVO-Volltext](https://dsgvo-gesetz.de/)
