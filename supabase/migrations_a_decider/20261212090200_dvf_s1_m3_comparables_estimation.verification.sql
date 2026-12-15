-- DVF-SUITE-1 / M3 — Vérification (SELECT seulement) AVANT / APRÈS 20261212090200_dvf_s1_m3_comparables_estimation.sql.
-- Durée : 5 à 20 s. « vérité » = vue dvf le 12/12/2026, Appartement, Vente%, 300–40 000 €/m², fenêtre ancrée.
--                     AVANT (n / médiane)        APRÈS attendu (n / médiane)   [vérité 12 mois ancrés]
--   Paris 16e 75116 :  1283 / 10953             4005 / ≈ 11000               [2722 / 11010]
--   Ascain 64065    :     9 / 5271                50 / ≈ 4666                 [41 / 4628]
--   Lyon 6e 69386   :   339 / 5504              1076 / ≈ 5540                [737 / 5545]
--   Aix 13001       :   981 / 4906              3032 / ≈ 4989                [2051 / 5000]
--   St-Denis 97411  : NO_DATA                   1533 / ≈ 2750                [1020 / 2800]
--   est_12m (p_months 12) : AVANT NO_DATA partout ; APRÈS = colonne [12 mois ancrés]
--   nice_cp_06000 (scope cp '06000', Appartement) : AVANT NO_DATA ; APRÈS ≈ 5 000 ventes (5 056 lignes Appartement en
--                   CP 6000 sur 3 semestres, avant filtres Vente% / 300–40 000 €/m²)
--   comps_dmax (get_dvf_comps_v1, 24 mois) : AVANT 2025-06-30 (St-Denis : vide) ; APRÈS 2026-06-30 (Ascain 2026-06-xx)
-- APRÈS le retour arrière : de nouveau les valeurs AVANT.
with t(lbl, insee) as (values ('Paris16', '75116'), ('Ascain', '64065'), ('Lyon6', '69386'), ('Aix', '13001'), ('StDenis974', '97411'))
select
  lbl,
  (select coalesce(e->'stats'->>'transactions_count', e->>'error') || ' / ' || coalesce(e->'stats'->>'price_m2_median', '-')
     from public.get_dvf_estimate_v3(insee, 70, 24, 'Appartement', null, null, 10) e) as est_24m,
  (select coalesce(e->'stats'->>'transactions_count', e->>'error') || ' / ' || coalesce(e->'stats'->>'price_m2_median', '-')
     from public.get_dvf_estimate_v3(insee, 70, 12, 'Appartement', null, null, 10) e) as est_12m,
  (select count(*) || ' comps, dernier ' || coalesce(max(c.date_mutation)::text, '-')
     from public.get_dvf_comps_v1(insee, 24, 'Appartement', null, null, 50) c) as comps_dmax
from t
union all
select 'Nice cp 06000',
  (select coalesce(e->'stats'->>'transactions_count', e->>'error') || ' / ' || coalesce(e->'stats'->>'price_m2_median', '-')
     from public.get_dvf_estimate_v3('06088', 70, 24, 'Appartement', null, '06000', 10) e),
  null,
  (select count(*) || ' comps, dernier ' || coalesce(max(c.date_mutation)::text, '-')
     from public.get_dvf_comps_v1('06088', 24, 'Appartement', null, '06000', 50) c)
order by 1;
