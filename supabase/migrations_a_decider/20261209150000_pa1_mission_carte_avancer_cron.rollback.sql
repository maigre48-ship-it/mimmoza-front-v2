-- PARCOURS-ASYNC-1 — retour arrière de 20261209150000_pa1_mission_carte_avancer_cron.sql : retire la tâche planifiée.
-- Les missions de fond en cours ne sont plus avancées ; le tick existant (agent-missions-tick) les clôt 15 minutes
-- après leur dernier bail : modules non démarrés remboursés, modules déjà montrés dus (règle d'Albé), reste rendu.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
     and exists (select 1 from cron.job where jobname = 'mission-carte-avancer') then
    perform cron.unschedule('mission-carte-avancer');
  end if;
end;
$$;
