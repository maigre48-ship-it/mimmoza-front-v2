-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (INSEE-POP-2, après import de 628 254 lignes, version MODIFIÉE : contrôle des droits service_role seul, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
-- =============================================================================
-- INSEE-POP-2 — Alimentation de public.insee_socioeco_communes.evolution_population_5y
--               à partir de public.insee_pop_historique, et correction de public.get_population_trend.
-- =============================================================================
-- À coller UNE SEULE FOIS dans l'éditeur SQL de Supabase (jamais « supabase db push »), APRÈS :
--   1. l'import des populations (node scripts/insee/importer-populations.mjs, voir docs/mon-petit-promoteur/INSEE-POP-2.md) ;
--   2. la vérification de l'import (… --verifier, puis la partie « IMPORT » de …verification.sql).
-- Tout ou rien : une seule transaction. Si une garde échoue, une erreur « INSEE-POP-2 : … » s'affiche et RIEN n'est
-- modifié. Retour arrière : 20261212210000_insee_pop2_evolution_population_rollback.sql.
--
-- Ce que fait ce fichier :
--   (1) evolution_population_5y = évolution de la population municipale 2017 → 2023, RAMENÉE À 5 ANS, en %, 2 décimales :
--         ((P2023 / P2017) ^ (5 / 6) − 1) × 100
--       (décision D2 d'INSEE-POP-1, reprise : l'Insee demande au moins 6 ans d'écart pour comparer les millésimes
--       2019 à 2023 — report de l'enquête 2021 ; la conversion garde l'unité « sur 5 ans » de la colonne).
--       Jointure sur le code commune : la table (Filosofi 2021, géographie ~2022) et l'import (géographie 2025).
--         - commune absorbée depuis 2022 : son code n'existe plus dans l'import → reste NULL ;
--         - chef-lieu d'une commune nouvelle créée depuis 2022 : reçoit l'évolution du périmètre 2025 (décision D3) ;
--         - Paris 75056 : somme des 20 arrondissements (ligne calculée par l'importeur) ; arrondissements de Paris :
--           leur propre valeur ; arrondissements de Lyon / Marseille : NULL (absents de la base historique Insee) ;
--         - lignes de test (TEST_ONLY, TEST, FIXTURE, DEMO) : jamais touchées.
--   (2) get_population_trend : la version en place compare l'année la plus récente à N−4 (fenêtre N−6…N−4, tri
--       décroissant) et divise par 5 : un « 5 ans » qui en mesure 4, contraire à la règle Insee. La nouvelle version
--       prend la population la plus récente ≥ 5 ans avant (≥ 6 ans si l'année récente est 2019–2023), ramène les
--       évolutions à 5 et 10 ans, calcule un taux annuel géométrique, et rend aussi annee_n5 / annee_n10.
--       Mêmes clés qu'avant (+ annee_n5, annee_n10, methode, source) ; même signature, mêmes droits.
-- Rien d'autre : aucune autre table, aucune fonction Edge.
-- =============================================================================

begin;
set local lock_timeout = '5s';
set local statement_timeout = '300s';

do $$
declare
  -- Paramètres. Alternative tracée (décision D2) : c_debut := 2018 → évolution BRUTE sur 5 ans, refusée par la garde
  -- Insee sauf si c_forcer_comparabilite := true.
  c_debut                constant int     := 2017;
  c_fin                  constant int     := 2023;
  c_forcer_comparabilite constant boolean := false;
  -- md5 du corps de get_population_trend en place, retours chariot retirés (relevé en production le 12/12/2026).
  c_md5_trend_avant      constant text    := '92456a0dc9e9218b87214f8a9d0babb4';
  c_sources_import       constant text[]  := array['INSEE_HIST_POP_2025', 'INSEE_HIST_POP_2025_SOMME_ARM'];
  c_sources_test         constant text[]  := array['TEST_ONLY', 'TEST', 'FIXTURE', 'DEMO'];
  c_arrondissements      constant text    := '^(751(0[1-9]|1[0-9]|20)|6938[1-9]|132(0[1-9]|1[0-6]))$';
  v_ecart    int := c_fin - c_debut;
  v          bigint;
  v_attendu  bigint;
  v_maj      bigint;
  v_mediane  numeric;
  v_france   numeric;
  v_txt      text;
begin
  -- 0. Paramètres
  if v_ecart < 5 then
    raise exception 'INSEE-POP-2 : écart % → % inférieur à 5 ans — rien n''est modifié', c_debut, c_fin;
  end if;
  if c_fin between 2019 and 2023 and v_ecart < 6 and not c_forcer_comparabilite then
    raise exception 'INSEE-POP-2 : % → % : l''Insee demande au moins 6 ans d''écart pour les millésimes 2019 à 2023 — rien n''est modifié', c_debut, c_fin;
  end if;

  -- 1. Schéma attendu (relevé du 12/12/2026)
  if to_regclass('public.insee_socioeco_communes') is null or to_regclass('public.insee_pop_historique') is null then
    raise exception 'INSEE-POP-2 : table insee_socioeco_communes ou insee_pop_historique absente — rien n''est modifié';
  end if;
  select count(*) into v from information_schema.columns
   where table_schema = 'public' and table_name = 'insee_socioeco_communes'
     and ((column_name = 'evolution_population_5y' and data_type = 'numeric')
       or (column_name = 'code_commune' and data_type = 'text')
       or (column_name = 'source' and data_type = 'text'));
  if v <> 3 then
    raise exception 'INSEE-POP-2 : colonnes de insee_socioeco_communes inattendues (% sur 3) — rien n''est modifié', v;
  end if;
  select count(*) into v from information_schema.columns
   where table_schema = 'public' and table_name = 'insee_pop_historique'
     and ((column_name = 'code_commune' and data_type = 'character varying')
       or (column_name = 'annee' and data_type = 'smallint')
       or (column_name = 'population' and data_type = 'integer')
       or (column_name = 'source' and data_type = 'character varying'));
  if v <> 4 then
    raise exception 'INSEE-POP-2 : colonnes de insee_pop_historique inattendues (% sur 4) — rien n''est modifié', v;
  end if;

  -- 2. La colonne à remplir doit être vide (0 valeur sur 34 930 lignes le 12/12/2026)
  select count(evolution_population_5y) into v from public.insee_socioeco_communes;
  if v <> 0 then
    raise exception 'INSEE-POP-2 : evolution_population_5y contient déjà % valeur(s) — rien n''est modifié (retour arrière d''abord ?)', v;
  end if;

  -- 3. L'import doit être fait, complet et ne contenir que les sources de l'importeur
  select count(*) into v from public.insee_pop_historique where source is null or source <> all (c_sources_import);
  if v <> 0 then
    raise exception 'INSEE-POP-2 : insee_pop_historique contient % ligne(s) d''une autre source que l''importeur — rien n''est modifié', v;
  end if;
  select count(*) into v from public.insee_pop_historique where annee = c_debut;
  if v < 34000 then
    raise exception 'INSEE-POP-2 : % ligne(s) seulement pour % dans insee_pop_historique (attendu ≈ 34 900) : import absent ou incomplet — rien n''est modifié', v, c_debut;
  end if;
  select count(*) into v from public.insee_pop_historique where annee = c_fin;
  if v < 34000 then
    raise exception 'INSEE-POP-2 : % ligne(s) seulement pour % dans insee_pop_historique (attendu ≈ 34 900) : import absent ou incomplet — rien n''est modifié', v, c_fin;
  end if;

  -- 4. get_population_trend doit être la version relevée le 12/12/2026
  select md5(replace(prosrc, chr(13), '')) into v_txt
    from pg_proc where oid = to_regprocedure('public.get_population_trend(character varying, integer)');
  if v_txt is null then
    raise exception 'INSEE-POP-2 : fonction public.get_population_trend(character varying, integer) absente — rien n''est modifié';
  end if;
  if v_txt <> c_md5_trend_avant then
    raise exception 'INSEE-POP-2 : get_population_trend a changé depuis le 12/12/2026 (md5 % ≠ %) — rien n''est modifié', v_txt, c_md5_trend_avant;
  end if;

  -- 5. Nombre de lignes à mettre à jour, puis mise à jour
  select count(*) into v_attendu
    from public.insee_socioeco_communes s
    join public.insee_pop_historique d on d.code_commune = s.code_commune and d.annee = c_debut and d.population > 0
    join public.insee_pop_historique f on f.code_commune = s.code_commune and f.annee = c_fin
   where s.source is null or s.source <> all (c_sources_test);

  update public.insee_socioeco_communes s
     set evolution_population_5y = round(((f.population::numeric / d.population) ^ (5.0 / v_ecart) - 1) * 100, 2)
    from public.insee_pop_historique d, public.insee_pop_historique f
   where d.code_commune = s.code_commune and d.annee = c_debut and d.population > 0
     and f.code_commune = s.code_commune and f.annee = c_fin
     and (s.source is null or s.source <> all (c_sources_test));
  get diagnostics v_maj = row_count;

  if v_maj <> v_attendu then
    raise exception 'INSEE-POP-2 : % ligne(s) mises à jour au lieu de % — tout est annulé', v_maj, v_attendu;
  end if;
  if v_maj < 33500 then
    raise exception 'INSEE-POP-2 : % ligne(s) seulement auraient une valeur (attendu ≈ 34 800 sur 34 930) — tout est annulé', v_maj;
  end if;

  -- 6. Vraisemblance (sinon tout est annulé)
  select percentile_cont(0.5) within group (order by evolution_population_5y) into v_mediane
    from public.insee_socioeco_communes where evolution_population_5y is not null;
  if v_mediane is null or v_mediane < -5 or v_mediane > 10 then
    raise exception 'INSEE-POP-2 : médiane invraisemblable (% %%) — tout est annulé', v_mediane;
  end if;
  select round(((sum(f.population)::numeric / sum(d.population)) ^ (5.0 / v_ecart) - 1) * 100, 2) into v_france
    from public.insee_pop_historique d
    join public.insee_pop_historique f on f.code_commune = d.code_commune and f.annee = c_fin
   where d.annee = c_debut and d.code_commune !~ c_arrondissements;
  if v_france is null or v_france < -3 or v_france > 8 then
    raise exception 'INSEE-POP-2 : évolution France entière invraisemblable (% %%) — tout est annulé', v_france;
  end if;
  select count(*) into v from public.insee_socioeco_communes
   where source = any (c_sources_test) and evolution_population_5y is not null;
  if v <> 0 then
    raise exception 'INSEE-POP-2 : % ligne(s) de test renseignée(s) — tout est annulé', v;
  end if;

  raise notice 'INSEE-POP-2 : % lignes mises à jour (attendu %), médiane % %%, France % %% (% → %, ramené à 5 ans)',
    v_maj, v_attendu, round(v_mediane, 2), v_france, c_debut, c_fin;
end
$$;

-- 7. get_population_trend corrigée (même signature : CREATE OR REPLACE garde les droits — service_role seul depuis
--    SECURITY-DEFINER-1 du 14/12/2026).
create or replace function public.get_population_trend(p_commune character varying, p_annees_recul integer default 10)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
-- INSEE-POP-2 (12/12/2026). Lit public.insee_pop_historique (Insee, historique des populations communales,
-- géographie 2025, importé par scripts/insee/importer-populations.mjs).
-- Règle Insee : des recensements ne se comparent qu'à 5 ans d'écart au moins, et à 6 ans au moins pour les
-- millésimes 2019 à 2023 (report de l'enquête 2021). On prend donc la population la plus récente au moins 5 (ou 6)
-- ans avant, et l'on ramène les évolutions à 5 et 10 ans par un taux géométrique.
-- p_annees_recul : conservé pour la compatibilité de signature, non utilisé (comme avant).
declare
  v_code           text := upper(trim(p_commune));
  v_pop_actuelle   integer;
  v_annee_actuelle smallint;
  v_pop_n5         integer;
  v_annee_n5       smallint;
  v_pop_n10        integer;
  v_annee_n10      smallint;
  v_ecart_min      integer;
  v_delta_5        numeric;
  v_delta_10       numeric;
  v_trend          numeric;
begin
  if v_code ~ '^[0-9]{4}$' then
    v_code := '0' || v_code;  -- code Insee dont le 0 initial a été perdu (01001 lu 1001)
  end if;

  select population, annee into v_pop_actuelle, v_annee_actuelle
    from insee_pop_historique
   where code_commune = v_code
   order by annee desc
   limit 1;

  if v_pop_actuelle is null then
    return jsonb_build_object('found', false);
  end if;

  v_ecart_min := case when v_annee_actuelle between 2019 and 2023 then 6 else 5 end;

  select population, annee into v_pop_n5, v_annee_n5
    from insee_pop_historique
   where code_commune = v_code
     and annee <= v_annee_actuelle - v_ecart_min
     and annee >= v_annee_actuelle - v_ecart_min - 2
   order by annee desc
   limit 1;

  select population, annee into v_pop_n10, v_annee_n10
    from insee_pop_historique
   where code_commune = v_code
     and annee <= v_annee_actuelle - 10
     and annee >= v_annee_actuelle - 12
   order by annee desc
   limit 1;

  if v_pop_n5 > 0 then
    v_delta_5 := round(((v_pop_actuelle::numeric / v_pop_n5) ^ (5.0 / (v_annee_actuelle - v_annee_n5)) - 1) * 100, 1);
    v_trend   := round(((v_pop_actuelle::numeric / v_pop_n5) ^ (1.0 / (v_annee_actuelle - v_annee_n5)) - 1) * 100, 2);
  end if;

  if v_pop_n10 > 0 then
    v_delta_10 := round(((v_pop_actuelle::numeric / v_pop_n10) ^ (10.0 / (v_annee_actuelle - v_annee_n10)) - 1) * 100, 1);
    if v_trend is null then
      v_trend := round(((v_pop_actuelle::numeric / v_pop_n10) ^ (1.0 / (v_annee_actuelle - v_annee_n10)) - 1) * 100, 2);
    end if;
  end if;

  return jsonb_build_object(
    'found', true,
    'code_commune', v_code,
    'population_actuelle', v_pop_actuelle,
    'annee_actuelle', v_annee_actuelle,
    'population_n5', v_pop_n5,
    'annee_n5', v_annee_n5,
    'population_n10', v_pop_n10,
    'annee_n10', v_annee_n10,
    'delta_5ans_pct', v_delta_5,
    'delta_10ans_pct', v_delta_10,
    'trend_annuel_pct', v_trend,
    'methode', 'taux géométriques ramenés à 5 ans, 10 ans et 1 an ; écart minimal Insee respecté (5 ans, 6 pour 2019-2023)',
    'source', 'Insee, historique des populations communales (géographie au 01/01/2025)'
  );
end;
$function$;

-- 8. Contrôle final : nouvelle version en place, droits inchangés (sinon tout est annulé)
do $$
declare
  v_oid regprocedure := to_regprocedure('public.get_population_trend(character varying, integer)');
begin
  if position('INSEE-POP-2' in (select prosrc from pg_proc where oid = v_oid)) = 0 then
    raise exception 'INSEE-POP-2 : la nouvelle version de get_population_trend n''est pas en place — tout est annulé';
  end if;
  -- Droits attendus depuis SECURITY-DEFINER-1 (14/12/2026) : service_role seul (ni authenticated, ni anon).
  if has_function_privilege('authenticated', v_oid, 'execute')
     or not has_function_privilege('service_role', v_oid, 'execute')
     or has_function_privilege('anon', v_oid, 'execute') then
    raise exception 'INSEE-POP-2 : droits de get_population_trend modifiés (attendu : service_role seul, ni authenticated ni anon) — tout est annulé';
  end if;
  raise notice 'INSEE-POP-2 : get_population_trend corrigée, droits inchangés';
end
$$;

commit;

-- Contrôle immédiat (lecture seule) : renseignees ≈ 34 800, test_only_renseignees = 0.
select count(*) as lignes,
       count(evolution_population_5y) as renseignees,
       count(*) filter (where source = 'TEST_ONLY' and evolution_population_5y is not null) as test_only_renseignees
  from public.insee_socioeco_communes;
