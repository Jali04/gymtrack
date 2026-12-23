-- =============================================
-- DSCPLN — Löschungen merken, damit sie auf allen Geräten ankommen
--
-- Bisher verschwand eine gelöschte Zeile spurlos. Ein zweites Gerät mit alter
-- Kopie konnte „anderswo gelöscht“ nicht von „nur hier vorhanden“ unterscheiden
-- und hat den Eintrag wieder hochgeladen.
--
-- 1. deleted_records: Tabelle, ID und letzter Zeitstempel (version) des
--    gelöschten Eintrags. Kein Inhalt. Wird mit dem Konto gelöscht.
-- 2. Trigger nach dem Löschen: legt den Merker an, auch wenn eine alte
--    App-Version löscht.
-- 3. Trigger vor dem Einfügen: eine Kopie, die nicht neuer ist als der gelöschte
--    Stand, wird still übersprungen. Eine neuere (Rückgängig, spätere Änderung)
--    gilt und entfernt den Merker.
--
-- Verglichen wird nur mit dem Zeitstempel des Eintrags selbst, nie mit der Uhr
-- des Servers. Additiv und idempotent, bestehende Daten bleiben unverändert.
-- =============================================

create table if not exists public.deleted_records (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete cascade not null,
  table_name text not null,
  record_id text not null,
  version bigint not null,
  deleted_at timestamptz not null default now(),
  unique (user_id, table_name, record_id)
);

alter table public.deleted_records enable row level security;

-- Angelegt wird nur durch den Trigger, deshalb keine Policy für insert/update.
-- Löschen darf der Nutzer seine Merker, das braucht skip_deleted_copy().
drop policy if exists "Users can read their own deleted records" on public.deleted_records;
create policy "Users can read their own deleted records" on public.deleted_records
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can clear their own deleted records" on public.deleted_records;
create policy "Users can clear their own deleted records" on public.deleted_records
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.deleted_records from anon, authenticated;
grant select, delete on public.deleted_records to authenticated;
grant all on public.deleted_records to service_role;

create or replace function public.remember_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.deleted_records (user_id, table_name, record_id, version)
  select old.user_id, tg_table_name, old.id, old.updated_at
  -- Beim Löschen des Kontos gibt es den Nutzer hier schon nicht mehr.
  where exists (select 1 from auth.users u where u.id = old.user_id)
  on conflict (user_id, table_name, record_id)
    do update set version = greatest(public.deleted_records.version, excluded.version), deleted_at = now();
  return null;
end;
$$;

-- Läuft bewusst mit den Rechten des Aufrufers: Er sieht nur eigene Merker.
create or replace function public.skip_deleted_copy()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.deleted_records d
    where d.user_id = new.user_id and d.table_name = tg_table_name and d.record_id = new.id
      and new.updated_at <= d.version
  ) then
    return null;
  end if;
  delete from public.deleted_records d
  where d.user_id = new.user_id and d.table_name = tg_table_name and d.record_id = new.id;
  return new;
end;
$$;

revoke execute on function public.remember_deleted() from public, anon, authenticated;
revoke execute on function public.skip_deleted_copy() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'exercises', 'workouts', 'templates', 'programs', 'measurements', 'supplements', 'supplement_log',
    'achievements', 'ai_chats', 'nutrition_logs', 'food_library', 'meal_plans'
  ] loop
    execute format('drop trigger if exists remember_deleted on public.%I', t);
    execute format('create trigger remember_deleted after delete on public.%I
      for each row execute function public.remember_deleted()', t);
    execute format('drop trigger if exists skip_deleted_copy on public.%I', t);
    execute format('create trigger skip_deleted_copy before insert on public.%I
      for each row execute function public.skip_deleted_copy()', t);
  end loop;
end;
$$;
