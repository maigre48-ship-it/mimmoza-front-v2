-- INSEE-POP-1 — Vérification AVANT et APRÈS l'alimentation de evolution_population_5y (LECTURE SEULE, rejouable).
-- Éditeur SQL : coller tel quel, « Run ». Chaque requête renvoie une ligne ou un petit tableau.
--
-- AVANT (relevé du 08/12/2026) : lignes = 34930, renseignees = 0, toutes les autres colonnes NULL.
-- APRÈS : renseignees = le nombre « lignes à mettre à jour » du rapport du script ; hors_bornes = 0 ;
--         lyon_marseille_arrondissements_renseignes = 0 ; test_only_renseignees = 0 ;
--         mediane entre -5 et +10 ; Paris / Lyon / Marseille / Ajaccio : valeurs = celles du fichier _valeurs.csv.

-- 1. Remplissage global
select count(*)                                                     as lignes,
       count(evolution_population_5y)                               as renseignees,
       round(100.0 * count(evolution_population_5y) / count(*), 2) as pct_renseignees,
       min(evolution_population_5y)                                 as min,
       max(evolution_population_5y)                                 as max,
       round(avg(evolution_population_5y), 2)                       as moyenne_simple,
       percentile_cont(0.5) within group (order by evolution_population_5y) as mediane,
       count(*) filter (where abs(evolution_population_5y) > 100)  as hors_bornes,
       count(*) filter (where source = 'TEST_ONLY' and evolution_population_5y is not null) as test_only_renseignees,
       count(*) filter (where code_commune ~ '^(6938[1-9]|132(0[1-9]|1[0-6]))$' and evolution_population_5y is not null)
                                                                    as lyon_marseille_arrondissements_renseignes
  from public.insee_socioeco_communes;

-- 2. Par source et millésime
select source, annee, count(*) as lignes, count(evolution_population_5y) as renseignees
  from public.insee_socioeco_communes
 group by source, annee
 order by source, annee;

-- 3. Communes témoins
select code_commune, commune, annee, source, evolution_population_5y
  from public.insee_socioeco_communes
 where code_commune in ('75056', '75101', '75120', '69123', '13055', '31555', '33063', '44109', '2A004', '97411', '74010', '50129')
 order by code_commune;

-- 4. Répartition par tranche (après : la masse doit être entre -5 % et +10 %)
select case
         when evolution_population_5y is null then '0. NULL'
         when evolution_population_5y < -20  then '1. < -20 %'
         when evolution_population_5y < -5   then '2. -20 à -5 %'
         when evolution_population_5y < 0    then '3. -5 à 0 %'
         when evolution_population_5y < 5    then '4. 0 à 5 %'
         when evolution_population_5y < 20   then '5. 5 à 20 %'
         else '6. >= 20 %' end as tranche,
       count(*) as lignes
  from public.insee_socioeco_communes
 group by 1
 order by 1;
