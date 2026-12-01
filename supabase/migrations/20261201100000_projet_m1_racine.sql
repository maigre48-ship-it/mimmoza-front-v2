-- =============================================================================
-- M1 — Racine du Project Core : enrichissement de `projects` (T1.1, équipe A)
-- -----------------------------------------------------------------------------
-- Programme « Mon petit promoteur », lot 1. Voir docs/mon-petit-promoteur/
-- ARCHITECTURE_CIBLE.md § 3.1 et audit/CANDIDATS-PROJECT-CORE.md (M1).
--
-- Schéma réel lu le 01/12/2026 (catalogue) :
--   projects(id uuid pk, organisation_id uuid NOT NULL → organisations ON DELETE
--   CASCADE, name text NOT NULL, data jsonb, created_by uuid → auth.users,
--   created_at timestamptz) ; 0 ligne ; RLS active, 4 politiques « organisation »
--   (is_org_member) ; aucun trigger. organisations : 0 ligne.
--
-- Principes : AJOUTS SEULEMENT (aucune colonne supprimée ni renommée, aucune
-- politique existante retirée). Rejouable (IF NOT EXISTS / DO $$ … $$).
-- La seule modification d'une colonne existante est `organisation_id` rendue
-- NULLABLE : elle n'enlève aucune donnée et ne casse aucune lecture.
--
-- Isolation : un projet appartient à UN utilisateur (`user_id`). Les politiques
-- « propriétaire » s'ajoutent aux politiques « organisation » existantes (qui ne
-- donnent rien tant qu'organisation_id est NULL). Le trigger de protection fixe
-- le propriétaire à auth.uid() : personne ne crée un projet au nom d'un autre,
-- même par la porte « organisation ».
--
-- Localisation : latitude / longitude WGS84 (numeric) plutôt qu'une colonne
-- PostGIS, pour garder la migration testable sur un PostgreSQL nu. Une colonne
-- geometry générée pourra s'ajouter plus tard (PostGIS 3.3 est en base).
--
-- `version_courante_id` : la clé étrangère vers projet_versions est posée par M3
-- (la table n'existe pas encore ici).
-- =============================================================================

-- ── 1. Colonnes ajoutées ─────────────────────────────────────────────────────
alter table public.projects alter column organisation_id drop not null;

alter table public.projects add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.projects add column if not exists statut text not null default 'brouillon';
alter table public.projects add column if not exists commune_insee text;
alter table public.projects add column if not exists commune_nom text;
alter table public.projects add column if not exists parcelles_idu text[] not null default '{}';
alter table public.projects add column if not exists latitude numeric(9, 6);
alter table public.projects add column if not exists longitude numeric(9, 6);
alter table public.projects add column if not exists maitre_ouvrage jsonb;
alter table public.projects add column if not exists version_courante_id uuid;
alter table public.projects add column if not exists maj_le timestamptz not null default now();

-- ── 2. Contraintes (nommées, ajoutées une seule fois) ───────────────────────
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'projects_statut_check') then
    alter table public.projects add constraint projects_statut_check
      check (statut in ('brouillon', 'actif', 'archive'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_proprietaire_ou_organisation') then
    alter table public.projects add constraint projects_proprietaire_ou_organisation
      check (user_id is not null or organisation_id is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_commune_insee_check') then
    alter table public.projects add constraint projects_commune_insee_check
      check (commune_insee is null or commune_insee ~ '^[0-9][0-9AB][0-9]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_coordonnees_check') then
    alter table public.projects add constraint projects_coordonnees_check
      check ((latitude is null) = (longitude is null)
             and (latitude is null or (latitude between -90 and 90 and longitude between -180 and 180)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_name_check') then
    alter table public.projects add constraint projects_name_check
      check (char_length(name) between 1 and 200);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_maitre_ouvrage_check') then
    alter table public.projects add constraint projects_maitre_ouvrage_check
      check (maitre_ouvrage is null or (jsonb_typeof(maitre_ouvrage) = 'object' and octet_length(maitre_ouvrage::text) < 16384));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_parcelles_idu_check') then
    alter table public.projects add constraint projects_parcelles_idu_check
      check (cardinality(parcelles_idu) <= 200);
  end if;
end $$;

create index if not exists projects_user_id_idx on public.projects (user_id, maj_le desc);
create index if not exists projects_organisation_id_idx on public.projects (organisation_id);
create index if not exists projects_version_courante_id_idx on public.projects (version_courante_id);

-- ── 3. Trigger de protection ────────────────────────────────────────────────
-- Côté client (authenticated) :
--   INSERT : user_id et created_by := auth.uid() ; version_courante_id := NULL
--            (elle est posée par l'insertion d'une version, M3) ; horodatages serveur.
--   UPDATE : id, user_id, organisation_id, created_by, created_at figés ;
--            version_courante_id ne peut désigner qu'une version DE CE PROJET
--            (contrôle ajouté par M3 quand la table existe) ; maj_le := now().
-- service_role / postgres : passent (reprise de données, T1.10).
create or replace function public._projects_proteger()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    if tg_op = 'UPDATE' then new.maj_le := now(); end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is null then
      raise exception 'Authentification requise.' using errcode = '42501';
    end if;
    new.user_id             := auth.uid();
    new.created_by          := auth.uid();
    new.version_courante_id := null;
    new.created_at          := now();
    new.maj_le              := now();
    return new;
  end if;
  new.id              := old.id;
  new.user_id         := old.user_id;
  new.organisation_id := old.organisation_id;
  new.created_by      := old.created_by;
  new.created_at      := old.created_at;
  new.maj_le          := now();
  return new;
end;
$$;

drop trigger if exists projects_a_proteger on public.projects;
create trigger projects_a_proteger
  before insert or update on public.projects
  for each row execute function public._projects_proteger();

-- ── 4. RLS « propriétaire » (en plus des politiques « organisation ») ───────
alter table public.projects enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projects'
                   and policyname = 'projects_select_proprietaire') then
    create policy projects_select_proprietaire on public.projects
      for select to authenticated
      using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projects'
                   and policyname = 'projects_insert_proprietaire') then
    create policy projects_insert_proprietaire on public.projects
      for insert to authenticated
      with check (user_id = (select auth.uid()) and organisation_id is null);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projects'
                   and policyname = 'projects_update_proprietaire') then
    create policy projects_update_proprietaire on public.projects
      for update to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;
  -- Pas de politique DELETE propriétaire : un projet s'archive (statut = 'archive').
end $$;

grant select, insert, update on public.projects to authenticated;

comment on column public.projects.user_id is 'Propriétaire du projet (Project Core, M1). Fixé à auth.uid() par trigger.';
comment on column public.projects.version_courante_id is 'Dernière version de la branche principale (posée par le trigger de projet_versions, M3).';
