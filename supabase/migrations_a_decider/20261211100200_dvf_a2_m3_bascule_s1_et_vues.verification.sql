-- DVF-IMPORT-A2 / M3 — Vérification (SELECT seulement) AVANT / APRÈS 20261211100200_dvf_a2_m3_bascule_s1_et_vues.sql.
-- Lancer AVANT la migration, noter le résultat, appliquer, relancer. Durée : ≈ 20 à 60 s (comptages complets).
--
-- AVANT (10/12/2026 + M1 + M2 + les 3 imports faits) :
--   s1b_existe = true   ancienne_existe = false
--   lignes_s1 = 2376905   lignes_s1b = 1720824   lignes_s2 = 2072289   lignes_2026 = <retenues de --essai 2026 S1>
--   s1_typed_lit = dvf_2025_s1   s1_typed_lit_lignes = 2376905
--   dvf_lit = dvf_2025_s1_typed,dvf_2025_s2_typed      dvf_all_lit = dvf_2025_s1
--   lecteurs_ancienne = (null)
--   md5_s1_typed = 5696eb5e895a9b388f9791f43a0c2f5f   md5_dvf = 9319753f1cb6ef5751f100cec587f7dd
--   md5_dvf_all = eb5582616d5de321eac12abe6f9fdd85    security_invoker = true
--   mv_annees = 2025:14738 (le 10/12/2026)
--   paris16_s1_2025_dans_dvf = 5489     ascain_s1_2025_dans_dvf = 95
--   index_s1 = dvf_2025_s1_commune_idx,dvf_2025_s1_cp_idx,dvf_2025_s1_dep_idx,dvf_2025_s1_type_local_idx
--   politique_s1 = dvf_2025_s1_read_auth
--   taille_base ≈ 15 GB + ≈ 0,3 Go (s1b) + ≈ 0,4 Go (s2) + ≈ 0,35 Go (2026 S1) → ≈ 16 GB
-- APRÈS :
--   s1b_existe = false   ancienne_existe = true
--   lignes_s1 = 1720824 (table neuve)   lignes_s1b = (null)   lignes_ancienne = 2376905
--   s1_typed_lit = dvf_2025_s1   s1_typed_lit_lignes = 1720824 (la vue suit la table neuve)
--   dvf_lit = dvf_2025_s1_typed,dvf_2025_s2_typed,dvf_2026_s1_typed   dvf_all_lit = dvf_2025_s1,dvf_2025_s2,dvf_2026_s1
--   lecteurs_ancienne = (null)   ← AUCUNE vue ne lit plus l'ancienne table
--   md5_s1_typed = 5696eb5e895a9b388f9791f43a0c2f5f (texte inchangé, table différente)
--   md5_dvf et md5_dvf_all : DIFFÉRENTS des valeurs AVANT (nouvelles définitions)
--   security_invoker = true   mv_annees = 2025:<n>,2026:<n>
--   paris16_s1_2025_dans_dvf = 3821     ascain_s1_2025_dans_dvf = 97   (valeurs du fichier officiel)
--   index_s1 = mêmes noms qu'AVANT   politique_s1 = dvf_2025_s1_read_auth
--   index_ancienne = dvf_2025_s1_ancienne_commune_idx,…_cp_idx,…_dep_idx,…_type_local_idx   politique_ancienne = dvf_2025_s1_ancienne_read_auth
--   lignes_dvf = lignes_s1 + lignes_s2 + lignes_2026
-- APRÈS le retour arrière : de nouveau toutes les valeurs AVANT (s1b_existe = true, lignes_s1b = 1720824, md5 identiques).
select
  to_regclass('public.dvf_2025_s1b') is not null as s1b_existe,
  to_regclass('public.dvf_2025_s1_ancienne') is not null as ancienne_existe,
  (select count(*) from public.dvf_2025_s1) as lignes_s1,
  case when to_regclass('public.dvf_2025_s1b') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2025_s1b', false, true, '')))[1]::text::bigint end as lignes_s1b,
  case when to_regclass('public.dvf_2025_s1_ancienne') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2025_s1_ancienne', false, true, '')))[1]::text::bigint end as lignes_ancienne,
  (select count(*) from public.dvf_2025_s2) as lignes_s2,
  case when to_regclass('public.dvf_2026_s1') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_2026_s1', false, true, '')))[1]::text::bigint end as lignes_2026,
  (select string_agg(distinct s.relname, ',' order by s.relname)
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
     where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf_2025_s1_typed'::regclass and s.oid <> 'public.dvf_2025_s1_typed'::regclass) as s1_typed_lit,
  (select count(*) from public.dvf_2025_s1_typed) as s1_typed_lit_lignes,
  (select string_agg(distinct s.relname, ',' order by s.relname)
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
     where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf'::regclass and s.oid <> 'public.dvf'::regclass) as dvf_lit,
  (select string_agg(distinct s.relname, ',' order by s.relname)
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
     where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf_all'::regclass and s.oid <> 'public.dvf_all'::regclass) as dvf_all_lit,
  (select string_agg(distinct v.relname, ',')
     from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
     where d.refclassid = 'pg_class'::regclass and d.refobjid = to_regclass('public.dvf_2025_s1_ancienne')) as lecteurs_ancienne,
  md5(pg_get_viewdef('public.dvf_2025_s1_typed'::regclass, true)) as md5_s1_typed,
  md5(pg_get_viewdef('public.dvf'::regclass, true)) as md5_dvf,
  md5(pg_get_viewdef('public.dvf_all'::regclass, true)) as md5_dvf_all,
  (select bool_and(coalesce('security_invoker=on' = any (reloptions), false)) from pg_class
     where oid in ('public.dvf'::regclass, 'public.dvf_all'::regclass, 'public.dvf_2025_s1_typed'::regclass)) as security_invoker,
  (select string_agg(annee || ':' || n, ',' order by annee)
     from (select annee, count(*) as n from public.dvf_marche_historique_cp_type group by annee) x) as mv_annees,
  (select count(*) from public.dvf where code_departement = '75' and code_commune = '116'
     and date_mutation between date '2025-01-01' and date '2025-06-30') as paris16_s1_2025_dans_dvf,
  (select count(*) from public.dvf where code_departement = '64' and code_commune = '65'
     and date_mutation between date '2025-01-01' and date '2025-06-30') as ascain_s1_2025_dans_dvf,
  (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
     where i.indrelid = 'public.dvf_2025_s1'::regclass) as index_s1,
  (select string_agg(policyname, ',') from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1') as politique_s1,
  (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
     where i.indrelid = to_regclass('public.dvf_2025_s1_ancienne')) as index_ancienne,
  (select string_agg(policyname, ',') from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1_ancienne') as politique_ancienne,
  (select count(*) from public.dvf) as lignes_dvf,
  pg_size_pretty(pg_database_size(current_database())) as taille_base,
  pg_size_pretty(pg_total_relation_size('public.dvf_2025_s1')) as taille_s1,
  pg_size_pretty(pg_total_relation_size(to_regclass('public.dvf_2025_s1_ancienne'))) as taille_ancienne;
