-- =============================================================================
-- DVF-IMPORT-A2 / M4 — RETOUR ARRIÈRE : IMPOSSIBLE PAR SQL.
-- La suppression de dvf_2025_s1_ancienne est définitive : ses 2 376 905 lignes n'existent dans aucun fichier (ce sont
-- les données d'origine, doublons compris, que le fichier officiel ne reproduit pas). Seule voie : restaurer une
-- sauvegarde automatique de Supabase (Database → Backups ; restauration de TOUT le projet à la date choisie, avec perte
-- de ce qui a été écrit depuis), ou, avant M4, exporter la table si on veut la garder hors base.
-- Ce fichier ne fait rien d'autre que le rappeler (exception volontaire) ; il n'y a donc RIEN à exécuter.
-- =============================================================================
do $$
begin
  raise exception 'retour M4 : impossible par SQL — restaurer une sauvegarde Supabase (voir l''en-tête de ce fichier)';
end $$;
