-- Retour arrière de 20261201150000_moteur_analyse_plans.sql : le moteur ne peut plus lire les pièces jointes du chat.
-- Les travails « analyser-plan » en file échoueront alors à la lecture (raison écrite dans moteur_jobs.erreur).
drop policy if exists moteur_lecture_pieces_jointes_bail on storage.objects;
drop function if exists public.moteur_bail_piece_jointe(text);
