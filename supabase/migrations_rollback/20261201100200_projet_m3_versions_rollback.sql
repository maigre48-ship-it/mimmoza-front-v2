-- Retour arrière de 20261201100200_projet_m3_versions.sql (APRÈS ceux de M6 et M7, qui y font référence).
-- Supprime projet_versions et projet_jalons : les exporter d'abord si des lignes existent.
-- Le bucket projet-core n'est supprimé que s'il est vide (sinon il reste, privé, sans politique client).
begin;
drop policy if exists projet_core_lecture_proprietaire on storage.objects;
drop policy if exists projet_core_depot_proprietaire on storage.objects;
delete from storage.buckets b
 where b.id = 'projet-core' and not exists (select 1 from storage.objects o where o.bucket_id = 'projet-core');
update public.projects set version_courante_id = null where version_courante_id is not null;
alter table public.projects drop constraint if exists projects_version_courante_fk;
drop table if exists public.projet_jalons;
drop table if exists public.projet_versions;
drop function if exists public._projet_jalons_proteger();
drop function if exists public._projet_versions_proteger();
drop function if exists public._projet_versions_apres();
commit;
