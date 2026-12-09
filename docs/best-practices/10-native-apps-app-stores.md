# 10 · Native Apps & App-Store-Veröffentlichung

> Ziel: DSCPLN kommt in App Store und Play Store, ohne Ablehnung und ohne die Codebasis zweimal pflegen zu müssen.

## Technologie-Entscheidung

| | **PWA (heute)** | **Capacitor** | **React Native / Expo** |
|---|---|---|---|
| Code-Wiederverwendung | 100 % | ~95 % (gleiches HTML/JS im nativen WebView) | Neuschreiben der UI |
| Aufwand | 0 | gering (Tage bis wenige Wochen) | hoch (Monate) |
| Native Funktionen | eingeschränkt (iOS Push nur ab Homescreen) | Plugins: Push, HealthKit/Health Connect, Haptik, lokale Notifications, Widgets (mit nativem Code) | voll |
| Gefühl/Performance | gut | gut | sehr gut |
| Store-Risiko „nur Webseite" | – | mittel, wenn keine nativen Features | gering |

**Empfehlung:** **Capacitor.** Die vanilla-JS-App ist dafür ideal, alles bleibt eine Codebasis, und die PWA lebt parallel weiter. React Native erst, wenn die App nachweislich an WebView-Grenzen stößt.

## Capacitor: was zu beachten ist

- `npx cap init`, `webDir` auf einen Ordner zeigen lassen, in den ein kleines Skript die App-Dateien kopiert (Capacitor erwartet einen Build-Ordner).
- **Origin ändert sich** (`capacitor://localhost` bzw. `https://localhost`): `localStorage` der PWA ist dort nicht vorhanden → Nutzer brauchen Cloud-Sync oder Import. Supabase-Redirect-URLs um das App-Schema ergänzen (Deep Links für E-Mail-Bestätigung, Passwort-Reset, OAuth-Consent).
- Service Worker wird in Capacitor-Apps meist nicht gebraucht (Dateien liegen lokal in der App) → SW in der nativen Variante nicht registrieren.
- Updates: Jede Code-Änderung braucht ein neues Store-Release, *oder* Live-Updates (Capgo, Ionic Appflow). Apple erlaubt Live-Updates von Web-Inhalten, solange sie den Zweck der App nicht ändern (Guideline 3.3.2 / 2.5.2). Konservativ: Store-Releases.
- Native Mehrwerte, die die Ablehnung wegen „Minimum Functionality" (Apple 4.2) verhindern und echten Nutzen bringen: **lokale Notifications für den Rest-Timer**, **Apple Health / Health Connect** (Gewicht, Workouts), Haptik, Home-Screen-Widget „Nächstes Training".

## Apple App Store

- **Apple Developer Program:** 99 USD/Jahr. Als Privatperson erscheint dein **voller Name** als Anbieter.
- **EU-Händlerstatus (DSA):** Für den Vertrieb in der EU musst du angeben, ob du „Trader" bist. Wer gewerblich handelt (z. B. Abos verkauft), muss **Adresse, Telefon und E-Mail öffentlich** im Store anzeigen. Rechtzeitig überlegen (Geschäftsadresse/Postfach-Service).
- **Pflichten für die Review:**
  - Konto-Löschung in der App (5.1.1(v)).
  - Datenschutzerklärungs-URL im Store und in der App.
  - **App Privacy „Nutrition Label"**: alle erhobenen Daten (Gesundheit & Fitness, Kontaktinfo E-Mail, Fotos, Diagnosedaten bei Sentry) wahrheitsgemäß angeben.
  - **Privacy Manifest** (`PrivacyInfo.xcprivacy`) inkl. der verwendeten „Required Reason APIs" (z. B. UserDefaults, das Capacitor nutzt).
  - Demo-Account für die Reviewer, falls Login nötig ist.
  - HealthKit: Daten nicht für Werbung nutzen, nicht in iCloud ablegen, klare Begründungstexte (`NSHealthShareUsageDescription`).
  - Medizinische Aussagen vermeiden („Comeback-Plan" ist Trainingsplanung, keine Therapie) → kein Medizinprodukt.
- **Login mit Drittanbietern:** Wenn du je „Mit Google anmelden" anbietest, musst du auch „Mit Apple anmelden" anbieten (4.8). E-Mail/Passwort allein ist okay.
- **Bezahlung:** Digitale Inhalte/Abos in iOS-Apps grundsätzlich über In-App-Purchase (in der EU unter dem DMA inzwischen mit Alternativen, aber kompliziert). Für den Anfang: kostenlos, Abo später.

## Google Play

- **Entwicklerkonto:** einmalig 25 USD, Identitätsprüfung.
- **Neue private Entwicklerkonten:** vor dem Produktionsrelease ist ein **geschlossener Test mit mindestens 12 Testern über 14 Tage** Pflicht. Tester früh sammeln (Freunde, Gym)! Organisationskonten (mit D-U-N-S-Nummer) sind davon ausgenommen, kosten aber Gründungsaufwand.
- **Data-Safety-Formular** (wie Apples Label).
- **Health-Apps-Deklaration** in der Play Console ausfüllen; bei Health Connect zusätzlich Berechtigungs-Begründung.
- **Kontolöschung:** In-App *und* eine im Web erreichbare Lösch-URL ohne App-Installation.
- **Target API Level:** Google verlangt jedes Jahr ein aktuelles Android-Target-SDK; Capacitor-Updates einplanen.
- **App-Signing:** Play App Signing nutzen, Upload-Key sicher sichern (Passwortmanager + Offline).

## Store-Präsenz
- Name prüfen (Markenrecht: DPMA/EUIPO-Suche nach „DSCPLN"), Domain sichern.
- Screenshots (6,7"/6,5" iPhone, Android), kurze und lange Beschreibung DE/EN, Altersfreigabe-Fragebogen, Support-URL, Marketing-URL.
- Ehrliche Beschreibung des Claude-Connectors: optional, benötigt eigenes Claude-Konto.

## Reihenfolge (Vorschlag)
1. PWA öffentlich + rechtlich sauber (Datenschutz, Impressum, Löschen).
2. Prod/Dev-Trennung, eigene Domain.
3. Capacitor-Projekt in eigenem Ordner (`native/`), Android zuerst (TestFlight-Äquivalent: interner Test), 12-Tester-Phase starten.
4. iOS parallel über TestFlight.
5. Store-Releases.
