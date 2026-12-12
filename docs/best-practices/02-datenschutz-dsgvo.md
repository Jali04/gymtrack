# 02 · Datenschutz & DSGVO

> Ziel: Nutzer verstehen, was mit ihren Daten passiert, geben bewusst ihre Einwilligung, und können ihre Daten jederzeit mitnehmen oder löschen.

**Hinweis:** Das hier ist eine technische Orientierung, keine Rechtsberatung. Vor dem öffentlichen Launch die Datenschutzerklärung mit einem Generator für Apps erstellen (z. B. eRecht24, Dr. Schwenke/datenschutz-generator.de) und im Zweifel einmal anwaltlich prüfen lassen.

## Warum das bei DSCPLN besonders wichtig ist

Körpergewicht, Körpermaße, Fortschrittsfotos, Krankheitsmodus („sick“), Supplements und Ernährung sind **Gesundheitsdaten** und damit eine **besondere Kategorie personenbezogener Daten (Art. 9 DSGVO)**. Dafür gilt:

- Verarbeitung nur mit **ausdrücklicher Einwilligung** (Art. 9 Abs. 2 lit. a). Ein Häkchen „Ich habe die Datenschutzerklärung gelesen" reicht nicht; es braucht eine eigene, aktive Einwilligung speziell für Gesundheitsdaten, die widerrufbar ist.
- Höhere Anforderungen an Sicherheit (Art. 32): Verschlüsselung, Zugriffskontrolle, Protokollierung.
- Wahrscheinlich ist eine **Datenschutz-Folgenabschätzung (DSFA, Art. 35)** sinnvoll; für eine kleine App reicht ein knappes Dokument (welche Daten, welche Risiken, welche Maßnahmen).

## Was schon gut ist

