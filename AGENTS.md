# AGENTS.md · Spezialisierte Agents für DSCPLN

Dieses Repo hat ein kleines Team aus spezialisierten KI-Agents, die die wichtigsten Software-Engineering-Bereiche abdecken. Jeder Agent ist als Claude-Code-Subagent unter [`.claude/agents/`](.claude/agents/) definiert und kann direkt genutzt werden.

**Verbindliche Regeln für alle Agents (und jede andere KI im Repo) stehen in [`CLAUDE.md`](CLAUDE.md).** Hintergrund und Empfehlungen: [`docs/best-practices/`](docs/best-practices/README.md).

## Das Team

| Agent | Bereich | Wann einsetzen | Darf ändern? |
|---|---|---|---|
| [`security-reviewer`](.claude/agents/security-reviewer.md) | Security | Auth, RLS, XSS/Escaping, Secrets, Edge Functions, MCP/OAuth | nein, nur Befunde |
| [`privacy-officer`](.claude/agents/privacy-officer.md) | Datenschutz/DSGVO | neue Daten, Drittanbieter, Export/Löschung, Datenschutztexte | nein, nur Befunde |
| [`database-engineer`](.claude/agents/database-engineer.md) | Datenbank & Sync | Schema, Migrationen, RLS-Policies, Sync und lokales Datenformat (Web und `mobile/`) | ja |
| [`frontend-ux`](.claude/agents/frontend-ux.md) | UI, UX, Accessibility | neue Screens, Modals, Formulare, i18n; Web und `mobile/` | ja |
| [`qa-engineer`](.claude/agents/qa-engineer.md) | Testing & QA | große Änderungen, knifflige Bugfixes | ja (Tests) |
| [`release-manager`](.claude/agents/release-manager.md) | Release & DevOps | Versionen, Merge-Check, Deploys, Dev/Prod-Trennung, Rollback, CI | nein, nur Prüfung/Plan |
| [`architect`](.claude/agents/architect.md) | Architektur & Code-Qualität | größere Features, Refactorings, „wo gehört das hin?“ | nein, nur Plan |
| [`mobile-release`](.claude/agents/mobile-release.md) | Native Apps & Stores | React Native/Expo in `mobile/`, App Store, Google Play | nein, nur Befunde/Plan |
| [`personal-trainer`](.claude/agents/personal-trainer.md) | Fachwissen Training | Übungen, Muskeln, Progression, Coach-Tipps, Comeback | nein, nur Befunde |
| [`nutritionist`](.claude/agents/nutritionist.md) | Fachwissen Ernährung | Kalorien/Makros, Lebensmitteldaten, Supplements | nein, nur Befunde |

## Grundprinzip

**Eine Session setzt um, die Spezialisten prüfen.** Aufgaben werden nicht vorab auf alle Agents verteilt: wer umsetzt, braucht den vollen Kontext, und parallele Teil-Umsetzungen widersprechen sich leicht. Geprüft wird der fertige Diff, bevor der PR als fertig gilt, und das Ergebnis steht in der PR-Beschreibung. Wie viel geprüft wird, hängt von der Größe ab:

- **Klein:** Tests und `/code-review`, keine Agents.
- **Sensibel** (Login, Rechte, Nutzerdaten): zusätzlich `/security-review` und `privacy-officer`.
- **Groß:** alle passenden Agents, dazu `/code-review` und `/security-review`.

