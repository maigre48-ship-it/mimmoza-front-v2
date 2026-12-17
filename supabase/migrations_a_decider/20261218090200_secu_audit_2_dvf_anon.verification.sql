-- SECU-AUDIT-2 migration 3/4 — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT : « AVANT (non appliquée) | 4 | 4 | 4 | 3 »
-- Attendu APRÈS : « APRÈS (appliquée)     | 0 | 4 | 4 | 0 »
-- (colonnes : nb de fonctions exécutables par anon / par authenticated / par service_role / ouvertes à PUBLIC)
with f(sig) as (values
  ('public.dvf_date_max()'),
  ('public.dvf_market_kpis_depcom_v1(text, text, integer, text, text)'),
  ('public.dvf_market_trend_depcom_v1(text, text, integer, text, text)'),
  ('public.dvf_market_trend_commune_v1(text, integer, text, text)')
), d as (
  select count(*) filter (where has_function_privilege('anon', sig, 'EXECUTE')) as n_anon,
         count(*) filter (where has_function_privilege('authenticated', sig, 'EXECUTE')) as n_auth,
         count(*) filter (where has_function_privilege('service_role', sig, 'EXECUTE')) as n_service,
         count(*) filter (where exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                                         where p.oid = sig::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE')) as n_public
    from f
)
select case
         when n_anon = 4 and n_auth = 4 and n_service = 4 and n_public = 3 then 'AVANT (non appliquée)'
         when n_anon = 0 and n_auth = 4 and n_service = 4 and n_public = 0 then 'APRÈS (appliquée)'
         else 'AUTRE'
       end as etat, n_anon, n_auth, n_service, n_public
  from d;
