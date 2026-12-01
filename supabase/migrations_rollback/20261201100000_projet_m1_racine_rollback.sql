-- Retour arrière de 20261201100000_projet_m1_racine.sql (EN DERNIER).
-- Refuse de s'exécuter s'il existe des projets sans organisation (créés par le Project Core) : la colonne
-- organisation_id ne peut redevenir NOT NULL qu'en les supprimant, ce que ce script ne fait pas.
begin;
do $$
begin
  if exists (select 1 from public.projects where organisation_id is null) then
    raise exception 'Des projets sans organisation existent : exportez-les et décidez de leur sort avant ce retour arrière.';
  end if;
end $$;
drop policy if exists projects_select_proprietaire on public.projects;
drop policy if exists projects_insert_proprietaire on public.projects;
drop policy if exists projects_update_proprietaire on public.projects;
drop trigger if exists projects_a_proteger on public.projects;
drop function if exists public._projects_proteger();
alter table public.projects drop constraint if exists projects_statut_check;
alter table public.projects drop constraint if exists projects_proprietaire_ou_organisation;
alter table public.projects drop constraint if exists projects_commune_insee_check;
alter table public.projects drop constraint if exists projects_coordonnees_check;
alter table public.projects drop constraint if exists projects_name_check;
alter table public.projects drop constraint if exists projects_maitre_ouvrage_check;
alter table public.projects drop constraint if exists projects_parcelles_idu_check;
drop index if exists public.projects_user_id_idx;
drop index if exists public.projects_organisation_id_idx;
drop index if exists public.projects_version_courante_id_idx;
alter table public.projects
  drop column if exists user_id, drop column if exists statut, drop column if exists commune_insee,
  drop column if exists commune_nom, drop column if exists parcelles_idu, drop column if exists latitude,
  drop column if exists longitude, drop column if exists maitre_ouvrage, drop column if exists version_courante_id,
  drop column if exists maj_le;
alter table public.projects alter column organisation_id set not null;
commit;
