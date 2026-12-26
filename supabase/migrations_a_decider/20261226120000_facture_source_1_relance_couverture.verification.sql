-- FACTURE-SOURCE-1 — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT : « AVANT (non appliquée) | f | f | f | f | f »
-- Attendu APRÈS : « APRÈS (appliquée) | t | t | t | t | t »
-- (colonnes : table présente ; RLS activée ; fonctions présentes ; service_role seul exécute ; table fermée à anon / authenticated)
with o as (
  select to_regclass('public.mission_relances_couverture') as t,
         to_regprocedure('public.mission_relance_couverture_ouvrir(uuid, text, text)') as f1,
         to_regprocedure('public.mission_module_terminer_relance(uuid, text, uuid[], text)') as f2
), d as (
  select t is not null as table_presente,
         coalesce((select relrowsecurity from pg_class where oid = t), false) as rls_active,
         (f1 is not null and f2 is not null) as fonctions_presentes,
         coalesce(f1 is not null and f2 is not null
                  and has_function_privilege('service_role', f1, 'EXECUTE') and has_function_privilege('service_role', f2, 'EXECUTE')
                  and not has_function_privilege('authenticated', f1, 'EXECUTE') and not has_function_privilege('authenticated', f2, 'EXECUTE')
                  and not has_function_privilege('anon', f1, 'EXECUTE') and not has_function_privilege('anon', f2, 'EXECUTE'), false) as service_role_seul,
         coalesce(t is not null and not has_table_privilege('authenticated', t, 'SELECT') and not has_table_privilege('anon', t, 'SELECT'), false) as table_fermee
    from o
)
select case
         when not table_presente and not fonctions_presentes then 'AVANT (non appliquée)'
         when table_presente and rls_active and fonctions_presentes and service_role_seul and table_fermee then 'APRÈS (appliquée)'
         else 'AUTRE'
       end as etat, table_presente, rls_active, fonctions_presentes, service_role_seul, table_fermee
  from d;
