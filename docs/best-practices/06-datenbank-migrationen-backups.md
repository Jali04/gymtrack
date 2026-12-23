# 06 · Datenbank: Migrationen & Backups

> Ziel: Die Datenbank lässt sich jederzeit aus dem Repo exakt neu aufbauen, und kein Nutzer verliert je Trainingsdaten.

## Ist-Zustand

- `supabase/schema.sql` (Grundschema) plus Dateien in `supabase/migrations/`.
- Unklar, ob Prod exakt diesem Stand entspricht (Änderungen per Dashboard?). Am 2026-12-12 fiel auf, dass `nutrition_goals`, `nutrition_logs` und `food_library` nur in Migrationen standen, nicht in `schema.sql`; nachgetragen und Spalten mit Prod abgeglichen. `tools/check-sync.mjs` prüft seitdem, dass jede synchronisierte Tabelle in `schema.sql` steht. Ein vollständiger Abgleich (`supabase db diff`) fehlt weiter. Laut Notizen stecken manche Felder bewusst in JSON-Blobs (`weekdays`, `week_status`, `exercise_flags`), um Migrationen zu sparen.
- Backups: hängt vom Supabase-Plan ab. **Free-Projekte haben keine herunterladbaren täglichen Backups und werden nach einer Woche Inaktivität pausiert.** Für echte Nutzer ist das nicht tragbar.

## Migrationen

### Werkzeug: Supabase CLI
```sh
supabase link --project-ref <ref>
supabase db pull            # einmalig: aktuellen Prod-Stand als Migration holen (Abgleich!)
supabase migration new add_consent_columns
supabase db push            # gegen Dev, dann gegen Prod
supabase db diff            # Drift zwischen Repo und DB erkennen
```

### Regeln
1. **Jede Schemaänderung ist eine Migration im Repo.** Kein Klicken im Table Editor in Prod.
2. **Dateinamen mit Zeitstempel** (`YYYYMMDDHHMMSS_name.sql`), wie die CLI sie erzeugt. Die bisherigen Namen (`20260601_…`) sind okay, neue im CLI-Format anlegen.
3. **Additiv & abwärtskompatibel (Expand → Migrate → Contract):**
   - *Expand:* neue Spalte/Tabelle nullable bzw. mit Default hinzufügen.
   - *Migrate:* App-Version ausliefern, die beides lesen kann; Daten umschreiben.
   - *Contract:* alte Spalte erst entfernen, wenn keine alte App-Version mehr im Umlauf ist (Wochen, bei nativen Apps Monate).
4. **Neue Tabelle = `enable row level security` + Policies in derselben Migration.**
5. **Idempotent schreiben**, wo möglich (`if not exists`), damit ein zweiter Lauf nicht crasht.
6. `schema.sql` nicht parallel pflegen: entweder als generierten Snapshot (`supabase db dump --schema public`) oder komplett durch Migrationen ersetzen. Zwei Wahrheiten driften auseinander.

### JSON-Blobs vs. Spalten
JSON-Felder sind bequem, aber: keine Validierung, keine Indizes, Konflikte beim Sync überschreiben den ganzen Blob. Faustregel: Daten, nach denen du filterst, die wachsen (Listen) oder die von zwei Geräten parallel geändert werden, gehören in eigene Spalten/Tabellen. Einstellungen und kleine Zustände dürfen JSON bleiben. Ein `jsonb`-Check-Constraint oder eine Schema-Version im Blob (`{"v":2,…}`) hilft beim späteren Umbau.

### localStorage ist auch eine Datenbank
Lokal gespeicherte Daten (`gymdb`) haben ein Schema ohne Migrationssystem. Empfehlung: `db.schemaVersion` einführen und beim Laden eine Kette `migrateV1toV2`, `migrateV2toV3` … laufen lassen, statt überall `|| []`-Defaults zu streuen. So, wie es `normalizeMuscleMap` schon für Muskel-IDs macht.

## Backups

### Stufen
| Stufe | Was | Kosten |
|---|---|---|
| 1 | Nutzer-Export (JSON) in der App ✅, „Jetzt sichern“ (Gerät-Schnappschuss + Cloud) ✅ PR #70/#72 | 0 |
| 2 | Supabase Pro: tägliche Backups, 7 Tage | im Pro-Plan |
| 3 | PITR (Point-in-Time-Recovery) | Add-on |
| 4 | Eigenes Offsite-Backup: nächtlicher `pg_dump` per GitHub Action in ein privates, verschlüsseltes Ziel | ~0 |

