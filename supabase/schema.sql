-- =============================================
-- GYMTRACK / DSCPLN — Database Schema
-- Place in Supabase SQL Editor to set up tables.
-- =============================================

-- Enable UUID extension if not already active
create extension if not exists "uuid-ossp";

-- 1. PROFILES Table
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  subscription_tier text not null default 'free',
  active_program_id text,
  week_status jsonb not null default '{"weekKey": 0, "mode": "normal"}'::jsonb,
  -- User-scoped maps that used to live only in localStorage. Kept on the
  -- profile row so they survive device changes / cache clears. Protected by the
  -- same row-level security as the rest of the profile (nur der eigene Nutzer).
  custom_categories jsonb not null default '{}'::jsonb, -- Altbestand (bis v5.46): { "Kategorie": "isometric" | … }; seit v5.47 nur gelesen
  exercise_flags jsonb not null default '{}'::jsonb,     -- { exId: { type, domain, muscles, bodyweight, unilateral, machine, archived } }
  settings jsonb not null default '{}'::jsonb,            -- unit, rir, barWeight, plates, weeklyGoal, …
  -- Laufende Session. Lag früher nur im localStorage, womit ein Gerätewechsel
  -- mitten im Training die Session gekostet hat.
  current_workout jsonb,
  current_workout_at bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.profiles enable row level security;

-- subscription_tier darf nur Server-Code (Service Role) ändern, siehe
-- migrations/20261209120000_protect_subscription_tier.sql.

