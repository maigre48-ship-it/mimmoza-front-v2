-- DVF-SUITE-1 / M2 — Vérification (SELECT seulement) AVANT / APRÈS 20261212090100_dvf_s1_m2_stats_commune_departement.sql.
-- Durée : 2 à 10 s. Chaque ligne = un témoin ; la colonne « resultat » contient le JSON (ou le message d'erreur).
-- Valeurs « vérité » calculées le 12/12/2026 sur la vue dvf (Appartement, mêmes filtres que la fonction,
-- récente = 01/07/2025 → 30/06/2026, précédente = 01/07/2024 → 30/06/2025, soit en pratique le 1er semestre 2025) :
--   Ascain 64/65          : récente 41 ventes, médiane 4 628 €/m² ; précédente 9, médiane 5 271 → évolution ≈ −12,2 %
--   Paris 16e 75/116      : récente 2 669, médiane 10 995 ; précédente 1 253, 10 941
--   Lyon 6e 69/386        : récente 734, médiane 5 541 ; précédente 336, 5 506
--   Aix 13/1              : récente 2 063, médiane 5 000 ; précédente 970, 4 870
--   Saint-Denis 974/11    : récente 1 009, médiane 2 791 ; précédente 484, 2 689
--   Suffixe '65' SANS département (78 communes mêlées) : récente 1 799, médiane 3 165 ; précédente 873, 3 167
--
-- AVANT :
--   a_insee_64065   → success true, transactions_count 0 (code INSEE jamais reconnu)   [idem 75116, 69386, 13001, 97411]
--   b_suffixe_65    → ERREUR « function round(double precision, integer) does not exist »
--   c_surcharge     → ERREUR « function … does not exist » (la surcharge n'existe pas)
--   d_trend_64065   → 0 ligne ; d_trend_65 → 6 mois (janv.–juin 2025, toutes communes « 65 » mêlées)
--   surcharges = get_dvf_market_stats_commune(text,integer,text)
-- APRÈS :
--   a_insee_64065   → transactions_count 41, price_median_eur_m2 ≈ 4628, transactions_count_previous 9,
--                     price_median_previous ≈ 5271, evolution_pct ≈ −12.2, params.code_departement "64",
--                     params.code_commune_dvf "65", params.date_max_donnees "2026-06-30", avertissement null
--   a_insee_75116   → 2669 / ≈ 10995 ; a_insee_97411 → 1009 / ≈ 2791 (outre-mer : département 974)
--   b_suffixe_65    → success true, transactions_count 1799, avertissement « code_commune_sans_departement … »
--   c_surcharge     → ('65','64',24,'Appartement') : identique à a_insee_64065
--   c_incoherent    → ('64065','73',24,'Appartement') : success false, error DEPARTEMENT_INCOHERENT
--   d_trend_64065   → 12 mois (juil. 2025 → juin 2026), d_trend_65 → 12 mois (suffixe seul, mêlé)
--   surcharges = get_dvf_market_stats_commune(text,integer,text), get_dvf_market_stats_commune(text,text,integer,text)
--   droits identiques sur les deux : {postgres=X/postgres,service_role=X/postgres} — service_role seul, ni authenticated
--   ni anon (SECURITY-DEFINER-1 du 14/12/2026 ; vérifié en production le 16/12/2026, SECURITY DEFINER sur les deux)
-- APRÈS le retour arrière : de nouveau les valeurs AVANT.
with essais(cas, requete) as (values
  ('a_insee_64065', $q$select public.get_dvf_market_stats_commune('64065', 24, 'Appartement')::text as r$q$),
  ('a_insee_75116', $q$select (public.get_dvf_market_stats_commune('75116', 24, 'Appartement'))->'stats' ->> 'transactions_count' as r$q$),
  ('a_insee_97411', $q$select (public.get_dvf_market_stats_commune('97411', 24, 'Appartement'))->'stats' ->> 'transactions_count' as r$q$),
  ('b_suffixe_65',  $q$select public.get_dvf_market_stats_commune('65', 24, 'Appartement')::text as r$q$),
  ('c_surcharge',   $q$select public.get_dvf_market_stats_commune('65', '64', 24, 'Appartement')::text as r$q$),
  ('c_incoherent',  $q$select public.get_dvf_market_stats_commune('64065', '73', 24, 'Appartement')->>'error' as r$q$),
  ('d_trend_64065', $q$select count(*)::text || ' mois, ' || coalesce(min(month)::text, '-') || ' → ' || coalesce(max(month)::text, '-') || ', ventes ' || coalesce(sum(n), 0) as r from public.dvf_market_trend_commune_v1('64065', 12, 'Appartement', null)$q$),
  ('d_trend_65',    $q$select count(*)::text || ' mois, ' || coalesce(min(month)::text, '-') || ' → ' || coalesce(max(month)::text, '-') || ', ventes ' || coalesce(sum(n), 0) as r from public.dvf_market_trend_commune_v1('65', 24, 'Appartement', null)$q$)
)
select cas,
  coalesce((select (xpath('/row/r/text()', query_to_xml(requete, false, true, '')))[1]::text), '(null)') as resultat
from essais
union all
select 'surcharges', string_agg(oid::regprocedure::text || ' ' || coalesce(proacl::text, ''), ' | ' order by oid::regprocedure::text)
from pg_proc where pronamespace = 'public'::regnamespace and proname = 'get_dvf_market_stats_commune';
-- NB : AVANT, les cas b et c font échouer la requête entière ; les lancer alors un par un (copier la requête de la
--      ligne voulue) pour constater l'erreur, puis lancer les autres.
