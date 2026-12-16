-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (DVF-SUITE-1 M2, version MODIFIÉE : surcharge en service_role seul, cf. SECURITY-DEFINER-1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
-- =============================================================================
-- DVF-SUITE-1 / M2 — get_dvf_market_stats_commune : département facultatif + code INSEE compris + fenêtre ancrée
--                    + dvf_market_trend_commune_v1 : code INSEE compris + source dvf + fenêtre ancrée
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : éditeur SQL de Supabase, APRÈS M1. Vérifier avec ….verification.sql.
-- Retour arrière : ….rollback.sql (restaure le texte EXACT d'origine depuis dvf_suite_1_sauvegarde_fonctions).
-- Seul appelant (origin/main 1333ad25) : supabase/functions/banque-market-v1/index.ts (l. 57-71), qui passe le CODE
-- INSEE à 5 chiffres (banque_dossiers.commune_insee) dans p_code_commune. Aucun appel depuis src/.
--
-- DÉFAUTS MESURÉS le 12/12/2026 (lecture seule) :
--   1. get_dvf_market_stats_commune('116'|'65'|'386'|'1'|'11', 24, 'Appartement') → ERREUR
--      « function round(double precision, integer) does not exist » dès que les deux demi-périodes ont des ventes
--      (percentile_cont rend un double precision) : la fonction plante pour toute commune vivante ;
--   2. banque-market-v1 passe '64065', '75116'… : code_commune DVF = suffixe ('65', '116') → 0 vente, toujours ;
--   3. sans département, le suffixe '65' mélange 78 communes de 78 départements (Ascain = 377 lignes sur ≈ 24 000 ;
--      Chambéry 4 856, Castres 2 312…) ; '1' (Aix) mélange 41 départements ;
--   4. fenêtre depuis current_date : « 12 mois récents » = 12/12/2025 → 30/06/2026 = 6,5 mois de ventes ;
--   5. dvf_market_trend_commune_v1 lit dvf_2025_s1_typed (1er semestre 2025 seul), même défauts 2 et 3.
--
-- CHANGEMENTS :
--   · NOUVELLE surcharge get_dvf_market_stats_commune(p_code_commune text, p_code_departement text,
--     p_months integer DEFAULT 24, p_type_local text DEFAULT NULL) — SECURITY DEFINER, search_path et droits
--     IDENTIQUES à l'existante (execute : postgres, authenticated, service_role ; PAS anon ni PUBLIC).
--     p_code_departement n'a PAS de DEFAULT, exprès : une surcharge où il serait facultatif rendrait l'appel actuel
--     { p_code_commune, p_months, p_type_local } AMBIGU pour PostgREST (erreur PGRST203 « Could not choose the best
--     candidate function ») et casserait banque-market-v1. Côté appelant il reste FACULTATIF : sans la clé
--     p_code_departement, PostgREST choisit l'ancienne signature (inchangée) ; avec la clé, la nouvelle.
--     p_code_departement = NULL → comportement actuel (filtre sur le seul suffixe), avec un avertissement dans params.
--   · L'ANCIENNE signature (text, integer, text) garde nom, paramètres, défauts, SECURITY DEFINER, search_path, droits ;
--     son corps délègue à la nouvelle avec p_code_departement = NULL.
--   · Les deux : un p_code_commune à 5 caractères qui est un code INSEE (64065, 75116, 2A004, 97411) est converti en
--     département + suffixe DVF (corrige banque-market-v1 SANS toucher à la fonction Edge) ; un suffixe avec zéros de
--     tête ('065') est normalisé ('65') ; fenêtre ancrée sur dvf_date_max() (30/06/2026) au lieu de current_date ;
--     ROUND(...::numeric, 1) (corrige le plantage) ; mêmes filtres qu'avant (> 10 000 €, > 9 m², 500–30 000 €/m²,
--     type_local ILIKE) ; mêmes clés JSON + params.code_departement, code_commune_dvf, date_max_donnees, ancrage,
--     avertissement (ajouts seulement).
--     Bornes : récente = ]fin − p_months/2 ; fin], précédente = ]fin − p_months ; fin − p_months/2].
--   · dvf_market_trend_commune_v1 (même signature, même STABLE / search_path / droits) : source dvf (3 semestres),
--     code INSEE compris, fenêtre ]fin − p_horizon_months ; fin], code postal sans zéro de tête accepté ('06000' = '6000').
-- Durée : < 2 s. Une transaction.
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '2min';

