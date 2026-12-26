# 03 · Umgebungen: Prod, Staging, Dev

> Ziel: Kein Experiment, keine Migration und kein Test berührt je echte Nutzerdaten, bevor es woanders funktioniert hat.

## Ist-Zustand

- **Zwei Supabase-Projekte:** Prod (`delftllxvzpkbdarqdpd`) und seit 2026-12-22 „DSCPLN Dev“ mit reinen Testdaten. Die native Entwicklungs-App nutzt nur Dev, die Web-App weiterhin nur Prod.
- `js/config.js` hat URL und Key fest eingetragen.
- GitHub Pages deployt `main` direkt auf https://jali04.github.io/gymtrack/.
- Edge Function `mcp` wird von Hand deployed, Stub gepinnt auf einen Commit.

Neue Migrationen laufen zuerst in Dev, dann mit OK in Prod. Für Web-App und MCP-Connector fehlt die Trennung noch. Warum sie wichtig ist: Die Einwilligungsabfrage, der Passwort-Reset und der Sync-Fix aus PR #73 konnten ohne Dev-Projekt nur lokal getestet werden; es hätte den Sync-Ausfall aus PR #72 vor dem Release gezeigt.

## Zielbild

| Umgebung | Supabase-Projekt | Frontend | Wer nutzt es |
|---|---|---|---|
| **Local** | Supabase CLI (`supabase start`, Docker) *oder* Dev-Projekt | `python -m http.server` / Playwright | du, Claude-Sessions |
| **Dev/Staging** | `dscpln-dev` (Free Plan) | GitHub Pages Preview oder zweites Repo/Branch `staging` | du, Beta-Tester |
| **Prod** | `dscpln-prod` (am besten Pro Plan, EU-Region) | eigene Domain, z. B. `app.dscpln.de` | echte Nutzer |

## Schritte

1. **Neues Supabase-Projekt anlegen**, nicht das bestehende umbenennen. Entscheidung: Welches wird Prod?
   - Variante A (empfohlen, wenn schon echte Nutzer drauf sind): bestehendes bleibt Prod, neues wird Dev.
   - Variante B (wenn bisher nur du): neues Prod-Projekt in der EU-Region frisch aufsetzen, Daten einmal migrieren, altes wird Dev.
2. **Schema aus Migrationen aufbauen**, nicht aus dem Dashboard klicken (siehe [06-datenbank-migrationen-backups.md](06-datenbank-migrationen-backups.md)). Wenn sich das Dev-Projekt aus `supabase/migrations/` komplett aufbauen lässt, ist das der Beweis, dass die Migrationen vollständig sind.
3. **Config umgebungsabhängig machen**, ohne Build-Step:
   ```js
   // js/config.js
   const ENVIRONMENTS = {
     prod: { url: 'https://<prod-ref>.supabase.co', anonKey: '…' },
     dev:  { url: 'https://<dev-ref>.supabase.co',  anonKey: '…' },
   };
   const host = location.hostname;
   const ENV = (host === 'app.dscpln.de' || host === 'jali04.github.io') ? 'prod' : 'dev';
   const SUPABASE_CONFIG = ENVIRONMENTS[ENV];
   ```
   Lokal und auf Preview-URLs läuft damit automatisch Dev. Zusätzlich ein sichtbares „DEV"-Badge in der Ecke, wenn `ENV !== 'prod'`, damit man nie verwechselt, wo man gerade ist.
4. **Auth-Einstellungen in beiden Projekten pflegen**: Site URL, Redirect-URLs, OAuth-Server, E-Mail-Templates. Liste in einer Checkliste festhalten (die Dashboard-Einstellungen sind nicht im Repo!).
5. **Edge Functions in beiden Projekten deployen**, immer zuerst Dev, dort testen (z. B. MCP mit Claude gegen Dev verbinden), dann Prod.
6. **Testaccounts nur in Dev.** In Prod nur dein eigener echter Account. Ausnahme: ein Demo-Account mit erfundenen Daten für das Store-Review, Anlage nur mit OK, Zugangsdaten nie ins Repo.
7. **Service-Worker-Cache-Namen** enthalten die Umgebung nicht; das ist okay, weil die Origins verschieden sind.

## Regeln

- Prod-Änderungen (Migration, Function-Deploy, Auth-Setting) nur, nachdem sie in Dev liefen, und mit Notiz im PR/Changelog.
- Kein SQL-Editor-Gebastel in Prod. Ausnahme: Notfall, danach sofort als Migration nachziehen.
- Claude-/Agent-Sessions arbeiten standardmäßig gegen Dev. Prod-Zugriff nur mit deinem expliziten OK (das gilt heute schon, siehe CLAUDE.md).
- Daten aus Prod nie nach Dev kopieren (Gesundheitsdaten!). Für Tests Seed-Daten generieren (`supabase/seed.sql`).

## Native App

Die Dev-App („DSCPLN Dev“) hat eine eigene App-ID und nutzt nur das Dev-Projekt; sie lehnt die Prod-Projekt-ID im Code ab. Prod kennen nur die Store-App (TestFlight und Store) und bis dahin die private App zum Selbstinstallieren. Regeln in [`CLAUDE.md`](../../CLAUDE.md#native-app-mobile), Ablauf in [10](10-native-apps-app-stores.md).

## Eigene Domain

GitHub Pages unterstützt Custom Domains mit HTTPS. Vorteile: professionell, unabhängig vom GitHub-Nutzernamen, später leichter Umzug (z. B. zu Cloudflare Pages oder Netlify, die auch Security-Header setzen können). Achtung: Domainwechsel ändert die Origin, also `localStorage` und Service Worker. Deshalb **vor** dem öffentlichen Launch umziehen, nicht danach, und eine Export/Import-Anleitung für bestehende Nutzer bereitstellen.
