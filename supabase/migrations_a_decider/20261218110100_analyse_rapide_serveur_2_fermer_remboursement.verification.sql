-- ANALYSE-RAPIDE-SERVEUR-1 migration 2/2 — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT (production 17/12/2026) : « AVANT (non appliquée) | t | f | t | f »
--   (si la migration 1/2 est déjà appliquée : « AVANT (non appliquée) | t | f | t | t »)
-- Attendu APRÈS : « APRÈS (appliquée) | f | f | t | t »
-- (colonnes : refund_quick_analysis exécutable par authenticated / par anon / par service_role ;
--  cloturer_analyse_rapide_serveur présente et réservée à service_role)
with r as (select to_regprocedure('public.refund_quick_analysis(uuid)') as ref,
                  to_regprocedure('public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean)') as clo),
d as (
  select coalesce(ref is not null and has_function_privilege('authenticated', ref, 'EXECUTE'), false) as auth_rembourse,
         coalesce(ref is not null and has_function_privilege('anon', ref, 'EXECUTE'), false) as anon_rembourse,
         coalesce(ref is not null and has_function_privilege('service_role', ref, 'EXECUTE'), false) as service_rembourse,
         coalesce(clo is not null and has_function_privilege('service_role', clo, 'EXECUTE')
                  and not has_function_privilege('authenticated', clo, 'EXECUTE'), false) as cloture_serveur
    from r
)
select case
         when auth_rembourse and not anon_rembourse then 'AVANT (non appliquée)'
         when not auth_rembourse and not anon_rembourse and service_rembourse and cloture_serveur then 'APRÈS (appliquée)'
         else 'AUTRE'
       end as etat, auth_rembourse, anon_rembourse, service_rembourse, cloture_serveur
  from d;
