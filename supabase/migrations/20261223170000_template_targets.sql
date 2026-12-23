-- =============================================
-- DSCPLN — Zielwerte in Vorlagen
--
-- targets: Übungs-ID → { sets, repsMin, repsMax }, alles optional. Leer = kein Ziel.
-- Additiv: Ältere App-Versionen schreiben die Spalte nicht und lassen sie beim
-- Speichern einer Vorlage unverändert.
-- =============================================

alter table public.templates add column if not exists targets jsonb;
