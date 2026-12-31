# 00 · Checkliste vor dem öffentlichen Release

Priorisiert. **P0 = vor dem Launch Pflicht**, P1 = in den ersten Wochen danach, P2 = mittelfristig. Details stehen jeweils im verlinkten Leitfaden.

Stand: 12. Dezember 2026 (v5.53). Abhaken per PR, wenn erledigt.

## P0 · Blocker vor dem Launch

### Sicherheit
- [x] Stored-XSS schließen: `esc()`-Helfer, alle Nutzertexte in `innerHTML` escapen ([01](01-security.md#-1-stored-xss-durch-innerhtml-mit-nutzertexten))
- [x] `subscription_tier` gegen Selbständerung schützen ([01](01-security.md))
- [x] `handle_new_user()` mit `set search_path = ''` ([01](01-security.md))
- [ ] Supabase Security Advisor ohne offene Warnungen · 0028/0029 behoben (PR #67), offen nur noch Leaked-Password-Schutz (braucht Supabase Pro)
- [ ] RLS mit zwei Testaccounts geprüft (A sieht/ändert nichts von B)
- [x] `ai-proxy`-Function und `GEMINI_API_KEY` gelöscht (Jali, 2026-12-12)
- [ ] Auth-Härtung: Leaked-Password-Schutz, Mindestlänge, CAPTCHA, eigener SMTP, Redirect-URLs exakt
- [ ] GitHub Secret Scanning + Push Protection an
- [x] MCP-Connector prüft die Einwilligung (ohne `consent_health_version` → `403`), OAuth-Zustimmungsseite nennt die Übermittlung von Gesundheitsdaten an Anthropic ([02](02-datenschutz-dsgvo.md))
- [x] Passwort vergessen (Reset per E-Mail) und Passwort ändern (PR #71)
- [ ] Passwort-Reset-Seite in den Supabase-Redirect-URLs eingetragen und mit echtem Postfach getestet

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
- [ ] Prod- und Dev-Supabase-Projekt getrennt, Config umgebungsabhängig, DEV-Badge ([03](03-umgebungen-prod-dev.md)) · für die native App erledigt, die Web-App kennt nur Prod
- [ ] Prod auf Supabase Pro (keine Pausierung, tägliche Backups) ([06](06-datenbank-migrationen-backups.md))
- [x] Manuelles Backup in der App („Jetzt sichern“, Gerät + Cloud, ehrliche Anzeige) (PR #70/#72)
- [ ] Ein Backup testweise zurückgespielt (App-Backup **und** Supabase-Backup)
- [ ] Prod-Schema == Migrationen im Repo (`supabase db diff` leer) · Ernährungstabellen fehlten in `schema.sql`, am 2026-12-12 nachgetragen und mit Prod abgeglichen
- [x] CI prüft, dass keine Tabelle still aus dem Sync fällt (`tools/check-sync.mjs`, Lehre aus PR #72)
- [ ] Branch Protection auf `main` + minimale CI (Syntax, Versions-Check, Deno-Check) · CI ist da (`.github/workflows/ci.yml`), Branch Protection fehlt noch ([04](04-git-workflow-ci-tests.md))
- [ ] Frontend-Fehler-Monitoring (Sentry EU oder eigene Tabelle) ([07](07-monitoring-logging-incidents.md))
- [ ] Uptime-Monitor für Frontend, Auth, MCP
- [ ] Support-E-Mail-Adresse eingerichtet und in App/Impressum
- [ ] Eigene Domain (vor dem Launch, weil sie localStorage/SW-Origin ändert) · Ablauf und Datenmitnahme vorbereitet: [Umzugsplan](../umzug-domain.md)

## P1 · Erste Wochen nach Launch
- [ ] Round-Trip-Tests für jedes Sync-Mapping (`toDb` → `toLocal` ergibt dasselbe Objekt) in CI
- [ ] Vor der nächsten Einwilligungsversion: Web-App und Connector auf „gleich oder neuer“ umstellen, heute prüfen sie auf exakt gleiche Version
- [ ] `consent_log`-Tabelle (insert-only) als revisionssicherer Einwilligungsnachweis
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
- [x] Open-Source-Lizenzen-Seite in der App (`mobile/scripts/licenses.mjs` schreibt sie, ein Test prüft die direkten Abhängigkeiten, vor jedem Store-Build neu laufen lassen; auch die Körperkarte `body-muscles`, siehe `LICENSES/`), Open-Food-Facts-Quellenangabe
- [ ] VVT und kurze DSFA angelegt (privat)
- [x] Root-`README.md`

## P2 · Mittelfristig
- [ ] localStorage → IndexedDB, Fotos als Blob / privater Storage-Bucket
- [ ] `db.schemaVersion` + lokale Migrationskette
- [ ] Soft Delete für Workouts
- [x] RLS-Policies auf `(select auth.uid())` umstellen
- [ ] MCP: Eingabevalidierung verschärfen, Rate Limit pro Nutzer
- [ ] ES-Module, `// @ts-check`, ESLint/Prettier, `workout.js` aufteilen ([12](12-code-qualitaet-architektur.md))
- [ ] Marke „DSCPLN" prüfen/anmelden
- [ ] MFA optional anbieten

## Native App (React Native, `mobile/`)
Reihenfolge und Hintergrund: [10](10-native-apps-app-stores.md). Kosten und Uploads nur mit OK von Jali.
- [x] Herzstück gebaut: Anmelden, Workout starten, Sätze eintragen, Pausentimer mit Mitteilung (PR #83, #85)
- [x] Supabase-Dev-Projekt angelegt, Dev-Build lehnt Prod ab ([03](03-umgebungen-prod-dev.md))
- [x] iOS-Build und Kernfluss im Simulator laufen in GitHub Actions
- [ ] Auf Jalis iPhone getestet (Mitteilung bei gesperrtem Handy, Haptik, Offline; Fortschrittsfotos: Kamera, Face ID samt Code, Abdeckung im App-Umschalter, Teilen ohne „Bild sichern“)
- [ ] Weitere Bereiche: je Bereich Agent-Prüfung der alten Version → Vorschlagsliste → Entscheidung → Bau
- [ ] Endgültige App-ID/Bundle-ID festgelegt
- [ ] Entwicklerkonto privat oder als Organisation: Store-Regeln für Health-Apps geklärt ([10](10-native-apps-app-stores.md))
- [x] Entschieden: lokale Daten kommen nicht in Geräte-Backups; dafür vor dem Release ein Export für Nutzer ohne Konto
- [ ] Notschalter geprüft (Mindestversion, Cloud-Schreiben aus), weil Store-Korrekturen erst durchs Review müssen
- [ ] Datenschutzerklärung und Store-Angaben (Privacy Label, Data Safety) um die native App ergänzt (auch Fortschrittsfotos: nur auf dem Gerät, bleiben nach dem Abmelden, unverschlüsselt in der Sicherung nur auf Wahl; Schritte, Läufe aus Apple Health, Standort während eines Laufs: nur auf dem Gerät, bleiben nach dem Abmelden; Bild zum Teilen: entsteht auf dem Gerät, wohin es geht, entscheidet der Nutzer, „Bild sichern“ kann es über iCloud-Fotos auch in die Cloud bringen; Berechtigung „Fotos hinzufügen“; Link zur eigenen Spotify-Playlist: nur auf dem Gerät und in der eigenen Sicherung, beim Antippen öffnet sich Spotify; eigene Sportarten und Einheiten mit Dauer, Anstrengung und selbst gewählten Angaben: wie Trainings mit dem Konto abgeglichen), spätestens vor dem ersten TestFlight-Build für fremde Tester
- [ ] Konto löschen und Datenexport auf dem iPhone prüfen (gebaut): falsches Passwort lässt das Konto stehen, richtiges löscht Konto und Gerätedaten
- [ ] Einwilligung in der nativen App widerrufen können
- [ ] Beim Löschen und Exportieren alles erfasst, auch für nur lokale Daten (auch wartende Änderungen, lokale Trainings, beiseitegelegte Kopien und die Angaben im Kalorienrechner)
- [ ] Datenarten im Privacy Manifest (`mobile/app.config.ts`) und Privacy Label im Store gleich angeben
- [x] Privacy Manifest: Gründe aller mitgelieferten `PrivacyInfo.xcprivacy` in `ios.privacyManifests` (`mobile/app.config.ts`) übernehmen, vor dem ersten Upload
- [ ] `NSPhotoLibraryUsageDescription` (DE/EN) vor dem ersten Upload ergänzen und die Gegenprüfung in `mobile.yml` umdrehen: `expo-image-picker` enthält Mediathek-Aufrufe, Apple lehnt den Upload sonst wahrscheinlich ab (ITMS-90683). Die App fragt trotzdem nie nach der ganzen Mediathek.
- [ ] Android: `READ/WRITE_EXTERNAL_STORAGE` aus `expo-image-picker` sperren
- [ ] Claude in der Store-App prüfen: verbinden, Frage öffnen (mit und ohne Claude-App), trennen und danach in Claude ein Werkzeug aufrufen (muss abgelehnt werden)
- [ ] TestFlight-Test, danach App Store (gestaffelter Rollout erst ab dem ersten Update möglich)
- [ ] Store-Angaben: Barcodes und Suchbegriffe gehen an Open Food Facts (ohne Konto); Kontaktadresse im User-Agent (`mobile/src/lib/open-food.ts`) ergänzen, sobald es eine Support-Adresse gibt
- [ ] Android: Barcode-Scanner entscheiden. `expo-camera` nutzt dort Google ML Kit, das Gerätedaten an Google sendet (Datenschutzerklärung, Data Safety, Jalis OK), sonst Scanner ohne Google
- [ ] Passwörter vom iPhone vorschlagen und sichern lassen: braucht Associated Domains (`webcredentials`), also eine Datei im Stamm der eigenen Domain und das Entwicklerkonto
- [ ] Rechtstexte um die native App ergänzen: Löschen in der App (auch die Daten auf dem Gerät), Sicherung als unverschlüsselte Datei
- [ ] Entscheiden: Auskunft über Kontodaten auch ohne Einwilligung in der App, oder nur per E-Mail
- [ ] Android: Sicherung teilen braucht `expo-sharing` (`mobile/src/lib/files.ts` nutzt das iOS-Teilen)
- [ ] Android: Google-Play-Testphase (12 Tester, 14 Tage) früh starten

## Kurz vor jedem Release (wiederkehrend)
- [ ] CI grün, Version an allen Stellen gleich, Changelog
- [ ] Diff vollständig gelesen: keine unbeabsichtigt gelöschten Zeilen (besonders `js/sync.js`, `js/db.js`, Migrationen), Prüfungen nach Größe laut `CLAUDE.md` gelaufen
- [ ] Prod-Schritte (Migration, Function-Deploy, Dashboard-Einstellung) zuerst in Dev getestet
- [ ] Nach dem Merge: Prod öffnen, harter Reload, Login → Workout → Sync prüfen
- [ ] 30 Minuten Fehler-Monitoring beobachten
