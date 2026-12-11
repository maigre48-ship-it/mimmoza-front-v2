-- =============================================================================
-- GRILLE-UNIQUE-1 — RETOUR ARRIÈRE de la grille unique 2026-12-h (réactive 2026-12-c, grille de production)
-- PARCOURS-INTEGRATION-7 : 2026-12-h est construite sur 2026-12-c (film 149 €) et ne s'applique que si 2026-12-c est
-- active ; le retour arrière réactive donc 2026-12-c (et non plus 2026-12-b).
-- -----------------------------------------------------------------------------
-- À appliquer EN MÊME TEMPS que le retour du code (copilot-chat et site déployés depuis une version où
-- GRILLE_2026_12_H_ACTIVE = false, donc VERSION_GRILLE = '2026-12-c') : sinon tout devis est refusé
-- (CATALOGUE_DESYNCHRONISE, rien n'est débité).
-- · réactive 2026-12-c (seule la colonne « active » change) ;
-- · si AUCUNE ligne de mission ni aucun pack de jetons ne renvoie à 2026-12-h, supprime la version 2026-12-h (le
--   déclencheur de gel est suspendu le temps de cette suppression, dans la même transaction) : la base redevient
--   identique à l'avant-migration ;
-- · sinon, 2026-12-h reste en base, INACTIVE (les missions déjà lancées sur cette grille se terminent normalement :
--   démarrage, débit, remboursement et clôture ne relisent pas la grille active).
-- Aucun solde, aucune transaction de crédit n'est modifié. La grille 2026-12-d n'est pas touchée.
-- =============================================================================

begin;

update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-c';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-c' and not active;

do $$
declare
  v_synchro boolean := false;
begin
  -- PARCOURS-INTEGRATION-7 : journal des synchronisations Stripe (STRIPE-TARIFS-1, migration à décider) : clé étrangère
  -- « on delete restrict » vers les versions ; lu seulement si la table existe.
  if to_regclass('public.billing_stripe_synchro') is not null then
    execute 'select exists (select 1 from public.billing_stripe_synchro where version_grille = ''2026-12-h'')' into v_synchro;
  end if;
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-h')
     and not v_synchro
     and not exists (select 1 from public.agent_mission_modules where version_grille = '2026-12-h')
     and not exists (select 1 from public.credit_packs where version_grille = '2026-12-h')
     -- PARCOURS-INTEGRATION-7 : journal de l'administration (TARIFS-ADMIN) : clé étrangère « on delete restrict ».
     and not exists (select 1 from public.billing_grille_journal where version_grille = '2026-12-h') then
    alter table public.billing_catalogue disable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions disable trigger billing_catalogue_versions_figer;
    delete from public.billing_catalogue where version_grille = '2026-12-h';
    delete from public.billing_catalogue_versions where version_grille = '2026-12-h';
    alter table public.billing_catalogue enable trigger billing_catalogue_figer;
    alter table public.billing_catalogue_versions enable trigger billing_catalogue_versions_figer;
    raise notice 'Grille 2026-12-h supprimée (aucune mission ne l''utilisait).';
  else
    raise notice 'Grille 2026-12-h conservée INACTIVE (des missions y renvoient, ou elle est absente).';
  end if;
  if (select version_grille from public.billing_catalogue_versions where active) is distinct from '2026-12-c' then
    raise exception 'Retour arrière incomplet : 2026-12-c n''est pas active';
  end if;
end $$;

commit;
