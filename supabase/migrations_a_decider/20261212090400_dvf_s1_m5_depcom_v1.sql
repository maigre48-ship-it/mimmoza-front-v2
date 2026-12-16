-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (DVF-SUITE-1 M5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
-- =============================================================================
-- DVF-SUITE-1 / M5 — dvf_market_kpis_depcom_v1 et dvf_market_trend_depcom_v1 : réparées (source dvf, fenêtre ancrée,
--                    formats normalisés)  (FACULTATIVE — AUCUN APPELANT)
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : éditeur SQL de Supabase, APRÈS M1. Vérifier avec ….verification.sql.
-- Retour arrière : ….rollback.sql (texte EXACT d'origine).
-- APPELANTS : AUCUN dans origin/main (1333ad25 : ni src/, ni supabase/functions/, ni cron, ni autre fonction SQL).
-- DÉFAUTS MESURÉS le 12/12/2026 :
--   · lisent public.dvf_2025_s1_typed_mat, qui N'EXISTE PAS → toute exécution échoue (« relation … does not exist ») ;
--   · fenêtre depuis current_date ; code commune / département / code postal comparés tels quels (pas de '6' → '06',
--     pas de '065' → '65', pas de '06000' → '6000').
-- CHANGEMENTS (signatures, STABLE, langage sql, search_path, droits : INCHANGÉS) : source public.dvf ; fenêtre
--   ]dvf_date_max() − p_horizon_months ; dvf_date_max()] ; département '6' → '06' et mis en majuscules ('2a' → '2A') ;
--   suffixe commune et code postal sans zéro de tête ; un code INSEE à 5 car. passé dans p_code_commune est accepté.
-- ⚠ DÉCISION : à n'appliquer que si l'on veut garder ces deux fonctions vivantes (sinon les laisser cassées, ou les
--   supprimer dans un lot à part — non fait ici).
-- Durée : < 1 s.
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '2min';

do $$
begin
  if to_regprocedure('public.dvf_date_max()') is null or to_regclass('public.dvf_suite_1_sauvegarde_fonctions') is null then
    raise exception 'DVF-SUITE-1 M5 : appliquer d''abord M1';
  end if;
  if md5(pg_get_functiondef('public.dvf_market_kpis_depcom_v1(text,text,integer,text,text)'::regprocedure)) <> 'c1c9eeab0a966663c782f6fa3315c07a'
     or md5(pg_get_functiondef('public.dvf_market_trend_depcom_v1(text,text,integer,text,text)'::regprocedure)) <> '5e010f49599b8378279e38e9aa84d457' then
    raise exception 'DVF-SUITE-1 M5 : les fonctions *_depcom_v1 n''ont plus leur définition du 12/12/2026 (M5 déjà appliquée ?)';
  end if;
end $$;

insert into public.dvf_suite_1_sauvegarde_fonctions (signature, migration, definition, md5)
select p.oid::regprocedure::text, 'M5', pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
from pg_proc p
where p.oid in ('public.dvf_market_kpis_depcom_v1(text,text,integer,text,text)'::regprocedure,
                'public.dvf_market_trend_depcom_v1(text,text,integer,text,text)'::regprocedure);

create or replace function public.dvf_market_kpis_depcom_v1(p_code_departement text, p_code_commune text, p_horizon_months integer default 12, p_type_local text default null::text, p_code_postal text default null::text)
 returns table(n integer, median_price_m2 numeric, avg_price_m2 numeric, q1_price_m2 numeric, q3_price_m2 numeric)
 language sql
 stable
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
-- DVF-SUITE-1 M5 : vue dvf, fenêtre ancrée sur dvf_date_max(), formats normalisés.
with cle as (
  select
    coalesce(i.code_departement,
             case when btrim(coalesce(p_code_departement, '')) ~ '^[0-9]$' then '0' || btrim(p_code_departement)
                  else upper(btrim(p_code_departement)) end) as dep,
    coalesce(i.code_commune, nullif(ltrim(btrim(coalesce(p_code_commune, '')), '0'), ''), btrim(p_code_commune)) as com,
    nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '') as cp,
    public.dvf_date_max() as fin
  from public.dvf_code_insee_vers_dvf(p_code_commune) i
),
base as (
  select
    case
      when d.surface_reelle_bati is null or d.surface_reelle_bati <= 0 then null
      when d.valeur_fonciere is null or d.valeur_fonciere <= 0 then null
      else (d.valeur_fonciere / d.surface_reelle_bati)
    end as price_m2
  from cle
  join public.dvf d on d.code_departement = cle.dep and d.code_commune = cle.com
  where (p_code_postal is null or d.code_postal = cle.cp)
    and (p_type_local is null or d.type_local = p_type_local)
    and d.date_mutation is not null
    and d.date_mutation > cle.fin - make_interval(months => p_horizon_months)
    and d.date_mutation <= cle.fin
)
select
  count(*)::int as n,
  (percentile_cont(0.5) within group (order by price_m2))::numeric as median_price_m2,
  avg(price_m2) as avg_price_m2,
  (percentile_cont(0.25) within group (order by price_m2))::numeric as q1_price_m2,
  (percentile_cont(0.75) within group (order by price_m2))::numeric as q3_price_m2
from base
where price_m2 is not null;
$function$;

create or replace function public.dvf_market_trend_depcom_v1(p_code_departement text, p_code_commune text, p_horizon_months integer default 24, p_type_local text default null::text, p_code_postal text default null::text)
 returns table(month date, n integer, median_price_m2 numeric)
 language sql
 stable
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
-- DVF-SUITE-1 M5 : vue dvf, fenêtre ancrée sur dvf_date_max(), formats normalisés.
with cle as (
  select
    coalesce(i.code_departement,
             case when btrim(coalesce(p_code_departement, '')) ~ '^[0-9]$' then '0' || btrim(p_code_departement)
                  else upper(btrim(p_code_departement)) end) as dep,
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
  join public.dvf d on d.code_departement = cle.dep and d.code_commune = cle.com
  where (p_code_postal is null or d.code_postal = cle.cp)
    and (p_type_local is null or d.type_local = p_type_local)
    and d.date_mutation is not null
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
commit;
