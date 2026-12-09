-- supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql
-- =============================================================================
-- PARCOURS-ASYNC-1 — À DÉCIDER (hors de supabase/migrations : `db push` ne l'applique pas).
--
-- Tâche planifiée « mission-carte-avancer » : chaque minute, appelle la route interne de copilot-chat
-- `{"interne":"mission_carte_avancer"}` (clé de service lue dans Vault, MÊME motif que « agent-missions-tick » de
-- 20261030_agent_autonome.sql). Chaque appel fait avancer d'une tranche (≤ 60 s + un module) les missions à la carte
-- exécutées en tâche de fond (agent_missions.etat.mission_file.async = true).
--
-- Sans effet tant que :
--   · la route n'est pas raccordée dans copilot-chat/index.ts (À RACCORDER, journal PARCOURS-ASYNC-1) : la requête
--     n'est reconnue par aucune route interne ;
--   · l'interrupteur COPILOT_MISSION_ASYNC n'est pas « actif » : la route répond { eteint: true } sans lire la base.
-- AUCUNE table, AUCUNE colonne, AUCUNE fonction SQL : le point de reprise va dans agent_missions.etat (jsonb existant).
-- Sans le secret Vault « agent_service_role_key », la requête ne renvoie aucune ligne : aucun appel n'est fait.
-- Idempotente : cron.schedule remplace une tâche du même nom.
-- Retour arrière : 20261209150000_pa1_mission_carte_avancer_cron.rollback.sql
-- Vérification   : 20261209150000_pa1_mission_carte_avancer_cron.verification.sql
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
     and exists (select 1 from pg_namespace where nspname = 'net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    perform cron.schedule('mission-carte-avancer', '* * * * *', $cmd$
  select net.http_post(
    url     := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/copilot-chat',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || s.decrypted_secret
    ),
    body := '{"interne":"mission_carte_avancer"}'::jsonb,
    timeout_milliseconds := 150000
  )
  from vault.decrypted_secrets s
  where s.name = 'agent_service_role_key';
  $cmd$);
  end if;
end;
$$;
