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
- Jedes Gerät merkt sich je Konto, welche Einträge es zuletzt in der Cloud gesehen hat und was es selbst gelöscht hat (`dscpln_sync_memory`), dazu den letzten Stand von Profil und Zielen (`dscpln_sync_profile`). So lässt sich „anderswo gelöscht“ von „hier neu“ unterscheiden, und beim Profil wird Feld für Feld zusammengeführt.
- Verliert die Cloud Einträge, entfernen die Geräte sie ebenfalls, außer es fehlt fast alles auf einmal. **Nach dem Einspielen eines Supabase-Backups** fehlen die Einträge seit dem Backup: vorher den Schlüsselnamen in `js/sync.js` ändern und ausliefern, dann laden die Geräte sie wieder hoch.
- Löschungen stehen nicht in der Datenbank. Eine App-Version vor v5.58 kann Gelöschtes deshalb kurz zurückholen, das löschende Gerät räumt es beim nächsten Abgleich wieder weg.
- Tests: `node tools/test-sync.mjs` (mehrere Geräte gegen eine nachgebaute Cloud).

## Performance der DB
- Indizes auf `(user_id, …)` für alle großen Tabellen (teilweise vorhanden: `*_user_domain_idx`). Supabase Performance Advisor prüfen.
- In RLS-Policies `(select auth.uid())` statt `auth.uid()` schreiben; dann wird die Funktion einmal pro Query statt pro Zeile ausgewertet (offizielle Supabase-Empfehlung).
- `progress_pics.data_url` (Base64 in der DB) bläht DB und Backups auf. Langfristig in Storage verschieben.
