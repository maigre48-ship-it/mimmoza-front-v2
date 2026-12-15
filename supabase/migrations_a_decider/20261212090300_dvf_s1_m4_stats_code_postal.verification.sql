-- DVF-SUITE-1 / M4 — Vérification (SELECT seulement) AVANT / APRÈS 20261212090300_dvf_s1_m4_stats_code_postal.sql.
-- Durée : 5 à 30 s AVANT (parcours complets de dvf_2025_s1), < 5 s APRÈS.
--                    AVANT (n / médiane)        APRÈS attendu (n / médiane, vue dvf, 3 semestres)
--   75016 Appart. :  1397 / 11068              4547 / ≈ 11260
--   64310 Appart. :    30 / 4147                121 / ≈ 4046
--   69006 Appart. :   364 / 5576               1141 / ≈ 5587
--   13100 Appart. :   573 / 5297               1794 / ≈ 5317
--   97400 Appart. :   224 / 2959                871 / ≈ 3435
--   06000 Appart. :     0 / -                  ≈ 5 000 (= ligne « 6000 » APRÈS) ; 6000 AVANT ≈ 1 500 (2025 S1)
--   get_dvf_stats (75016) : mêmes n que get_dvf_stats_for_cp_type
-- APRÈS le retour arrière : de nouveau les valeurs AVANT.
with t(cp) as (values ('75016'), ('64310'), ('69006'), ('13100'), ('97400'), ('06000'), ('6000'))
select cp,
  (select s.total_transactions || ' / ' || coalesce(round(s.median_price_m2)::text, '-') from public.get_dvf_stats_for_cp_type(cp, 'Appartement') s) as stats_cp_type,
  (select s.total_transactions || ' / ' || coalesce(round(s.median_price_m2)::text, '-') from public.get_dvf_stats(cp, 'Appartement') s) as stats
from t order by cp;
