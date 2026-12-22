# Umzug auf eine eigene Domain

Stand: 22. Dezember 2026. Alte Adresse: `https://jali04.github.io/gymtrack/`. Neue Adresse: noch offen, unten `https://app.example.de/`.

## Das Wichtigste

1. **Browserdaten hängen an der Adresse.** `localStorage` (`gymdb`) und IndexedDB (`dscpln_media`: Fotos, Geräte-Backup) sind unter der neuen Adresse leer. Cloud-Daten kommen nach der Anmeldung wieder, **Fortschrittsfotos und alles von Nutzern ohne Konto nicht**.
2. **Die eigene Domain nicht im Repo `gymtrack` eintragen**, auch keine `CNAME`-Datei. GitHub Pages leitet sonst jeden Aufruf der alten Adresse um, und das lässt sich nicht abschalten. Dieselbe Falle: eine Domain in einem Repo `jali04.github.io`, die gilt automatisch für alle Projektseiten des Kontos.
3. Deshalb bleibt die alte Adresse stehen und zeigt den Umzugshinweis. Die neue Domain läuft über ein zweites Repo.

## Was eine Weiterleitung anrichten würde

Nachgestellt am 2026-12-22 mit Chromium, alte Adresse antwortet mit 301 auf die neue:

| Situation | Ergebnis |
|---|---|
| App war schon offen, Service Worker aktiv | Alte App läuft aus dem Cache weiter, die Daten sind da. Sie bekommt aber nie wieder ein Update, weil `sw.js` nicht über eine Weiterleitung geladen werden darf. |
| Kein Service Worker mehr (Cache geleert, vom System aufgeräumt) | Man landet auf der neuen Adresse mit leerer App. Die alten Daten liegen noch auf dem Gerät, die App kommt aber nicht mehr heran. |
| Andere Seite unter `jali04.github.io` | Kommt an die alten Daten heran, weil der Origin derselbe ist. Notausgang, falls doch einmal umgeleitet wurde. |

