-- =============================================================================
-- RETOUR ARRIÈRE de la grille 2026-12-c (réactive 2026-12-b, film à 1 490 € HT)
-- -----------------------------------------------------------------------------
-- À appliquer EN MÊME TEMPS que le retour du code (copilot-chat et site redéployés depuis une version où
-- VERSION_GRILLE = '2026-12-b') : sinon tout devis est refusé (CATALOGUE_DESYNCHRONISE, rien n'est débité).
-- · réactive 2026-12-b (seule la colonne « active » change) ;
-- · si AUCUNE ligne de mission ni aucun pack de jetons ne renvoie à 2026-12-c, supprime la version 2026-12-c ;
-- · sinon, 2026-12-c reste en base, INACTIVE.
-- Aucun solde, aucune transaction de crédit n'est modifié.
-- =============================================================================

begin;

update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-b';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-b' and not active;

do $$
begin
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-c')
     and not exists (select 1 from public.agent_mission_modules where version_grille = '2026-12-c')
     and not exists (select 1 from public.credit_packs where version_grille = '2026-12-c') then
    alter table public.billing_catalogue disable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions disable trigger billing_catalogue_versions_figer;
    delete from public.billing_catalogue where version_grille = '2026-12-c';
    delete from public.billing_catalogue_versions where version_grille = '2026-12-c';
    alter table public.billing_catalogue enable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions enable trigger billing_catalogue_versions_figer;
    raise notice 'Grille 2026-12-c supprimée (aucune mission ne l''utilisait).';
  else
    raise notice 'Grille 2026-12-c conservée INACTIVE (des missions y renvoient, ou elle est absente).';
  end if;
  if (select version_grille from public.billing_catalogue_versions where active) is distinct from '2026-12-b' then
    raise exception 'Retour arrière incomplet : 2026-12-b n''est pas active';
  end if;
end $$;

commit;
