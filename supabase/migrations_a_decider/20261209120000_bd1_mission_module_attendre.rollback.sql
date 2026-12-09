-- Retour arrière de 20261209120000_bd1_mission_module_attendre.sql (BANQUE-DECLENCHEMENT-1, phase 3).
-- Les modules mis en attente repassent « en_attente » (état de la phase 2, que le code sait reprendre), puis la
-- fonction est supprimée. Aucun solde, aucune réservation, aucune ligne réglée n'est touché. Idempotent.
begin;
update public.agent_mission_modules
   set statut = 'en_attente'
 where statut = 'attente_utilisateur' and regle_le is null and demarre_le is null;
drop function if exists public.mission_module_attendre(uuid, text);
commit;
