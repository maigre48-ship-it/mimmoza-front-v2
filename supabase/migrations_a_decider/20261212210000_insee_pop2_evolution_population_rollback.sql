-- =============================================================================
-- INSEE-POP-2 — RETOUR ARRIÈRE de 20261212210000_insee_pop2_evolution_population.sql
-- =============================================================================
-- Éditeur SQL de Supabase, à coller tel quel. Deux parties indépendantes, chacune tout ou rien :
--   PARTIE A (toujours) : evolution_population_5y remise à NULL partout (état exact d’avant : 0 valeur sur 34 930
--            lignes le 12/12/2026, et la migration refuse de s’exécuter si la colonne n’est pas vide) ; get_population_trend
--            remise dans sa version d’avant, au caractère près (contrôle md5, retours chariot exclus).
--   PARTIE B (seulement si c_vider_import := true ci-dessous) : vide insee_pop_historique des lignes de l’importeur
--            (table vide le 12/12/2026). À ne faire que pour recommencer l’import ou tout abandonner.
-- Limite : le déclencheur trg_insee_socioeco_updated_at remet updated_at à l’heure du retour arrière (colonne
-- technique, lue par aucune étude ; la vue v_insee_socioeco_communes_latest ne s’en sert qu’en départage).
-- =============================================================================

-- ── PARTIE A ─────────────────────────────────────────────────────────────────
begin;
set local lock_timeout = '5s';

do $$
declare
  v_src text;
  v     bigint;
begin
  select prosrc into v_src from pg_proc where oid = to_regprocedure('public.get_population_trend(character varying, integer)');
  if v_src is null then
    raise exception 'INSEE-POP-2 retour : get_population_trend absente — rien n''est modifié';
  end if;
  if position('INSEE-POP-2' in v_src) = 0 then
    raise exception 'INSEE-POP-2 retour : get_population_trend n''est pas la version INSEE-POP-2 (migration non appliquée, ou retour déjà fait) — rien n''est modifié';
  end if;
  update public.insee_socioeco_communes set evolution_population_5y = null where evolution_population_5y is not null;
  get diagnostics v = row_count;
  raise notice 'INSEE-POP-2 retour : % valeur(s) remise(s) à NULL', v;
end
$$;

create or replace function public.get_population_trend(p_commune character varying, p_annees_recul integer default 10)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
DECLARE
  v_pop_actuelle  INTEGER;
  v_annee_actuelle SMALLINT;
  v_pop_n5        INTEGER;
  v_pop_n10       INTEGER;
  v_delta_5       NUMERIC;
  v_delta_10      NUMERIC;
BEGIN
  SELECT population, annee
  INTO v_pop_actuelle, v_annee_actuelle
  FROM insee_pop_historique
  WHERE code_commune = p_commune
  ORDER BY annee DESC
  LIMIT 1;

  IF v_pop_actuelle IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT population INTO v_pop_n5
  FROM insee_pop_historique
  WHERE code_commune = p_commune
    AND annee <= v_annee_actuelle - 4
    AND annee >= v_annee_actuelle - 6
  ORDER BY annee DESC
  LIMIT 1;

  SELECT population INTO v_pop_n10
  FROM insee_pop_historique
  WHERE code_commune = p_commune
    AND annee <= v_annee_actuelle - 9
    AND annee >= v_annee_actuelle - 11
  ORDER BY annee DESC
  LIMIT 1;

  IF v_pop_n5 IS NOT NULL AND v_pop_n5 > 0 THEN
    v_delta_5 := ROUND(((v_pop_actuelle - v_pop_n5)::NUMERIC / v_pop_n5) * 100, 1);
  END IF;

  IF v_pop_n10 IS NOT NULL AND v_pop_n10 > 0 THEN
    v_delta_10 := ROUND(((v_pop_actuelle - v_pop_n10)::NUMERIC / v_pop_n10) * 100, 1);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'code_commune', p_commune,
    'population_actuelle', v_pop_actuelle,
    'annee_actuelle', v_annee_actuelle,
    'population_n5', v_pop_n5,
    'population_n10', v_pop_n10,
    'delta_5ans_pct', v_delta_5,
    'delta_10ans_pct', v_delta_10,
    'trend_annuel_pct', CASE
      WHEN v_delta_5 IS NOT NULL THEN ROUND(v_delta_5 / 5, 1)
      WHEN v_delta_10 IS NOT NULL THEN ROUND(v_delta_10 / 10, 1)
      ELSE NULL
    END
  );
END;
$function$;

do $$
declare
  v_oid regprocedure := to_regprocedure('public.get_population_trend(character varying, integer)');
  v_md5 text;
begin
  select md5(replace(prosrc, chr(13), '')) into v_md5 from pg_proc where oid = v_oid;
  if v_md5 <> '92456a0dc9e9218b87214f8a9d0babb4' then
    raise exception 'INSEE-POP-2 retour : version restaurée différente de celle du 12/12/2026 (md5 %) — tout est annulé', v_md5;
  end if;
  -- Droits attendus depuis SECURITY-DEFINER-1 (14/12/2026) : service_role seul (ni authenticated, ni anon).
  if has_function_privilege('authenticated', v_oid, 'execute') or not has_function_privilege('service_role', v_oid, 'execute')
     or has_function_privilege('anon', v_oid, 'execute') then
    raise exception 'INSEE-POP-2 retour : droits de get_population_trend inattendus — tout est annulé';
  end if;
  if exists (select 1 from public.insee_socioeco_communes where evolution_population_5y is not null) then
    raise exception 'INSEE-POP-2 retour : il reste des valeurs — tout est annulé';
  end if;
  raise notice 'INSEE-POP-2 retour : partie A faite (colonne vide, fonction d''avant en place)';
end
$$;
commit;

-- ── PARTIE B (facultative) : vider l’import ─────────────────────────────────
begin;
set local lock_timeout = '5s';
do $$
declare
  c_vider_import constant boolean := false;   -- mettre true pour vider insee_pop_historique
  v bigint;
begin
  if not c_vider_import then
    raise notice 'INSEE-POP-2 retour : partie B non demandée (insee_pop_historique conservée)';
    return;
  end if;
  select count(*) into v from public.insee_pop_historique
   where source is null or source not in ('INSEE_HIST_POP_2025', 'INSEE_HIST_POP_2025_SOMME_ARM');
  if v <> 0 then
    raise exception 'INSEE-POP-2 retour : % ligne(s) d''une autre source dans insee_pop_historique — rien n''est supprimé', v;
  end if;
  if exists (select 1 from public.insee_socioeco_communes where evolution_population_5y is not null) then
    raise exception 'INSEE-POP-2 retour : faire la partie A d''abord (evolution_population_5y encore renseignée) — rien n''est supprimé';
  end if;
  delete from public.insee_pop_historique where source in ('INSEE_HIST_POP_2025', 'INSEE_HIST_POP_2025_SOMME_ARM');
  get diagnostics v = row_count;
  raise notice 'INSEE-POP-2 retour : % ligne(s) supprimée(s) de insee_pop_historique', v;
end
$$;
commit;

-- Contrôle (lecture seule) : renseignees = 0 ; trend_insee_pop2 = false ; lignes_import = 0 si la partie B a été faite.
select (select count(evolution_population_5y) from public.insee_socioeco_communes) as renseignees,
       (select position('INSEE-POP-2' in prosrc) > 0 from pg_proc
         where oid = to_regprocedure('public.get_population_trend(character varying, integer)')) as trend_insee_pop2,
       (select count(*) from public.insee_pop_historique) as lignes_import;
