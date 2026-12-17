-- Retour arrière de 20261217120000_mission_suite1_demarrer_sans_amont.sql (MISSION-SUITE-1). Aucune donnée touchée.
-- Éteindre d'abord COPILOT_MISSION_M13_SANS_M06 (sans la fonction, la mission revient d'elle-même à l'arrêt d'avant).
drop function if exists public.mission_module_demarrer_sans_amont(uuid, text, text, uuid);
