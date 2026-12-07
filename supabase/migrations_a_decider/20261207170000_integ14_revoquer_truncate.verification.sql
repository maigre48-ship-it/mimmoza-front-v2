-- INTÉGRATION 14 — Vérification (SELECT seulement) avant / après 20261207170000_integ14_revoquer_truncate.sql.
-- AVANT (07/12/2026) : tables_anon ≈ 230, tables_auth ≈ 235 (avec les vues : plus), defaut_postgres_truncate = true,
--   instantane = absent.
-- APRÈS : accordes_par_postgres = 0 ; hors_portee = 3 objets PostGIS de supabase_admin au plus ;
--   defaut_postgres_truncate = false ; instantane = nombre de droits révoqués.
select
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and has_table_privilege('anon', c.oid, 'TRUNCATE')) as tables_anon,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and has_table_privilege('authenticated', c.oid, 'TRUNCATE')) as tables_auth,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join lateral aclexplode(c.relacl) a
    join pg_roles g on g.oid = a.grantee
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and a.privilege_type = 'TRUNCATE'
      and g.rolname in ('anon','authenticated') and a.grantor = (select oid from pg_roles where rolname = 'postgres')) as accordes_par_postgres,
  (select string_agg(distinct c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join lateral aclexplode(c.relacl) a
    join pg_roles g on g.oid = a.grantee
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and a.privilege_type = 'TRUNCATE'
      and g.rolname in ('anon','authenticated') and a.grantor <> (select oid from pg_roles where rolname = 'postgres')) as hors_portee,
  exists (select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a join pg_roles g on g.oid = a.grantee
    where d.defaclrole = (select oid from pg_roles where rolname = 'postgres') and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'r' and a.privilege_type = 'TRUNCATE' and g.rolname in ('anon','authenticated')) as defaut_postgres_truncate,
  case when to_regclass('sauvegardes_securite.integ14_truncate_avant') is null then 'absent'
       else (xpath('/row/n/text()', query_to_xml('select count(*) as n from sauvegardes_securite.integ14_truncate_avant', false, true, '')))[1]::text end as instantane;
