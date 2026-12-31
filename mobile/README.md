# DSCPLN für iPhone und Android

Native App mit React Native (Expo, TypeScript). Sie ersetzt die Web-App Schritt für Schritt; beide benutzen dieselbe Datenbank. Erster Schritt: Anmelden, Training starten, Sätze eintragen, Pausentimer mit Mitteilung. Zuerst iPhone, danach Android.

## Starten

```sh
cd mobile
npm ci
npm run typecheck   # Typen
npm test            # Logik, Speicher, Abgleich
npm run web         # Vorschau im Browser (ohne Haptik und Mitteilungen)
```

Ein iPhone-Build braucht einen Mac. Den übernimmt GitHub (`.github/workflows/mobile.yml`): Er baut die App, spielt den Kernablauf im Simulator durch (`e2e/workout.yaml`, `e2e/run.yaml`) und legt Bilder und die Test-App als Artefakt ab, ohne Zertifikat. Die Ordner `ios/` und `android/` werden erzeugt und nicht eingecheckt.

## Auf dem eigenen iPhone testen (Windows, ohne Kosten)

**Die Testversion ist mit der Test-Datenbank verbunden, nicht mit deinem echten Konto.** Ohne Test-Konto speichert sie nur auf dem Handy. Echte Trainings weiter in der Web-App führen.

