-- =============================================
-- DSCPLN — Programme der Reihe nach
--
-- in_order = true: Als Nächstes ist dran, was in schedule (Mo bis So) nach der
-- zuletzt trainierten Vorlage kommt, egal an welchem Wochentag.
-- Additiv: Ältere App-Versionen schreiben die Spalte nicht und lassen sie beim
-- Speichern eines Programms unverändert. Sie zeigen weiter die Wochentage.
-- =============================================

alter table public.programs add column if not exists in_order boolean not null default false;
