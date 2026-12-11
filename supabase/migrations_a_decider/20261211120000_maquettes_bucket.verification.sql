-- =============================================================================
-- VÉRIFICATIONS (LECTURE SEULE) de 20261211120000_maquettes_bucket.sql (MAQUETTE-EXPORT).
-- =============================================================================

-- 1. Bucket privé, 100 Mo, .glb et .json seulement.
--    Attendu : maquettes | false | 104857600 | {model/gltf-binary,application/json}
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'maquettes';

-- 2. Trois politiques « propriétaire » (select, insert, delete), premier dossier = auth.uid().
--    Attendu : 3 lignes (DELETE, INSERT, SELECT).
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects' and policyname like 'maquettes_%'
 order by cmd;

-- 3. Le bucket « visites » est inchangé (public, 20 Mo).
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'visites';
