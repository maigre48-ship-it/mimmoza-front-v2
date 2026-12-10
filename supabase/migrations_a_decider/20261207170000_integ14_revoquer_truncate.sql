-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.7, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- INTÉGRATION 14 — Révocation de TRUNCATE pour anon et authenticated sur le schéma public (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), puis vérifier avec
-- 20261207170000_integ14_revoquer_truncate.verification.sql. Retour arrière : …revoquer_truncate.rollback.sql.
--
-- Constat (lecture seule de la production, 07/12/2026) : les privilèges par défaut de Supabase accordent TRUNCATE à
-- anon et authenticated sur chaque table, vue et vue matérialisée créée dans public (229 / 234 tables, plus des vues).
-- L'API de données n'expose pas TRUNCATE et RLS ne s'applique pas à TRUNCATE : seul un appel SQL direct ou une fonction
-- SECURITY INVOKER qui exécuterait TRUNCATE pourrait s'en servir. Recherche faite : aucune fonction de la base (pg_proc,
-- tous schémas hors catalogue) ni du dépôt n'exécute TRUNCATE (les deux seules occurrences, dans storage, sont des
-- commentaires). Fermer ce droit n'enlève donc rien à l'application.
--
-- Ce que fait la migration :
--   1. instantané des droits TRUNCATE accordés DIRECTEMENT à anon / authenticated par le rôle qui exécute (postgres),
--      et des privilèges par défaut du schéma public, dans le schéma privé « sauvegardes_securite » (non exposé par
--      l'API, aucun droit pour anon / authenticated) : c'est ce que relit le retour arrière ;
--   2. REVOKE TRUNCATE sur chacun de ces objets ;
--   3. ALTER DEFAULT PRIVILEGES … REVOKE TRUNCATE ON TABLES pour les futures tables créées par postgres (et par
--      supabase_admin si le rôle courant en a le droit ; sinon un avis le dit, sans erreur) ;
--   4. contrôles : plus aucun TRUNCATE accordé par postgres à anon / authenticated dans public, privilèges par défaut
--      de postgres sans TRUNCATE pour ces deux rôles. Sinon : exception, rien n'est gardé (transaction).
-- Hors de portée (dit par un avis) : les objets de PostGIS appartenant à supabase_admin (spatial_ref_sys,
-- geometry_columns, geography_columns), dont les droits ont été accordés par supabase_admin.
-- Rejouable : un second passage ne change rien (l'instantané n'est pas écrasé).
-- =============================================================================
begin;
set local lock_timeout = '5s';

create schema if not exists sauvegardes_securite;
revoke all on schema sauvegardes_securite from public;

create table if not exists sauvegardes_securite.integ14_truncate_avant (
  objet text not null,          -- nom qualifié (format %I.%I)
  role  text not null,          -- anon | authenticated
  primary key (objet, role)
);
create table if not exists sauvegardes_securite.integ14_defauts_avant (
  proprietaire text primary key, -- rôle dont les privilèges par défaut sont concernés
  acl          text              -- defaclacl des tables avant la migration (null : aucune entrée)
);
revoke all on all tables in schema sauvegardes_securite from public;

-- 1. Instantané (seulement ce que le rôle courant a accordé : c'est ce qu'il peut révoquer et rendre).
insert into sauvegardes_securite.integ14_truncate_avant (objet, role)
select format('%I.%I', n.nspname, c.relname), g.rolname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(c.relacl) a
join pg_roles g on g.oid = a.grantee
where n.nspname = 'public'
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and a.privilege_type = 'TRUNCATE'
  and g.rolname in ('anon', 'authenticated')
  and a.grantor = (select oid from pg_roles where rolname = current_user)
on conflict do nothing;

insert into sauvegardes_securite.integ14_defauts_avant (proprietaire, acl)
select r.rolname, (select array_to_string(d.defaclacl, ' ') from pg_default_acl d
                   where d.defaclrole = r.oid and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r')
from pg_roles r where r.rolname in ('postgres', 'supabase_admin')
on conflict do nothing;

-- 2. Révocation, objet par objet.
do $$
declare
  o record;
  n_revoques integer := 0;
begin
  for o in
    select format('%I.%I', n.nspname, c.relname) as objet, g.rolname as role
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) a
    join pg_roles g on g.oid = a.grantee
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and a.privilege_type = 'TRUNCATE' and g.rolname in ('anon', 'authenticated')
      and a.grantor = (select oid from pg_roles where rolname = current_user)
  loop
    execute format('revoke truncate on table %s from %I', o.objet, o.role);
    n_revoques := n_revoques + 1;
  end loop;
  raise notice 'TRUNCATE révoqué : % droit(s)', n_revoques;
end $$;

-- 3. Futures tables.
alter default privileges for role postgres in schema public revoke truncate on tables from anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    begin
      execute 'alter default privileges for role supabase_admin in schema public revoke truncate on tables from anon, authenticated';
    exception when insufficient_privilege then
      raise notice 'Privilèges par défaut de supabase_admin non modifiables par % : inchangés (objets d''extension seulement).', current_user;
    end;
  end if;
end $$;

-- 4. Contrôles.
do $$
declare
  reste integer;
  hors_portee text;
begin
  select count(*) into reste
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) a
  join pg_roles g on g.oid = a.grantee
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and a.privilege_type = 'TRUNCATE' and g.rolname in ('anon', 'authenticated')
    and a.grantor = (select oid from pg_roles where rolname = current_user);
  if reste <> 0 then
    raise exception 'Contrôle : % droit(s) TRUNCATE restent accordés à anon / authenticated', reste;
  end if;
  if exists (
    select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a join pg_roles g on g.oid = a.grantee
    where d.defaclrole = (select oid from pg_roles where rolname = 'postgres') and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'r' and a.privilege_type = 'TRUNCATE' and g.rolname in ('anon', 'authenticated')
  ) then
    raise exception 'Contrôle : les privilèges par défaut de postgres accordent encore TRUNCATE';
  end if;
  select string_agg(distinct format('%I.%I', n.nspname, c.relname), ', ') into hors_portee
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) a
  join pg_roles g on g.oid = a.grantee
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and a.privilege_type = 'TRUNCATE' and g.rolname in ('anon', 'authenticated');
  if hors_portee is not null then
    raise notice 'Hors de portée (droits accordés par un autre rôle, objets d''extension) : %', hors_portee;
  end if;
end $$;

commit;