Für den Launch mindestens Stufe 2 + 4. Das Offsite-Backup mit `age`/`gpg` verschlüsseln (Gesundheitsdaten!), Aufbewahrung begrenzen (z. B. 30 Tage) und in der Datenschutzerklärung erwähnen.

### Backups testen
Auch das In-App-Backup gehört dazu: einmal einen Schnappschuss auf einem frischen Browserprofil einspielen und prüfen, dass Trainings, Supplements, Ernährung und Einstellungen vollständig zurückkommen. Fortschrittsfotos sind nur lokal (nicht in der Cloud), die Nutzer müssen das wissen.

Ein Backup, das nie zurückgespielt wurde, ist kein Backup. Einmal pro Quartal: Dump in ein frisches Projekt (oder lokal `supabase start`) einspielen und prüfen, dass Login + Daten da sind. Dauer notieren, das ist deine realistische Wiederherstellungszeit.

### Logische Wiederherstellung einzelner Nutzer
Häufigster echter Fall: „Ich habe aus Versehen alles gelöscht." Da RLS-Tabellen `updated_at` haben, aber gelöschte Zeilen weg sind, überlegen: **Soft Delete** (`deleted_at`) für Workouts. Das hilft auch beim Sync (Löschungen sauber auf andere Geräte übertragen).

## Abgleich zwischen Geräten (Web, seit v5.58)
- **Löschungen** merkt sich die Datenbank in `deleted_records` (Tabelle, ID, letzter Zeitstempel, kein Inhalt), per Trigger, also auch bei alten App-Versionen. Andere Geräte entfernen den Eintrag dann ebenfalls. Fehlt ein Eintrag nur, ohne Merker, wird er wieder hochgeladen: „fehlt“ heißt nie „gelöscht“.
- Eine alte Kopie eines gelöschten Eintrags weist die Datenbank ab. Eine neuere (Rückgängig, spätere Änderung, wiederhergestellte Sicherung) gilt und entfernt den Merker. Eine Web-Version vor v5.58 stempelt manche Kopien beim Speichern neu und kann Gelöschtes deshalb noch zurückbringen, bis das Gerät aktualisiert ist.
- Was vor der Tabelle `deleted_records` gelöscht wurde, hat keinen Merker. Mitgelieferte Übungen und Lebensmittel, die damals gelöscht wurden, kommen deshalb mit einem neu angemeldeten Gerät wieder, auch auf den anderen Geräten. Ab jetzt noch einmal gelöscht, bleiben sie weg. Bewusst so: Aus „fehlt in der Cloud“ auf „gelöscht“ zu schließen, hat in Tests auch Nötiges entfernt.
- **Profil und Ziele** werden mit dem letzten bekannten Cloud-Stand (`dscpln_sync_memory`) Feld für Feld zusammengeführt. Geschrieben werden nur geänderte Spalten und nur, wenn die Zeile seit dem Lesen gleich geblieben ist.
- Neue synchronisierte Tabelle: in einer Migration beide Trigger (`remember_deleted`, `skip_deleted_copy`) anlegen, in `schema.sql` in die Liste aufnehmen (prüft `tools/check-sync.mjs`).
- Zeitstempel eines Eintrags sind immer größer als sein vorheriger, auch bei falsch gehender Geräteuhr. Der MCP-Connector macht das noch nicht.
- Tests: `node tools/test-sync.mjs` (mehrere Geräte gegen eine nachgebaute Cloud).

## Performance der DB
- Indizes auf `(user_id, …)` für alle großen Tabellen (teilweise vorhanden: `*_user_domain_idx`). Supabase Performance Advisor prüfen.
- In RLS-Policies `(select auth.uid())` statt `auth.uid()` schreiben; dann wird die Funktion einmal pro Query statt pro Zeile ausgewertet (offizielle Supabase-Empfehlung).
- `progress_pics.data_url` (Base64 in der DB) bläht DB und Backups auf. Langfristig in Storage verschieben.
