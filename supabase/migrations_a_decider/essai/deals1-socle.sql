-- DEALS-BASE-1 — socle du banc (PostgreSQL 16 JETABLE, jamais Supabase) : rôles, auth, organisations simulés.
-- Définitions reprises de la production (lecture seule du 08/12/2026) : is_org_member(uuid, text[]),
-- privilèges par défaut de postgres APRÈS la MEP 14 (anon / authenticated sans TRUNCATE, service_role avec).
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete, references, trigger on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table public.organisations (id uuid primary key default gen_random_uuid(), name text);
create table public.organisation_members (id uuid primary key default gen_random_uuid(), organisation_id uuid references public.organisations(id),
  user_id uuid, role text, unique (organisation_id, user_id));
CREATE OR REPLACE FUNCTION public.is_org_member(org_id uuid, role_allowed text[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.organisation_members m
    WHERE m.organisation_id = org_id
      AND m.user_id = (SELECT auth.uid())
      AND (m.role = ANY(role_allowed) OR (SELECT auth.uid()) IS NULL AND false)
  );
$function$;
