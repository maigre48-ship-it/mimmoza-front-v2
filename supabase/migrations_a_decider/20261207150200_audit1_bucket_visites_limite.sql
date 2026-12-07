-- =============================================================================
-- AUDIT-PROD-1 (07/12/2026) — PROPOSITION NON APPLIQUÉE.
-- Bucket public « visites » (visites 360° partagées) : aucune limite de taille.
-- Relevé du 07/12 : 242 objets, 127 MB, plus gros objet 8,6 MB (jpeg/png/webp/json).
-- Limite proposée : 20 MB par fichier. Retour arrière : .rollback.sql (remet NULL).
-- =============================================================================
update storage.buckets set file_size_limit = 20971520 where id = 'visites';
