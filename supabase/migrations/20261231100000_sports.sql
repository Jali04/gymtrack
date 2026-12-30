-- =============================================
-- DSCPLN — Eigene Sportarten (Lab)
--
-- sports beschreibt nur, wie eine Sportart heißt und was man dazu einträgt.
-- Die Einheiten selbst sind normale Zeilen in workouts, dort ändert sich nichts.
--
-- fields:   Liste der Bausteine, z. B. [{"id":"counter","kind":"counter","name":"Routen"}]
-- draft:    Entwurf von einer verbundenen KI, den der Nutzer erst übernehmen muss
-- archived: ausgeblendet, frühere Einheiten bleiben
--
-- Additiv und idempotent, bestehende Daten bleiben unverändert.
-- =============================================

create table if not exists public.sports (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null check (char_length(name) between 1 and 60),
  icon text not null default 'other' check (char_length(icon) <= 40),
  domain text not null default 'gym' check (domain in ('gym', 'mobility')),
  fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array' and octet_length(fields::text) <= 8000),
  draft boolean not null default false,
  archived boolean not null default false,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.sports enable row level security;

drop policy if exists "Users can manage their own sports" on public.sports;
create policy "Users can manage their own sports" on public.sports
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.sports from anon, authenticated;
grant select, insert, update, delete on public.sports to authenticated;
grant all on public.sports to service_role;

create index if not exists sports_user_id_idx on public.sports (user_id);

-- Löschungen merken wie bei den übrigen Tabellen (20261223150000_deleted_records.sql)
drop trigger if exists remember_deleted on public.sports;
create trigger remember_deleted after delete on public.sports
  for each row execute function public.remember_deleted();
drop trigger if exists skip_deleted_copy on public.sports;
create trigger skip_deleted_copy before insert on public.sports
  for each row execute function public.skip_deleted_copy();
