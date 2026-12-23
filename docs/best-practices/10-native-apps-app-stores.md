# 10 · Native Apps & App-Store-Veröffentlichung

> Ziel: DSCPLN kommt in App Store und Play Store, fühlt sich wie eine echte App an und gefährdet dabei keine bestehenden Nutzerdaten.

## Technologie-Entscheidung

**Entschieden von Jali am 2026-12-22: React Native mit Expo und TypeScript.** iPhone zuerst, Android danach, eine Codebasis für beide, Code in `mobile/`. Die Web-App läuft weiter und bekommt nur noch Fehlerbehebungen.

| | **Capacitor** | **React Native / Expo** (gewählt) |
|---|---|---|
| Oberfläche | vorhandenes HTML/JS in einer WebView | neu gebaut mit nativen Bedienelementen |
| Aufwand | gering | hoch |
| Gefühl | gut, aber Web | nativ |
| Native Funktionen | über Plugins | über Expo-Module und eigene Builds |
| Pflege | eine Oberfläche | zwei Oberflächen, solange die Web-App läuft |

**Warum:** Jali will ein Bediengefühl wie bei Instagram, keine Webseite in einer Hülle. Der frühere Rat in diesem Leitfaden (Capacitor, weil weniger Aufwand) ist damit überholt.

