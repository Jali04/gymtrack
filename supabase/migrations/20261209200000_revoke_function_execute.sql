-- =============================================
-- DSCPLN — Trigger-Funktionen nicht per API aufrufbar machen
--
-- Supabase Security Advisor (0028/0029): public.handle_new_user() und
-- public.rls_auto_enable() sind SECURITY DEFINER und für anon/authenticated
-- per /rest/v1/rpc/... ausführbar. Beide sind nur als Trigger gedacht
-- (handle_new_user: on_auth_user_created auf auth.users; rls_auto_enable:
-- Event-Trigger ensure_rls, existiert nur in Prod, nicht im Repo).
-- protect_subscription_tier() ist ebenfalls eine reine Trigger-Funktion.
--
-- Postgres prüft EXECUTE auf einer Trigger-Funktion nur beim Anlegen des
-- Triggers, nicht beim Auslösen. Die Trigger feuern also weiter für alle
-- Rollen; nur der direkte RPC-Aufruf entfällt.
--
-- Idempotent: revoke auf eine fehlende Berechtigung ist kein Fehler,
-- fehlende Funktionen werden übersprungen.
-- =============================================

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.handle_new_user()',
    'public.rls_auto_enable()',
    'public.protect_subscription_tier()'
  ] loop
    if to_regprocedure(fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', fn);
    end if;
  end loop;
end;
$$;
