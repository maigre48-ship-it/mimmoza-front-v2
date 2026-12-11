-- [APPLIQUÉE EN PRODUCTION] le 10/12/2026 (mise en production n° 18, étape 5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- supabase/migrations_a_decider/20261209120000_bd1_mission_module_attendre.sql
-- =============================================================================
-- BANQUE-DECLENCHEMENT-1, phase 3 — À DÉCIDER (hors de supabase/migrations : `db push` ne l'applique pas).
--
-- Une mission à la carte peut ATTENDRE une donnée que seul l'utilisateur peut fournir (prix de vente HT du neuf,
-- précision du projet sur un terrain déjà bâti). La MISSION passe déjà en `attente_utilisateur` (mécanisme de l'agent
-- autonome, 20261030_agent_autonome.sql). Cette migration ajoute l'état « en attente » au niveau du MODULE :
--   mission_module_attendre(module, question) : devis | en_attente → attente_utilisateur (raison = question).
-- Aucun débit, aucun remboursement : le module reste non démarré au sens de la facturation (demarre_le null) ;
-- mission_module_demarrer accepte DÉJÀ le statut attente_utilisateur (MC-0) ; la clôture (mission_carte_cloturer)
-- règle déjà tout module non réglé (remboursé s'il n'a rien montré).
-- Le code (port-supabase.ts) fonctionne SANS cette migration : l'appel échoue proprement, les modules restent
-- « en_attente » (comportement de la phase 2), aucune erreur remontée à l'utilisateur.
-- Idempotente (create or replace ; droits rejoués).
-- =============================================================================

create or replace function public.mission_module_attendre(p_module_id uuid, p_question text default null)
returns public.agent_mission_modules
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.agent_mission_modules;
  m public.agent_missions;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  select * into r from public.agent_mission_modules where id = p_module_id for update;
  if not found then
    raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
  end if;
  select * into m from public.agent_missions where id = r.mission_id for update;
  if m.type <> 'mission_carte' then
    raise exception 'MISSION_PAS_A_LA_CARTE' using errcode = '22023';
  end if;
  if m.statut not in ('en_cours', 'attente_utilisateur') or m.reservation_id is null then
    raise exception 'MISSION_NON_RESERVEE' using errcode = '22023';
  end if;
  if r.statut = 'attente_utilisateur' then
    return r;  -- idempotent
  end if;
  if r.regle_le is not null or r.statut not in ('devis', 'en_attente') then
    raise exception 'MODULE_DEJA_DEMARRE %', r.module_code using errcode = '22023';
  end if;
  update public.agent_mission_modules
     set statut = 'attente_utilisateur',
         raison = left(coalesce(nullif(trim(p_question), ''), 'En attente de la réponse de l''utilisateur.'), 1500)
   where id = p_module_id
  returning * into r;
  return r;
end;
$$;

revoke all on function public.mission_module_attendre(uuid, text) from public, anon, authenticated;
grant execute on function public.mission_module_attendre(uuid, text) to service_role;
