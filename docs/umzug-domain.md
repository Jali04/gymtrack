# Umzug auf eine eigene Domain

Stand: 22. Dezember 2026. Alte Adresse: `https://jali04.github.io/gymtrack/`. Neue Adresse: noch offen, unten `https://app.example.de/`.

## Das Wichtigste

1. **Browserdaten hängen an der Adresse.** `localStorage` (`gymdb`) und IndexedDB (`dscpln_media`: Fotos, Geräte-Backup) sind unter der neuen Adresse leer. Cloud-Daten kommen nach der Anmeldung wieder, **Fortschrittsfotos und alles von Nutzern ohne Konto nicht**.
2. **Die eigene Domain nicht im Repo `gymtrack` eintragen**, auch keine `CNAME`-Datei. GitHub Pages leitet sonst jeden Aufruf der alten Adresse um, und das lässt sich nicht abschalten.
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

Das Repo `gymtrack` dabei **nicht umbenennen, nicht löschen und nicht privat stellen**: Die MCP-Function in Prod lädt ihren Code per jsDelivr von `gh/Jali04/gymtrack@<Hash>`.

## Reihenfolge

| # | Schritt | Wer |
|---|---|---|
| 1 | Domain kaufen, Support-Postfach anlegen | Jali |
| 2 | Domain in den GitHub-Kontoeinstellungen unter Pages **verifizieren** (Schutz vor Übernahme) | Jali |
| 3 | Repo `dscpln-web` (öffentlich) anlegen; Workflow in `gymtrack`, der `main` samt `CNAME`-Datei dorthin schiebt (Deploy-Key, nur Schreibrecht auf dieses Repo) | Claude, Key hinterlegt Jali |
| 4 | DNS setzen (Subdomain: `CNAME` auf `jali04.github.io`), Domain in **`dscpln-web`** eintragen, „Enforce HTTPS“ an. DNS und Zertifikat brauchen bis zu 24 Stunden | Jali |
| 5 | Neue Adresse testen, `APP_MOVE.newUrl` ist noch leer, Nutzer merken nichts | Claude + Jali |
| 6 | Supabase: neue Adresse zusätzlich in die **Redirect URLs** (exakt, ohne Wildcard), eigenen **SMTP** einrichten. Alte Einträge bleiben | Jali |
| 7 | Rechtstexte: Name, Anschrift, Support-Mail, Domain | Claude, Angaben von Jali |
| 8 | Supabase **Site URL** auf die neue Adresse. Ab dann öffnet Claude die Zustimmungsseite unter `https://app.example.de/oauth/consent/`. Sofort einmal mit Claude neu verbinden | Jali |
| 9 | `APP_MOVE.newUrl` in `js/config.js` eintragen (PR mit Versionsbump). **Ab hier sehen Nutzer den Umzugshinweis** | Claude, Merge Jali |
| 10 | Mit echten Geräten prüfen (unten), danach README, `CLAUDE.md` und Leitfäden auf die neue Adresse | beide |
| 11 | Frühestens nach 6 Monaten: alte Adresse abschalten, alte Redirect-URL entfernen | Jali entscheidet |

**Zurück:** `newUrl` wieder leeren und Site URL zurückstellen. Solange die alte Adresse steht, geht nichts verloren.

## Was die Nutzer sehen

- **Alte Adresse:** Karte „DSCPLN zieht um“, Dialog mit Schritten, „Datei sichern“ (iPhone: Teilen-Menü, sonst Download).
- **Neue Adresse, unbenutztes Gerät:** „Kommst du von der alten Adresse?“ mit Anmelden und Datei importieren. Auf dem iPhone in Safari erst der Hinweis, die App auf den Home-Bildschirm zu legen. Die Karte bleibt, bis importiert oder „Nicht nötig“ getippt wurde.

**Kommt nicht mit:** Foto-PIN (neu einstellen), Mitteilungs- und Kamera-Freigaben, das Geräte-Backup (die Datei ersetzt es), Chats des früheren KI-Coaches (stehen in der Datei, werden nicht importiert). Mit Claude verbundene Connectors laufen weiter, ihre URL liegt bei Supabase.

## Fundstellen der alten Adresse

| Stelle | Nötig? |
|---|---|
| `manifest.webmanifest` (`id`, `start_url`, `scope`) | Nein, relativ. Voraussetzung: App liegt im Wurzelverzeichnis der neuen Domain |
| `sw.js`, `index.html`, `oauth/consent/`, `legal/` | Nein, alle Pfade relativ |
| `js/auth.js` (Bestätigungs- und Reset-Mail) | Nein, nimmt die aktuelle Adresse. Sie muss aber in den Redirect URLs stehen (Schritt 6) |
| `supabase/functions/*` | Nein, keine feste Adresse, CORS offen |
| Supabase-Dashboard: Site URL, Redirect URLs | **Ja**, Schritte 6 und 8 |
| `js/config.js` → `APP_MOVE.newUrl` | **Ja**, Schritt 9 |
| `legal/*.html` | **Ja**, Platzhalter und Domain. Der Link auf `github.com/Jali04/gymtrack` im Impressum bleibt richtig |
| `README.md`, `CLAUDE.md`, `docs/best-practices/03` | Ja, Schritt 10 |

## Prüfen in Schritt 10

- [ ] Android-Chrome und iPhone, jeweils installierte App: Datei sichern, neue Adresse installieren, importieren, Neustart. Trainings, Ernährung, Fotos, Einstellungen da
- [ ] Mit Konto: anmelden, danach Datei importieren, Fotos da, nichts doppelt
- [ ] Registrierung und „Passwort vergessen“: Mail kommt an, Link führt auf die neue Adresse
- [ ] Claude neu verbinden, eine Frage stellen
- [ ] Offline-Start der neuen App, Pausentimer-Mitteilung
- [ ] Alte Adresse lädt weiter und wird **nicht** umgeleitet
