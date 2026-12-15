-- DVF-SUITE-1 / M1 — Vérification (SELECT seulement) AVANT / APRÈS 20261212090000_dvf_s1_m1_fraicheur_et_aides.sql.
-- Durée : < 1 s.
-- AVANT  : fraicheur_existe = false  date_max = (null)  insee_64065 = (null)  sauvegarde_existe = false
-- APRÈS  : fraicheur_existe = true   date_max = 2026-06-30  date_min = 2025-01-02 (≈)  insee_64065 = (64,65)
--          insee_75116 = (75,116)  insee_2A004 = (2A,4)  insee_97411 = (974,11)  sauvegarde_existe = true
--          droits_date_max = anon, authenticated, service_role (+ postgres)  rls_fraicheur = true
-- APRÈS le retour arrière : de nouveau les valeurs AVANT (sauvegarde_existe reste true : la table est gardée).
select
  to_regclass('public.dvf_fraicheur') is not null as fraicheur_existe,
  case when to_regprocedure('public.dvf_date_max()') is not null
       then (xpath('/row/d/text()', query_to_xml('select public.dvf_date_max() as d', false, true, '')))[1]::text end as date_max,
  case when to_regclass('public.dvf_fraicheur') is not null
       then (xpath('/row/d/text()', query_to_xml('select date_min as d from public.dvf_fraicheur where source = ''dvf''', false, true, '')))[1]::text end as date_min,
  case when to_regprocedure('public.dvf_code_insee_vers_dvf(text)') is not null then
    (xpath('/row/r/text()', query_to_xml($q$select string_agg(i || '=' || (select row(code_departement, code_commune)::text from public.dvf_code_insee_vers_dvf(i)), ' ') as r
       from unnest(array['64065','75116','2A004','97411','13001']) i$q$, false, true, '')))[1]::text end as insee_temoins,
  to_regclass('public.dvf_suite_1_sauvegarde_fonctions') is not null as sauvegarde_existe,
  (select relrowsecurity from pg_class where oid = to_regclass('public.dvf_fraicheur')) as rls_fraicheur,
  (select proacl::text from pg_proc where oid = to_regprocedure('public.dvf_date_max()')) as droits_date_max;
