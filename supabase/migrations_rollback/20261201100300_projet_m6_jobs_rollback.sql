-- Retour arrière de 20261201100300_projet_m6_jobs.sql.
-- Ne retire que ce que M6 a ajouté. agent_missions.bail_jusqu_a et reservation_id existaient avant : conservées.
-- Supprime l'historique job_evenements : l'exporter d'abord si besoin.
begin;
drop view if exists public.v_jobs;
drop trigger if exists studio_jobs_d_evenements on public.studio_jobs;
drop trigger if exists agent_missions_d_evenements on public.agent_missions;
drop table if exists public.job_evenements;
drop function if exists public._job_evenements_noter();
drop function if exists public._job_evenements_figer();
drop trigger if exists studio_jobs_c_core_proteger on public.studio_jobs;
drop function if exists public._studio_jobs_core_proteger();
drop index if exists public.studio_jobs_idempotence_uidx;
drop index if exists public.agent_missions_idempotence_uidx;
do $$
declare t text;
begin
  foreach t in array array['studio_jobs', 'agent_missions'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_version_fk');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_version_avec_projet');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_couts_check');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_cle_idempotence_check');
    execute format('drop index if exists public.%I', t || '_version_id_idx');
    execute format('alter table public.%I drop column if exists version_id, drop column if exists cle_idempotence, '
                   'drop column if exists cout_estime_jetons, drop column if exists cout_reel_jetons, '
                   'drop column if exists cout_estime_eur, drop column if exists cout_reel_eur, '
                   'drop column if exists duree_estimee_s, drop column if exists tentatives', t);
  end loop;
end $$;
alter table public.studio_jobs drop column if exists bail_jusqu_a, drop column if exists reservation_id;
commit;
