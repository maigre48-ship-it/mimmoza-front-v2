-- DVF-IMPORT-A2 / M4 — Vérification (SELECT seulement) AVANT / APRÈS 20261211100300_dvf_a2_m4_suppression_s1_ancienne.sql.
-- AVANT (après M3) : ancienne_existe = true   lignes_ancienne = 2376905   dependants_ancienne = (null)
--   s1b_existe = false   lignes_s1 = 1720824   lecteurs_s1 = dvf_2025_s1_typed,dvf_all
--   taille_ancienne ≈ 403 MB   taille_base = <noter>
-- APRÈS : ancienne_existe = false   lignes_ancienne = (null)   lignes_s1 = 1720824   lecteurs_s1 = dvf_2025_s1_typed,dvf_all
--   taille_base ≈ AVANT − 400 Mo (le disque provisionné, lui, ne diminue pas)
select
  to_regclass('public.dvf_2025_s1_ancienne') is not null as ancienne_existe,
  case when to_regclass('public.dvf_2025_s1_ancienne') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2025_s1_ancienne', false, true, '')))[1]::text::bigint end as lignes_ancienne,
  (select string_agg(distinct d.classid::regclass::text || ':' || d.objid::text, ', ') from pg_depend d
     where d.deptype = 'n' and ((d.refclassid = 'pg_class'::regclass and d.refobjid = to_regclass('public.dvf_2025_s1_ancienne'))
       or (d.refclassid = 'pg_type'::regclass and d.refobjid in (select reltype from pg_class where oid = to_regclass('public.dvf_2025_s1_ancienne'))))) as dependants_ancienne,
  to_regclass('public.dvf_2025_s1b') is not null as s1b_existe,
  (select count(*) from public.dvf_2025_s1) as lignes_s1,
  (select string_agg(distinct v.relname, ',' order by v.relname)
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
     where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1'::regclass and v.oid <> d.refobjid) as lecteurs_s1,
  pg_size_pretty(pg_total_relation_size(to_regclass('public.dvf_2025_s1_ancienne'))) as taille_ancienne,
  pg_size_pretty(pg_database_size(current_database())) as taille_base;
