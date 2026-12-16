-- PARCOURS-ASYNC-1 — vérifications (lecture seule).
-- 1. La tâche existe, chaque minute, et vise la route interne.
select jobname, schedule, active, position('mission_carte_avancer' in command) > 0 as vise_la_route,
       position('x-mimmoza-mission-fond' in command) > 0 as envoie_le_secret_interne
  from cron.job where jobname = 'mission-carte-avancer';
-- 1 bis. PARCOURS-INTEGRATION-1 : le secret interne est présent dans Vault (valeur non affichée).
-- MISSION-ASYNC-1 : longueur vérifiée aussi (32 caractères au moins, comme COPILOT_MISSION_FOND_SECRET), et la clé de
-- service présente ; AUCUNE valeur n'est affichée.
select count(*) = 1 as secret_interne_present,
       coalesce(bool_and(length(btrim(decrypted_secret)) >= 32), false) as secret_interne_assez_long,
       (select count(*) = 1 from vault.decrypted_secrets where name = 'agent_service_role_key') as cle_service_presente
  from vault.decrypted_secrets where name = 'mission_fond_secret';
-- 1 ter. MISSION-ASYNC-1 : le filet de sécurité existe toujours (tick des missions, chaque minute, actif).
select jobname, schedule, active from cron.job where jobname in ('agent-missions-tick', 'mission-carte-avancer') order by jobname;
-- 1 quater. MISSION-ASYNC-1 (SECURITY-DEFINER-1) : les RPC de facturation appelées par la route sont exécutables par
-- service_role SEUL (attendu : service_role = true, authenticated = false, anon = false sur chaque ligne).
select p.proname, p.prosecdef as security_definer,
       has_function_privilege('service_role', p.oid, 'execute') as service_role,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('agent_mission_reserver', 'mission_carte_enregistrer_devis', 'mission_carte_cloturer', 'mission_module_demarrer',
                     'mission_module_marquer_visible', 'mission_module_terminer', 'mission_module_attendre', 'agent_mission_prendre')
 order by p.proname;
-- 2. Dernières exécutions (statut de pg_cron).
select status, start_time, end_time, left(return_message, 200) as message
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
 where j.jobname = 'mission-carte-avancer' order by start_time desc limit 5;
-- 2 bis. MISSION-ASYNC-1 : réponses de copilot-chat aux appels de la tâche (pg_net garde ~6 h de réponses).
-- Interrupteur éteint : 200 et {"ok":true,"eteint":true}. Allumé et secrets justes : 200 et {"ok":true,"eteint":false,...}.
-- 403 : COPILOT_MISSION_FOND_SECRET (fonction) différent de « mission_fond_secret » (Vault). 401 : copilot-chat déployé
-- sans la route (ou clé de service refusée). Les réponses du tick (« prises », 200) ne sont pas listées.
select created, status_code, left(content, 300) as reponse
  from net._http_response
 where content like '%"eteint"%' or status_code is distinct from 200
 order by created desc limit 10;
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
