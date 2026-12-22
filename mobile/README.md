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

Ein iPhone-Build braucht einen Mac. Den übernimmt GitHub (`.github/workflows/mobile.yml`): Er baut die App, spielt den Kernablauf im Simulator durch (`e2e/workout.yaml`) und legt Bilder und eine unsignierte Test-App als Artefakt ab. Die Ordner `ios/` und `android/` werden erzeugt und nicht eingecheckt.

## Test und Produktion

| | DSCPLN Dev | DSCPLN |
|---|---|---|
| `APP_VARIANT` | nicht gesetzt oder `development` | `production` |
| App-ID | `app.dscpln.dev` | `DSCPLN_APP_ID` (noch nicht entschieden) |
| Datenbank | keine, oder Dev-Projekt über `DSCPLN_DEV_SUPABASE_URL` und `DSCPLN_DEV_SUPABASE_ANON_KEY` | Prod |
| Erkennbar an | gelbem DEV im Icon und in der App | |

Beide lassen sich nebeneinander installieren. Bekommt die Entwicklungs-App die Produktiv-Datenbank oder einen geheimen Schlüssel, bricht der Build ab (`config/environments.js`).

## Aufbau

- `src/core/`: Regeln ohne Oberfläche (Übungstypen, Sätze, Rekorde, Abgleich). Mit Tests.
- `src/state/`: Zustand und Speicher auf dem Gerät, je Konto getrennt.
- `src/lib/`: Verbindung zum Handy (Speicher, Schlüsselbund, Mitteilungen, Haptik, Texte DE/EN).
- `src/features/`, `src/ui/`: Bausteine der Oberfläche.
- `src/app/`: die Bildschirme; der Dateiname ist die Adresse.

## Regeln für Daten

- Die App liest das Konto und legt Trainings **neu an**. Sie ändert und löscht dort nichts und schreibt nicht ins Profil. Bevor sich das ändert, muss der Abgleich der Web-App angepasst werden: Ein offener Web-Tab überschreibt sonst die Änderungen.
- Ohne gültige Einwilligung wird weder gelesen noch geschrieben.
- Ein Training verlässt die Warteschlange erst, wenn die Datenbank es bestätigt hat. Fehlt es später im Konto, wurde es dort gelöscht und kommt nicht zurück.
- Gleich bleiben müssen Einwilligungstext, Produktiv-Adresse und Standardübungen. `tests/web-parity.test.ts` vergleicht sie mit den Dateien der Web-App.
- Gewichte immer in kg, Anstrengung immer als RPE, Übungstyp an jedem Eintrag.
