# AGENTS.md · Spezialisierte Agents für DSCPLN

Dieses Repo hat ein kleines Team aus spezialisierten KI-Agents, die die wichtigsten Software-Engineering-Bereiche abdecken. Jeder Agent ist als Claude-Code-Subagent unter [`.claude/agents/`](.claude/agents/) definiert und kann direkt genutzt werden.

**Verbindliche Regeln für alle Agents (und jede andere KI im Repo) stehen in [`CLAUDE.md`](CLAUDE.md).** Hintergrund und Empfehlungen: [`docs/best-practices/`](docs/best-practices/README.md).

## Das Team

| Agent | Bereich | Wann einsetzen | Darf ändern? |
|---|---|---|---|
| [`security-reviewer`](.claude/agents/security-reviewer.md) | Security | Auth, RLS, XSS/Escaping, Secrets, Edge Functions, MCP/OAuth | nein, nur Befunde |
| [`privacy-officer`](.claude/agents/privacy-officer.md) | Datenschutz/DSGVO | neue Daten, Drittanbieter, Export/Löschung, Datenschutztexte | nein, nur Befunde |
| [`database-engineer`](.claude/agents/database-engineer.md) | Datenbank & Sync | Schema, Migrationen, RLS-Policies, `sync.js`, localStorage-Format | ja |
| [`frontend-ux`](.claude/agents/frontend-ux.md) | UI, UX, Accessibility | neue Screens, Modals, Formulare, i18n | ja |
| [`qa-engineer`](.claude/agents/qa-engineer.md) | Testing & QA | vor jedem PR, nach jedem Bugfix | ja (Tests) |
| [`release-manager`](.claude/agents/release-manager.md) | Release & DevOps | Versionsbump, Merge-Check, Deploys, Rollback, CI | nein, nur Prüfung/Plan |
| [`architect`](.claude/agents/architect.md) | Architektur & Code-Qualität | größere Features, Refactorings, „wo gehört das hin?“ | nein, nur Plan |
| [`mobile-release`](.claude/agents/mobile-release.md) | Native Apps & Stores | Capacitor/React Native, App Store, Google Play | nein, nur Plan |
| [`personal-trainer`](.claude/agents/personal-trainer.md) | Fachwissen Training | Übungen, Muskeln, Progression, Coach-Tipps, Comeback | nein, nur Befunde |
| [`nutritionist`](.claude/agents/nutritionist.md) | Fachwissen Ernährung | Kalorien/Makros, Lebensmitteldaten, Supplements | nein, nur Befunde |

## Grundprinzip

**Eine Session setzt um, die Spezialisten prüfen.** Aufgaben werden nicht vorab auf alle Agents verteilt: wer umsetzt, braucht den vollen Kontext, und parallele Teil-Umsetzungen widersprechen sich leicht. Die passenden Agents prüfen den fertigen Diff, bevor der PR als fertig gilt, und ihr Ergebnis steht in der PR-Beschreibung. Das ist Pflicht, Details in [`CLAUDE.md`](CLAUDE.md#agent-reviews-pflicht).

## Typische Abläufe

**Neues Feature**
1. `architect`: wo gehört der Code hin, wie schneiden wir die PRs?
2. Umsetzung (Hauptsession, bei UI mit `frontend-ux`, bei Daten mit `database-engineer`).
3. `qa-engineer`: Tests bei 390×844.
4. `security-reviewer` und, wenn neue Daten dazukommen, `privacy-officer`.
5. `release-manager`: Version, PR-Text, Prod-Schritte.

**Bugfix**
`qa-engineer` reproduziert mit einem Test (rot auf `main`), Fix, Test grün, `release-manager` prüft den Bump.

**Datenbankänderung**
`database-engineer` schreibt Migration und testet lokal gegen Postgres, `security-reviewer` prüft RLS, `release-manager` plant die Prod-Reihenfolge. Prod nur mit OK des Inhabers.

**Vor einem öffentlichen Release**
Alle Reviewer einmal über den Stand laufen lassen und gegen [`00-release-checkliste.md`](docs/best-practices/00-release-checkliste.md) abgleichen.

## Nutzung

- **Claude Code:** Agents werden laut `CLAUDE.md` vor jedem PR verpflichtend aufgerufen, außerdem gezielt auf Zuruf, z. B. „Lass den security-reviewer über den Diff schauen“.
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
