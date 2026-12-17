-- MENAGE-3 (17/12/2026) — vérification de 20261217100000_menage3_purge_cron_historique.sql. LECTURE SEULE.
-- À lancer AVANT puis APRÈS l'application (éditeur SQL de Supabase).

-- 1. Tâches planifiées : AVANT = 9 tâches, aucune ne cite job_run_details, pas de menage3-purge-historique-cron.
--    APRÈS = 10 tâches, menage3-purge-historique-cron | 23 4 * * * | active = true.
select jobid, jobname, schedule, active, (command ilike '%job_run_details%') as purge_historique
  from cron.job order by jobid;

-- 2. Volume : AVANT ≈ 74 000 lignes, ≈ 47 Mo, plus_de_7_jours ≈ 61 000.
--    APRÈS : lignes ≈ 13 000, plus_de_7_jours = 0 (la taille sur disque baisse peu tant que la table n'est pas
--    compactée : c'est normal, la place libérée est réutilisée).
select count(*) as lignes,
       pg_size_pretty(pg_total_relation_size('cron.job_run_details')) as taille,
       count(*) filter (where coalesce(end_time, start_time) < now() - interval '7 days') as plus_de_7_jours,
       min(start_time) as plus_ancienne
  from cron.job_run_details;

-- 3. Le lendemain (après 4 h 23 UTC) : la tâche a tourné, statut « succeeded ».
select d.start_time, d.end_time, d.status, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'menage3-purge-historique-cron'
 order by d.start_time desc
 limit 5;
