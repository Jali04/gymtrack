-- =============================================
-- DSCPLN — Verbundene Apps (OAuth) dürfen nur, was der Connector braucht
--
-- Tokens verbundener Apps tragen den Claim client_id, die Anmeldung in der App nicht.
-- Alle Regeln hier sind "restrictive": Sie kommen zu den bestehenden dazu und gelten
-- nur für Tokens mit client_id. Web-App, native App und Service Role ändern sich nicht.
--
--   löschen          nirgends
--   lesen            nur die Tabellen, die der Connector braucht
--   anlegen          Übungen, Vorlagen, Programme, Supplements, Sportarten (nur als Entwurf)
--   ändern           Vorlagen, Programme, Supplements, im Profil Typ, Bereich und Muskeln einer Übung und der Wiedereinstieg
--
-- Idempotent. Keine Daten werden geändert. Braucht alle genannten Tabellen (sports: 20261231100000).
-- =============================================

do $$
declare
  t text;
  app_only constant text := '(select auth.jwt() ->> ''client_id'') is null';
  can_read constant text[] := array['profiles','exercises','workouts','templates','programs','measurements','supplements','supplement_log',
    'nutrition_goals','nutrition_logs','meal_plans','sports','deleted_records']; -- deleted_records: skip_deleted_copy() liest mit den Rechten des Aufrufers
  can_insert constant text[] := array['exercises','templates','programs','supplements','sports'];
  can_update constant text[] := array['profiles','templates','programs','supplements'];
begin
  foreach t in array array['profiles','exercises','workouts','templates','programs','measurements','progress_pics','supplements','supplement_log',
    'achievements','ai_chats','meal_plans','nutrition_goals','nutrition_logs','food_library','deleted_records','sports'] loop
    execute format('drop policy if exists "Connected apps: no delete" on public.%I', t);
    execute format('create policy "Connected apps: no delete" on public.%I as restrictive for delete to authenticated using (%s)', t, app_only);
    execute format('drop policy if exists "Connected apps: no read" on public.%I', t);
    if t <> all (can_read) then
      execute format('create policy "Connected apps: no read" on public.%I as restrictive for select to authenticated using (%s)', t, app_only);
    end if;
    execute format('drop policy if exists "Connected apps: no insert" on public.%I', t);
    if t <> all (can_insert) then
      execute format('create policy "Connected apps: no insert" on public.%I as restrictive for insert to authenticated with check (%s)', t, app_only);
    elsif t = 'sports' then
      execute format('create policy "Connected apps: no insert" on public.%I as restrictive for insert to authenticated with check (%s or (draft and not archived))', t, app_only);
    end if;
    execute format('drop policy if exists "Connected apps: no update" on public.%I', t);
    if t <> all (can_update) then
      execute format('create policy "Connected apps: no update" on public.%I as restrictive for update to authenticated using (%s)', t, app_only);
    end if;
  end loop;
end;
$$;

-- Der Abgleich rechnet mit updated_at: Eine Änderung muss neuer sein als der alte Stand, aber nicht weit in der Zukunft liegen.
-- Die Kennung einer Zeile bleibt fest, sonst wäre der alte Eintrag ohne Löschmerker weg.
create or replace function public.limit_connected_apps_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  latest bigint := (extract(epoch from now()) * 1000)::bigint + 86400000;
begin
  if current_user = 'authenticated' and (auth.jwt() ->> 'client_id') is not null then
    if tg_op = 'UPDATE' then
      latest := greatest(latest, old.updated_at + 1);
      if new.updated_at <= old.updated_at
        or to_jsonb(new) -> 'id' is distinct from to_jsonb(old) -> 'id'
        or to_jsonb(new) -> 'user_id' is distinct from to_jsonb(old) -> 'user_id' then
        raise exception 'not allowed for connected apps' using errcode = '42501';
      end if;
    end if;
    if new.updated_at > latest then
      raise exception 'not allowed for connected apps' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['profiles','exercises','templates','programs','supplements','sports'] loop
    execute format('drop trigger if exists limit_connected_apps_stamp on public.%I', t);
    execute format('create trigger limit_connected_apps_stamp before insert or update on public.%I for each row execute function public.limit_connected_apps_stamp()', t);
  end loop;
