-- DVF-IMPORT-A / M3 — Vérification (SELECT seulement) AVANT / APRÈS 20261211090200_dvf_a3_vues.sql.
--
-- AVANT (10/12/2026) :
--   dvf_lit = dvf_2025_s1_typed,dvf_2025_s2_typed      dvf_all_lit = dvf_2025_s1
--   md5_dvf = 9319753f1cb6ef5751f100cec587f7dd           md5_dvf_all = eb5582616d5de321eac12abe6f9fdd85
--   security_invoker = true   mv_lignes = 14738   mv_annees = 2025:14738
--   lignes_s1 = 2376905   lignes_s2 = 0   lignes_2026 = (null)   lignes_dvf = 2376905
-- APRÈS (S2 2025 et S1 2026 importés) :
--   dvf_lit = dvf_2025_s1_typed,dvf_2025_s2_typed,dvf_2026_s1_typed
--   dvf_all_lit = dvf_2025_s1,dvf_2025_s2,dvf_2026_s1
--   md5_dvf et md5_dvf_all : DIFFÉRENTS des valeurs AVANT (nouvelles définitions)
--   security_invoker = true   mv_annees = 2025:<plus que 14738>,2026:<n> (plus de codes postaux × types couverts)
--   lignes_dvf = lignes_s1 + lignes_s2 + lignes_2026 (UNION ALL : rien n'est dédoublonné)
-- APRÈS le retour arrière : de nouveau les valeurs AVANT pour dvf_lit, dvf_all_lit, md5_dvf, md5_dvf_all.
-- Durée : les 4 comptages relisent les tables (≈ 10 à 30 s au total).
select
  (select string_agg(distinct s.relname, ',' order by s.relname)
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
     where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf'::regclass and s.oid <> 'public.dvf'::regclass) as dvf_lit,
  (select string_agg(distinct s.relname, ',' order by s.relname)
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
     where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf_all'::regclass and s.oid <> 'public.dvf_all'::regclass) as dvf_all_lit,
  md5(pg_get_viewdef('public.dvf'::regclass, true)) as md5_dvf,
  md5(pg_get_viewdef('public.dvf_all'::regclass, true)) as md5_dvf_all,
  (select bool_and(coalesce('security_invoker=on' = any (reloptions), false)) from pg_class
     where oid in ('public.dvf'::regclass, 'public.dvf_all'::regclass)) as security_invoker,
  (select count(*) from public.dvf_marche_historique_cp_type) as mv_lignes,
  (select string_agg(annee || ':' || n, ',' order by annee)
     from (select annee, count(*) as n from public.dvf_marche_historique_cp_type group by annee) x) as mv_annees,
  (select count(*) from public.dvf_2025_s1) as lignes_s1,
  (select count(*) from public.dvf_2025_s2) as lignes_s2,
  case when to_regclass('public.dvf_2026_s1') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2026_s1', false, true, '')))[1]::text::bigint end as lignes_2026,
  (select count(*) from public.dvf) as lignes_dvf;
