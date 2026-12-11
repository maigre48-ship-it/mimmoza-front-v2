-- [APPLIQUÉE EN PRODUCTION] le 11/12/2026 (MAQUETTE-EXPORT, par l'éditeur SQL / MCP execute_sql, contenu identique). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MAQUETTE-EXPORT). Jamais de db push.
-- =============================================================================
-- MAQUETTE-EXPORT (11/12/2026) — PROPOSITION NON APPLIQUÉE.
-- Bucket PRIVÉ « maquettes » : maquette 3D de la visite exportée en .glb + instantané maquette-complete.json,
-- lus par la machine de rendu (Blender → Unreal) pour les « Images & film pro ».
--   · types admis : model/gltf-binary, application/json ; 100 Mo au plus par fichier ;
--   · chemins : <user_id>/<maquette_id>/<horodatage>-<empreinte8>.glb et …/<horodatage>-<empreinte8>/maquette-complete.json ;
--   · l'utilisateur LIT et ÉCRIT sous son propre dossier (<user_id>/…) ; il ne peut ni remplacer (pas d'update) ni
--     voir les fichiers d'un autre compte ; il peut supprimer les siens ;
--   · le worker (clé service_role) lit tout : service_role contourne la RLS de storage.objects, aucune politique à
--     ajouter pour lui.
-- Le bucket « visites » (public) n'est PAS modifié : il refuse toujours model/gltf-binary.
-- REJOUABLE (on conflict / drop policy if exists). Retour arrière : 20261211120000_maquettes_bucket.rollback.sql.
-- Vérifications : 20261211120000_maquettes_bucket.verification.sql (lecture seule).
-- À appliquer SEULE, par l'éditeur SQL (jamais de db push) ; l'inscrire ensuite au registre MIGRATIONS-APPLIQUEES.md.
-- =============================================================================

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maquettes', 'maquettes', false, 104857600, array['model/gltf-binary', 'application/json'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "maquettes_select_proprietaire" on storage.objects;
create policy "maquettes_select_proprietaire" on storage.objects for select to authenticated
  using (bucket_id = 'maquettes' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "maquettes_insert_proprietaire" on storage.objects;
create policy "maquettes_insert_proprietaire" on storage.objects for insert to authenticated
  with check (bucket_id = 'maquettes' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "maquettes_delete_proprietaire" on storage.objects;
create policy "maquettes_delete_proprietaire" on storage.objects for delete to authenticated
  using (bucket_id = 'maquettes' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
