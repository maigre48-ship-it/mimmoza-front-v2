-- DVF-SUITE-1 / M6 — Vérification (SELECT seulement) AVANT / APRÈS 20261212090500_dvf_s1_m6_prix_m2_reconstruction.sql.
-- Durée : < 5 s.
-- AVANT  : prix_lignes = 381399  prix_min = 2025-01-01  prix_max = 2025-06-30  ancienne_existe = false  neuve_existe = false
--          ascain_64310 = 80  paris_75016 = (≈ 1 500)  mcf_mois = 2025-01-01 → 2025-06-01 (6 mois, 34 427 lignes)
--          mcf_latest_mois = 2025-06-01  sauvegarde_mcf = false
-- PENDANT (après blocs 0–5, avant 6) : neuve_existe = true, neuve_lignes ≈ 1,6 M ; dvf_prix_m2 inchangée.
-- APRÈS  : prix_lignes ≈ 1,6 M  prix_min = 2025-01-02 (≈)  prix_max = 2026-06-30  ancienne_existe = true (381 399)
--          neuve_existe = false  ascain_64310 ≈ 110 à 130 (3 semestres)  index = dvf_prix_m2_pkey, idx_dvf_prix_m2_cp_dm,
--          idx_dvf_prix_m2_dm_cp  politique = dvf_prix_m2_read_auth  rls = true
--          mcf_mois = 2025-01-01 → 2026-06-01 (18 mois)  mcf_latest_mois = 2026-06-01  sauvegarde_mcf = true (34 427)
-- APRÈS le retour arrière : de nouveau les valeurs AVANT (ancienne_existe = false, mcf_mois = 6 mois / 34 427 lignes) ;
--          la table reconstruite reste sous le nom dvf_prix_m2_reconstruite (reconstruite_existe = true) et la
--          sauvegarde de market_cp_features_monthly sous market_cp_features_monthly_dvf_suite_1_restauree
--          (sauvegarde_mcf = false).
select
  (select count(*) from public.dvf_prix_m2) as prix_lignes,
  (select min(dm) from public.dvf_prix_m2) as prix_min,
  (select max(dm) from public.dvf_prix_m2) as prix_max,
  to_regclass('public.dvf_prix_m2_ancienne') is not null as ancienne_existe,
  to_regclass('public.dvf_prix_m2_neuve') is not null as neuve_existe,
  to_regclass('public.dvf_prix_m2_reconstruite') is not null as reconstruite_existe,
  case when to_regclass('public.dvf_prix_m2_neuve') is not null
       then (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.dvf_prix_m2_neuve', false, true, '')))[1]::text::bigint end as neuve_lignes,
  (select count(*) from public.dvf_prix_m2 where code_postal = '64310') as ascain_64310,
  (select count(*) from public.dvf_prix_m2 where code_postal = '75016') as paris_75016,
  (select string_agg(c.relname, ', ' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
    where i.indrelid = 'public.dvf_prix_m2'::regclass) as index_prix,
  (select string_agg(policyname, ', ') from pg_policies where schemaname = 'public' and tablename = 'dvf_prix_m2') as politique,
  (select relrowsecurity from pg_class where oid = 'public.dvf_prix_m2'::regclass) as rls,
  (select min(month) || ' → ' || max(month) || ' (' || count(distinct month) || ' mois, ' || count(*) || ' lignes)'
     from public.market_cp_features_monthly) as mcf_mois,
  (select max(month) from public.market_cp_latest) as mcf_latest_mois,
  to_regclass('public.market_cp_features_monthly_avant_dvf_suite_1') is not null as sauvegarde_mcf;
