-- DEALS-BASE-1 (bis) — contrôles en LECTURE SEULE pour 20261208190000_deals1_defauts_anon_tables.sql (SELECT seulement).
-- Chaque bloc peut être lancé à tout moment, sans erreur.

-- AVANT (attendu le 08/12/2026 : DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE | 8 | false | false)
--   anon_defauts_postgres     = DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE   (TRUNCATE déjà retiré, MEP 14)
--   anon_defauts_supabase_adm = 8 privilèges (hors de portée de l'éditeur SQL)
--   sauvegarde_presente       = false
--   membre_supabase_admin     = false   (donc supabase_admin restera inchangé, avec un avis)
select (select string_agg(a.privilege_type, ',' order by a.privilege_type)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_postgres,
       (select count(*)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole::regrole::text = 'supabase_admin' and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_supabase_adm,
       to_regclass('sauvegardes_securite.deals1_defauts_anon_avant') is not null           as sauvegarde_presente,
       pg_has_role(current_user, 'supabase_admin', 'MEMBER')                               as membre_supabase_admin;

-- APRÈS (attendu : null | 8 | true | 1)
--   anon_defauts_postgres = null (plus aucun privilège par défaut pour anon) ; supabase_admin inchangé (8, hors de
--   portée) ; sauvegarde présente (7 privilèges de postgres + 8 de supabase_admin).
select (select string_agg(a.privilege_type, ',' order by a.privilege_type)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_postgres,
       (select count(*)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole::regrole::text = 'supabase_admin' and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_supabase_adm,
       to_regclass('sauvegardes_securite.deals1_defauts_anon_avant') is not null           as sauvegarde_presente,
       (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'sauvegardes_securite' and c.relname = 'deals1_defauts_anon_avant') as table_sauvegarde;

-- AMPLEUR (inchangée par la migration : elle ne touche AUCUNE table existante).
-- Relevé du 08/12/2026 : r | 271 | 234 | 234 | 227 | 227 | 227 | 1 | 77 ; v | 135 | 5 | 5 | 4 | 4 | 4 | 0 | 0 ; m | 2 | 0 …
-- (la table sans RLS est spatial_ref_sys, de PostGIS ; les 5 vues sont 2 vues PostGIS et 3 vues security_invoker).
with t as (
  select c.oid, c.relkind, c.relrowsecurity rls,
         has_table_privilege('anon', c.oid, 'SELECT') s, has_table_privilege('anon', c.oid, 'INSERT') i,
         has_table_privilege('anon', c.oid, 'UPDATE') u, has_table_privilege('anon', c.oid, 'DELETE') d
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f'))
select relkind, count(*) as total,
       count(*) filter (where s or i or u or d) as anon_au_moins_un_droit,
       count(*) filter (where s) as anon_select, count(*) filter (where i) as anon_insert,
       count(*) filter (where u) as anon_update, count(*) filter (where d) as anon_delete,
       count(*) filter (where (s or i or u or d) and relkind in ('r', 'p') and not rls) as anon_droit_sans_rls,
       count(*) filter (where (s or i or u or d) and relkind in ('r', 'p') and rls
                          and not exists (select 1 from pg_policy p where p.polrelid = t.oid)) as anon_droit_rls_sans_politique
from t group by relkind order by relkind;
