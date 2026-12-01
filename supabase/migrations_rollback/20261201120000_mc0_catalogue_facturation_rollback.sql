-- =============================================================================
-- RETOUR ARRIÈRE de 20261201120000_mc0_catalogue_facturation.sql (MC-0)
-- -----------------------------------------------------------------------------
-- Refuse de s'exécuter s'il existe déjà des missions à la carte (leurs lignes et leurs débits seraient perdus) :
-- clôturer et régler ces missions d'abord (mission_carte_cloturer), puis décider.
-- Ne touche à AUCUN solde ni à aucune transaction de crédit.
-- Rétablit l'état d'avant : les 6 anciens packs réactivés, les 4 packs MC-0 supprimés, les privilèges d'origine
-- de credit_packs (y compris ceux, larges, d'anon/authenticated : la RLS les neutralisait), le contrôle de type
-- des missions sans 'mission_carte'.
-- =============================================================================

begin;

do $$
begin
  if exists (select 1 from public.agent_missions where type = 'mission_carte') then
    raise exception 'Retour arrière refusé : des missions à la carte existent. Clôturez-les et décidez de leur sort d''abord.';
  end if;
end $$;

-- 3. Mission à la carte
drop function if exists public.mission_carte_cloturer(uuid, jsonb);
drop function if exists public.mission_module_terminer(uuid, text, uuid[], text);
drop function if exists public.mission_module_marquer_visible(uuid);
drop function if exists public.mission_module_demarrer(uuid, text, uuid);
drop function if exists public.mission_carte_enregistrer_devis(uuid, jsonb);
drop view if exists public.v_mission_carte_modules;
drop trigger if exists agent_missions_c_carte_devis on public.agent_missions;
drop function if exists public._agent_missions_carte_devis();
drop trigger if exists agent_mission_debits_forfait on public.agent_mission_debits;
drop function if exists public._agent_mission_debits_forfait();
drop table if exists public.agent_mission_modules;
drop function if exists public._agent_mission_modules_evenement();
drop function if exists public._agent_mission_modules_plafond();
drop function if exists public._agent_mission_modules_proteger();
drop index if exists public.agent_missions_carte_active_uidx;
alter table public.agent_missions drop constraint if exists agent_missions_type_check;
alter table public.agent_missions add constraint agent_missions_type_check
  check (type = any (array['prospection_fonciere', 'faisabilite', 'etude_marche', 'veille', 'libre', 'conception']::text[]));

-- 2. credit_packs : retour aux 6 anciens packs
delete from public.credit_packs where code is not null;
update public.credit_packs set is_active = true
 where code is null
   and name in ('Pack 20 crédits', 'Pack 50 crédits', 'Pack 100 crédits', 'Pack 250 crédits', 'Pack 500 crédits', 'Pack 1000 crédits');
drop index if exists public.credit_packs_code_uidx;
alter table public.credit_packs drop constraint if exists credit_packs_version_grille_fkey;
alter table public.credit_packs drop constraint if exists credit_packs_valeurs_check;
alter table public.credit_packs drop column if exists version_grille;
alter table public.credit_packs drop column if exists code;
comment on column public.credit_packs.price_eur is null;
grant insert, update, delete, truncate, references, trigger on public.credit_packs to anon, authenticated;

-- 1. Catalogue
drop function if exists public._billing_prix_module_jetons(text, text, integer, boolean);
drop view if exists public.v_billing_catalogue;
drop table if exists public.billing_catalogue;
drop table if exists public.billing_catalogue_versions;
drop function if exists public._billing_catalogue_figer();

commit;