- App funktioniert **ohne Konto lokal** (`localStorage`). Cloud-Sync ist optional. Das ist echtes Privacy by Default.
- Datenexport als JSON existiert (Einstellungen → „Daten exportieren").
- RLS trennt Nutzerdaten strikt.
- Kein Tracking, keine Werbung, keine Analytics. Das unbedingt so lassen oder nur datensparsame, cookielose Lösungen einsetzen.
- Claude-Anbindung läuft über das eigene Konto des Nutzers und nur nach OAuth-Zustimmung.

## Was fehlt

### 🟠 Datenschutzerklärung

> **In Arbeit:** Entwurf in PR #68 (`legal/datenschutz.html`), Platzhalter für Name/Anschrift/E-Mail offen, bis die eigene Domain steht.
Muss in der App und auf der Website erreichbar sein (max. 2 Klicks, auch ohne Login). Inhalte speziell für DSCPLN:
- Verantwortlicher (Name, Anschrift, E-Mail).
- Welche Daten: Konto (E-Mail), Trainingsdaten, Körperdaten, Fotos, Ernährung, Supplements, Abwesenheiten (inkl. „krank").
- Zwecke und Rechtsgrundlagen (Art. 6 Abs. 1 lit. b für Vertrag/Konto, Art. 9 Abs. 2 lit. a für Gesundheitsdaten).
- **Auftragsverarbeiter / Empfänger:** Supabase (Hosting/DB/Auth), GitHub Pages (Hosting, IP-Logs), jsDelivr/unpkg (CDN), Google Fonts (solange eingebunden), Open Food Facts (Barcode-Suche), Mail-Anbieter, später ggf. Sentry o. ä.
- **Drittlandübermittlung:** GitHub (USA), CDNs, Supabase je nach Region. EU-US Data Privacy Framework nennen, wo zertifiziert.
- Claude-Connector: Daten gehen nur an Anthropic, wenn der Nutzer selbst verbindet; dann gilt Anthropics Datenschutz für das Konto des Nutzers.
- Speicherdauer, Löschung, Betroffenenrechte, Beschwerderecht bei der Aufsichtsbehörde (für dich als österreichischen Verantwortlichen: Datenschutzbehörde, dsb.gv.at).

### ✅ Konto- und Datenlöschung in der App

> **Erledigt** in PR #61 (v5.46): Edge Function `delete-account` + Button in der App. Die Web-Lösch-URL (`legal/konto-loeschen.html`) kommt mit PR #68.
Es gibt aktuell keinen „Konto löschen"-Button. Das ist DSGVO-Pflicht (Art. 17) **und** Pflicht für App Store (Guideline 5.1.1(v)) und Google Play (Löschlink auch im Web).

Umsetzung:
1. Edge Function `delete-account` (verify_jwt an): liest `auth.uid()` aus dem Token, löscht mit Service-Role `auth.admin.deleteUser(uid)`. Dank `on delete cascade` verschwinden alle Tabellenzeilen mit.
2. Vorher Storage-Dateien des Nutzers löschen (falls Fotos künftig in Storage liegen).
3. In der App: Einstellungen → Konto → „Konto und alle Daten löschen", mit Bestätigung (Passwort oder getippter Text), danach lokale Daten leeren.
4. Web-Seite `/account-delete/` mit Anleitung oder Login + Button (für Google Play nötig).
5. Backups: In der Datenschutzerklärung sagen, dass Daten in Backups nach spätestens X Tagen (Backup-Aufbewahrung) verschwinden.

### 🟠 Einwilligung für Gesundheitsdaten
> **Offen:** Der MCP-Connector prüft die Einwilligung noch nicht. Konten ohne Einwilligung können über Claude weiter Cloud-Daten lesen und schreiben. Fix: Token-Check in `supabase/functions/mcp` um `user_metadata.consent_health_version` erweitern (sonst `403` mit Hinweis), Zustimmungsseite `oauth/consent/` um die Übermittlung an Anthropic (USA) ergänzen. Braucht Function-Deploy mit OK.

> **In Arbeit:** PR #68. Häkchen bei der Registrierung (inkl. 18+), Abfrage für bestehende Konten, ohne Einwilligung kein Sync. Gespeichert in den Auth-Metadaten statt in `profiles` (keine Schemaänderung); eine insert-only-Tabelle `consent_log` als stärkerer Nachweis ist offen.
Beim Registrieren (bzw. beim ersten Aktivieren des Cloud-Syncs) eine eigene Checkbox, nicht vorausgewählt:
> „Ich willige ein, dass DSCPLN meine Trainings-, Körper- und Ernährungsdaten (Gesundheitsdaten) speichert, um sie zwischen meinen Geräten zu synchronisieren. Ich kann die Einwilligung jederzeit widerrufen, indem ich den Sync ausschalte oder mein Konto lösche."

Zeitpunkt und Version der Einwilligung in `profiles` speichern (`consent_health_at`, `consent_version`), damit sie nachweisbar ist.

### ✅ Google Fonts lokal hosten

> **Erledigt** in PR #66 (v5.48): `fonts/` + `css/fonts.css`, auch auf der OAuth-Zustimmungsseite.
`index.html` lädt Fonts von `fonts.googleapis.com`. Dabei geht die IP an Google; deutsche Gerichte (LG München I, 2022) haben das ohne Einwilligung als Verstoß gewertet. **Fix:** Bebas Neue, DM Sans und Orbitron als `woff2` nach `fonts/` legen, `@font-face` in `css/styles.css`, in `sw.js` cachen. Bonus: schneller und offline.

### 🟠 Auftragsverarbeitungsverträge (AVV/DPA)
- **Supabase:** DPA im Dashboard abschließen (Organization → Legal Documents). Region prüfen: Projekt idealerweise in der EU (z. B. Frankfurt `eu-central-1`). Falls das jetzige Projekt außerhalb der EU liegt, das neue Prod-Projekt (siehe 03) in der EU anlegen. *(Geprüft 2026-12-09: Prod liegt in `eu-west-1`, Irland ✅. DPA noch offen.)*
- Mail-Anbieter, Error-Tracking etc.: jeweils DPA.

### 🟠 Verzeichnis von Verarbeitungstätigkeiten (VVT)
Eine einfache Tabelle (Markdown reicht, privat ablegen): Verarbeitung, Zweck, Datenkategorien, Empfänger, Löschfrist, Schutzmaßnahmen.

### 🟡 Datensparsamkeit
- **Fortschrittsfotos** sind die sensibelsten Daten der App. **Entscheidung Jali (2026-12-12): sie bleiben nur auf dem Gerät**, kein Cloud-Sync (in `tools/check-sync.mjs` als `NOT_SYNCED` vermerkt). Falls später gewünscht: eigenes Opt-in und ein **privater Storage-Bucket** mit RLS und kurzen Signed-URLs statt Base64 in der Tabelle.
- `ai_chats`: wenn ungenutzt, entfernen.
- In Logs (Edge Functions, Konsole) keine Trainings- oder Körperdaten schreiben, nur IDs und Fehlercodes.

### 🟡 Datenpanne: Plan haben
Bei einem Leak muss innerhalb von **72 Stunden** die Aufsichtsbehörde informiert werden (Art. 33), bei hohem Risiko auch die Nutzer (Art. 34). Ablauf in [07-monitoring-logging-incidents.md](07-monitoring-logging-incidents.md).

## Betroffenenrechte technisch abbilden

| Recht | Umsetzung in DSCPLN |
|---|---|
| Auskunft (Art. 15) | JSON-Export (✅ vorhanden), plus E-Mail-Kontakt |
| Berichtigung (Art. 16) | Daten in der App editierbar (✅) |
| Löschung (Art. 17) | „Konto löschen" (✅ PR #61) |
| Datenübertragbarkeit (Art. 20) | JSON-Export (✅), optional CSV für Workouts |
| Widerruf der Einwilligung | Sync ausschalten + Cloud-Daten löschen-Option (❌ fehlt) |

## Kinder und Jugendliche
Mindestalter festlegen. Die Einwilligungsgrenze nach Art. 8 DSGVO liegt in Österreich bei 14 Jahren (§ 4 DSG), in Deutschland bei 16. Wegen der Gesundheitsdaten und künftiger Abos ist **ab 18** (so war es in der früheren Planung vorgesehen) die einfachste und sicherste Wahl. Im Signup „Ich bin mindestens 18 Jahre alt" und in den Store-Angaben passend einstufen.
