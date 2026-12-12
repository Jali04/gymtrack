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
  -- same row-level security as the rest of the profile (auth.uid() = id).
  custom_categories jsonb not null default '{}'::jsonb, -- Altbestand (bis v5.46): { "Kategorie": "isometric" | … }; seit v5.47 nur gelesen
  exercise_flags jsonb not null default '{}'::jsonb,     -- { exId: { type, domain, muscles, bodyweight, archived } }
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
  using (auth.uid() = id)
  with check (auth.uid() = id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. TEMPLATES Table
create table public.templates (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  type text not null,
  exercise_ids jsonb not null, -- Array of exercise IDs
  -- 'gym' | 'mobility' | 'mixed'
  domain text not null default 'gym',
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.templates enable row level security;

create policy "Users can manage their own templates" on public.templates
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. PROGRAMS Table
create table public.programs (
  id text not null,
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  schedule jsonb not null, -- JSON object mapping day-of-week strings to template IDs
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (id, user_id)
);

alter table public.programs enable row level security;

create policy "Users can manage their own programs" on public.programs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);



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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);


-- =============================================
-- INDEXES — Abfragen filtern fast immer nach Abteilung
-- =============================================
create index if not exists exercises_user_domain_idx on public.exercises (user_id, domain);
create index if not exists templates_user_domain_idx on public.templates (user_id, domain);
create index if not exists workouts_user_domain_idx  on public.workouts  (user_id, domain);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