end;
$$;

-- Im Profil liegen auch Einstellungen, Wochenstatus und das laufende Training. RLS kennt keine Spalten.
create or replace function public.limit_connected_apps_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  open_columns constant text[] := array['exercise_flags', 'week_status', 'updated_at'];
  open_flags constant text[] := array['type', 'domain', 'muscles'];
  week_before jsonb := case when jsonb_typeof(old.week_status) = 'object' then old.week_status else '{"weekKey": 0, "mode": "normal"}'::jsonb end;
  flag_id text;
  flag jsonb;
  flag_before jsonb;
  flags_before jsonb := case when jsonb_typeof(old.exercise_flags) = 'object' then old.exercise_flags else '{}'::jsonb end;
begin
  if current_user <> 'authenticated' or (auth.jwt() ->> 'client_id') is null then
    return new;
  end if;
  if to_jsonb(new) - open_columns is distinct from to_jsonb(old) - open_columns then
    raise exception 'not allowed for connected apps' using errcode = '42501';
  end if;
  -- Im Wochenstatus nur der Wiedereinstieg: setzen oder ersetzen, nicht entfernen
  if new.week_status is distinct from old.week_status then
    if jsonb_typeof(new.week_status) is distinct from 'object' then
      raise exception 'not allowed for connected apps' using errcode = '42501';
    elsif new.week_status - 'comeback' is distinct from week_before - 'comeback'
      or jsonb_typeof(new.week_status #> '{comeback,units,0}') is distinct from 'object' then
      raise exception 'not allowed for connected apps' using errcode = '42501';
    end if;
  end if;
  -- Je Übung nur Typ, Bereich und Muskeln: ergänzen oder ändern, nichts herausnehmen
  if new.exercise_flags is distinct from old.exercise_flags then
    if jsonb_typeof(new.exercise_flags) is distinct from 'object' then
      raise exception 'not allowed for connected apps' using errcode = '42501';
    elsif not new.exercise_flags ?& array(select jsonb_object_keys(flags_before)) then
      raise exception 'not allowed for connected apps' using errcode = '42501';
    end if;
    for flag_id, flag in select key, value from jsonb_each(new.exercise_flags) loop
      continue when flag is not distinct from flags_before -> flag_id;
      flag_before := case when jsonb_typeof(flags_before -> flag_id) = 'object' then flags_before -> flag_id else '{}'::jsonb end;
      if jsonb_typeof(flag) is distinct from 'object' then
        raise exception 'not allowed for connected apps' using errcode = '42501';
      elsif flag - open_flags is distinct from flag_before - open_flags
        or not flag ?& array(select jsonb_object_keys(flag_before)) then
        raise exception 'not allowed for connected apps' using errcode = '42501';
      -- Leere Werte wären dasselbe wie herausnehmen
      elsif (flag -> 'type' is distinct from flag_before -> 'type' and coalesce(flag ->> 'type', '') not in ('strength', 'cardio', 'stretch', 'isometric', 'time'))
        or (flag -> 'domain' is distinct from flag_before -> 'domain' and coalesce(flag ->> 'domain', '') not in ('gym', 'mobility'))
        or (flag -> 'muscles' is distinct from flag_before -> 'muscles'
          and (jsonb_typeof(flag -> 'muscles') is distinct from 'object' or flag -> 'muscles' = '{}'::jsonb)) then
        raise exception 'not allowed for connected apps' using errcode = '42501';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists limit_connected_apps_profile on public.profiles;
create trigger limit_connected_apps_profile
  before update on public.profiles
  for each row execute function public.limit_connected_apps_profile();

revoke execute on function public.limit_connected_apps_stamp() from public, anon, authenticated;
revoke execute on function public.limit_connected_apps_profile() from public, anon, authenticated;
