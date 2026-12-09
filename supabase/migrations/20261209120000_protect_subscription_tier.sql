-- =============================================
-- DSCPLN — Abo-Stufe schützen + handle_new_user härten
--
-- 1. profiles.subscription_tier
--    Die RLS-Policy auf profiles erlaubt dem Nutzer, seine eigene Zeile zu
--    ändern (for all, auth.uid() = id). Damit konnte jeder eingeloggte Nutzer
--    per REST-API seine Abo-Stufe selbst auf z. B. 'pro' setzen. Ein Trigger
--    hält das Feld für die Client-Rollen (anon, authenticated) fest:
--      * INSERT  → immer 'free'
--      * UPDATE  → bleibt auf dem alten Wert
--    Server-Code mit Service-Role-Key (z. B. ein künftiger Stripe- oder
--    App-Store-Webhook) und das Dashboard können den Wert weiter ändern.
--    Alle anderen Profilfelder bleiben für den Nutzer frei änderbar, die App
--    und der MCP-Connector schreiben subscription_tier nie.
--
-- 2. public.handle_new_user()
--    security definer ohne festen search_path (Supabase Security Advisor:
--    "function_search_path_mutable"). Jetzt mit set search_path = '' und
--    voll qualifizierten Namen.
--
-- Idempotent: kann gefahrlos mehrfach laufen.
-- =============================================

create or replace function public.protect_subscription_tier()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- current_user ist die Rolle der Anfrage (Funktion läuft als Aufrufer).
  -- PostgREST nutzt 'anon' bzw. 'authenticated' für Client-Anfragen.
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

drop trigger if exists protect_subscription_tier on public.profiles;
create trigger protect_subscription_tier
  before insert or update on public.profiles
  for each row execute function public.protect_subscription_tier();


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
