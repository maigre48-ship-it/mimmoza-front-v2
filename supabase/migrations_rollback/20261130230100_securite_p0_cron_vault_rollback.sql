-- RETOUR ARRIÈRE de 20261130230100_securite_p0_cron_vault.sql — NE PAS APPLIQUER sauf incident.
-- On ne remet PAS de jeton en clair dans cron.job : la commande d'avant (Bearer <clé anon>)
-- est reconstruite en lisant la clé anon PUBLIQUE dans un secret Vault `cron_anon_key_rollback`
-- à créer seulement si ce retour arrière est nécessaire :
--   select vault.create_secret('<clé anon du projet>', 'cron_anon_key_rollback');
-- À n'utiliser qu'avec les ANCIENNES versions des 4 fonctions (verify_jwt = true, sans contrôle) :
-- les nouvelles versions refusent la clé anon.
do $rollback$
declare
  v_base constant text := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/';
  v_job record;
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'cron_anon_key_rollback') then
    raise exception 'Secret Vault cron_anon_key_rollback absent.';
  end if;
  for v_job in
    select * from (values
      ('refresh_macro_rates_daily', 'macro-rates-refresh-v1', 120000),
      ('gtfs-weekly-ingest',        'gtfs-ingest-v1',         300000),
      ('opportunity-watch-daily',   'opportunity-watch-run',  120000),
      ('ao-watch-daily',            'ao-watch-run-v1',        120000)
    ) as t(jobname, fonction, delai_ms)
  loop
    continue when not exists (select 1 from cron.job where jobname = v_job.jobname);
    perform cron.alter_job(
      job_id  := (select jobid from cron.job where jobname = v_job.jobname),
      command := format($cmd$
  select net.http_post(
    url     := %L,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || s.decrypted_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := %s
  )
  from vault.decrypted_secrets s
  where s.name = 'cron_anon_key_rollback';
  $cmd$, v_base || v_job.fonction, v_job.delai_ms)
    );
  end loop;
end
$rollback$;
