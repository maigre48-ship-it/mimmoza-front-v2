-- =============================================================================
-- INSEE-POP-2 — VÉRIFICATION (LECTURE SEULE, rejouable à tout moment) — éditeur SQL de Supabase, coller tel quel, Run.
-- Le dernier tableau affiché est celui de la dernière requête : lancer les blocs un par un (sélectionner → Run)
-- pour voir chaque résultat.
-- =============================================================================
-- Relevé AVANT (12/12/2026) : insee_socioeco_communes = 34 930 lignes, 0 evolution_population_5y ;
--                             insee_pop_historique = 0 ligne ; get_population_trend = version d'origine.
-- APRÈS IMPORT (avant migration) : insee_pop_historique ≈ 34 900 codes par année de 2006 à 2023 (≈ 630 000 lignes),
--                             total France (hors arrondissements) ≈ 61,4 M en 2006, ≈ 66 M en 2017, ≈ 68 M en 2023.
-- APRÈS MIGRATION : renseignees ≈ 34 800 ; test_only_renseignees = 0 ; lyon_marseille_arrondissements_renseignes = 0 ;
--                   témoins = colonne « attendu » du bloc 4 ; get_population_trend : version_insee_pop2 = true.

-- 1. IMPORT — insee_pop_historique par année (total France = communes entières, Paris 75056 comprise, sans les
--    arrondissements pour ne pas compter Paris deux fois)
select annee, count(*) as lignes, count(distinct code_commune) as codes,
       count(*) filter (where source = 'INSEE_HIST_POP_2025_SOMME_ARM') as sommes_arrondissements,
       string_agg(distinct coalesce(source, '(null)'), ', ') as sources,
       sum(population) filter (where code_commune !~ '^(751(0[1-9]|1[0-9]|20)|6938[1-9]|132(0[1-9]|1[0-6]))$') as total_france
  from public.insee_pop_historique
 group by annee
 order by annee;

-- 2. IMPORT — codes de la table socio-éco SANS population 2017 ou 2023 dans l'import (seront NULL), par famille
select case
         when s.code_commune ~ '^(6938[1-9]|132(0[1-9]|1[0-6]))$' then '1. arrondissement Lyon/Marseille (absent de la source)'
         when s.code_commune like '97%' then '2. outre-mer'
         else '3. commune absorbée depuis 2022 (code disparu en 2025) ou autre'
       end as famille,
       count(*) as lignes,
       left(string_agg(s.code_commune || ' ' || coalesce(s.commune, ''), ', ' order by s.code_commune), 400) as exemples
  from public.insee_socioeco_communes s
 where not exists (select 1 from public.insee_pop_historique d where d.code_commune = s.code_commune and d.annee = 2017 and d.population > 0)
    or not exists (select 1 from public.insee_pop_historique f where f.code_commune = s.code_commune and f.annee = 2023)
 group by 1
 order by 1;

-- 3. REMPLISSAGE de evolution_population_5y
select count(*)                                                       as lignes,
       count(evolution_population_5y)                                 as renseignees,
       round(100.0 * count(evolution_population_5y) / count(*), 2)    as pct_renseignees,
       min(evolution_population_5y)                                   as min,
       max(evolution_population_5y)                                   as max,
       percentile_cont(0.5) within group (order by evolution_population_5y) as mediane,
       count(*) filter (where abs(evolution_population_5y) > 100)    as au_dela_de_100_pct,
       count(*) filter (where source = 'TEST_ONLY' and evolution_population_5y is not null) as test_only_renseignees,
       count(*) filter (where code_commune ~ '^(6938[1-9]|132(0[1-9]|1[0-6]))$' and evolution_population_5y is not null)
                                                                      as lyon_marseille_arrondissements_renseignes
  from public.insee_socioeco_communes;

-- 4. TÉMOINS : valeur en base, valeur recalculée depuis l'import, et get_population_trend
--    Attendu d'après les chiffres Insee publiés (INSEE-POP-2.md § 5), en_base = recalcule :
--      75116 Paris 16e −3,51 ; 64065 Ascain +9,14 ; 69266 Villeurbanne +8,93 ; 97411 Saint-Denis (974) +4,32 ;
--      69123 Lyon +0,49 ; 69386 Lyon 6e : NULL (arrondissement absent de la source ; −3,86 si un jour importé).
select s.code_commune, s.commune, s.annee, s.source,
       d.population as pop_2017, f.population as pop_2023,
       s.evolution_population_5y as en_base,
       round(((f.population::numeric / nullif(d.population, 0)) ^ (5.0 / 6) - 1) * 100, 2) as recalcule,
       public.get_population_trend(s.code_commune, 10) as trend
  from public.insee_socioeco_communes s
  left join public.insee_pop_historique d on d.code_commune = s.code_commune and d.annee = 2017
  left join public.insee_pop_historique f on f.code_commune = s.code_commune and f.annee = 2023
 where s.code_commune in ('75116', '75056', '64065', '69386', '69123', '69266', '97411', '97209', '2A004', '13055')
 order by s.code_commune, s.annee;

-- 5. RÉPARTITION (après : la masse entre −5 % et +10 %)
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

-- 6. get_population_trend : version en place et droits
--    Droits attendus depuis SECURITY-DEFINER-1 (14/12/2026) : service_role seul —
--    authenticated_execute = false, service_role_execute = true, anon_execute = false.
select position('INSEE-POP-2' in p.prosrc) > 0                         as version_insee_pop2,
       md5(replace(p.prosrc, chr(13), '')) = '92456a0dc9e9218b87214f8a9d0babb4' as version_origine,
       has_function_privilege('authenticated', p.oid, 'execute')         as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'execute')          as service_role_execute,
       has_function_privilege('anon', p.oid, 'execute')                  as anon_execute
  from pg_proc p
 where p.oid = to_regprocedure('public.get_population_trend(character varying, integer)');
