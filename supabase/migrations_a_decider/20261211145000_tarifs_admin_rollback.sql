-- =============================================================================
-- TARIFS-ADMIN — RETOUR ARRIÈRE (11/12/2026)
-- -----------------------------------------------------------------------------
-- Retire les fonctions de publication / réactivation et le journal. Les grilles déjà publiées depuis
-- l'administration RESTENT en base (une grille publiée ne se supprime pas : des devis peuvent y renvoyer) ; la grille
-- active reste active. Pour revenir à une grille précise, la réactiver d'abord depuis l'administration.
-- Aucun solde, aucune transaction de crédit n'est modifié.
-- =============================================================================

begin;

drop function if exists public.billing_publier_grille(text, text, jsonb, text, uuid, jsonb);
drop function if exists public.billing_reactiver_grille(text, text, uuid);
drop table if exists public.billing_grille_journal;
-- Les genres « abonnement » et « parametre » ne sont retirés que si aucune grille ne les utilise.
do $$
begin
  if not exists (select 1 from public.billing_catalogue where genre in ('abonnement', 'parametre')) then
    alter table public.billing_catalogue drop constraint if exists billing_catalogue_genre_check;
    alter table public.billing_catalogue add constraint billing_catalogue_genre_check
      check (genre in ('pack_jetons', 'acte_euros', 'acte_jetons', 'module_mission', 'pack_mission'));
  end if;
end $$;

commit;
