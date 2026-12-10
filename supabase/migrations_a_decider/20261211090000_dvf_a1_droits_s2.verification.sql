-- DVF-IMPORT-A / M1 — Vérification (SELECT seulement) AVANT / APRÈS 20261211090000_dvf_a1_droits_s2.sql.
-- Lancer AVANT la migration, noter le résultat, appliquer, relancer.
--
-- AVANT (constaté le 10/12/2026) :
--   politiques_s1 = dvf_2025_s1_read_auth SELECT {authenticated} true
--   politiques_s2 = (null)
--   anon_ecrit_s1 = true   anon_ecrit_s2 = true   auth_ecrit_s1 = true   auth_ecrit_s2 = true
--   auth_lit_s1 = true     auth_lit_s2 = true     service_ecrit_s2 = true
--   acl_s1 = acl_s2 = {postgres=arwdDxtm/postgres,anon=arwdxtm/postgres,authenticated=arwdxtm/postgres,service_role=arwdDxtm/postgres}
-- APRÈS :
--   politiques_s2 = dvf_2025_s2_read_auth SELECT {authenticated} true
--   anon_ecrit_s1 = anon_ecrit_s2 = auth_ecrit_s1 = auth_ecrit_s2 = false
--   auth_lit_s1 = auth_lit_s2 = true   service_ecrit_s2 = true
--   acl_s1 = acl_s2 = {postgres=arwdDxtm/postgres,anon=rxtm/postgres,authenticated=rxtm/postgres,service_role=arwdDxtm/postgres}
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
  (select relacl::text from pg_class where oid = 'public.dvf_2025_s2'::regclass) as acl_s2;
