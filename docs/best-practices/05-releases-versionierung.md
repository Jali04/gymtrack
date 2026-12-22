# 05 · Releases & Versionierung

> Ziel: Jeder Nutzer bekommt Updates zuverlässig, du weißt immer, welche Version wo läuft, und ein kaputtes Release ist in Minuten zurückgerollt.

## Ist-Zustand

- Version steht an drei Stellen: `CACHE_VERSION` in `sw.js`, `CURRENT_VERSION` in `js/app.js`, `?v=` in `index.html` (plus ein veraltetes `<meta name="version" content="4.64">`).
- Jeder Merge auf `main` ist sofort live.
- Versionen zählen `5.40 → 5.41 → …`, ein PR = eine Version.

## Empfehlungen

### Versionsschema
Für die Web-App reicht `MAJOR.MINOR` wie bisher. Die native App in `mobile/` hat eine **eigene, unabhängige Version** nach SemVer `MAJOR.MINOR.PATCH`:
- iOS: `CFBundleShortVersionString` = z. B. `1.0.0`, `CFBundleVersion` = fortlaufende Build-Nummer.
- Android: `versionName` = z. B. `1.0.0`, `versionCode` = streng steigende Ganzzahl.

### Eine Quelle der Wahrheit
Datei `VERSION` (oder `version.json`) im Repo, ein kleines Skript `scripts/bump-version.mjs 5.45` setzt alle Stellen. Die CI prüft, dass alles übereinstimmt (siehe 04). Das veraltete `<meta name="version">` entweder mitpflegen oder entfernen.

### Changelog
`CHANGELOG.md` im Format [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Abschnitte *Neu / Geändert / Behoben / Entfernt / Sicherheit*. Nutzerfreundliche Kurzfassung davon in der App („Was ist neu"), die es dank `savedVersion !== CURRENT_VERSION` schon fast gibt.

### Git-Tags & GitHub Releases
Nach jedem Release `git tag v5.45 && git push --tags`, optional GitHub Release mit Changelog-Auszug. Damit ist „welcher Code lief am 3. März?" beantwortbar und Rollback = Tag auschecken.

### Release-Kanäle
- Kleine Änderungen: weiter direkt, aber erst nach grüner CI.
- Größere Änderungen (Sync, Datenmodell, Auth): erst auf Staging (siehe 03), ein paar Tage selbst nutzen, dann Prod.
- Feature-Flags für Halbfertiges: `db.settings.flags.newThing` oder `?flag=newThing`, damit unfertiger Code gemergt werden kann, ohne Nutzer zu stören.

### Service-Worker-Updates
Die größte Falle bei PWAs: Nutzer bleiben auf alten Versionen hängen.
- `sw.js` ruft heute beim Installieren sofort `skipWaiting()` auf. Damit übernimmt der neue Service Worker, während die alte Seite noch läuft; im ungünstigen Fall lädt die alte Seite danach Dateien aus dem neuen Cache (gemischte Versionen). Besser: neuen SW warten lassen, in der App ein Banner „Neue Version verfügbar → Neu laden" zeigen, das per `postMessage` `skipWaiting()` auslöst und dann neu lädt. Nie mitten im Workout automatisch neu laden.
- **Abwärtskompatibilität der Daten:** Eine alte App-Version kann noch Tage laufen und gegen dieselbe Datenbank syncen. Daher Schemaänderungen immer additiv (neue Spalten optional, alte nicht sofort löschen), siehe 06.

### Rollback (Web-App und Backend)
1. `git revert <merge-commit>` → PR → Merge (Pages deployt in ~1 Minute).
2. Version trotzdem **hochzählen** (z. B. 5.46 = Inhalt von 5.44), sonst behalten Clients den kaputten Cache.
3. Edge Functions: Stub auf den vorherigen Commit-Hash pinnen und neu deployen.
4. DB-Migrationen sind nicht automatisch rückgängig zu machen, deswegen additiv arbeiten.

### Release-Ritual Web-App (kurz)
1. CI grün, Version gebumpt, Changelog-Eintrag.
2. Prod-Schritte (Migration, Function-Deploy, Dashboard-Setting) aus dem PR abarbeiten, in Dev getestet.
3. Merge, Tag setzen.
4. Prod-URL öffnen, harter Reload, Smoke-Test (Login, Workout, Sync), Fehler-Monitoring 30 Minuten im Auge behalten.
