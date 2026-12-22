# 12 · Code-Qualität & Architektur

> Ziel: Die App bleibt änderbar, auch wenn sie doppelt so groß wird und mehrere Agents/Menschen daran arbeiten.

## Ist-Zustand

- Vanilla JS, ~40 Dateien, ~850 KB, alles als globale Funktionen/Variablen im `window`-Scope, Reihenfolge der `<script>`-Tags entscheidet über Abhängigkeiten.
- Größte Dateien: `js/workout.js` (~131 KB), `js/nutrition.js` (~72 KB), `js/db.js` und `js/progress.js` (je ~50 KB). Dateien über ~60 KB sind Kandidaten zum Aufteilen, `workout.js` zuerst (z. B. Satz-Eingabe, Timer-Integration, Abschluss/Zusammenfassung).
- Gute Ansätze: geteilte Daten in `js/muscleData.js` (App und Edge Function), `normalize*`-Funktionen für Legacy-Daten.

## Empfehlungen (schrittweise, ohne Big-Bang-Rewrite)

### 1. Kein Rewrite der Web-App
> Die native App in `mobile/` ist seit 2026-12-22 der beschlossene Neubau der Oberfläche ([10](10-native-apps-app-stores.md)). Dieser Leitfaden beschreibt die Web-App, die nur noch Fehlerbehebungen bekommt.

Die App funktioniert. Ein Umbau auf ein Framework bringt Nutzern nichts und kostet Monate. Stattdessen: bei jeder Änderung das berührte Stück ein bisschen besser hinterlassen (Pfadfinderregel).

### 2. Globale Namen zähmen
- Neue Module als Objekt-Namespace: `window.DSCPLN.absences = { … }` statt zehn loser Funktionen. Kollisionen (zwei Dateien definieren `render()`) werden so unmöglich.
- Mittelfristig: ES-Module (`<script type="module">`), funktionieren ohne Build in allen aktuellen Browsern. Erleichtert Tests enorm (siehe 04).

### 3. Daten, Logik und UI trennen
Pro Feature drei Schichten, auch wenn in einer Datei:
- **Daten** (lesen/schreiben von `db`, Migration, Sync-Mapping),
- **Logik** (reine Funktionen: Volumen, Streaks, Muskelzuordnung) → leicht testbar,
- **UI** (DOM bauen, Events).
Reine Logik in eigene Dateien wie `muscleData.js` auslagern, dann kann der MCP-Server sie mitbenutzen statt sie zu duplizieren (heute spiegelt `muscles.ts` JS-Logik von Hand → Drift-Gefahr).

### 4. Ein Rendering-Helfer gegen XSS
> `esc()`/`jsArg()` gibt es seit PR #59 (`js/escape.js`); der Tagged-Template-Helfer unten ist der nächste optionale Schritt.
Statt rohem `innerHTML` mit Template-Strings einen kleinen Tagged-Template-Helfer, der automatisch escaped:
```js
const html = (strings, ...vals) =>
  strings.reduce((out, s, i) => out + s + (i < vals.length ? esc(vals[i]) : ''), '');
// el.innerHTML = html`<div class="exercise-name">${e.name}</div>`;
```
Für bewusst unescaptes HTML eine explizite Markierung (`raw(…)`). Siehe [01-security.md](01-security.md).

### 5. Typen ohne TypeScript
JSDoc-Kommentare + `// @ts-check` am Dateianfang lassen VS Code Fehler zeigen, ohne Build-Step. Zentrale Typen (`Workout`, `Exercise`, `Set`) einmal in `js/types.d.ts` oder JSDoc `@typedef` beschreiben. Das dokumentiert auch das Datenmodell.

### 6. Formatierung & Linting
- **Prettier** + **ESLint** (Flat Config), `.editorconfig`. Einmal das ganze Repo formatieren in einem eigenen PR („nur Formatierung"), danach bleibt es sauber.
- In der CI prüfen (siehe 04).

### 7. Internationalisierung
`js/i18n.js` existiert. Regel: Keine hart codierten deutschen/englischen Strings in neuen Features, immer über `t()`. Pluralformen und Zahlen-/Datumsformate mit `Intl` (`Intl.NumberFormat`, `Intl.DateTimeFormat`, `Intl.PluralRules`).

### 8. Dokumentation
- ✅ `README.md` im Repo-Root *(erledigt in PR #66)*.
- `docs/architecture.md`: Datenfluss (localStorage ↔ sync.js ↔ Supabase ↔ MCP), Datenmodell, wo welche Einstellung liegt.
- Entscheidungen festhalten als kurze **ADRs** (`docs/adr/0001-claude-connector-statt-eigener-ki.md`): Kontext, Entscheidung, Konsequenzen. Spart später die Frage „warum haben wir das so gemacht?".
- `CLAUDE.md` (Regeln) und `AGENTS.md` + `.claude/agents/` (spezialisierte Agents) aktuell halten.
