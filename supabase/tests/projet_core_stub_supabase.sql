-- Bouchon minimal de Supabase pour tester les migrations du Project Core (M1, M2, M3, M6, M7, D-3) sur un
-- PostgreSQL local VIERGE. Reproduit, d'après le catalogue de production lu le 01/12/2026, seulement les
-- colonnes, contraintes, triggers et politiques dont les migrations dépendent. NE PAS appliquer en production.
\set ON_ERROR_STOP 1
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant select on auth.users to service_role;

create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create or replace function storage.filename(name text) returns text language sql immutable as
  $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert on storage.objects to authenticated;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;

-- ── Tables existantes (colonnes utiles) ─────────────────────────────────────
create table if not exists public.organisations (id uuid primary key default gen_random_uuid(), name text not null);
create table if not exists public.organisation_members (id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id), user_id uuid not null, role text not null);
create or replace function public.is_org_member(org_id uuid, role_allowed text[]) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organisation_members m where m.organisation_id = org_id
                  and m.user_id = auth.uid() and m.role = any(role_allowed)) $$;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  name text not null, data jsonb default '{}'::jsonb,
  created_by uuid references auth.users(id), created_at timestamptz default now());
alter table public.projects enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'projects' and policyname = 'org_members_select') then
    create policy org_members_select on public.projects for select to authenticated
      using (is_org_member(organisation_id, array['owner','admin','member']));
    create policy org_members_insert on public.projects for insert to authenticated
      with check (is_org_member(organisation_id, array['owner','admin','member']));
    create policy org_admin_update on public.projects for update to authenticated
      using (is_org_member(organisation_id, array['owner','admin'])) with check (is_org_member(organisation_id, array['owner','admin']));
    create policy org_admin_delete on public.projects for delete to authenticated
      using (is_org_member(organisation_id, array['owner']));
  end if;
end $$;

create table if not exists public.copilot_conversations (id uuid primary key default gen_random_uuid(),
  user_id uuid not null, title text not null default 'Nouvelle conversation', vertical text not null default 'promoteur');
create table if not exists public.agent_conceptions (id uuid primary key default gen_random_uuid(),
  user_id uuid not null, idu text not null default 'x');
create table if not exists public.studio_preparations (id uuid primary key default gen_random_uuid(),
  user_id uuid not null, conversation_id text, idu text not null default 'x');
create table if not exists public.studio_temoins (user_id uuid not null, conversation_id text not null,
  projet_id text, primary key (user_id, conversation_id));
create table if not exists public.copilot_studio3d_drafts (conversation_id uuid primary key, user_id uuid not null);
create table if not exists public.vente_grilles (conversation_id uuid primary key, user_id uuid not null);
create table if not exists public.vente_lots (conversation_id uuid, lot_id text, user_id uuid not null,
  primary key (conversation_id, lot_id));
create table if not exists public.promoteur_studies (id uuid primary key default gen_random_uuid(), user_id uuid);
create table if not exists public.agent_memoire_projet (id uuid primary key default gen_random_uuid(),
  user_id uuid not null, projet_id uuid references public.projects(id) on delete cascade, contenu text not null default 'x');

create table if not exists public.studio_jobs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id text, type text not null check (type in ('film','visite360','image')),
  statut text not null default 'en_attente' check (statut in ('en_attente','en_cours','termine','echec','annule')),
  progression integer not null default 0, etape text, fiche jsonb not null default '{}', options jsonb not null default '{}',
  resultat jsonb, erreur text, worker_id text,
  cree_le timestamptz not null default now(), maj_le timestamptz not null default now(),
  demarre_le timestamptz, termine_le timestamptz);
alter table public.studio_jobs enable row level security;
-- Version réduite de _studio_jobs_proteger (même principe : le client ne fait qu'annuler).
create or replace function public._studio_jobs_proteger() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then new.maj_le := now(); end if;
  if current_user in ('service_role','postgres','supabase_admin') then return new; end if;
  if tg_op = 'INSERT' then
    new.statut := 'en_attente'; new.progression := 0; new.resultat := null; new.erreur := null; return new;
  end if;
  if new.statut = 'annule' and old.statut in ('en_attente','en_cours') then new.termine_le := now();
  else new.statut := old.statut; new.termine_le := old.termine_le; end if;
  new.id := old.id; new.user_id := old.user_id; new.resultat := old.resultat; new.progression := old.progression;
  return new;
end $$;
drop trigger if exists studio_jobs_a_proteger on public.studio_jobs;
create trigger studio_jobs_a_proteger before insert or update on public.studio_jobs
  for each row execute function public._studio_jobs_proteger();
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'studio_jobs' and policyname = 'studio_jobs_select_proprietaire') then
    create policy studio_jobs_select_proprietaire on public.studio_jobs for select to authenticated using (user_id = (select auth.uid()));
    create policy studio_jobs_insert_proprietaire on public.studio_jobs for insert to authenticated with check (user_id = (select auth.uid()));
    create policy studio_jobs_update_proprietaire on public.studio_jobs for update to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
end $$;

create table if not exists public.agent_missions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  projet_id uuid references public.projects(id) on delete set null,
  type text not null default 'libre', objectif text not null default 'x',
  statut text not null default 'devis' check (statut in ('devis','en_attente','en_cours','attente_utilisateur','terminee','budget_atteint','echec','annulee')),
  reservation_id uuid, jetons_reserves integer not null default 0, jetons_consommes integer not null default 0,
  etapes_faites integer not null default 0, etapes_max integer not null default 40,
  question_en_attente text, rapport jsonb, erreur text, bail_jusqu_a timestamptz,
  cree_le timestamptz not null default now(), maj_le timestamptz not null default now(),
  demarre_le timestamptz, termine_le timestamptz);
alter table public.agent_missions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'agent_missions' and policyname = 'agent_missions_select_proprietaire') then
    create policy agent_missions_select_proprietaire on public.agent_missions for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;
revoke insert, update, delete on public.agent_missions from authenticated, anon;

create table if not exists public.billing_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_subscription_id text unique, plan_code text not null default 'free', subscription_status text,
  is_admin boolean not null default false, updated_at timestamptz not null default now());
alter table public.billing_profiles enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'billing_profiles') then
    create policy "User: own profile" on public.billing_profiles for select using (auth.uid() = user_id);
  end if;
end $$;
create table if not exists public.admin_users (user_id uuid primary key, is_active boolean not null default true);
create or replace function public.is_current_user_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid() and a.is_active = true) $$;
create or replace function public.formule_active(p_user uuid) returns text language sql stable security definer set search_path = public as $$
  select case
    when bp.subscription_status in ('active','trialing') and lower(coalesce(bp.plan_code,'')) in ('avance','advanced','starter') then 'avance'
    when bp.subscription_status in ('active','trialing') and lower(coalesce(bp.plan_code,'')) = 'pro' then 'pro'
    when bp.subscription_status in ('active','trialing') and lower(coalesce(bp.plan_code,'')) = 'proplus' then 'proplus'
    else 'basique' end
  from (select 1) x left join billing_profiles bp on bp.user_id = p_user $$;