create policy "Users can manage their own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 2. EXERCISES Table
create table public.exercises (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  category text not null,  -- Altbestand (bis v5.46); neue Übungen: '' bzw. 'Cardio'/'Dehnen' für alte App-Versionen
  notes text,
  -- Abteilung: 'gym' | 'mobility'. Gemeinsames Rückgrat statt zwei Silos.
  domain text not null default 'gym',
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.exercises enable row level security;

create policy "Users can manage their own exercises" on public.exercises
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. WORKOUTS Table
create table public.workouts (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  start_time bigint not null,
  end_time bigint,
  date bigint not null,
  exercises jsonb not null, -- Array of exercises inside workout: [{ exId, sets: [...] }]
  template_id text, -- Template the workout was started from (null = free workout)
  template_name text, -- Its name at the time, so a deleted/renamed template stays readable
  notes text,
  -- 'gym' | 'mobility' | 'mixed' — 'mixed' trägt Blöcke beider Abteilungen,
  -- z. B. ein Mobility-Warmup vor der Krafteinheit.
  domain text not null default 'gym',
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.workouts enable row level security;

create policy "Users can manage their own workouts" on public.workouts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. TEMPLATES Table
create table public.templates (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  type text not null,
  exercise_ids jsonb not null, -- Array of exercise IDs
  -- 'gym' | 'mobility' | 'mixed'
  domain text not null default 'gym',
  -- Übungs-ID -> { sets, repsMin, repsMax }, optional (nur native App)
  targets jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.templates enable row level security;

create policy "Users can manage their own templates" on public.templates
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. PROGRAMS Table
create table public.programs (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  schedule jsonb not null, -- JSON object mapping day-of-week strings to template IDs
  in_order boolean not null default false, -- true: work through schedule in order instead of by weekday
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.programs enable row level security;

create policy "Users can manage their own programs" on public.programs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 6. MEASUREMENTS Table
create table public.measurements (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  date bigint not null,
  weight numeric not null,
  bf numeric,
  note text,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.measurements enable row level security;

create policy "Users can manage their own measurements" on public.measurements
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 7. PROGRESS_PICS Table
create table public.progress_pics (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  date bigint not null,
  data_url text not null, -- Base64 data string of the image
  note text,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.progress_pics enable row level security;

create policy "Users can manage their own progress pics" on public.progress_pics
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 8. SUPPLEMENTS Table
create table public.supplements (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  form text,
  time text,
  dosage text,
  unit text,
  frequency text,
  weekdays jsonb,
  supply numeric,
  active boolean not null default true,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.supplements enable row level security;

create policy "Users can manage their own supplements" on public.supplements
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 9. SUPPLEMENT_LOG Table
create table public.supplement_log (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  supp_id text not null,
  date text not null, -- Format "YYYY-MM-DD"
  taken boolean not null default true,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.supplement_log enable row level security;

create policy "Users can manage their own supplement logs" on public.supplement_log
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 10. ACHIEVEMENTS Table
create table public.achievements (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  unlocked_at bigint not null,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.achievements enable row level security;

create policy "Users can manage their own achievements" on public.achievements
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 11. AI_CHATS Table
create table public.ai_chats (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  title text not null,
  history jsonb not null, -- Array of chat messages [{role, text, time}]
  created bigint not null,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.ai_chats enable row level security;

create policy "Users can manage their own ai chats" on public.ai_chats
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);



-- 12. MEAL_PLANS Table
-- Ernährungspläne der Nutzer. Lagen früher als einzelner Textblock nur im
-- localStorage und gingen beim Leeren des Caches verloren.
create table if not exists public.meal_plans (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null default 'Mein Plan',
  content text not null default '',
  active boolean not null default false,
  sort_order integer not null default 0,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.meal_plans enable row level security;

create policy "Users can manage their own meal plans" on public.meal_plans
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);


-- 13. SPORTS Table
-- Eigene Sportarten (Lab): Name und was man dazu einträgt. Die Einheiten sind normale workouts.
create table if not exists public.sports (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null check (char_length(name) between 1 and 40),
  icon text not null default 'other' check (char_length(icon) <= 40),
  domain text not null default 'gym' check (domain in ('gym', 'mobility')),
  fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array' and octet_length(fields::text) <= 8000),
  draft boolean not null default false,
  archived boolean not null default false,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.sports enable row level security;

create policy "Users can manage their own sports" on public.sports
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.sports from anon, authenticated;
grant select, insert, update, delete on public.sports to authenticated;
grant all on public.sports to service_role;



-- =============================================
-- INDEXES — Abfragen filtern fast immer nach Abteilung
-- =============================================
create index if not exists exercises_user_domain_idx on public.exercises (user_id, domain);
create index if not exists templates_user_domain_idx on public.templates (user_id, domain);
create index if not exists workouts_user_domain_idx  on public.workouts  (user_id, domain);

-- Primärschlüssel (id, user_id) deckt die Suche nach einem Nutzer nicht ab
create index if not exists achievements_user_id_idx on public.achievements (user_id);
create index if not exists ai_chats_user_id_idx on public.ai_chats (user_id);
create index if not exists measurements_user_id_idx on public.measurements (user_id);
create index if not exists meal_plans_user_id_idx on public.meal_plans (user_id);
create index if not exists programs_user_id_idx on public.programs (user_id);
create index if not exists progress_pics_user_id_idx on public.progress_pics (user_id);
create index if not exists sports_user_id_idx on public.sports (user_id);
create index if not exists supplement_log_user_id_idx on public.supplement_log (user_id);
create index if not exists supplements_user_id_idx on public.supplements (user_id);

-- =============================================
-- AUTOMATIC PROFILE CREATION TRIGGER
-- =============================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, subscription_tier)
  values (new.id, 'free');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- =============================================
-- ABO-STUFE SCHÜTZEN (siehe migrations/20261209120000_protect_subscription_tier.sql)
-- =============================================

create or replace function public.protect_subscription_tier()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.subscription_tier := 'free';
    else
      new.subscription_tier := old.subscription_tier;
    end if;
  end if;
  return new;
end;
$$;

create trigger protect_subscription_tier
  before insert or update on public.profiles
  for each row execute function public.protect_subscription_tier();

-- =============================================
-- TRIGGER-FUNKTIONEN NICHT PER RPC AUFRUFBAR
-- (siehe migrations/20261209200000_revoke_function_execute.sql)
-- =============================================

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_subscription_tier() from public, anon, authenticated;

-- =============================================
-- ERNÄHRUNG (aus migrations/20260601_add_nutrition_schema.sql + 20260602_add_logged_unit_columns.sql,
-- fehlte bisher in schema.sql; Spalten am 2026-12-12 mit Prod abgeglichen)
-- =============================================
-- 1. NUTRITION_GOALS Table
create table if not exists public.nutrition_goals (
  user_id uuid references auth.users on delete cascade primary key,
  calories integer not null default 2000,
  protein integer not null default 150,
  carbs integer not null default 200,
  fat integer not null default 70,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

alter table public.nutrition_goals enable row level security;

create policy "Users can manage their own nutrition goals" on public.nutrition_goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. NUTRITION_LOGS Table
create table if not exists public.nutrition_logs (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  date text not null, -- Format "YYYY-MM-DD"
  time_of_day text not null, -- "breakfast", "lunch", "dinner", "snack"
  name text not null,
  calories numeric not null,
  protein numeric not null,
  carbs numeric not null,
  fat numeric not null,
  grams numeric not null,
  logged_amount numeric,
  logged_unit text default 'g',
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.nutrition_logs enable row level security;

create policy "Users can manage their own nutrition logs" on public.nutrition_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists nutrition_logs_user_id_idx on public.nutrition_logs (user_id);

-- 3. FOOD_LIBRARY Table
create table if not exists public.food_library (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  calories numeric not null,
  protein numeric not null,
  carbs numeric not null,
  fat numeric not null,
  serving_size numeric not null default 100,
  is_custom boolean not null default true,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.food_library enable row level security;

create policy "Users can manage their own food library items" on public.food_library
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists food_library_user_id_idx on public.food_library (user_id);

-- =============================================
-- LÖSCHUNGEN MERKEN (siehe migrations/20261223150000_deleted_records.sql)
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
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can clear their own deleted records" on public.deleted_records;
create policy "Users can clear their own deleted records" on public.deleted_records
  for delete to authenticated using ((select auth.uid()) = user_id);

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
    'achievements', 'ai_chats', 'nutrition_logs', 'food_library', 'meal_plans', 'sports'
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
