-- =============================================================================
-- IMAGES-2 — RETOUR ARRIÈRE de 20261203130000_images2_balayage_commandes_orphelines.sql (non appliquée).
-- Retire la tâche planifiée puis la fonction. Ne touche ni à rendu_commandes ni aux jetons. Rejouable.
-- Après retour arrière, les commandes jamais transmises restent remboursées au premier suivi (> 10 min).
-- =============================================================================
begin;
do $$
begin
  -- Deux « if » imbriqués : sans pg_cron, cron.job n'existe pas et ne doit pas être lu.
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'rendu-commandes-orphelines') then
      perform cron.unschedule('rendu-commandes-orphelines');
    end if;
  end if;
end $$;
drop function if exists public.rendu_commandes_balayer_orphelines(interval, integer);
commit;
