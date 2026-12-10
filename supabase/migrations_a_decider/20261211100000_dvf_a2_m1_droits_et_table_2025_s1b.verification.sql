-- DVF-IMPORT-A2 / M1 — Vérification (SELECT seulement) AVANT / APRÈS 20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.sql.
-- Lancer AVANT la migration, noter le résultat, appliquer, relancer. (Contrôles de l'IMPORT dans s1b : fichier
-- 20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.controle-import.sql, à lancer après l'import.)
--
-- AVANT (constaté le 10/12/2026) :
--   politiques_s1 = dvf_2025_s1_read_auth SELECT {authenticated} true
--   politiques_s2 = (null)
--   anon_ecrit_s1 = true   anon_ecrit_s2 = true   auth_ecrit_s1 = true   auth_ecrit_s2 = true
--   auth_lit_s1 = true     auth_lit_s2 = true     service_ecrit_s2 = true
--   acl_s1 = acl_s2 = {postgres=arwdDxtm/postgres,anon=arwdxtm/postgres,authenticated=arwdxtm/postgres,service_role=arwdDxtm/postgres}
--   table_s1b = false   et toutes les colonnes *_s1b = (null)
-- APRÈS :
--   politiques_s2 = dvf_2025_s2_read_auth SELECT {authenticated} true
--   anon_ecrit_s1 = anon_ecrit_s2 = auth_ecrit_s1 = auth_ecrit_s2 = false
--   auth_lit_s1 = auth_lit_s2 = true   service_ecrit_s2 = true
--   acl_s1 = acl_s2 = {postgres=arwdDxtm/postgres,anon=rxtm/postgres,authenticated=rxtm/postgres,service_role=arwdDxtm/postgres}
--   table_s1b = true   lignes_s1b = 0   rls_s1b = true
--   politiques_s1b = dvf_2025_s1b_read_auth SELECT {authenticated} true
--   index_s1b = dvf_2025_s1b_code_commune_idx | dvf_2025_s1b_code_departement_idx | dvf_2025_s1b_code_postal_idx | dvf_2025_s1b_type_local_idx
--   colonnes_s1b_identiques_s1 = true   droits_s1b_identiques_s1 = true
--   acl_s1b = {postgres=arwdDxtm/postgres,anon=rxtm/postgres,authenticated=rxtm/postgres,service_role=arwdDxtm/postgres} (ordre indifférent)
--   auth_ecrit_s1b = false   service_ecrit_s1b = true
-- APRÈS l'import s1b : lignes_s1b = 1720824 (voir le .controle-import.sql).
select
  (select string_agg(policyname || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(qual, '∅'), ' ; ')
     from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1') as politiques_s1,
  (select string_agg(policyname || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(qual, '∅'), ' ; ')
     from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2') as politiques_s2,
  has_table_privilege('anon', 'public.dvf_2025_s1', 'INSERT,UPDATE,DELETE,TRUNCATE') as anon_ecrit_s1,
  has_table_privilege('anon', 'public.dvf_2025_s2', 'INSERT,UPDATE,DELETE,TRUNCATE') as anon_ecrit_s2,
  has_table_privilege('authenticated', 'public.dvf_2025_s1', 'INSERT,UPDATE,DELETE,TRUNCATE') as auth_ecrit_s1,
  has_table_privilege('authenticated', 'public.dvf_2025_s2', 'INSERT,UPDATE,DELETE,TRUNCATE') as auth_ecrit_s2,
  has_table_privilege('authenticated', 'public.dvf_2025_s1', 'SELECT') as auth_lit_s1,
  has_table_privilege('authenticated', 'public.dvf_2025_s2', 'SELECT') as auth_lit_s2,
  has_table_privilege('service_role', 'public.dvf_2025_s2', 'INSERT') as service_ecrit_s2,
  (select relacl::text from pg_class where oid = 'public.dvf_2025_s1'::regclass) as acl_s1,
  (select relacl::text from pg_class where oid = 'public.dvf_2025_s2'::regclass) as acl_s2,
  to_regclass('public.dvf_2025_s1b') is not null as table_s1b,
  case when to_regclass('public.dvf_2025_s1b') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2025_s1b', false, true, '')))[1]::text::bigint end as lignes_s1b,
  (select relrowsecurity from pg_class where oid = to_regclass('public.dvf_2025_s1b')) as rls_s1b,
  (select string_agg(policyname || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(qual, '∅'), ' ; ')
     from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1b') as politiques_s1b,
  (select string_agg(c.relname, ' | ' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
     where i.indrelid = to_regclass('public.dvf_2025_s1b')) as index_s1b,
  case when to_regclass('public.dvf_2025_s1b') is not null then
    (select string_agg(attname || ':' || format_type(atttypid, atttypmod), ',' order by attnum) from pg_attribute
       where attrelid = to_regclass('public.dvf_2025_s1b') and attnum > 0 and not attisdropped)
    = (select string_agg(attname || ':' || format_type(atttypid, atttypmod), ',' order by attnum) from pg_attribute
       where attrelid = 'public.dvf_2025_s1'::regclass and attnum > 0 and not attisdropped) end as colonnes_s1b_identiques_s1,
  case when to_regclass('public.dvf_2025_s1b') is not null then
    (select array_agg(g.rolname || ':' || a.privilege_type order by g.rolname, a.privilege_type) from pg_class c cross join lateral aclexplode(c.relacl) a
       join pg_roles g on g.oid = a.grantee where c.oid = to_regclass('public.dvf_2025_s1b'))
    = (select array_agg(g.rolname || ':' || a.privilege_type order by g.rolname, a.privilege_type) from pg_class c cross join lateral aclexplode(c.relacl) a
       join pg_roles g on g.oid = a.grantee where c.oid = 'public.dvf_2025_s1'::regclass) end as droits_s1b_identiques_s1,
  (select relacl::text from pg_class where oid = to_regclass('public.dvf_2025_s1b')) as acl_s1b,
  case when to_regclass('public.dvf_2025_s1b') is not null
       then has_table_privilege('authenticated', to_regclass('public.dvf_2025_s1b'), 'INSERT,UPDATE,DELETE,TRUNCATE') end as auth_ecrit_s1b,
  case when to_regclass('public.dvf_2025_s1b') is not null
       then has_table_privilege('service_role', to_regclass('public.dvf_2025_s1b'), 'INSERT') end as service_ecrit_s1b;
