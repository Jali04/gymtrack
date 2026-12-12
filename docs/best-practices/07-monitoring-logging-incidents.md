# 07 · Monitoring, Fehler-Logging & Incidents

> Ziel: Du erfährst von Fehlern, bevor Nutzer sich beschweren, und weißt im Ernstfall genau, was zu tun ist.

## Ist-Zustand

- `window.onerror` und `onunhandledrejection` in `index.html` fangen Fehler, zeigen einen Toast und loggen in die Konsole. Die Konsole des Nutzers siehst du aber nie.
- Edge-Function-Logs im Supabase-Dashboard.
- Keine Uptime-Überwachung, keine Alarme.

## 1. Frontend-Fehler sammeln

**Option A: Sentry** (Free-Tier reicht am Anfang; EU-Region `de.sentry.io` wählen, DPA abschließen).
- SDK lokal ins Repo legen (siehe Security: keine Live-CDN-Skripte), in `_reportError` einhängen.
- `sendDefaultPii: false`, `beforeSend` nutzen, um Breadcrumbs mit Nutzereingaben zu entfernen. **Keine Trainings-/Körperdaten an Sentry.**
- Release = App-Version setzen, dann siehst du, welche Version welche Fehler hat.

**Option B: Selbstgebaut, datensparsam.** Tabelle `client_errors` (nur `insert` für `anon`/`authenticated`, kein `select`), Edge Function oder direkter Insert mit: Version, Fehlermeldung, Datei:Zeile, User-Agent gekürzt, Zeitstempel. Kein Nutzer-ID-Bezug nötig. Rate-Limit beachten.

In beiden Fällen in der Datenschutzerklärung erwähnen.

## 2. Backend beobachten

- **Supabase Logs Explorer**: Auth-Fehler, 4xx/5xx der Edge Functions, Postgres-Fehler. Gespeicherte Abfragen anlegen, z. B. „5xx der `mcp`-Function letzte 24 h".
- **Supabase Reports**: DB-Größe, Verbindungen, API-Requests. Wachstum im Blick behalten (Base64-Fotos!).
- **Strukturiert loggen** in Edge Functions: `console.log(JSON.stringify({level:'error', fn:'mcp', tool, code, userId}))`. Keine Payloads mit Gesundheitsdaten, keine Tokens.

## 3. Uptime & Alarme

Kostenlose Monitore (UptimeRobot, Better Stack, Cronitor …):
- `https://<domain>/` (Frontend)
- `https://<ref>.supabase.co/auth/v1/health`
- `https://<ref>.supabase.co/functions/v1/mcp/.well-known/oauth-protected-resource`

Alarm per E-Mail/Push. Supabase-Statusseite abonnieren (status.supabase.com), ebenso GitHub Status.

## 4. Produktmetriken ohne Tracking

Du willst wissen, ob Leute die App nutzen, ohne sie zu überwachen:
- Aggregierte Zahlen direkt aus der DB (Anzahl aktiver Nutzer pro Woche = Nutzer mit Workout in den letzten 7 Tagen), per SQL, nur für dich.
- Wenn Web-Analytics, dann cookielos und EU-gehostet (Plausible, Umami self-hosted), nie Google Analytics für eine Gesundheits-App.

## 5. Incident-Plan (Runbook)

Leg diese Liste ausgedruckt/als Notiz ab, im Ernstfall denkt man nicht klar.

1. **Erkennen & einschätzen:** Was ist kaputt? Seit wann? Wie viele Nutzer? Datenverlust oder Datenleck möglich?
2. **Eindämmen:**
   - Bug im Frontend → Rollback (siehe 05).
   - Leck/Missbrauch → betroffene Keys rotieren (Supabase: JWT-Secret/API-Keys), betroffene Function deaktivieren, OAuth-Clients widerrufen, ggf. Sessions aller Nutzer invalidieren.
3. **Beheben**, Ursache finden, Test schreiben.
4. **Datenschutz prüfen:** Sind personenbezogene Daten betroffen? Dann **innerhalb von 72 h Meldung an die Aufsichtsbehörde** (für dich in Österreich: Datenschutzbehörde, dsb.gv.at) (Art. 33 DSGVO), bei hohem Risiko Nutzer informieren (Art. 34). Auch dokumentieren, wenn du *nicht* meldest, und warum.
5. **Kommunizieren:** kurze, ehrliche Nachricht an Nutzer (In-App-Banner / E-Mail / Statusseite).
6. **Post-Mortem** (für dich): Was ist passiert, warum, was ändern wir. Ohne Schuldzuweisung.

### Vorfall-Log
Kurz festhalten, damit sich Fehler nicht wiederholen:

| Datum | Was | Auswirkung | Entdeckt durch | Behoben | Vorbeugung |
|---|---|---|---|---|---|
| 2026-12 | PR #72 löschte versehentlich die Sync-Mappings für Supplements | v5.51–v5.52: Supplements und Einnahmen synchronisierten nicht, Claude-Supplements kamen nicht in der App an; keine Daten verloren | Code-Review | PR #73 (v5.52) | `tools/check-sync.mjs` in CI, Diff-Regel in 04 |

## 6. Support

- Eine Support-Adresse (z. B. `support@<domain>`), in App, Store-Eintrag und Impressum.
- In der App „Problem melden" → öffnet Mail mit vorausgefüllter App-Version, Gerät, Sync-Status (keine Daten).
- Häufige Fragen (FAQ) in der App (es gibt schon einen Guide, `js/guide.js`), z. B. „Sync hängt", „Daten auf neues Handy", „Claude verbinden".
