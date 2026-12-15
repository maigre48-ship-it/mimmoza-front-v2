-- [APPLIQUÉE EN PRODUCTION] le 12/12/2026 à 13 h 20 (DVF-SUITE-1 M3, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (DVF-SUITE-1). Jamais de db push.
-- =============================================================================
-- DVF-SUITE-1 / M3 — get_dvf_comps_v1 et get_dvf_estimate_v3 : 3 semestres (vue dvf), fenêtre ancrée, outre-mer et
--                    code postal à zéro de tête
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : éditeur SQL de Supabase, APRÈS M1. Vérifier avec ….verification.sql.
-- Retour arrière : ….rollback.sql (texte EXACT d'origine depuis dvf_suite_1_sauvegarde_fonctions).
-- Appelants (origin/main 1333ad25), tous côté SITE, AUCUN changement de code nécessaire :
--   src/lib/dvfEstimateApi.ts l. 115 (get_dvf_estimate_v3) et l. 239 (get_dvf_comps_v1), p_months 24 ;
--   src/spaces/shared/pages/quick-analysis/useValuationEngine.ts l. 142 (get_dvf_comps_v1, p_months 60) ;
--   via fetchBestDvfEstimate : src/spaces/particulier/pages/Estimation.tsx, src/services/opportunity/opportunityMarket.service.ts.
--
-- DÉFAUTS MESURÉS le 12/12/2026 (Appartement, 24 mois) :
--   · source dvf_2025_s1_typed = 1er semestre 2025 SEUL : Paris 16e 1 283 ventes au lieu de 4 005 ; Lyon 6e 339 / 1 076 ;
--     Aix 981 / 3 032 ; Ascain 9 / 50 ; comparable le plus récent = 30/06/2025 (au lieu du 30/06/2026) ;
--   · fenêtre depuis current_date : p_months = 12 → NO_DATA partout (12/12/2025 → aujourd'hui : aucun 1er semestre 2025) ;
--     p_months = 24 se videra en juillet 2027 ;
--   · outre-mer : '97411' découpé en 97 / 411 au lieu de 974 / 11 → 0 vente (Saint-Denis : 0 au lieu de 1 533) ;
--   · portée « cp » : le site passe '06000', DVF stocke '6000' → NO_DATA pour les départements 01 à 09
--     (Nice : NO_DATA au lieu de 1 496 ventes en 2025 S1, 5 056 sur 3 semestres).
-- CHANGEMENTS (signatures, SECURITY DEFINER, search_path 'public, pg_temp', droits : INCHANGÉS ; mêmes colonnes / clés,
-- meta enrichi seulement) :
--   · source public.dvf (2025 S1 + 2025 S2 + 2026 S1) ;
--   · fenêtre ]dvf_date_max() − p_months ; dvf_date_max()] ;
--   · code INSEE → département + suffixe DVF par dvf_code_insee_vers_dvf (Corse 2A/2B, outre-mer 971–976) ;
--     un code qui n'est pas un code INSEE à 5 caractères ne rend rien en portée « commune » (comme avant) ;
--   · code postal comparé sans zéro de tête ('06000' = '6000').
-- Durée : < 2 s. Une transaction.
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '2min';

do $$
begin
  if to_regprocedure('public.dvf_date_max()') is null or to_regclass('public.dvf_suite_1_sauvegarde_fonctions') is null then
    raise exception 'DVF-SUITE-1 M3 : appliquer d''abord M1';
  end if;
  if md5(pg_get_functiondef('public.get_dvf_comps_v1(text,integer,text,integer,text,integer)'::regprocedure)) <> '09a6c542c1660fbd976b4876f8867ef8'
     or md5(pg_get_functiondef('public.get_dvf_estimate_v3(text,numeric,integer,text,integer,text,integer)'::regprocedure)) <> '57b654c9dcf19326f1357a1a943d7815' then
    raise exception 'DVF-SUITE-1 M3 : get_dvf_comps_v1 ou get_dvf_estimate_v3 n''ont plus leur définition du 12/12/2026 (M3 déjà appliquée ?) : relire avant d''appliquer';
  end if;
end $$;

insert into public.dvf_suite_1_sauvegarde_fonctions (signature, migration, definition, md5)
select p.oid::regprocedure::text, 'M3', pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
from pg_proc p
where p.oid in ('public.get_dvf_comps_v1(text,integer,text,integer,text,integer)'::regprocedure,
                'public.get_dvf_estimate_v3(text,numeric,integer,text,integer,text,integer)'::regprocedure);

-- 1. Comparables
create or replace function public.get_dvf_comps_v1(p_commune_insee text, p_months integer default 24, p_type_local text default null::text, p_pieces integer default null::integer, p_code_postal text default null::text, p_limit integer default 30)
 returns table(date_mutation date, nature_mutation text, valeur_fonciere numeric, surface_reelle_bati numeric, price_m2 numeric, type_local text, nombre_pieces_principales integer, code_postal text, code_departement text, code_commune text, commune text)
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
-- DVF-SUITE-1 M3 : vue dvf (3 semestres), fenêtre ancrée sur dvf_date_max(), INSEE → format DVF (outre-mer compris),
-- code postal sans zéro de tête.
declare
  v_dep text;
  v_com text;
  v_cp text;
  v_scope text;
  v_fin date := public.dvf_date_max();
begin
  select i.code_departement, i.code_commune into v_dep, v_com
  from public.dvf_code_insee_vers_dvf(coalesce(p_commune_insee, '00000')) i;

  v_cp := nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '');

  v_scope := case
    when p_code_postal is not null and length(trim(p_code_postal)) > 0 then 'cp'
    else 'commune'
  end;

  return query
  with base as (
    select
      d.date_mutation,
      d.nature_mutation,
      d.valeur_fonciere,
      d.surface_reelle_bati,
      (d.valeur_fonciere / nullif(d.surface_reelle_bati, 0))::numeric as price_m2,
      d.type_local,
      d.nombre_pieces_principales,
      d.code_postal,
      d.code_departement,
      d.code_commune,
      d.commune
    from public.dvf d
    where
      d.nature_mutation ilike 'Vente%'
      and d.valeur_fonciere is not null and d.valeur_fonciere > 0
      and d.surface_reelle_bati is not null and d.surface_reelle_bati > 0
      and d.date_mutation > (v_fin - make_interval(months => p_months))
      and d.date_mutation <= v_fin
      and (
        (v_scope = 'cp' and d.code_postal = v_cp)
        or
        (v_scope = 'commune' and d.code_departement = v_dep and d.code_commune = v_com)
      )
      and (p_type_local is null or upper(d.type_local) = upper(p_type_local))
      and (p_pieces is null or d.nombre_pieces_principales = p_pieces)
      and (d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) between 300 and 40000
  )
  select distinct on (
    b.date_mutation,
    b.valeur_fonciere,
    b.surface_reelle_bati,
    b.type_local,
    b.code_postal,
    b.code_commune
  )
    b.date_mutation,
    b.nature_mutation,
    b.valeur_fonciere,
    b.surface_reelle_bati,
    b.price_m2,
    b.type_local,
    b.nombre_pieces_principales,
    b.code_postal,
    b.code_departement,
    b.code_commune,
    b.commune
  from base b
  order by
    b.date_mutation desc,
    b.valeur_fonciere desc,
    b.surface_reelle_bati desc
  limit greatest(1, least(p_limit, 50));
