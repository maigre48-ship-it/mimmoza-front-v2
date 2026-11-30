-- =============================================================================
-- SÉCURITÉ P0 (3/7) — pg_cron : plus de jeton en clair dans cron.job
-- =============================================================================
-- Constat (30/11/2026, cron.job) : 4 tâches portent un JWT de rôle `anon` écrit en
-- clair dans `command` :
--   jobid 1 refresh_macro_rates_daily → macro-rates-refresh-v1
--   jobid 3 gtfs-weekly-ingest        → gtfs-ingest-v1
--   jobid 4 opportunity-watch-daily   → opportunity-watch-run
--   jobid 5 ao-watch-daily            → ao-watch-run-v1
-- Ces fonctions étaient donc déclenchables par n'importe qui muni de la clé anon
-- publique. Les tâches 7 et 8 lisent déjà Vault (`agent_service_role_key`).
--
-- Méthode (documentation Supabase « Scheduling Edge Functions ») : le secret est
-- stocké dans Vault et lu au moment de l'exécution via `vault.decrypted_secrets`.
-- Ici, un secret DÉDIÉ au cron (`cron_edge_secret`), envoyé dans l'en-tête
-- `x-mimmoza-cron`, comparé par les fonctions à MIMMOZA_CRON_SECRET
-- (_shared/auth/appelant.ts). Les fonctions passent en verify_jwt = false : plus
-- aucun JWT n'est nécessaire dans la commande.
--
-- PRÉREQUIS (sinon la migration s'arrête sans rien modifier) :
--   · secret Vault `cron_edge_secret` (≥ 32 caractères) ;
--   · le MÊME secret en variable d'Edge Function MIMMOZA_CRON_SECRET ;
--   · les 4 fonctions redéployées avec le contrôle d'appelant (commit 4/7).
-- Idempotente : cron.alter_job remplace la commande à l'identique à chaque passage.
-- =============================================================================

do $migration$
declare
  v_base constant text := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/';
  v_job record;
begin
  if not exists (
    select 1 from vault.decrypted_secrets
    where name = 'cron_edge_secret' and length(coalesce(decrypted_secret, '')) >= 32
  ) then
    raise exception 'Secret Vault cron_edge_secret absent ou trop court (32 caractères minimum) : créez-le avant cette migration.';
  end if;

  for v_job in
    select * from (values
      ('refresh_macro_rates_daily', 'macro-rates-refresh-v1', 120000),
      ('gtfs-weekly-ingest',        'gtfs-ingest-v1',         300000),
      ('opportunity-watch-daily',   'opportunity-watch-run',  120000),
      ('ao-watch-daily',            'ao-watch-run-v1',        120000)
    ) as t(jobname, fonction, delai_ms)
  loop
    if not exists (select 1 from cron.job where jobname = v_job.jobname) then
      raise notice 'Tâche % absente : ignorée.', v_job.jobname;
      continue;
    end if;
    perform cron.alter_job(
      job_id  := (select jobid from cron.job where jobname = v_job.jobname),
      command := format($cmd$
  select net.http_post(
    url     := %L,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-mimmoza-cron', s.decrypted_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := %s
  )
  from vault.decrypted_secrets s
  where s.name = 'cron_edge_secret';
  $cmd$, v_base || v_job.fonction, v_job.delai_ms)
    );
  end loop;
end
$migration$;
