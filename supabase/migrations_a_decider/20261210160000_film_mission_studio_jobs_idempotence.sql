-- =============================================================================
-- FILM-MISSION-1 (10/12/2026) — À DÉCIDER PAR ALBÉ. NON APPLIQUÉE. Aucun agent ne l'applique.
-- -----------------------------------------------------------------------------
-- Objet : verrouiller EN BASE l'idempotence du dépôt serveur d'un film de mission (M15) dans studio_jobs.
-- Aujourd'hui (sans cette migration) : la clé `mission:<clé de mission>:M15` est rangée dans `fiche.cle_mission` et le
-- code (supabase/functions/_shared/rendu/fileStudioServeur.ts) relit un travail actif de même clé AVANT d'insérer.
-- Une course entre deux tranches de la MÊME mission pourrait en théorie insérer deux films (la tranche suivante
-- relit le point de reprise et ne redépose pas : risque faible, mais non nul). Cet index la rend impossible : la
-- seconde insertion lève 23505, que le code traite déjà (il relit le travail existant, comme fileMoteurServeur.ts).
-- Ne concerne QUE les lignes qui portent une clé de mission (les films du chat n'en ont pas) : aucun travail existant
-- n'est modifié ; index partiel créé « if not exists » (REJOUABLE). Retour arrière :
--   drop index if exists public.studio_jobs_cle_mission_uidx;
-- =============================================================================
create unique index if not exists studio_jobs_cle_mission_uidx
  on public.studio_jobs (user_id, (fiche->>'cle_mission'))
  where fiche ? 'cle_mission' and statut not in ('echec', 'annule');

-- Vérification (après application) :
--   select indexdef from pg_indexes where indexname = 'studio_jobs_cle_mission_uidx';
