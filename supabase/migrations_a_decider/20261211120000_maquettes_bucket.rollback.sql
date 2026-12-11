-- =============================================================================
-- RETOUR ARRIÈRE de 20261211120000_maquettes_bucket.sql (MAQUETTE-EXPORT).
-- Retire les 3 politiques. Le bucket n'est supprimé que s'il est VIDE (sinon : le vider d'abord depuis le tableau
-- de bord Storage ; une commande en cours ne pourrait plus être rendue). Si Supabase refuse la suppression directe
-- dans storage.buckets, supprimer le bucket vide depuis le tableau de bord (Storage › maquettes › Delete).
-- =============================================================================

begin;
drop policy if exists "maquettes_select_proprietaire" on storage.objects;
drop policy if exists "maquettes_insert_proprietaire" on storage.objects;
drop policy if exists "maquettes_delete_proprietaire" on storage.objects;
delete from storage.buckets b
 where b.id = 'maquettes'
   and not exists (select 1 from storage.objects o where o.bucket_id = 'maquettes');
commit;