-- 1. État attendu AVANT
do $$
begin
  if to_regprocedure('public.dvf_date_max()') is null or to_regclass('public.dvf_suite_1_sauvegarde_fonctions') is null then
    raise exception 'DVF-SUITE-1 M2 : appliquer d''abord M1';
  end if;
  if to_regprocedure('public.get_dvf_market_stats_commune(text,text,integer,text)') is not null then
    raise exception 'DVF-SUITE-1 M2 : la surcharge (text,text,integer,text) existe déjà (M2 déjà appliquée ?)';
  end if;
  if md5(pg_get_functiondef('public.get_dvf_market_stats_commune(text,integer,text)'::regprocedure)) <> 'e9a4a9f4871a51627a9ed4f98ded8461'
     or md5(pg_get_functiondef('public.dvf_market_trend_commune_v1(text,integer,text,text)'::regprocedure)) <> 'e929e3ab4ddaf8c795967394cfc03407' then
    raise exception 'DVF-SUITE-1 M2 : get_dvf_market_stats_commune ou dvf_market_trend_commune_v1 n''ont plus leur définition du 12/12/2026 : relire avant d''appliquer';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'get_dvf_market_stats_commune') <> 1 then
    raise exception 'DVF-SUITE-1 M2 : surcharges inattendues de get_dvf_market_stats_commune';
  end if;
end $$;

-- 2. Sauvegarde du texte exact d'origine
insert into public.dvf_suite_1_sauvegarde_fonctions (signature, migration, definition, md5)
select p.oid::regprocedure::text, 'M2', pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
from pg_proc p
where p.oid in ('public.get_dvf_market_stats_commune(text,integer,text)'::regprocedure,
                'public.dvf_market_trend_commune_v1(text,integer,text,text)'::regprocedure);