Das ist Pflicht, genaue Abgrenzung in [`CLAUDE.md`](CLAUDE.md#prüfungen-nach-größe-pflicht). Die Abläufe unten beschreiben große Änderungen, außer wo es anders dasteht.

**Einzige Pflicht-Runde vorab:** Bevor ein Bereich der Web-App in `mobile/` nachgebaut wird, prüfen Agents die alte Version und Jali entscheidet über die Vorschläge.

## Typische Abläufe

**Bereich in der nativen App nachbauen**
1. `frontend-ux` und `architect` prüfen die alte Version, je nach Bereich auch `personal-trainer`, `nutritionist` oder `database-engineer`: doppelt, überladen, umständlich, unnötig?
2. Die Hauptsession macht daraus eine kurze Vorschlagsliste, Jali entscheidet.
3. Umsetzung in `mobile/` durch die Hauptsession.
4. Reviews vor dem PR: `qa-engineer` immer, dazu je nach Diff `frontend-ux`, `database-engineer`, `security-reviewer`, `privacy-officer`, `mobile-release`.
5. `release-manager` bei Änderungen an CI, Version, Dev/Prod-Trennung oder Prod-Schritten und vor jedem TestFlight-/Store-Build.

Verbindlich ist die Beschreibung in [`CLAUDE.md`](CLAUDE.md#native-app-mobile).

**Neues Feature** (für die Web-App nur noch auf Wunsch von Jali)
1. `architect`: wo gehört der Code hin, wie schneiden wir die PRs?
2. Umsetzung (Hauptsession, bei UI mit `frontend-ux`, bei Daten mit `database-engineer`).
3. `qa-engineer`: Web bei 390×844, native App im iPhone-Simulator.
4. `security-reviewer` und, wenn neue Daten dazukommen, `privacy-officer`.
5. `release-manager`: Version, PR-Text, Prod-Schritte.

**Bugfix**
Die Hauptsession reproduziert den Fehler mit einem Test (rot auf `main`), Fix, Test grün, `/code-review`. Den Versionsbump prüft `tools/check-version.mjs`. Bei Login, Rechten oder Nutzerdaten gilt die Stufe „Sensibel“.

**Datenbankänderung**
`database-engineer` schreibt Migration und testet lokal gegen Postgres, `security-reviewer` prüft RLS, `release-manager` plant die Prod-Reihenfolge. Prod nur mit OK des Inhabers.

**Vor einem öffentlichen Release**
Alle Reviewer einmal über den Stand laufen lassen und gegen [`00-release-checkliste.md`](docs/best-practices/00-release-checkliste.md) abgleichen.

## Nutzung

- **Claude Code:** Agents werden laut `CLAUDE.md` je nach Größe der Änderung verpflichtend aufgerufen, außerdem gezielt auf Zuruf, z. B. „Lass den security-reviewer über den Diff schauen“.
- **Andere Tools (Codex, Cursor …):** die Datei des jeweiligen Agents als Rollenanweisung verwenden; die Regeln in `CLAUDE.md` gelten genauso.

## Herkunft: die frühere „Virtual Company“

Vor diesen Agents gab es lokal eine `AGENTS.md` mit 19 Rollen-Prompts (Stand Juni 2026, v4.9). Übernommen wurde, was zum Software-Engineering und zum heutigen Stand passt:
- Personal Trainer und Nutritionist als fachliche Prüfer,
- kritische Nutzerflüsse, Grenzfälle und Schweregrade P0–P3 im `qa-engineer`,
- Designsystem und Daumenzone im `frontend-ux`,
- native Plugins und Mindestversionen im `mobile-release`,
- österreichischer Rechtsrahmen (ECG, MedienG, DSB, Mindestalter 18) im `privacy-officer` und in den Leitfäden,
- Analytics-Datenschutzregeln und Alarme.

Nicht übernommen, weil veraltet: Vercel, Gemini-AI-Coach mit Proxy, Stripe-Annahmen, `aiCoach.js`, `ai_chats`. Die Business-Rollen (CEO, Chief of Staff, Growth, Marketing, Finance, Customer Success, Business Analyst, Data) sind keine Engineering-Agents und bleiben vorerst draußen; sie lassen sich bei Bedarf als weitere Agents ergänzen.

## Pflege

Neue Agents als `.claude/agents/<name>.md` mit Frontmatter (`name`, `description`, optional `tools`) anlegen und hier in die Tabelle eintragen. Wenn sich Regeln ändern, zuerst `CLAUDE.md` anpassen; die Agents verweisen darauf statt Regeln zu duplizieren.
