-- =============================================================================
-- Retour arrière de 20261203100000_plan_relectures (RELECTURE-PLANS-2).
-- Supprime UNIQUEMENT ce que la migration a créé : la table public.plan_relectures (donc toutes les relectures
-- mémorisées côté serveur, leurs décisions et le résultat de leur écriture dans le projet), son déclencheur et sa
-- fonction. Les versions du projet déjà créées par des corrections restent (projet-core) ; les jetons déjà débités ne
-- sont pas rendus. Le site et relire-plan-v1 retombent sur leur comportement sans mémoire serveur (mémoire locale).
-- =============================================================================
drop table if exists public.plan_relectures;   -- emporte son déclencheur, ses index et ses politiques
drop function if exists public._plan_relectures_maj();
