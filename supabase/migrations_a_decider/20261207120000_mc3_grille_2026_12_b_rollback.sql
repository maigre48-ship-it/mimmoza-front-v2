-- =============================================================================
-- MISSION-CARTE-3 — RETOUR ARRIÈRE de la grille 2026-12-b (réactive 2026-12-a)
-- -----------------------------------------------------------------------------
-- À appliquer EN MÊME TEMPS que le retour du code (copilot-chat et site déployés depuis une version où
-- VERSION_GRILLE = '2026-12-a') : sinon tout devis est refusé (CATALOGUE_DESYNCHRONISE, rien n'est débité).
-- · réactive 2026-12-a (seule la colonne « active » change) ;
-- · si AUCUNE ligne de mission ni aucun pack de jetons ne renvoie à 2026-12-b, supprime la version 2026-12-b (le
--   déclencheur de gel est suspendu le temps de cette suppression, dans la même transaction) : la base redevient
--   identique à l'avant-migration ;
-- · sinon, 2026-12-b reste en base, INACTIVE (les missions déjà lancées sur cette grille se terminent normalement :
--   démarrage, débit, remboursement et clôture ne relisent pas la grille active).
-- Aucun solde, aucune transaction de crédit n'est modifié.
-- =============================================================================

begin;

update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-a';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-a' and not active;

do $$
begin
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-b')
     and not exists (select 1 from public.agent_mission_modules where version_grille = '2026-12-b')
     and not exists (select 1 from public.credit_packs where version_grille = '2026-12-b') then
    alter table public.billing_catalogue disable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions disable trigger billing_catalogue_versions_figer;
    delete from public.billing_catalogue where version_grille = '2026-12-b';
    delete from public.billing_catalogue_versions where version_grille = '2026-12-b';
    alter table public.billing_catalogue enable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions enable trigger billing_catalogue_versions_figer;
    raise notice 'Grille 2026-12-b supprimée (aucune mission ne l''utilisait).';
  else
    raise notice 'Grille 2026-12-b conservée INACTIVE (des missions y renvoient, ou elle est absente).';
  end if;
  if (select version_grille from public.billing_catalogue_versions where active) is distinct from '2026-12-a' then
    raise exception 'Retour arrière incomplet : 2026-12-a n''est pas active';
  end if;
end $$;

commit;