-- 3. Nouvelle surcharge (département)
create function public.get_dvf_market_stats_commune(
  p_code_commune text,
  p_code_departement text,
  p_months integer default 24,
  p_type_local text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  v_fin date := public.dvf_date_max();
  v_date_min date;
  v_date_mid date;
  v_dep text := nullif(upper(btrim(coalesce(p_code_departement, ''))), '');
  v_com text := btrim(coalesce(p_code_commune, ''));
  v_ins record;
  v_stats_recent record;
  v_stats_previous record;
  v_evolution_pct numeric;
begin
  if v_dep ~ '^[0-9]$' then
    v_dep := '0' || v_dep;
  end if;

  -- code INSEE à 5 caractères → département + suffixe DVF ; sinon suffixe sans zéro de tête
  select i.code_departement, i.code_commune into v_ins from public.dvf_code_insee_vers_dvf(v_com) i;
  if v_ins.code_commune is not null then
    if v_dep is not null and v_dep <> v_ins.code_departement then
      return jsonb_build_object(
        'success', false,
        'error', 'DEPARTEMENT_INCOHERENT',
        'message', 'p_code_departement ne correspond pas au code INSEE passé dans p_code_commune',
        'params', jsonb_build_object('code_commune', p_code_commune, 'code_departement', p_code_departement)
      );
    end if;
    v_dep := v_ins.code_departement;
    v_com := v_ins.code_commune;
  else
    v_com := coalesce(nullif(ltrim(v_com, '0'), ''), v_com);
  end if;

  v_date_min := v_fin - make_interval(months => p_months);
  v_date_mid := v_fin - make_interval(months => p_months / 2);

  -- Période récente (seconde moitié) : ]mid ; fin]
  select
    count(*) as tx_count,
    percentile_cont(0.5) within group (order by d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) as price_median_m2,
    avg(d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) as price_mean_m2,
    percentile_cont(0.25) within group (order by d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) as price_q1_m2,
    percentile_cont(0.75) within group (order by d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) as price_q3_m2,
    avg(d.surface_reelle_bati) as surface_mean_m2,
    sum(d.valeur_fonciere) as volume_total_eur
  into v_stats_recent
  from public.dvf d
  where d.code_commune = v_com
    and (v_dep is null or d.code_departement = v_dep)
    and d.date_mutation > v_date_mid
    and d.date_mutation <= v_fin
    and (p_type_local is null or d.type_local ilike '%' || p_type_local || '%')
    and d.valeur_fonciere > 10000
    and d.surface_reelle_bati > 9
    and (d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) between 500 and 30000;

  -- Période précédente (première moitié) : ]min ; mid]
  select
    count(*) as tx_count,
    percentile_cont(0.5) within group (order by d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) as price_median_m2
  into v_stats_previous
  from public.dvf d
  where d.code_commune = v_com
    and (v_dep is null or d.code_departement = v_dep)
    and d.date_mutation > v_date_min
    and d.date_mutation <= v_date_mid
    and (p_type_local is null or d.type_local ilike '%' || p_type_local || '%')
    and d.valeur_fonciere > 10000
    and d.surface_reelle_bati > 9
    and (d.valeur_fonciere / nullif(d.surface_reelle_bati, 0)) between 500 and 30000;

  if v_stats_previous.price_median_m2 is not null
     and v_stats_previous.price_median_m2 > 0
     and v_stats_recent.price_median_m2 is not null then
    v_evolution_pct := round((((v_stats_recent.price_median_m2 - v_stats_previous.price_median_m2)
                                / v_stats_previous.price_median_m2) * 100)::numeric, 1);
  else
    v_evolution_pct := null;
  end if;

  return jsonb_build_object(
    'success', true,
    'params', jsonb_build_object(
      'code_commune', p_code_commune,
      'months', p_months,
      'type_local', p_type_local,
      'date_min', v_date_min,
      'date_mid', v_date_mid,
      'code_departement', v_dep,
      'code_commune_dvf', v_com,
      'date_max_donnees', v_fin,
      'ancrage', 'derniere_vente_dvf',
      'avertissement', case when v_dep is null then
        'code_commune_sans_departement : ventes de TOUTES les communes portant ce suffixe, tous départements confondus' end
    ),
    'stats', jsonb_build_object(
      'transactions_count', coalesce(v_stats_recent.tx_count, 0),
      'transactions_count_previous', coalesce(v_stats_previous.tx_count, 0),
      'price_median_eur_m2', case when v_stats_recent.price_median_m2 is null then null else round(v_stats_recent.price_median_m2::numeric, 0) end,
      'price_mean_eur_m2', case when v_stats_recent.price_mean_m2 is null then null else round(v_stats_recent.price_mean_m2::numeric, 0) end,
      'price_q1_eur_m2', case when v_stats_recent.price_q1_m2 is null then null else round(v_stats_recent.price_q1_m2::numeric, 0) end,
      'price_q3_eur_m2', case when v_stats_recent.price_q3_m2 is null then null else round(v_stats_recent.price_q3_m2::numeric, 0) end,
      'volume_total_eur', case when v_stats_recent.volume_total_eur is null then null else round(v_stats_recent.volume_total_eur::numeric, 0) end,
      'surface_mean_m2', case when v_stats_recent.surface_mean_m2 is null then null else round(v_stats_recent.surface_mean_m2::numeric, 0) end,
      'evolution_pct', v_evolution_pct,
      'price_median_previous', case when v_stats_previous.price_median_m2 is null then null else round(v_stats_previous.price_median_m2::numeric, 0) end
    )
  );
