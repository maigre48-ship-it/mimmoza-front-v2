-- =============================================================================
-- OFFRE-GRILLE-1 — RETOUR ARRIÈRE de la grille 2026-12-d (réactive 2026-12-b)
-- -----------------------------------------------------------------------------
-- À appliquer EN MÊME TEMPS que le retour du code (copilot-chat et site déployés depuis une version où
-- VERSION_GRILLE = '2026-12-b') : sinon tout devis est refusé (CATALOGUE_DESYNCHRONISE, rien n'est débité).
-- · réactive 2026-12-b (seule la colonne « active » change) ;
-- · si AUCUNE ligne de mission ni aucun pack de jetons ne renvoie à 2026-12-d, supprime la version 2026-12-d (le
--   déclencheur de gel est suspendu le temps de cette suppression, dans la même transaction) : la base redevient
--   identique à l'avant-migration ;
-- · sinon, 2026-12-d reste en base, INACTIVE (les missions déjà lancées sur cette grille se terminent normalement :
--   démarrage, débit, remboursement et clôture ne relisent pas la grille active).
-- Aucun solde, aucune transaction de crédit n'est modifié.
-- =============================================================================

begin;

update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-b';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-b' and not active;

do $$
begin
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-d')
     and not exists (select 1 from public.agent_mission_modules where version_grille = '2026-12-d')
     and not exists (select 1 from public.credit_packs where version_grille = '2026-12-d') then
    alter table public.billing_catalogue disable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions disable trigger billing_catalogue_versions_figer;
    delete from public.billing_catalogue where version_grille = '2026-12-d';
    delete from public.billing_catalogue_versions where version_grille = '2026-12-d';
    alter table public.billing_catalogue enable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions enable trigger billing_catalogue_versions_figer;
    raise notice 'Grille 2026-12-d supprimée (aucune mission ne l''utilisait).';
  else
    raise notice 'Grille 2026-12-d conservée INACTIVE (des missions y renvoient, ou elle est absente).';
  end if;
  if (select version_grille from public.billing_catalogue_versions where active) is distinct from '2026-12-b' then
    raise exception 'Retour arrière incomplet : 2026-12-b n''est pas active';
  end if;
end $$;

commit;
