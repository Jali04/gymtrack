-- =============================================
-- DSCPLN — Datenbank beschleunigen
--
-- 1. Zugriffsregeln: auth.uid() steht jetzt in einem (select …). Postgres
--    ermittelt den Nutzer damit einmal je Abfrage statt einmal je Zeile.
--    Wer was sehen und ändern darf, bleibt genau gleich. alter policy ändert
--    nur den Ausdruck; Name, Rolle und Befehl der Regel bleiben, und es gibt
--    keinen Moment ohne Regel.
-- 2. Indizes auf user_id für die Tabellen, deren Primärschlüssel (id, user_id)
--    die Suche nach einem Nutzer nicht abdeckt. Hilft beim Laden und beim
--    Löschen eines Kontos. exercises, workouts, templates und deleted_records
--    haben schon einen Index, der mit user_id beginnt.
--
-- Idempotent, ändert keine gespeicherten Daten. Als eine Transaktion einspielen
-- (apply_migration bzw. psql -1): Bekommt eine Tabelle ihre Sperre nicht in
-- 5 Sekunden, bleibt alles beim Alten, und die Migration kann noch einmal laufen.
-- =============================================

set local lock_timeout = '5s';

alter policy "Users can manage their own profile" on public.profiles
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

do $$
declare
  p record;
begin
  for p in
    select * from (values
      ('exercises', 'Users can manage their own exercises'),
      ('workouts', 'Users can manage their own workouts'),
      ('templates', 'Users can manage their own templates'),
      ('programs', 'Users can manage their own programs'),
      ('measurements', 'Users can manage their own measurements'),
      ('progress_pics', 'Users can manage their own progress pics'),
      ('supplements', 'Users can manage their own supplements'),
      ('supplement_log', 'Users can manage their own supplement logs'),
      ('achievements', 'Users can manage their own achievements'),
      ('ai_chats', 'Users can manage their own ai chats'),
      ('meal_plans', 'Users can manage their own meal plans'),
      ('nutrition_goals', 'Users can manage their own nutrition goals'),
      ('nutrition_logs', 'Users can manage their own nutrition logs'),
      ('food_library', 'Users can manage their own food library items')
    ) as v(tbl, pol)
  loop
    execute format(
      'alter policy %I on public.%I using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      p.pol, p.tbl);
  end loop;
end;
$$;

-- Nur lesen bzw. löschen, deshalb ohne with check.
alter policy "Users can read their own deleted records" on public.deleted_records
  using ((select auth.uid()) = user_id);
alter policy "Users can clear their own deleted records" on public.deleted_records
  using ((select auth.uid()) = user_id);

create index if not exists achievements_user_id_idx   on public.achievements   (user_id);
create index if not exists ai_chats_user_id_idx       on public.ai_chats       (user_id);
create index if not exists food_library_user_id_idx   on public.food_library   (user_id);
create index if not exists meal_plans_user_id_idx     on public.meal_plans     (user_id);
create index if not exists measurements_user_id_idx   on public.measurements   (user_id);
create index if not exists nutrition_logs_user_id_idx on public.nutrition_logs (user_id);
create index if not exists programs_user_id_idx       on public.programs       (user_id);
create index if not exists progress_pics_user_id_idx  on public.progress_pics  (user_id);
create index if not exists supplement_log_user_id_idx on public.supplement_log (user_id);
create index if not exists supplements_user_id_idx    on public.supplements    (user_id);