end;
$function$;
comment on function public.get_dvf_market_stats_commune(text, text, integer, text) is
  'DVF-SUITE-1 M2 : statistiques DVF d''une commune (suffixe DVF + département, ou code INSEE à 5 car.) ; fenêtre ancrée sur dvf_date_max().';
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from public;
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from anon;
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from authenticated;
grant execute on function public.get_dvf_market_stats_commune(text, text, integer, text) to service_role;

-- 4. Ancienne signature : délègue (département NULL = comportement actuel)
create or replace function public.get_dvf_market_stats_commune(p_code_commune text, p_months integer default 24, p_type_local text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  -- DVF-SUITE-1 M2 : délègue à la surcharge (p_code_commune, p_code_departement, p_months, p_type_local).
  -- Un code INSEE à 5 caractères y est converti en département + suffixe ; sinon filtre sur le seul suffixe.
  return public.get_dvf_market_stats_commune(p_code_commune, null::text, p_months, p_type_local);
end;
$function$;

-- 5. Tendance mensuelle (seul appelant : banque-market-v1, qui passe le code INSEE)
create or replace function public.dvf_market_trend_commune_v1(p_code_commune text, p_horizon_months integer default 24, p_type_local text default null::text, p_code_postal text default null::text)
 returns table(month date, n integer, median_price_m2 numeric)
 language sql
 stable
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
-- DVF-SUITE-1 M2 : source dvf (3 semestres), code INSEE à 5 car. compris, fenêtre ancrée sur dvf_date_max().
with cle as (
  select
    case when i.code_commune is not null then i.code_departement end as dep,
    coalesce(i.code_commune, nullif(ltrim(btrim(coalesce(p_code_commune, '')), '0'), ''), btrim(p_code_commune)) as com,
    nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '') as cp,
    public.dvf_date_max() as fin
  from public.dvf_code_insee_vers_dvf(p_code_commune) i
),
base as (
  select
    date_trunc('month', d.date_mutation)::date as month,
    case
      when d.surface_reelle_bati is null or d.surface_reelle_bati <= 0 then null
      when d.valeur_fonciere is null or d.valeur_fonciere <= 0 then null
      else (d.valeur_fonciere / d.surface_reelle_bati)
    end as price_m2
  from cle
  join public.dvf d on d.code_commune = cle.com
  where (cle.dep is null or d.code_departement = cle.dep)
    and (p_code_postal is null or d.code_postal = cle.cp)
    and (p_type_local is null or d.type_local = p_type_local)
    and d.date_mutation > cle.fin - make_interval(months => p_horizon_months)
    and d.date_mutation <= cle.fin
)
select
  base.month,
  count(*)::int as n,
  (percentile_cont(0.5) within group (order by base.price_m2))::numeric as median_price_m2
from base
where base.price_m2 is not null
group by base.month
order by base.month;
$function$;

-- 6. Contrôles APRÈS (droits identiques, une seule surcharge ajoutée)
do $$
declare a_old text; a_new text;
begin
  select proacl::text into a_old from pg_proc where oid = 'public.get_dvf_market_stats_commune(text,integer,text)'::regprocedure;
  select proacl::text into a_new from pg_proc where oid = 'public.get_dvf_market_stats_commune(text,text,integer,text)'::regprocedure;
  if a_old is distinct from a_new then
    raise exception 'DVF-SUITE-1 M2 : droits différents entre ancienne (%) et nouvelle (%) signature', a_old, a_new;
  end if;
  if a_new like '%anon=%' or a_new like '{=%' or a_new like '%,=%' then
    raise exception 'DVF-SUITE-1 M2 : la nouvelle surcharge est exécutable par anon ou PUBLIC (%)', a_new;
  end if;
  if not (select prosecdef from pg_proc where oid = 'public.get_dvf_market_stats_commune(text,text,integer,text)'::regprocedure) then
    raise exception 'DVF-SUITE-1 M2 : la nouvelle surcharge n''est pas SECURITY DEFINER';
  end if;
end $$;
-- PostgREST : recharger le cache de schéma (nouvelle surcharge visible tout de suite par les appels /rpc)
notify pgrst, 'reload schema';
commit;
