-- DVF-IMPORT-A2 / M2 — Vérification (SELECT seulement) AVANT / APRÈS 20261211100100_dvf_a2_m2_table_2026_s1.sql.
--
-- AVANT (10/12/2026) : table_2026 = false, vue_2026 = false, toutes les autres colonnes null.
-- APRÈS (table encore vide) :
--   table_2026 = true   vue_2026 = true   lignes = 0   rls = true
--   politiques = dvf_2026_s1_read_auth SELECT {authenticated} true
--   nb_index = 4   index = CREATE INDEX ON USING btree (code_commune) | (code_departement) | (code_postal) | (type_local)
--   colonnes_identiques_s1 = true   droits_identiques_s1 = true
--   acl_table = {postgres=arwdDxtm/postgres,anon=rxtm/postgres,authenticated=rxtm/postgres,service_role=arwdDxtm/postgres}
--     (ordre des entrées indifférent)
--   vue_identique_s2_typed = true   vue_security_invoker = true   auth_ecrit_vue = false
-- APRÈS l'import 2026 S1 : lignes ≈ 2,3 à 2,5 millions (comparer à « retenues » de --essai).
select
  to_regclass('public.dvf_2026_s1') is not null as table_2026,
  to_regclass('public.dvf_2026_s1_typed') is not null as vue_2026,
  case when to_regclass('public.dvf_2026_s1') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2026_s1', false, true, '')))[1]::text::bigint end as lignes,
  (select relrowsecurity from pg_class where oid = to_regclass('public.dvf_2026_s1')) as rls,
  (select string_agg(policyname || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(qual, '∅'), ' ; ')
     from pg_policies where schemaname = 'public' and tablename = 'dvf_2026_s1') as politiques,
  (select count(*) from pg_index where indrelid = to_regclass('public.dvf_2026_s1')) as nb_index,
  (select string_agg(regexp_replace(pg_get_indexdef(indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2026_s1 ', 'CREATE \1INDEX ON '), ' | ' order by pg_get_indexdef(indexrelid))
     from pg_index where indrelid = to_regclass('public.dvf_2026_s1')) as index,
  (select string_agg(attname || ':' || format_type(atttypid, atttypmod), ',' order by attnum) from pg_attribute
     where attrelid = to_regclass('public.dvf_2026_s1') and attnum > 0 and not attisdropped)
  = (select string_agg(attname || ':' || format_type(atttypid, atttypmod), ',' order by attnum) from pg_attribute
     where attrelid = 'public.dvf_2025_s1'::regclass and attnum > 0 and not attisdropped) as colonnes_identiques_s1,
  (select array_agg(g.rolname || ':' || a.privilege_type order by g.rolname, a.privilege_type) from pg_class c cross join lateral aclexplode(c.relacl) a
     join pg_roles g on g.oid = a.grantee where c.oid = to_regclass('public.dvf_2026_s1'))
  = (select array_agg(g.rolname || ':' || a.privilege_type order by g.rolname, a.privilege_type) from pg_class c cross join lateral aclexplode(c.relacl) a
     join pg_roles g on g.oid = a.grantee where c.oid = 'public.dvf_2025_s1'::regclass) as droits_identiques_s1,
  (select relacl::text from pg_class where oid = to_regclass('public.dvf_2026_s1')) as acl_table,
  case when to_regclass('public.dvf_2026_s1_typed') is not null
       then replace(pg_get_viewdef('public.dvf_2025_s2_typed'::regclass, true), 'dvf_2025_s2', 'dvf_2026_s1')
            = pg_get_viewdef(to_regclass('public.dvf_2026_s1_typed'), true) end as vue_identique_s2_typed,
  (select 'security_invoker=on' = any (reloptions) from pg_class where oid = to_regclass('public.dvf_2026_s1_typed')) as vue_security_invoker,
  case when to_regclass('public.dvf_2026_s1_typed') is not null
       then has_table_privilege('authenticated', to_regclass('public.dvf_2026_s1_typed'), 'INSERT,UPDATE,DELETE,TRUNCATE') end as auth_ecrit_vue;