**Folge:** Die Oberfläche entsteht neu, deshalb ist jeder Bereich zugleich die Gelegenheit zum Aufräumen. Ablauf (Agents prüfen die alte Version, Jali entscheidet, dann Bau) in [`CLAUDE.md`](../../CLAUDE.md#native-app-mobile).

## React Native: was zu beachten ist

- **Dev und Prod:** „DSCPLN Dev“ und Store-App haben eigene App-IDs und Icons und sind nebeneinander installierbar. Dev-Builds lehnen das Prod-Projekt im Code ab. Das Dev-Projekt gibt es noch nicht (siehe [03](03-umgebungen-prod-dev.md)); bis dahin läuft die Dev-App ohne Cloud, nur mit Daten auf dem Gerät.
- **Daten:** Der `localStorage` der Web-App ist in der nativen App nicht vorhanden, Daten kommen über den Cloud-Sync. Wer die Web-App ohne Konto nutzt, braucht Konto oder Import. Fortschrittsfotos liegen nur auf dem Gerät und brauchen einen eigenen Weg.
- **Schreiben:** Die native App legt eigene neue Workouts an und bearbeitet Vorlagen und Übungen. Genaue Regeln in [`CLAUDE.md`](../../CLAUDE.md#native-app-mobile).
- **Links:** Auth-Mails und die OAuth-Zustimmung öffnen die Web-App, danach meldet man sich in der App an. Deep Links später, dann Supabase-Redirect-URLs ergänzen (Prod-Schritt).
- **Pausentimer:** Im Hintergrund läuft kein Timer weiter. Endzeit speichern und eine lokale Mitteilung vorplanen.
- **Updates:** Normalerweise über Store-Releases. Over-the-Air-Updates wären technisch möglich, umgehen aber die Teststufen; nur mit OK von Jali und nur im Rahmen der Apple-/Google-Regeln.
- **Echte Mehrwerte:** Pausentimer-Mitteilung, Haptik, später Apple Health / Health Connect und ein Widget „Nächstes Training“.

## Bauen und testen ohne Mac

- Jali hat ein iPhone und einen Windows-PC. iOS-Builds und Simulator-Tests laufen über GitHub Actions mit macOS-Runnern ([für öffentliche Repos kostenlos](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). Runner und Xcode-Version fest angeben: Apple nimmt [nur Uploads ab Xcode 26](https://developer.apple.com/news/upcoming-requirements/?id=04282026a) an, die [Expo-SDK-Version](https://docs.expo.dev/versions/latest/) kann mehr verlangen.
- **Aufs eigene iPhone:** entweder Apple Developer Program (kostenpflichtig, dann TestFlight) oder eine kostenlose Apple-ID mit dem Windows-Programm eines Drittanbieters; dann [läuft die App nach 7 Tagen ab](https://developer.apple.com/support/compare-memberships), höchstens 3 Apps je Gerät. TestFlight-Builds [laufen nach 90 Tagen ab](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), externe Tester lösen eine Prüfung durch Apple aus. Was es wird, entscheidet Jali.
- **Weg einer Änderung:** Branch und automatische Tests → Dev-App bei Jali → TestFlight → Store. Den gestaffelten Rollout gibt es bei Apple [nur für Updates](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/), nicht für die erste Version.

## Apple App Store

- **Apple Developer Program:** 99 USD/Jahr. Als Privatperson erscheint dein **voller Name** als Anbieter.
- **Kontotyp vorab klären (privat oder Organisation):** Apple erwartet in stark regulierten Bereichen und bei sensiblen Daten eine juristische Person ([5.1.1(ix)](https://developer.apple.com/app-store/review/guidelines/)), Google verlangt für [bestimmte Health-Apps](https://support.google.com/googleplay/android-developer/answer/13634885?hl=en) ein Organisationskonto. Ob das einen Trainings-Tracker trifft, ist offen. Entscheidet Jali.
- **EU-Händlerstatus (DSA):** Für den Vertrieb in der EU musst du angeben, ob du „Trader" bist. Wer gewerblich handelt (z. B. Abos verkauft), muss **Adresse, Telefon und E-Mail öffentlich** im Store anzeigen. Rechtzeitig überlegen (Geschäftsadresse/Postfach-Service).
- **Pflichten für die Review:**
  - Konto-Löschung in der App (5.1.1(v)).
  - Datenschutzerklärungs-URL im Store und in der App.
  - **App Privacy „Nutrition Label"**: alle erhobenen Daten (nach heutigem Stand Gesundheit, Fitness, E-Mail, Nutzer-ID; Fotos nur, falls sie je das Gerät verlassen; Diagnosedaten nur mit Crash-Dienst) wahrheitsgemäß angeben.
  - **Privacy Manifest** (`PrivacyInfo.xcprivacy`) inkl. der verwendeten „Required Reason APIs" (z. B. UserDefaults), auch für eingebundene Pakete.
  - Demo-Account für die Reviewer, falls Login nötig ist.
  - Persönliche Gesundheitsdaten nicht in iCloud ablegen (5.1.3). HealthKit-Daten nicht für Werbung nutzen, klare Begründungstexte (`NSHealthShareUsageDescription`).
  - Medizinische Aussagen vermeiden („Comeback-Plan" ist Trainingsplanung, keine Therapie) → kein Medizinprodukt. Den [Medizinprodukt-Status](https://developer.apple.com/help/app-store-connect/manage-app-information/declare-regulated-medical-device-status/) in App Store Connect angeben (Pflicht bei Kategorie Health & Fitness).
- **Login mit Drittanbietern:** Wenn du je „Mit Google anmelden" anbietest, musst du zusätzlich einen datensparsamen Login nach 4.8 anbieten; „Mit Apple anmelden" ist der einfachste Weg. E-Mail/Passwort allein ist okay.
- **Bezahlung:** Digitale Inhalte/Abos in iOS-Apps grundsätzlich über In-App-Purchase (in der EU unter dem DMA inzwischen mit Alternativen, aber kompliziert). Für den Anfang: kostenlos, Abo später.

## Google Play

- **Entwicklerkonto:** einmalig 25 USD, Identitätsprüfung.
- **Neue private Entwicklerkonten:** vor dem Produktionsrelease ist ein **geschlossener Test mit mindestens 12 Testern über 14 Tage** Pflicht. Tester früh sammeln (Freunde, Gym)! Organisationskonten (mit D-U-N-S-Nummer) sind davon ausgenommen, kosten aber Gründungsaufwand.
- **Data-Safety-Formular** (wie Apples Label).
- **Health-Apps-Deklaration** in der Play Console ausfüllen; bei Health Connect zusätzlich Berechtigungs-Begründung.
- **Kontolöschung:** In-App *und* eine im Web erreichbare Lösch-URL ohne App-Installation.
- **Target API Level:** Google verlangt jedes Jahr ein aktuelles Android-Target-SDK; Expo-SDK-Updates einplanen.
- **App-Signing:** Play App Signing nutzen, Upload-Key sicher sichern (Passwortmanager + Offline).

## Store-Präsenz
- Name prüfen (Markenrecht: DPMA/EUIPO-Suche nach „DSCPLN"), Domain sichern.
- Screenshots ([aktuelle Größen](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) für iPhone, dazu Android), kurze und lange Beschreibung DE/EN, Altersfreigabe-Fragebogen, Support-URL, Marketing-URL.
- Ehrliche Beschreibung des Claude-Connectors: optional, benötigt eigenes Claude-Konto.

## Reihenfolge
1. Herzstück für das iPhone: Anmelden, Workout starten, Sätze eintragen, Pausentimer mit Mitteilung. Auch hier zuerst die alte Version prüfen. Anmeldung und Abgleich zunächst nur gegen Attrappen.
2. Supabase-Dev-Projekt (nach OK), Anmeldung und Abgleich echt testen, Test auf Jalis iPhone.
3. Wenn es gefällt: weitere Bereiche, jeweils mit Prüfung der alten Version und Jalis Entscheidung.
4. Rechtliches und Store-Unterlagen (Datenschutz, Impressum, Kontolöschung, Privacy Label), endgültige App-ID.
5. TestFlight, danach App Store.
6. Android: Test auf echtem Gerät, 12-Tester-Phase, Google Play.
