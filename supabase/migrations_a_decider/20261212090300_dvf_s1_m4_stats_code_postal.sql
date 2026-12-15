-- =============================================================================
-- DVF-SUITE-1 / M4 — get_dvf_stats_for_cp_type et get_dvf_stats : 3 semestres (vue dvf) au lieu du seul 2025 S1,
--                    fenêtre de 24 mois ancrée, code postal avec ou sans zéro de tête, index utilisable  (À DÉCIDER)
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : éditeur SQL de Supabase, APRÈS M1. Vérifier avec ….verification.sql.
-- Retour arrière : ….rollback.sql (texte EXACT d'origine).
-- Appelants (origin/main 1333ad25) — fonctions Edge, clé service_role, AUCUN changement de code nécessaire :
--   get_dvf_stats_for_cp_type : smartscore-enriched-v4/index.ts l. 75 (site : quartierApi.ts → espace Particulier),
--                               smartscore-enriched-v2/index.ts l. 121, smartscore-report-v1/index.ts l. 123 ;
--   get_dvf_stats             : smartscore-ultra-v1/index.ts l. 57.
-- DÉFAUTS MESURÉS le 12/12/2026 (Appartement) :
--   · lisent la TABLE texte dvf_2025_s1 = 1er semestre 2025 SEUL (aucune fenêtre) : CP 75016 → 1 397 ventes au lieu
--     de 4 547 sur 3 semestres ; 64310 → 30 / 121 ; 69006 → 364 / 1 141 ; 13100 → 573 / 1 794 ; 97400 → 224 / 871 ;
--   · « trim(code_postal) = trim(p) » empêche l'index dvf_2025_s1_cp_idx (parcours complet de 1,7 M lignes à chaque
--     appel) ; '06000' rend 0 (DVF stocke '6000' — contourné dans smartscore-enriched-v4 seulement, DVF-FORMAT-2).
-- CHANGEMENTS (signatures, types de retour, langage, search_path, droits : INCHANGÉS) :
--   · source public.dvf ; fenêtre ]dvf_date_max() − 24 mois ; dvf_date_max()] (= les 3 semestres aujourd'hui ;
--     restera « 2 ans glissants » quand de nouveaux semestres arriveront) ;
--   · code postal normalisé (zéros de tête retirés des deux côtés : '06000' = '6000') et comparé SANS fonction sur la
--     colonne (index utilisé) ; type_local comparé comme avant (lower = lower).
--   ⚠ DÉCISION : les médianes changent (3 semestres au lieu d'un) — c'est le but, mais les scores smartscore v2/v4/report
--     et ultra bougeront légèrement. Ne pas appliquer si l'on préfère attendre une refonte de ces fonctions Edge.
-- Durée : < 1 s. Une transaction.
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '2min';

do $$
begin
  if to_regprocedure('public.dvf_date_max()') is null or to_regclass('public.dvf_suite_1_sauvegarde_fonctions') is null then
    raise exception 'DVF-SUITE-1 M4 : appliquer d''abord M1';
  end if;
  if md5(pg_get_functiondef('public.get_dvf_stats_for_cp_type(text,text)'::regprocedure)) <> '30da58b0a207edef37e2496e9bea6300'
     or md5(pg_get_functiondef('public.get_dvf_stats(text,text)'::regprocedure)) <> '3f6e8f3fa4b626383b038ea34cb994cb' then
    raise exception 'DVF-SUITE-1 M4 : get_dvf_stats_for_cp_type ou get_dvf_stats n''ont plus leur définition du 12/12/2026 (M4 déjà appliquée ?) : relire avant d''appliquer';
  end if;
end $$;

insert into public.dvf_suite_1_sauvegarde_fonctions (signature, migration, definition, md5)
select p.oid::regprocedure::text, 'M4', pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
from pg_proc p
where p.oid in ('public.get_dvf_stats_for_cp_type(text,text)'::regprocedure, 'public.get_dvf_stats(text,text)'::regprocedure);

create or replace function public.get_dvf_stats_for_cp_type(p_code_postal text, p_type_local text)
 returns table(total_transactions bigint, median_price_m2 numeric, avg_price_m2 numeric, min_price_m2 numeric, max_price_m2 numeric)
 language plpgsql
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
-- DVF-SUITE-1 M4 : vue dvf (3 semestres), 24 mois ancrés sur dvf_date_max(), code postal sans zéro de tête.
declare
  v_cp text := nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '');
  v_fin date := public.dvf_date_max();
begin
    return query
    with filtered as (
        select d.valeur_fonciere / d.surface_reelle_bati as prix_m2
        from public.dvf d
        where d.code_postal = v_cp
          and lower(d.type_local) = lower(p_type_local)
          and d.valeur_fonciere is not null
          and d.surface_reelle_bati > 0
          and d.date_mutation > v_fin - interval '24 months'
          and d.date_mutation <= v_fin
    )
    select
        count(*)::bigint as total_transactions,
        (percentile_cont(0.5) within group (order by filtered.prix_m2))::numeric as median_price_m2,
        avg(filtered.prix_m2)::numeric as avg_price_m2,
        min(filtered.prix_m2)::numeric as min_price_m2,
        max(filtered.prix_m2)::numeric as max_price_m2
    from filtered;
end;
$function$;

create or replace function public.get_dvf_stats(p_code_postal text, p_type_local text)
 returns table(total_transactions integer, median_price_m2 numeric, p25_price_m2 numeric, p75_price_m2 numeric, min_price_m2 numeric, max_price_m2 numeric, avg_price_m2 numeric)
 language sql
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
-- DVF-SUITE-1 M4 : vue dvf (3 semestres), 24 mois ancrés sur dvf_date_max(), code postal sans zéro de tête.
with filtered as (
  select d.valeur_fonciere / d.surface_reelle_bati as prix_m2
  from public.dvf d
  where d.code_postal = nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '')
    and lower(d.type_local) = lower(p_type_local)
    and d.valeur_fonciere is not null
    and d.surface_reelle_bati > 0
    and d.date_mutation > public.dvf_date_max() - interval '24 months'
    and d.date_mutation <= public.dvf_date_max()
)
select
  count(*)::integer                                                as total_transactions,
  (percentile_cont(0.5)  within group (order by prix_m2))::numeric as median_price_m2,
  (percentile_cont(0.25) within group (order by prix_m2))::numeric as p25_price_m2,
  (percentile_cont(0.75) within group (order by prix_m2))::numeric as p75_price_m2,
  min(prix_m2)                                                     as min_price_m2,
  max(prix_m2)                                                     as max_price_m2,
  avg(prix_m2)                                                     as avg_price_m2
from filtered;
$function$;
commit;
