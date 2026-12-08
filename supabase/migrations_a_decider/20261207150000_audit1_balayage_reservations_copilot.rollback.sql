-- AUDIT-PROD-1 — retour arrière de 20261207150000_audit1_balayage_reservations_copilot.sql
-- Les remboursements déjà faits restent (ils sont journalisés dans credit_transactions,
-- type 'copilot_refund') : les annuler serait une correction manuelle, au cas par cas.
select cron.unschedule(jobid) from cron.job where jobname = 'copilot-reservations-orphelines';
drop function if exists public.copilot_reservations_balayer_orphelines(interval, integer);
