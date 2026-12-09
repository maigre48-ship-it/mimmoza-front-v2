-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- AUDIT-PROD-1 (07/12/2026) — PROPOSITION NON APPLIQUÉE.
-- Bucket public « visites » (visites 360° partagées) : aucune limite de taille.
-- Relevé du 07/12 : 242 objets, 127 MB, plus gros objet 8,6 MB (jpeg/png/webp/json).
-- Limite proposée : 20 MB par fichier. Retour arrière : .rollback.sql (remet NULL).
-- =============================================================================
update storage.buckets set file_size_limit = 20971520 where id = 'visites';
