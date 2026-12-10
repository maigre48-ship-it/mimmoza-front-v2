-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.3, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- AUDIT-PROD-1 (07/12/2026) — PROPOSITION NON APPLIQUÉE. À relire puis appliquer par Albé.
-- Retour arrière : 20261207150000_audit1_balayage_reservations_copilot.rollback.sql
--
-- Problème : copilot_reserve_credits() débite le solde et crée une ligne
-- copilot_reservations (status = 'reserved'). Si la fonction qui a réservé est tuée
-- (délai, mémoire), aucun règlement ni remboursement n'arrive : les jetons restent
-- bloqués. Seules les rendu_commandes ont un balayage (rendu_commandes_balayer_orphelines).
-- Constat du 07/12 : 0 réservation ouverte (aucun jeton bloqué aujourd'hui).
--
-- Remède : rembourser, via copilot_refund_credits() (idempotente : ne touche que
-- status = 'reserved'), les réservations de plus de p_delai (2 h par défaut, 30 min
-- minimum) qui ne sont rattachées à AUCUN travail encore actif :
--   agent_missions  : devis, en_attente, en_cours, attente_utilisateur
--   studio_jobs     : en_attente, en_cours
--   moteur_jobs     : en_attente, en_cours
--   rendu_commandes : reservee, soumise
-- Tâche planifiée toutes les 15 minutes. EXECUTE retiré à public, anon, authenticated.
--
-- Contrôle avant application (lecture seule) :
--   select count(*), coalesce(sum(amount),0), min(created_at)
--   from public.copilot_reservations
--   where status = 'reserved' and created_at < now() - interval '2 hours';
-- =============================================================================

create or replace function public.copilot_reservations_balayer_orphelines(
  p_delai interval default interval '2 hours',
  p_max   integer  default 200
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_res record;
  v_n   integer := 0;
  v_del interval := greatest(coalesce(p_delai, interval '2 hours'), interval '30 minutes');
begin
  for v_res in
    select r.id, r.user_id
      from public.copilot_reservations r
     where r.status = 'reserved'
       and r.settled_at is null
       and r.refunded_at is null
       and r.created_at < now() - v_del
       and not exists (select 1 from public.agent_missions m
                        where m.reservation_id = r.id
                          and m.statut in ('devis', 'en_attente', 'en_cours', 'attente_utilisateur'))
       and not exists (select 1 from public.studio_jobs j
                        where j.reservation_id = r.id and j.statut in ('en_attente', 'en_cours'))
       and not exists (select 1 from public.moteur_jobs j
                        where j.reservation_id = r.id and j.statut in ('en_attente', 'en_cours'))
       and not exists (select 1 from public.rendu_commandes c
                        where c.reservation_id = r.id and c.statut in ('reservee', 'soumise'))
     order by r.created_at
     limit greatest(1, least(coalesce(p_max, 200), 1000))
     for update of r skip locked
  loop
    if public.copilot_refund_credits(
         v_res.user_id, v_res.id,
         'Remboursement automatique : réservation sans règlement après ' || v_del::text) > 0 then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

comment on function public.copilot_reservations_balayer_orphelines(interval, integer) is
  'AUDIT-PROD-1 : rembourse les réservations copilot_reservations restées ''reserved'' au-delà du délai et rattachées à aucun travail actif. Appelée par la tâche cron copilot-reservations-orphelines.';

revoke all on function public.copilot_reservations_balayer_orphelines(interval, integer) from public, anon, authenticated;
grant execute on function public.copilot_reservations_balayer_orphelines(interval, integer) to service_role;

-- Tâche planifiée (idempotent : on retire d'abord une éventuelle tâche du même nom).
select cron.unschedule(jobid) from cron.job where jobname = 'copilot-reservations-orphelines';
select cron.schedule('copilot-reservations-orphelines', '*/15 * * * *',
                     $$select public.copilot_reservations_balayer_orphelines()$$);