Safari ist nicht nachgestellt. Auf dem iPhone kommt dazu, dass Apps auf dem Home-Bildschirm ihren Speicher nicht mit Safari teilen ([WebKit 181849](https://bugs.webkit.org/show_bug.cgi?id=181849)). Ein automatischer Umzug per Link oder Fenster würde dort im falschen Speicher landen. Darum der Weg über eine Datei.

## Aufbau

```
Repo gymtrack (main) ── Pages ──> jali04.github.io/gymtrack/   bleibt, zeigt Umzugshinweis
        └── Action nach Merge ──> Repo dscpln-web ── Pages ──> app.example.de
```

Beide Adressen liefern denselben Stand von `main`. `js/move.js` erkennt an der Adresse, welche Seite gemeint ist. Entwickelt wird weiter nur in `gymtrack`.

Das Repo `gymtrack` dabei **nicht umbenennen, übertragen, löschen oder privat stellen**, und auch den GitHub-Kontonamen nicht ändern: Die MCP-Function in Prod lädt ihren Code per jsDelivr von `gh/Jali04/gymtrack@<Hash>`.

## Reihenfolge

| # | Schritt | Wer |
|---|---|---|
| 1 | Domain kaufen, Support-Postfach anlegen | Jali |
| 2 | Domain in den GitHub-Kontoeinstellungen unter Pages **verifizieren**. Den TXT-Eintrag dauerhaft stehen lassen (Schutz vor Übernahme) | Jali |
| 3 | Repo `dscpln-web` (öffentlich) und Spiegel-Workflow in `gymtrack` anlegen, Pages dort auf „Branch“ stellen (Regeln unten) | Claude, Deploy-Key hinterlegt Jali |
| 4 | Domain in **`dscpln-web`** eintragen, dann DNS setzen (Subdomain: `CNAME` auf `jali04.github.io`), danach „Enforce HTTPS“. DNS und Zertifikat brauchen bis zu 24 Stunden | Jali |
| 5 | Supabase **Redirect URLs**: alle vier Einträge unten. Eigenen **SMTP** einrichten (EU-Anbieter, Vertrag zur Auftragsverarbeitung, SPF/DKIM im DNS) | Jali |
| 6 | Neue Adresse testen, auch Registrierung und „Passwort vergessen“ aus der **installierten** App. `APP_MOVE.newUrl` ist noch leer, Nutzer merken nichts | Claude + Jali |
| 7 | Rechtstexte ausfüllen: Name, Anschrift, Support-Mail, Domain, Mail-Anbieter. **Voraussetzung für Schritt 9** | Claude, Angaben von Jali |
| 8 | Supabase **Site URL** auf die neue Adresse, vorher E-Mail-Vorlagen auf `{{ .SiteURL }}` prüfen. Ab dann öffnet Claude die Zustimmungsseite unter `https://app.example.de/oauth/consent/`. Sofort einmal mit Claude neu verbinden | Jali |
| 9 | `APP_MOVE.newUrl` in `js/config.js` eintragen (PR mit Versionsbump). **Ab hier sehen Nutzer den Umzugshinweis.** Danach prüfen, dass beide Adressen dieselbe Version ausliefern | Claude, Merge Jali |
| 10 | Mit echten Geräten prüfen (unten), danach README, `CLAUDE.md` und Leitfäden auf die neue Adresse | beide |

Die alte Adresse **bleibt dauerhaft stehen**. Sie kostet nichts, und wer ohne Konto erst spät umzieht, kommt sonst nicht mehr an seine Daten.

**Redirect URLs (exakt, ohne Wildcard).** Die installierte App startet mit `/index.html`, deshalb je zwei Einträge:

- `https://app.example.de/`
- `https://app.example.de/index.html`
- `https://jali04.github.io/gymtrack/`
- `https://jali04.github.io/gymtrack/index.html`

**Spiegel-Workflow.** Wer den Deploy-Key hat, kann Code auf die Live-Domain bringen. Deshalb:

- Läuft nur bei `push` auf `main` nach grüner CI, nur im Repo `Jali04/gymtrack`, mit `concurrency` und `permissions: contents: read`. Nie `pull_request_target`.
- Key als Secret in einem GitHub-Environment, das nur `main` erlaubt. Actions auf Commit-Hash gepinnt.
- Schreibt die `CNAME`-Datei bei jedem Lauf neu ins Ziel, sonst verschwindet die Domain. Sie liegt nie in `gymtrack`.
- Kopiert `.github/` nicht mit und entfernt im Ziel, was in `main` gelöscht wurde.
- `jali04.github.io/dscpln-web/` vor Schritt 4 nicht mit Testdaten benutzen: gleicher Origin wie die echte App, also dieselben Daten.

**Zurück:**

- Vor Schritt 9: Site URL zurückstellen genügt.
- Nach Schritt 9: `newUrl` per PR leeren (mit **höherer** Version), Site URL zurück. Die neue Adresse muss trotzdem weiterlaufen, denn wer umgezogen ist, hat dort neue Daten. Sind schon viele umgezogen, lieber vorwärts reparieren.

## Was die Nutzer sehen

- **Alte Adresse:** Karte „DSCPLN zieht um“ (nicht während eines Trainings), Dialog mit Schritten, „Datei sichern“ (iPhone: Teilen-Menü, sonst Download). Ist eine Foto-PIN gesetzt, wird sie vorher abgefragt. Nach dem Sichern lassen sich die Daten an der alten Adresse auf Wunsch löschen.
- **Neue Adresse, unbenutztes Gerät:** „Kommst du von der alten Adresse?“ mit Anmelden und Datei importieren. Auf dem iPhone in Safari erst der Hinweis, die App auf den Home-Bildschirm zu legen. Die Karte bleibt, bis importiert oder „Nein, ich bin neu“ getippt wurde.

**Kommt nicht mit:** Foto-PIN (neu einstellen), Mitteilungs- und Kamera-Freigaben, das Geräte-Backup (die Datei ersetzt es), Chats des früheren KI-Coaches (stehen in der Datei, werden nicht importiert), ein laufendes Training, das älter als 24 Stunden ist. Mit Claude verbundene Connectors laufen weiter, ihre URL liegt bei Supabase.

## Fundstellen der alten Adresse

| Stelle | Nötig? |
|---|---|
| `manifest.webmanifest` (`id`, `start_url`, `scope`) | Nein, relativ. Voraussetzung: App liegt im Wurzelverzeichnis der neuen Domain |
| `sw.js`, `index.html`, `oauth/consent/`, `legal/` | Nein, alle Pfade relativ |
| `js/auth.js` (Bestätigungs- und Reset-Mail) | Nein, nimmt die aktuelle Adresse. Sie muss aber in den Redirect URLs stehen (Schritt 5) |
| `supabase/functions/*` | Nein, keine feste Adresse, CORS offen |
| Supabase-Dashboard: Site URL, Redirect URLs | **Ja**, Schritte 5 und 8 |
| `js/config.js` → `APP_MOVE.newUrl` | **Ja**, Schritt 9 |
| `legal/*.html` | **Ja**, Platzhalter und Domain. Der Link auf `github.com/Jali04/gymtrack` im Impressum bleibt richtig |
| `README.md`, `CLAUDE.md`, `docs/best-practices/03` | Ja, Schritt 10 |

## Prüfen in Schritt 10

- [ ] Android-Chrome und iPhone, jeweils installierte App: Datei sichern, neue Adresse installieren, importieren, Neustart. Trainings, Ernährung, Fotos, Einstellungen da
- [ ] iPhone: Ist die Datei in der Auswahl anwählbar? Findet man „Zum Home-Bildschirm“ über den Link?
- [ ] Mit Konto: anmelden, danach Datei importieren, Fotos da, nichts doppelt
- [ ] Foto-PIN neu gesetzt, Datei gelöscht, „Daten hier löschen“ an der alten Adresse
- [ ] Registrierung und „Passwort vergessen“: Mail kommt an, Link führt auf die neue Adresse
- [ ] Claude neu verbinden, eine Frage stellen
- [ ] Offline-Start der neuen App, Pausentimer-Mitteilung
- [ ] Alte Adresse lädt weiter und wird **nicht** umgeleitet
