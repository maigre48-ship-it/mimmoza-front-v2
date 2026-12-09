-- PARCOURS-ASYNC-1 — vérifications (lecture seule).
-- 1. La tâche existe, chaque minute, et vise la route interne.
select jobname, schedule, active, position('mission_carte_avancer' in command) > 0 as vise_la_route,
       position('x-mimmoza-mission-fond' in command) > 0 as envoie_le_secret_interne
  from cron.job where jobname = 'mission-carte-avancer';
-- 1 bis. PARCOURS-INTEGRATION-1 : le secret interne est présent dans Vault (valeur non affichée).
select count(*) = 1 as secret_interne_present from vault.decrypted_secrets where name = 'mission_fond_secret';
-- 2. Dernières exécutions (statut de pg_cron).
select status, start_time, end_time, left(return_message, 200) as message
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
 where j.jobname = 'mission-carte-avancer' order by start_time desc limit 5;
-- 3. Missions à la carte de fond en cours : tenue, bail (doit rester dans le futur), état du point de reprise.
select id, statut, worker, bail_jusqu_a, bail_jusqu_a > now() as bail_futur,
       etat -> 'mission_file' ->> 'statut' as statut_fond, (etat -> 'mission_file' ->> 'tranches')::int as tranches,
       maj_le
  from public.agent_missions
 where type = 'mission_carte' and etat -> 'mission_file' ->> 'async' = 'true'
 order by maj_le desc limit 20;
-- 4. Contrôle anti double débit : un module n'est jamais débité au-delà de son forfait (attendu : aucune ligne).
select m.id, mm.module_code, mm.statut, mm.prix_jetons, mm.jetons_debites
  from public.agent_missions m join public.agent_mission_modules mm on mm.mission_id = m.id
 where m.etat -> 'mission_file' ->> 'async' = 'true' and mm.jetons_debites > mm.prix_jetons;
