# 00 · Checkliste vor dem öffentlichen Release

Priorisiert. **P0 = vor dem Launch Pflicht**, P1 = in den ersten Wochen danach, P2 = mittelfristig. Details stehen jeweils im verlinkten Leitfaden.

Stand: Dezember 2026 (v5.49). Abhaken per PR, wenn erledigt.

## P0 · Blocker vor dem Launch

### Sicherheit
- [x] Stored-XSS schließen: `esc()`-Helfer, alle Nutzertexte in `innerHTML` escapen ([01](01-security.md#-1-stored-xss-durch-innerhtml-mit-nutzertexten))
- [x] `subscription_tier` gegen Selbständerung schützen ([01](01-security.md))
- [x] `handle_new_user()` mit `set search_path = ''` ([01](01-security.md))
- [ ] Supabase Security Advisor ohne offene Warnungen · 0028/0029 behoben (PR #67), offen nur noch Leaked-Password-Schutz (braucht Supabase Pro)
- [ ] RLS mit zwei Testaccounts geprüft (A sieht/ändert nichts von B)
- [ ] `ai-proxy`-Function und `GEMINI_API_KEY` gelöscht
- [ ] Auth-Härtung: Leaked-Password-Schutz, Mindestlänge, CAPTCHA, eigener SMTP, Redirect-URLs exakt
- [ ] GitHub Secret Scanning + Push Protection an

### Datenschutz & Recht
- [ ] Datenschutzerklärung (in App + Web, ohne Login erreichbar) ([02](02-datenschutz-dsgvo.md)) · Entwurf in `legal/datenschutz.html`, Platzhalter offen
- [ ] Impressum ([11](11-rechtliches.md)) · Entwurf in `legal/impressum.html`, Name/Anschrift/E-Mail offen
- [x] Ausdrückliche Einwilligung für Gesundheitsdaten beim Aktivieren des Cloud-Syncs, gespeichert mit Datum/Version (Auth-Metadaten, `HEALTH_CONSENT_VERSION` in `js/auth.js`, inkl. Bestätigung 18+)
- [x] „Konto und alle Daten löschen" in der App + Web-Lösch-URL (`legal/konto-loeschen.html`)
- [x] Google Fonts lokal hosten
- [ ] Supabase-DPA abgeschlossen, Region geprüft
- [x] Hinweis „kein medizinischer Rat" bei Comeback/Krankheit/Coach
- [x] Repo-Lizenz bewusst entschieden (`LICENSE` oder „proprietär")

### Betrieb
- [ ] Prod- und Dev-Supabase-Projekt getrennt, Config umgebungsabhängig, DEV-Badge ([03](03-umgebungen-prod-dev.md))
- [ ] Prod auf Supabase Pro (keine Pausierung, tägliche Backups) ([06](06-datenbank-migrationen-backups.md))
- [ ] Ein Backup testweise zurückgespielt
- [ ] Prod-Schema == Migrationen im Repo (`supabase db diff` leer)
- [ ] Branch Protection auf `main` + minimale CI (Syntax, Versions-Check, Deno-Check) · CI ist da (`.github/workflows/ci.yml`), Branch Protection fehlt noch ([04](04-git-workflow-ci-tests.md))
- [ ] Frontend-Fehler-Monitoring (Sentry EU oder eigene Tabelle) ([07](07-monitoring-logging-incidents.md))
- [ ] Uptime-Monitor für Frontend, Auth, MCP
- [ ] Support-E-Mail-Adresse eingerichtet und in App/Impressum
- [ ] Eigene Domain (vor dem Launch, weil sie localStorage/SW-Origin ändert)

## P1 · Erste Wochen nach Launch
- [ ] CDN-Skripte ins Repo (`vendor/`) oder mit SRI ([01](01-security.md))
- [ ] Content-Security-Policy per `<meta>`
- [ ] E2E-Smoke-Test (Playwright) in CI, Sync-Tests für Konflikte/Löschungen
- [ ] Update-Banner statt sofortigem `skipWaiting()` ([05](05-releases-versionierung.md))
- [ ] `CHANGELOG.md`, Git-Tags pro Release, Versions-Bump-Skript
- [ ] Offsite-Backup (verschlüsselter `pg_dump` per Action)
- [x] `QuotaExceededError` abfangen, `navigator.storage.persist()` ([08](08-performance-offline.md))
- [ ] Accessibility-Basics: `aria-label` an Icon-Buttons, Modal-Fokus, Kontrast, reduced motion ([09](09-accessibility.md))
- [ ] Lighthouse-Messung, `defer` für Skripte, Lazy-Loading von Scanner/Konfetti
- [ ] `SECURITY.md` + `security.txt`
- [ ] Open-Source-Lizenzen-Seite in der App, Open-Food-Facts-Quellenangabe
- [ ] VVT und kurze DSFA angelegt (privat)
- [x] Root-`README.md`

## P2 · Mittelfristig
- [ ] localStorage → IndexedDB, Fotos als Blob / privater Storage-Bucket
- [ ] `db.schemaVersion` + lokale Migrationskette
- [ ] Soft Delete für Workouts
- [ ] RLS-Policies auf `(select auth.uid())` umstellen
- [ ] MCP: Eingabevalidierung verschärfen, Rate Limit pro Nutzer
- [ ] ES-Module, `// @ts-check`, ESLint/Prettier, `workout.js` aufteilen ([12](12-code-qualitaet-architektur.md))
- [ ] Capacitor-App mit nativen Mehrwerten (Timer-Notifications, Health) ([10](10-native-apps-app-stores.md))
- [ ] Google-Play-Testphase (12 Tester, 14 Tage) früh starten
- [ ] Marke „DSCPLN" prüfen/anmelden
- [ ] MFA optional anbieten

## Kurz vor jedem Release (wiederkehrend)
- [ ] CI grün, Version an allen Stellen gleich, Changelog
- [ ] Prod-Schritte (Migration, Function-Deploy, Dashboard-Einstellung) zuerst in Dev getestet
- [ ] Nach dem Merge: Prod öffnen, harter Reload, Login → Workout → Sync prüfen
- [ ] 30 Minuten Fehler-Monitoring beobachten
