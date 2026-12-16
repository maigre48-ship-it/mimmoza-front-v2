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
--   · la route est raccordée dans copilot-chat/index.ts par PARCOURS-INTEGRATION-1 (branche parcours-integration-1) :
--     déployer d'abord copilot-chat de cette branche ;
--   · l'interrupteur COPILOT_MISSION_ASYNC n'est pas « actif » : la route répond { eteint: true } sans lire la base.
-- AUCUNE table, AUCUNE colonne, AUCUNE fonction SQL : le point de reprise va dans agent_missions.etat (jsonb existant).
-- Sans le secret Vault « agent_service_role_key », la requête ne renvoie aucune ligne : aucun appel n'est fait.
-- PARCOURS-INTEGRATION-1 (SÉCURITÉ D-PA-4) : la route exige AUSSI le secret interne de la mission de fond, en-tête
-- `x-mimmoza-mission-fond`, lu dans le secret Vault « mission_fond_secret » (MÊME valeur que le secret de fonction
-- COPILOT_MISSION_FOND_SECRET de copilot-chat, 32 caractères au moins). Sans lui dans Vault : aucune ligne, aucun appel ;
-- sans lui côté fonction : la route répond 403 sans rien lire.
-- Idempotente : cron.schedule remplace une tâche du même nom.
-- Retour arrière : 20261209150000_pa1_mission_carte_avancer_cron.rollback.sql
-- Vérification   : 20261209150000_pa1_mission_carte_avancer_cron.verification.sql
--
-- MISSION-ASYNC-1 (16/12/2026) — GARDES BRUYANTES. Avant, si pg_cron / pg_net / Vault manquaient, la migration ne
-- faisait RIEN sans le dire ; et si le secret Vault « mission_fond_secret » manquait (cas en production le 16/12 : seul
-- « agent_service_role_key » existe), la tâche était créée mais n'appelait JAMAIS la route (jointure vide), en
-- « succeeded » chaque minute : on pouvait croire la tâche de fond en marche. Désormais la migration S'ARRÊTE avec un
-- message clair (rien n'est créé) tant que : pg_cron, pg_net et Vault ne sont pas là, ou que les deux secrets Vault
-- ne sont pas présents (« mission_fond_secret » : 32 caractères au moins, comme COPILOT_MISSION_FOND_SECRET).
-- Aucune fonction SQL, aucun GRANT : rien à corriger pour SECURITY-DEFINER-1 (14/12). La tâche tourne sous le
-- propriétaire de pg_cron (postgres) et la route appelle les RPC de facturation avec la clé de service (service_role),
-- seul rôle autorisé depuis SECURITY-DEFINER-1 — vérifié en base le 16/12.
-- =============================================================================
do $$
begin
  if not (exists (select 1 from pg_namespace where nspname = 'cron')
          and exists (select 1 from pg_namespace where nspname = 'net')
          and exists (select 1 from pg_namespace where nspname = 'vault')) then
    raise exception 'PA-1 : pg_cron, pg_net ou Vault absent : rien n''est créé.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'agent_service_role_key' and length(coalesce(decrypted_secret, '')) >= 20) then
    raise exception 'PA-1 : secret Vault « agent_service_role_key » absent : rien n''est créé.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'mission_fond_secret' and length(btrim(coalesce(decrypted_secret, ''))) >= 32) then
    raise exception 'PA-1 : secret Vault « mission_fond_secret » absent ou trop court (32 caractères au moins, MÊME valeur que COPILOT_MISSION_FOND_SECRET) : créez-le d''abord, rien n''est créé.';
  end if;
  perform cron.schedule('mission-carte-avancer', '* * * * *', $cmd$
  select net.http_post(
    url     := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/copilot-chat',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || s.decrypted_secret,
      'x-mimmoza-mission-fond', f.decrypted_secret
    ),
    body := '{"interne":"mission_carte_avancer"}'::jsonb,
    timeout_milliseconds := 150000
  )
  from vault.decrypted_secrets s, vault.decrypted_secrets f
  where s.name = 'agent_service_role_key' and f.name = 'mission_fond_secret';
  $cmd$);
end;
$$;
