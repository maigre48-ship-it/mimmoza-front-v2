-- DVF-SUITE-1 / M5 — Vérification (SELECT seulement) AVANT / APRÈS 20261212090400_dvf_s1_m5_depcom_v1.sql. < 5 s.
-- AVANT : chaque appel échoue — « relation "public.dvf_2025_s1_typed_mat" does not exist » (lancer une ligne seule).
-- APRÈS (Appartement, 12 mois ancrés = 01/07/2025 → 30/06/2026, AUCUN filtre de prix : n un peu > aux autres fonctions) :
--   kpis('64','65')    → n = 42, médiane ≈ 4 580       kpis('64','065') et kpis('64','64065') → identiques
--   kpis('75','116')   → n = 3 150, médiane ≈ 11 354   kpis('974','11') → n = 1 240, médiane ≈ 3 000
--   kpis('6','88', cp '06000') = kpis('06','88', cp '6000') → n = 3 385, médiane ≈ 5 541 (Nice)
--   trend('64','65', 24) → 16 mois (janv. 2025 → juin 2026, mois sans vente d'appartement absents)
select 'kpis 64/65' as cas, (select row_to_json(k)::text from public.dvf_market_kpis_depcom_v1('64', '65', 12, 'Appartement', null) k) as r
union all select 'kpis 64/065', (select row_to_json(k)::text from public.dvf_market_kpis_depcom_v1('64', '065', 12, 'Appartement', null) k)
union all select 'kpis 75/116', (select row_to_json(k)::text from public.dvf_market_kpis_depcom_v1('75', '116', 12, 'Appartement', null) k)
union all select 'kpis 974/11', (select row_to_json(k)::text from public.dvf_market_kpis_depcom_v1('974', '11', 12, 'Appartement', null) k)
union all select 'kpis 6/88 cp 06000', (select row_to_json(k)::text from public.dvf_market_kpis_depcom_v1('6', '88', 12, 'Appartement', '06000') k)
union all select 'kpis 06/88 cp 6000', (select row_to_json(k)::text from public.dvf_market_kpis_depcom_v1('06', '88', 12, 'Appartement', '6000') k)
union all select 'trend 64/65 24m', (select count(*) || ' mois ' || min(month) || ' → ' || max(month) from public.dvf_market_trend_depcom_v1('64', '65', 24, 'Appartement', null));
