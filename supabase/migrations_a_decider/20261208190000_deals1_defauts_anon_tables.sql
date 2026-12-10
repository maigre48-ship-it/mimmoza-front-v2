-- [APPLIQUÉE EN PRODUCTION] le 09/12/2026 (mise en production n° 16, étape 5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- DEALS-BASE-1 (bis) — Retrait des privilèges PAR DÉFAUT d'anon sur les FUTURES tables du schéma public (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), après la
-- vérification AVANT de 20261208190000_deals1_defauts_anon_tables.verification.sql, puis la vérification APRÈS.
-- Retour arrière : 20261208190000_deals1_defauts_anon_tables.rollback.sql (rend exactement les droits sauvegardés).
--
-- ⚠ PORTÉE : SEULEMENT les tables, vues et vues matérialisées CRÉÉES APRÈS l'application (ALTER DEFAULT PRIVILEGES).
--   AUCUNE table existante n'est modifiée : les droits actuels d'anon sur les tables existantes restent tels quels
--   (relevé du 08/12/2026 : anon a encore un droit sur 234 des 271 tables et 5 des 135 vues de public ; c'est RLS qui
--   les protège). Ni les séquences ni les fonctions ne sont touchées (décisions à part, voir l'étude).
--
-- Constat (lecture seule de la production, 08/12/2026) : privilèges par défaut des tables de public
--   - créées par postgres       : anon = arwdxtm (SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, MAINTAIN ;
--                                 TRUNCATE déjà retiré par la MEP 14) ;
--   - créées par supabase_admin : anon = arwdDxtm. postgres n'est PAS membre de supabase_admin (pg_has_role = false) :
--                                 ces défauts ne sont pas modifiables depuis l'éditeur SQL ; un avis le dit, sans erreur.
--                                 supabase_admin ne crée dans public que des objets d'extension (PostGIS).
--   Conséquence : toute nouvelle table est ouverte à anon tant qu'on n'oublie pas RLS ; une table créée sans RLS par
--   erreur serait lisible ET modifiable sans connexion. Après la migration, une nouvelle table n'a AUCUN droit pour
--   anon ; une table destinée aux pages publiques devra le dire : « grant select on table public.x to anon; ».
--   authenticated et service_role ne changent pas.
--
-- Ce que fait la migration :
--   1. instantané des privilèges par défaut d'anon (tables de public, par propriétaire postgres / supabase_admin) dans
--      sauvegardes_securite.deals1_defauts_anon_avant (schéma privé, aucun droit pour anon / authenticated) ;
--      un rejeu ne l'écrase pas ;
--   2. ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon ;
--      idem pour supabase_admin si le rôle courant en a le droit, sinon avis ;
--   3. contrôles : plus aucun privilège par défaut pour anon chez postgres, authenticated et service_role inchangés
--      par rapport à l'instantané. Sinon exception : rien n'est gardé (transaction).
-- Rejouable : un second passage ne change rien.
-- =============================================================================
begin;
set local lock_timeout = '5s';

create schema if not exists sauvegardes_securite;
revoke all on schema sauvegardes_securite from public;
do $$ begin execute 'revoke all on schema sauvegardes_securite from anon, authenticated'; exception when undefined_object then null; end $$;

create table if not exists sauvegardes_securite.deals1_defauts_anon_avant (
  proprietaire text not null,          -- rôle propriétaire des futures tables (postgres | supabase_admin)
  privilege    text not null,          -- SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  primary key (proprietaire, privilege)
);
create table if not exists sauvegardes_securite.deals1_defauts_autres_avant (
  proprietaire text primary key,       -- ACL complète des défauts avant la migration (contrôle « autres rôles inchangés »)
  acl          text
);
revoke all on all tables in schema sauvegardes_securite from public;
do $$ begin execute 'revoke all on all tables in schema sauvegardes_securite from anon, authenticated'; exception when undefined_object then null; end $$;

-- 1. Instantané (seulement au premier passage : un rejeu après application trouverait des défauts déjà vides).
insert into sauvegardes_securite.deals1_defauts_anon_avant (proprietaire, privilege)
select d.defaclrole::regrole::text, a.privilege_type
from pg_default_acl d
cross join lateral aclexplode(d.defaclacl) a
where d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r'
  and a.grantee = (select oid from pg_roles where rolname = 'anon')
  and d.defaclrole::regrole::text in ('postgres', 'supabase_admin')
  and not exists (select 1 from sauvegardes_securite.deals1_defauts_autres_avant)
on conflict do nothing;

insert into sauvegardes_securite.deals1_defauts_autres_avant (proprietaire, acl)
select r.rolname,
       (select array_to_string(array(select x::text from unnest(d.defaclacl) x
                                     where x::text not like 'anon=%' order by 1), ' ')
          from pg_default_acl d
         where d.defaclrole = r.oid and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r')
from pg_roles r where r.rolname in ('postgres', 'supabase_admin')
on conflict do nothing;

-- 2. Futures tables : plus rien pour anon.
alter default privileges for role postgres in schema public revoke all on tables from anon;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    begin
      execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from anon';
    exception when insufficient_privilege then
      raise notice 'Privilèges par défaut de supabase_admin non modifiables par % : inchangés (objets d''extension seulement).', current_user;
    end;
  end if;
end $$;

-- 3. Contrôles.
do $$
declare
  reste int;
  ecart text;
begin
  select count(*) into reste
  from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
  where d.defaclrole = (select oid from pg_roles where rolname = 'postgres')
    and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r'
    and a.grantee = (select oid from pg_roles where rolname = 'anon');
  if reste <> 0 then
    raise exception 'Contrôle : les privilèges par défaut de postgres accordent encore % droit(s) à anon', reste;
  end if;
  select string_agg(s.proprietaire, ', ') into ecart
  from sauvegardes_securite.deals1_defauts_autres_avant s
  join pg_roles r on r.rolname = s.proprietaire
  where s.acl is distinct from
        (select array_to_string(array(select x::text from unnest(d.defaclacl) x
                                      where x::text not like 'anon=%' order by 1), ' ')
           from pg_default_acl d
          where d.defaclrole = r.oid and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r');
  if ecart is not null then
    raise exception 'Contrôle : privilèges par défaut des autres rôles modifiés pour %', ecart;
  end if;
  if exists (select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
             where d.defaclrole = (select oid from pg_roles where rolname = 'supabase_admin')
               and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r'
               and a.grantee = (select oid from pg_roles where rolname = 'anon')) then
    raise notice 'Reste hors de portée : privilèges par défaut de supabase_admin pour anon (tables d''extension créées par supabase_admin).';
  end if;
end $$;

commit;