1. Auf GitHub unter „Actions“ den letzten grünen Lauf von „Mobile App“ öffnen, das Artefakt `DSCPLN-Dev-iPhone` laden und entpacken. Darin liegen `DSCPLN-Dev.ipa` und eine Variante ohne Apple Health. Artefakte bleiben 14 Tage; neu bauen geht dort mit „Run workflow“.
2. [Sideloadly](https://sideloadly.io) installieren. Findet es das iPhone nicht, iTunes von der Apple-Seite statt aus dem Microsoft Store nehmen.
3. iPhone per USB anschließen und „Vertrauen“ tippen.
4. Die `.ipa` in Sideloadly ziehen und mit einer Apple-ID signieren. Sideloadly ist kein Programm von Apple und fragt nach dem Passwort, darum am besten eine eigene Apple-ID nur dafür anlegen.
5. Auf dem iPhone unter „Einstellungen → Allgemein → VPN und Geräteverwaltung“ dem Profil vertrauen und unter „Datenschutz & Sicherheit“ den Entwicklermodus einschalten.

Fragt Sideloadly nach App-Erweiterungen („App Extensions“), diese **behalten**: Darin steckt der Pausen-Countdown für den Sperrbildschirm (`modules/rest-activity`). Ohne sie läuft die App trotzdem, nur der Countdown fehlt.

**Eigene Läufe in der Dev-App nur ohne Konto aufzeichnen.** Mit einem Test-Konto gingen Kilometer, Zeit und Tempo in die Test-Datenbank, und dort gehören keine echten Daten hin.

**Apple Health:** `DSCPLN-Dev.ipa` trägt die Berechtigung für Apple Health. Mit Sideloadly und einer kostenlosen Apple-ID kam sie auf dem iPhone nicht an (geprüft am 2026-12-29). Die App nimmt dann den Schrittzähler. Mit einem Entwicklerkonto erneut prüfen. Lässt sich die Datei nicht installieren, `DSCPLN-Dev-ohne-Health.ipa` nehmen: Dort zählt der Schrittzähler des iPhones, Läufe gehen genauso. Die private App ist noch nicht dafür signiert und nimmt den Schrittzähler.

Mit einer kostenlosen Apple-ID läuft die App 7 Tage, danach neu installieren. Updates immer mit **derselben Apple-ID** darüber installieren, dann bleiben die Trainings erhalten.

## Test und Produktion

| | DSCPLN Dev | DSCPLN (privat) | DSCPLN (Store) |
|---|---|---|---|
| `APP_VARIANT` | nicht gesetzt oder `development` | `production` | `production` |
| App-ID | `app.dscpln.dev` | `app.dscpln.privat`, vorläufig | noch nicht entschieden |
| Datenbank | Supabase-Projekt „DSCPLN Dev“, fest eingetragen | Prod | Prod |
| Gebaut von | `mobile.yml` | `mobile-privat.yml` | noch nichts |
| Erkennbar an | gelbem DEV im Icon und in der App | normalem Icon | normalem Icon |

**Die private App arbeitet mit dem echten Konto.** Installiert wird sie wie die Dev-App mit Sideloadly. Das Artefakt `DSCPLN-Privat-iPhone-<Nummer>` legt nur der Workflow „Private App“ ab, auf `main` mit „Run workflow“ gestartet. Jede Ausgabe wird wie ein Prod-Release freigegeben, und vorher müssen alle Migrationen in Prod sein, die die App braucht.

Fortschrittsfotos und noch nicht hochgeladene Trainings liegen nur auf dem Handy. Deshalb:

- **Nie löschen, immer darüber installieren**, mit derselben Apple-ID und unveränderter App-ID in Sideloadly. Das gilt auch, wenn die App nach 7 Tagen nicht mehr startet: Die Daten sind dann noch da.
- Rechtzeitig erneuern und regelmäßig unter „Deine Daten“ eine Sicherung mit Fotos speichern. Aus einer abgelaufenen App geht das nicht mehr.
- Vor einem Wechsel der Apple-ID, zu einem bezahlten Entwicklerkonto oder zur Store-App: abgleichen, bis nichts mehr aussteht, Sicherung mit Fotos speichern, in der neuen App einlesen und die Anzahl vergleichen. Erst dann die alte löschen. In eine Sicherung passen etwa 150 MB Fotos, die neuesten zuerst.

Test-Konten legt man im [Dashboard des Test-Projekts](https://supabase.com/dashboard/project/dbvmnxbwzvuqbptfjaeu/auth/users) an („Add user“, automatisch bestätigt) oder in der App. Die Bestätigungsmail kommt im Test-Projekt nicht sicher an, das Dashboard ist der verlässliche Weg. Dort nur Testdaten verwenden, nie echte kopieren.

„Passwort vergessen“ ist in der Entwicklungs-App ausgeblendet, weil es zur Testdatenbank keine Webseite gibt. „Konto löschen“ braucht die Edge Function `delete-account` im Test-Projekt.

Alle lassen sich nebeneinander installieren. Bekommt die Entwicklungs-App die Produktiv-Datenbank oder einen geheimen Schlüssel, bricht der Build ab (`config/environments.js`).

## Aufbau

- `src/core/`: Regeln ohne Oberfläche (Übungstypen, Sätze, Rekorde, Abgleich). Mit Tests.
- `src/state/`: Zustand und Speicher auf dem Gerät, je Konto getrennt.
- `src/lib/`: Verbindung zum Handy (Speicher, Schlüsselbund, Mitteilungen, Haptik, Texte DE/EN).
- `src/features/`, `src/ui/`: Bausteine der Oberfläche.
- `src/app/`: die Bildschirme; der Dateiname ist die Adresse.

## Regeln für Daten

- Die App liest das Konto, legt Trainings **neu an** und kann **Vorlagen, Programme und Übungen** anlegen, ändern und löschen. Trainierte Übungen werden archiviert statt gelöscht. Gespeicherte Trainings lassen sich ändern und löschen, beides mit „Rückgängig“.
- Supplements lassen sich anlegen, ändern und pausieren, aber nicht löschen. Ihre Haken (`supplement_log`) setzt und entfernt die App.
- Mahlzeiten und eigene Lebensmittel lassen sich anlegen, ändern und löschen, die Richtwerte (`nutrition_goals`, eine Zeile je Konto) setzen und ändern. Essenspläne liest die App nur. Größe, Alter und Geschlecht aus dem Kalorienrechner bleiben auf dem Gerät (`src/state/storage.ts`).
- Barcode-Scanner und Online-Suche fragen Open Food Facts direkt (`src/core/open-food.ts`): nur auf Tippen, nie beim Schreiben, gesendet wird nur die Nummer oder der Suchbegriff. Welches eigene Lebensmittel zu einem Barcode gehört, merkt sich nur das Gerät. Die Kamera (`expo-camera`) erkennt Barcodes auf dem Gerät. Tests und Simulator fragen nie wirklich; der Simulator hat keine Kamera, der Scanner ist deshalb nur auf einem echten iPhone prüfbar. Den Kamera-Text auf Deutsch und Englisch liefern `config/locales/*.json`.
- Vor dem ersten eigenen Lebensmittel in einem leeren Konto kommen die Startlebensmittel hinein (`ensureStartFoods`), wie bei den Übungen.
- Vom Profil ändert sie nur `exercise_flags`, `active_program_id`, in `week_status` die Einträge zu Krank, Urlaub und Deload samt heutigem Modus und in `settings` das Wochenziel, je Übung und Feld bzw. je Eintrag (Tabelle `profiles` in `src/core/edits.ts`).
- Vor der ersten eigenen Übung in einem leeren Konto kommt die Startliste hinein (`ensureStartExercises`), sonst wäre sie danach weg.
- Ohne Konto Entstandenes wird auf Wunsch übernommen: Übungen am Namen und Typ erkannt, fehlende angelegt (`src/core/exercise-edit.ts`).
- Änderungen warten auf dem Gerät (`src/core/edits.ts`), bis das Konto sie bestätigt. Geschrieben werden nur die geänderten Spalten, und nur wenn die Zeile noch so ist wie gerade gelesen. Haben zwei Geräte dasselbe Feld geändert, gilt die spätere Änderung. Löschen lässt stehen, was woanders danach geändert wurde. Wurde etwas im Web gelöscht, nachdem es hier geändert wurde, gilt das Löschen (`deleted_records.deleted_at`).
- Lehnt die Datenbank eine Änderung ab, bleibt sie auf dem Gerät und hält die anderen nicht auf.
- Ohne gültige Einwilligung wird weder gelesen noch geschrieben.
- Ein Training verlässt die Warteschlange erst, wenn die Datenbank es bestätigt hat. Fehlt es später im Konto, wurde es dort gelöscht und kommt nicht zurück.
- Gleich bleiben müssen Einwilligungstext, Produktiv-Adresse, Standardübungen und Muskelzuordnung. `tests/web-parity.test.ts` vergleicht sie mit den Dateien der Web-App.
- Restfall: Geht die Bestätigung nach dem Hochladen verloren und wird das Training vor dem nächsten Abgleich im Web gelöscht, legt die App es noch einmal an. Ganz lösbar ist das erst mit Lösch-Markierungen.
- Vom Profil landen nur die Felder auf dem Gerät, die diese App braucht (`toProfile`).
- Fortschrittsfotos liegen verkleinert in `Documents/Photos/<Konto>`, die Liste dazu in der Gerätedatenbank. Beim Hinzufügen fallen Ort und Kameradaten weg. Fotos aus der Web-App kommen über „Sicherung einlesen“ herüber. Ohne Code am Handy (auch im Simulator) gibt es keine Sperre; Face ID ist nur auf einem echten iPhone prüfbar.
- Die Datenbank und die Fotos auf dem Gerät sind von der iCloud- und Google-Sicherung ausgenommen (`modules/no-backup`, `allowBackup: false`). Ohne Konto kommen Trainings nur mit einer Sicherung auf ein neues Handy.
- „Deine Daten“ (`src/app/data.tsx`, `src/core/backup.ts`) speichert alles als JSON-Datei und liest sie wieder ein, auch Dateien der Web-App (`.gymdata`). Eingelesenes läuft durch dieselben Übersetzer wie Zeilen aus der Datenbank. Es kommt nur dazu, was hier fehlt; Vorhandenes bleibt. Fotos kommen nur auf ausdrückliche Wahl hinein, höchstens etwa 150 MB. Android braucht zum Teilen einer Datei noch `expo-sharing`.
- Nach einer Pause und im Deload stehen kleinere Werte im Training (`src/core/ease.ts`, `easedEntry` in `src/core/workout.ts`). Gespeichert wird dazu nur der Vermerk `eased` an der Übung, damit solche Einheiten nicht als letzter Stand gelten.
- Schritte und Läufe (`modules/movement`, `src/state/steps.ts`, `src/state/run.ts`): Werte aus Apple Health speichert die App nicht. Tageswerte vom Schrittzähler und die Strecke eines Laufs liegen je Konto getrennt auf dem Gerät. In die Sicherungsdatei kommen nur die Tageswerte (zum Nachlesen, eingelesen werden sie nicht), die Strecke nicht. Während eines Laufs schreibt das native Modul die Punkte selbst in `Application Support/Run` (ohne iCloud), damit ein Absturz nichts kostet. Der fertige Lauf ist ein normales Training mit der Übung „Laufen“. Im laufenden Training gestartet, merkt er sich sein Ziel (`Run.into`) und wird dort ein Satz. Die Strecke liegt dann unter „Training/Lauf“. Die Laufseite rechnet alles aus dem Verlauf und diesen Strecken (`src/core/run-stats.ts`), gespeichert wird dafür nichts.
- Lab (`src/core/sports.ts`, `src/state/sports.ts`, `src/app/sport/`): Eigene Sportarten stehen in der Tabelle `sports`. Eine Einheit ist ein normales Workout mit genau einem Eintrag (`exType: 'time'`, dazu `sportId`, `sportIcon`, `sportFields` und Werte als `x_…` im Satz), damit ältere Versionen und die Web-App sie lesen können. Fehlt die Tabelle in der Datenbank, sagt das Lab das, alles andere läuft weiter.
- Der Link zur Musik (`src/core/music.ts`) liegt je Konto auf dem Gerät. Geöffnet wird nur eine neu zusammengesetzte Adresse bei `open.spotify.com`.
- Gewichte immer in kg, Anstrengung immer als RPE, Übungstyp an jedem Eintrag.
