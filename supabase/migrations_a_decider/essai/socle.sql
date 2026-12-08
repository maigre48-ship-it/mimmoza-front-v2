-- SÉCURITÉ-NETTOYAGE-1 — socle du banc (PostgreSQL 16 jetable) : rôles, auth, cron, storage simulés ; tables réduites aux colonnes lues.
-- Socle simulé Supabase (rôles, auth, cron, storage) + tables minimales de production (colonnes utiles seulement).
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$; do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$; do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema cron; create schema storage;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
-- privilèges par défaut relevés en production (pg_default_acl, propriétaire postgres)
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job(jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(id bigint) returns boolean language sql as $$ delete from cron.job where jobid = id returning true $$;
create table storage.buckets (id text primary key, public boolean, file_size_limit bigint);
insert into storage.buckets values ('visites', true, null), ('autre', false, 52428800);
-- conversations / messages
create table public.copilot_conversations (id uuid primary key default gen_random_uuid(), user_id uuid not null);
create table public.copilot_messages (id uuid primary key default gen_random_uuid(), conversation_id uuid, user_id uuid);
alter table public.copilot_conversations enable row level security;
create policy conv_owner on public.copilot_conversations for select using (auth.uid() = user_id);
-- jetons
create table public.credit_accounts (user_id uuid primary key, current_credits int not null);
create table public.credit_transactions (id bigserial primary key, user_id uuid, type text, amount int, description text);
create table public.copilot_reservations (id uuid primary key default gen_random_uuid(), user_id uuid, amount int, status text, reason text,
  conversation_id uuid, created_at timestamptz default now(), settled_at timestamptz, refunded_at timestamptz);
create table public.agent_missions (id uuid primary key default gen_random_uuid(), user_id uuid, reservation_id uuid, statut text
  check (statut = any (array['devis','en_attente','en_cours','attente_utilisateur','terminee','budget_atteint','echec','annulee'])));
create table public.studio_jobs (id uuid primary key default gen_random_uuid(), user_id uuid, reservation_id uuid, statut text
  check (statut = any (array['en_attente','en_cours','termine','echec','annule'])));
create table public.moteur_jobs (id uuid primary key default gen_random_uuid(), user_id uuid, reservation_id uuid, statut text
  check (statut = any (array['en_attente','en_cours','termine','echec','annule'])));
create table public.rendu_commandes (id uuid primary key default gen_random_uuid(), user_id uuid, reservation_id uuid, statut text
  check (statut = any (array['reservee','soumise','livree','echec','annulee'])));
-- copilot_refund_credits : définition de production (pg_get_functiondef, 07/12)
CREATE OR REPLACE FUNCTION public.copilot_refund_credits(p_user_id uuid, p_reservation_id uuid, p_reason text)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare v_amount int;
begin
  select amount into v_amount from copilot_reservations
  where id = p_reservation_id and user_id = p_user_id and status = 'reserved' for update;
  if v_amount is null then return 0; end if;
  update credit_accounts set current_credits = current_credits + v_amount where user_id = p_user_id;
  update copilot_reservations set status = 'refunded', refunded_at = now() where id = p_reservation_id;
  insert into credit_transactions (user_id, type, amount, description) values (p_user_id, 'copilot_refund', v_amount, coalesce(p_reason, 'Remboursement Copilot'));
  return v_amount;
end $function$;
-- maires_rne : politique et privilèges de production
create table public.maires_rne (code_insee text, nom text);
alter table public.maires_rne enable row level security;
create policy maires_rne_read_all on public.maires_rne for select to anon, authenticated using (true);
insert into public.maires_rne values ('75056', 'x');
-- index : tables et paires d'index identiques à la production (gist sur box au lieu de geometry : pas de PostGIS ici)
create table public.admin_users (id int primary key, email text, constraint admin_users_email_key unique (email));
create unique index admin_users_email_idx on public.admin_users using btree (email);
create table public.agent_missions_idx_t (x int);
alter table public.agent_missions add column projet_id uuid;
create index agent_missions_projet_id_idx on public.agent_missions using btree (projet_id) where (projet_id is not null);
create index agent_missions_projet_idx on public.agent_missions using btree (projet_id) where (projet_id is not null);
create table public.api_cache (k text primary key, expires_at timestamptz);
create index api_cache_expires_at_idx on public.api_cache (expires_at); create index idx_api_cache_expires on public.api_cache (expires_at);
create table public.dvf_geo (id int, geom box);
create index dvf_geo_geom_gist on public.dvf_geo using gist (geom); create index idx_dvf_geo_geom_gist on public.dvf_geo using gist (geom);
create table public.insee_socioeco_communes (code_commune text, annee int, primary key (code_commune, annee));
create index idx_socioeco_departement on public.insee_socioeco_communes (left(code_commune, 2));
create index insee_socioeco_communes_dept_idx on public.insee_socioeco_communes (left(code_commune, 2));
create index idx_insee_socioeco_communes_code on public.insee_socioeco_communes (code_commune);
create index idx_insee_socioeco_code_commune on public.insee_socioeco_communes (code_commune);
create index idx_socioeco_code_commune on public.insee_socioeco_communes (code_commune);
create index insee_socioeco_communes_code_idx on public.insee_socioeco_communes (code_commune);
create unique index insee_socioeco_communes_uk on public.insee_socioeco_communes (code_commune, annee);
create table public.listings_canonical (id int, canonical_key text, constraint listings_canonical_canonical_key_key unique (canonical_key));
create unique index listings_canonical_canonical_key_idx on public.listings_canonical (canonical_key);
create table public.logements_sociaux_sne (departement text);
create index idx_sne_dept on public.logements_sociaux_sne (departement); create index idx_sne_departement on public.logements_sociaux_sne (departement);
create table public.organisation_members (organisation_id uuid, user_id uuid, constraint organisation_members_organisation_id_user_id_key unique (organisation_id, user_id));
create unique index org_member_unique on public.organisation_members (organisation_id, user_id);
create table public.plu_zonages (id int, geom box);
create index idx_plu_zonages_geom on public.plu_zonages using gist (geom); create index plu_zonages_geom_gix on public.plu_zonages using gist (geom);
create table public.plu_zone_rules_normalized (document_id uuid, zone_code text, commune_insee text);
create index idx_plu_zone_rules_norm_commune_zone on public.plu_zone_rules_normalized (commune_insee, zone_code);
create index plu_zone_rules_normalized_commune_zone_idx on public.plu_zone_rules_normalized (commune_insee, zone_code);
create index idx_plu_zone_rules_norm_document on public.plu_zone_rules_normalized (document_id);
create index plu_zone_rules_normalized_document_id_idx on public.plu_zone_rules_normalized (document_id);
create unique index plu_zone_rules_normalized_doc_zone_uniq on public.plu_zone_rules_normalized (document_id, zone_code);
create unique index ux_plu_zone_rules_norm_document_zone on public.plu_zone_rules_normalized (document_id, zone_code);
create table public.projects (id int, organisation_id uuid);
create index idx_projects_org on public.projects (organisation_id); create index projects_organisation_id_idx on public.projects (organisation_id);