end;
$function$;

-- 2. Estimation
create or replace function public.get_dvf_estimate_v3(p_commune_insee text, p_surface_m2 numeric, p_months integer default 24, p_type_local text default null::text, p_pieces integer default null::integer, p_code_postal text default null::text, p_min_samples integer default 10)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
-- DVF-SUITE-1 M3 : vue dvf (3 semestres), fenêtre ancrée sur dvf_date_max(), INSEE → format DVF (outre-mer compris),
-- code postal sans zéro de tête. Clés de sortie inchangées ; meta + date_max_donnees, code_postal_dvf.
declare
  v_dep text;
  v_com3 text;
  v_com3_int int;
  v_cp text;
  v_fin date := public.dvf_date_max();

  v_prices numeric[];
  v_n int;
  v_median numeric;
  v_p25 numeric;
  v_p75 numeric;

  v_low numeric;
  v_target numeric;
  v_high numeric;

  v_confidence text;
  v_scope text;
begin
  if p_surface_m2 is null or p_surface_m2 <= 0 then
    return jsonb_build_object('success', false, 'error', 'INVALID_SURFACE');
  end if;

  if p_commune_insee is null or length(trim(p_commune_insee)) < 3 then
    return jsonb_build_object('success', false, 'error', 'INVALID_COMMUNE_INSEE');
  end if;

  select i.code_departement, i.code_commune into v_dep, v_com3
  from public.dvf_code_insee_vers_dvf(p_commune_insee) i;

  begin
    v_com3_int := nullif(v_com3, '')::int;
  exception when others then
    v_com3_int := null;
  end;

  v_cp := nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '');

  v_scope := case
    when p_code_postal is not null and length(trim(p_code_postal)) > 0 then 'cp'
    else 'commune'
  end;

  with base as (
    select (d.valeur_fonciere / nullif(d.surface_reelle_bati, 0))::numeric as price_m2
    from public.dvf d
    where
      d.nature_mutation ilike 'Vente%'
      and d.valeur_fonciere is not null and d.valeur_fonciere > 0
      and d.surface_reelle_bati is not null and d.surface_reelle_bati > 0
      and d.date_mutation > (v_fin - make_interval(months => p_months))
      and d.date_mutation <= v_fin
      and (
        (v_scope = 'cp' and d.code_postal = v_cp)
        or
        (v_scope = 'commune' and d.code_departement = v_dep and d.code_commune = v_com3)
      )
      and (p_type_local is null or upper(d.type_local) = upper(p_type_local))
      and (p_pieces is null or d.nombre_pieces_principales = p_pieces)
      and (d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) between 300 and 40000
  )
  select array_agg(price_m2 order by price_m2)
  into v_prices
  from base;

  v_n := coalesce(array_length(v_prices, 1), 0);

  if v_n = 0 then
    return jsonb_build_object(
      'success', false,
      'error', 'NO_DATA',
      'message', 'Aucune transaction DVF compatible',
      'meta', jsonb_build_object(
        'scope', v_scope,
        'commune_insee', p_commune_insee,
        'dep', v_dep,
        'code_commune_3', v_com3,
        'code_commune_int', v_com3_int,
        'code_postal', p_code_postal,
        'code_postal_dvf', v_cp,
        'months', p_months,
        'type_local', p_type_local,
        'pieces', p_pieces,
        'date_max_donnees', v_fin
      )
    );
  end if;

  with vals as (select unnest(v_prices) as v)
  select
    percentile_cont(0.50) within group (order by v),
    percentile_cont(0.25) within group (order by v),
    percentile_cont(0.75) within group (order by v)
  into v_median, v_p25, v_p75
  from vals;

  v_target := round(v_median * p_surface_m2);
  v_low := round(v_p25 * p_surface_m2);
  v_high := round(v_p75 * p_surface_m2);

  v_confidence :=
    case
      when v_n >= 30 then 'HIGH'
      when v_n >= p_min_samples then 'MEDIUM'
      else 'LOW'
    end;

  return jsonb_build_object(
    'success', true,
    'stats', jsonb_build_object(
      'transactions_count', v_n,
      'price_m2_median', round(v_median, 0),
      'price_m2_p25', round(v_p25, 0),
      'price_m2_p75', round(v_p75, 0)
    ),
    'estimate', jsonb_build_object(
      'low', v_low,
      'target', v_target,
      'high', v_high
    ),
    'confidence', v_confidence,
    'meta', jsonb_build_object(
      'scope', v_scope,
      'commune_insee', p_commune_insee,
      'dep', v_dep,
      'code_commune_3', v_com3,
      'code_commune_int', v_com3_int,
      'code_postal', p_code_postal,
      'code_postal_dvf', v_cp,
      'months', p_months,
      'type_local', p_type_local,
      'pieces', p_pieces,
      'date_max_donnees', v_fin
    )
  );
end;
$function$;
commit;
