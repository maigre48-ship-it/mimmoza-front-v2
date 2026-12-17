-- [APPLIQUÉE EN PRODUCTION] le 12/12/2026 (SECU-APPORTEUR-1 étape 1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (Sécurité et DVF-SUITE-1 — 12/12/2026 après-midi). Jamais de db push.
-- =============================================================================
-- SECU-APPORTEUR-1 — ÉTAPE 1 sur 2 (12/12/2026) — appliquée le 12/12/2026 (marquage MENAGE-3 ci-dessus).
-- Application : éditeur SQL de Supabase uniquement (jamais `supabase db push`).
-- Doc : docs/mon-petit-promoteur/SECU-APPORTEUR-1.md
--
-- Faille corrigée (relevée en lecture seule le 12/12/2026, PostgreSQL 17.6) :
--   · apporteur_deals_select  USING ((auth.uid() = user_id) OR (auth.uid() = transmis_a) OR (status = 'depose'))
--       → tout compte connecté lisait en direct (from('apporteur_deals')) les deals déposés des autres,
--         coordonnées de l'apporteur, adresse et commentaire compris (ce que debloquer_apporteur_deal fait payer).
--   · apporteur_deals_update  USING (… OR (status = 'depose'))  WITH CHECK ((auth.uid() = user_id) OR (auth.uid() = transmis_a))
--       → tout compte pouvait se poser en transmis_a d'un deal déposé d'autrui (sans payer) et réécrire prix/commission.
--   · project_unlocks.own_unlocks_insert  WITH CHECK (auth.uid() = user_id)
--       → tout compte pouvait s'insérer un déverrouillage de projet gratuit (le navigateur n'y insère jamais :
--         seul unlock_project, SECURITY DEFINER, y écrit).
--
-- Cette étape est COMPATIBLE avec le site actuellement en ligne (1333ad25) :
--   1. le pool passe par la vue v_apporteur_deals_pool exécutée avec les droits de son propriétaire
--      (security_invoker=false + security_barrier) : sa propre clause WHERE filtre déjà par auth.uid(),
--      deal_unlocks et réservation, et masque les coordonnées tant que le deal n'est pas débloqué ;
--   2. lecture directe de la table : propriétaire OU destinataire (transmis_a) seulement ;
--   3. modification directe : propriétaire OU destinataire seulement (la clause 'depose' disparaît) ;
--   4. deux fonctions SECURITY DEFINER pour les gestes du promoteur, utilisées par le nouveau site :
--      rattacher_etude_apporteur_deal (rattacher une étude, et qualifier) et refuser_apporteur_deal ;
--   5. suppression de own_unlocks_insert.
-- L'ÉTAPE 2 (20261212220100_secu_apporteur_1_etape2.sql) retire au destinataire la modification directe
-- de la ligne ; elle ne s'applique qu'APRÈS la mise en ligne du site de la branche secu-apporteur-1.
--
-- Avant / après : 20261212220000_secu_apporteur_1.verification.sql
-- Retour arrière : 20261212220000_secu_apporteur_1_rollback.sql
-- Tout est dans une transaction : si un garde-fou échoue, RIEN n'est changé.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Garde-fous : l'état doit être EXACTEMENT celui relevé le 12/12/2026.
-- -----------------------------------------------------------------------------
do $garde$
declare
  v_h   text;
  v_opt text[];
begin
  select md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) into v_h
    from pg_policies
   where schemaname = 'public' and tablename = 'apporteur_deals' and policyname = 'apporteur_deals_select'
     and cmd = 'SELECT' and roles = '{authenticated}';
  if v_h is distinct from '5bd62a3a8ee6d159b2be5145f7336de4' then
    raise exception 'SECU-APPORTEUR-1 : apporteur_deals_select n''a pas la définition attendue (empreinte %). Rien n''est appliqué.', v_h;
  end if;

  select md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) into v_h
    from pg_policies
   where schemaname = 'public' and tablename = 'apporteur_deals' and policyname = 'apporteur_deals_update'
     and cmd = 'UPDATE' and roles = '{authenticated}';
  if v_h is distinct from '0ed66a1d329f8d94cd0af47373a2be6c' then
    raise exception 'SECU-APPORTEUR-1 : apporteur_deals_update n''a pas la définition attendue (empreinte %). Rien n''est appliqué.', v_h;
  end if;

  select md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) into v_h
    from pg_policies
   where schemaname = 'public' and tablename = 'project_unlocks' and policyname = 'own_unlocks_insert'
     and cmd = 'INSERT';
  if v_h is distinct from '2c7f900abd70a246e4fe36e8ce69bc85' then
    raise exception 'SECU-APPORTEUR-1 : project_unlocks.own_unlocks_insert absente ou modifiée (empreinte %). Rien n''est appliqué.', v_h;
  end if;

  select md5(pg_get_viewdef('public.v_apporteur_deals_pool'::regclass, true)) into v_h;
  if v_h is distinct from 'e5c5b04a39cb7144e89266e917202c2d' then
    raise exception 'SECU-APPORTEUR-1 : la vue v_apporteur_deals_pool a changé (empreinte %). Rien n''est appliqué.', v_h;
  end if;

  select c.reloptions into v_opt from pg_class c where c.oid = 'public.v_apporteur_deals_pool'::regclass;
  if v_opt is distinct from array['security_invoker=true'] then
    raise exception 'SECU-APPORTEUR-1 : options inattendues sur v_apporteur_deals_pool (%). Rien n''est appliqué.', v_opt;
  end if;

  if pg_get_userbyid((select relowner from pg_class where oid = 'public.v_apporteur_deals_pool'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid = 'public.apporteur_deals'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid = 'public.deal_unlocks'::regclass)) <> 'postgres' then
    raise exception 'SECU-APPORTEUR-1 : propriétaire inattendu (la vue doit appartenir au propriétaire des tables). Rien n''est appliqué.';
  end if;

  if (select relforcerowsecurity from pg_class where oid = 'public.apporteur_deals'::regclass) then
    raise exception 'SECU-APPORTEUR-1 : FORCE ROW LEVEL SECURITY actif sur apporteur_deals : la vue ne verrait plus le pool. Rien n''est appliqué.';
  end if;

  -- La logique des nouvelles fonctions s'appuie sur le comportement de debloquer_apporteur_deal
  -- (pose deal_unlocks, reserve_par et transmis_a = l'acheteur).
  select md5(pg_get_functiondef('public.debloquer_apporteur_deal(uuid)'::regprocedure)) into v_h;
  if v_h is distinct from '7716c791dae53be0e6588c64db168cef' then
    raise exception 'SECU-APPORTEUR-1 : debloquer_apporteur_deal a changé (empreinte %). Rien n''est appliqué.', v_h;
  end if;

  if to_regprocedure('public.rattacher_etude_apporteur_deal(uuid,text,boolean)') is not null
     or to_regprocedure('public.refuser_apporteur_deal(uuid)') is not null then
    raise exception 'SECU-APPORTEUR-1 : les fonctions existent déjà (migration déjà passée ?). Rien n''est appliqué.';
  end if;
end
$garde$;

-- -----------------------------------------------------------------------------
-- 1. Fonctions du promoteur (SECURITY DEFINER, search_path vide, noms qualifiés).
--    Elles n'écrivent QUE promoteur_study_id / status. Jamais prix, commission, coordonnées,
--    transmis_a, reserve_par.
-- -----------------------------------------------------------------------------

-- Rattache une étude du promoteur à un deal qu'il a pris en charge ; p_qualifier = true passe
-- le deal de 'en_etude' à 'qualifie' (parcours « Nouvelle opportunité » après déblocage).
create function public.rattacher_etude_apporteur_deal(
  p_deal_id   uuid,
  p_study_id  text,
  p_qualifier boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid  uuid := auth.uid();
  v_deal public.apporteur_deals%rowtype;
  v_ok   boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_deal from public.apporteur_deals where id = p_deal_id for update;
  if not found then
    raise exception 'DEAL_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Droit : destinataire du deal, ou acheteur (deal_unlocks) qui le réserve, ou son propriétaire.
  v_ok := v_deal.transmis_a = v_uid
       or v_deal.user_id = v_uid
       or (v_deal.reserve_par = v_uid and exists (
             select 1 from public.deal_unlocks u
              where u.user_id = v_uid and u.deal_id = p_deal_id and u.source = 'apporteur'));
  if not coalesce(v_ok, false) then
    raise exception 'NON_PRIS_EN_CHARGE' using errcode = 'P0007';
  end if;

  if coalesce(v_deal.status, '') not in ('en_etude', 'qualifie', 'transmis_promoteur') then
    raise exception 'STATUT_INCOMPATIBLE' using errcode = 'P0008';
  end if;

  -- L'étude doit appartenir à l'appelant.
  if p_study_id is null or not exists (
       select 1 from public.promoteur_studies s
        where s.id::text = p_study_id and s.user_id = v_uid) then
    raise exception 'ETUDE_INTROUVABLE' using errcode = 'P0009';
  end if;

  update public.apporteur_deals
     set promoteur_study_id = p_study_id,
         status = case when p_qualifier and status = 'en_etude' then 'qualifie' else status end
   where id = p_deal_id
   returning * into v_deal;

  return jsonb_build_object('ok', true, 'status', v_deal.status, 'promoteur_study_id', v_deal.promoteur_study_id);
end;
$fn$;

-- Refus par le promoteur qui a pris le deal en charge (même effet que l'ancien refuserDeal
-- quand il aboutissait : statut 'refuse'). Un deal du pool NON débloqué ne peut pas être refusé
-- (c'était déjà refusé par la politique : WITH CHECK).
create function public.refuser_apporteur_deal(p_deal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid  uuid := auth.uid();
  v_deal public.apporteur_deals%rowtype;
  v_ok   boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_deal from public.apporteur_deals where id = p_deal_id for update;
  if not found then
    raise exception 'DEAL_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_deal.user_id = v_uid then
    raise exception 'PROPRE_DEAL' using errcode = 'P0004';
  end if;

  v_ok := v_deal.transmis_a = v_uid
       or (v_deal.reserve_par = v_uid and exists (
             select 1 from public.deal_unlocks u
              where u.user_id = v_uid and u.deal_id = p_deal_id and u.source = 'apporteur'));
  if not coalesce(v_ok, false) then
    raise exception 'NON_PRIS_EN_CHARGE' using errcode = 'P0007';
  end if;

  if v_deal.status = 'refuse' then
    return jsonb_build_object('ok', true, 'status', 'refuse', 'deja_refuse', true);
  end if;

  update public.apporteur_deals set status = 'refuse' where id = p_deal_id;
  return jsonb_build_object('ok', true, 'status', 'refuse', 'deja_refuse', false);
end;
$fn$;

revoke all on function public.rattacher_etude_apporteur_deal(uuid, text, boolean) from public, anon;
revoke all on function public.refuser_apporteur_deal(uuid) from public, anon;
grant execute on function public.rattacher_etude_apporteur_deal(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.refuser_apporteur_deal(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Vue du pool : droits du propriétaire (la vue filtre elle-même par auth.uid()).
--    security_barrier : aucun filtre envoyé par le navigateur n'est évalué avant le WHERE de la vue.
--    anon : plus aucun droit ; authenticated : lecture seule.
-- -----------------------------------------------------------------------------
alter view public.v_apporteur_deals_pool set (security_invoker = false, security_barrier = true);
revoke all on public.v_apporteur_deals_pool from anon;
revoke all on public.v_apporteur_deals_pool from authenticated;
grant select on public.v_apporteur_deals_pool to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Politiques de la table : plus de clause 'depose'.
-- -----------------------------------------------------------------------------
alter policy apporteur_deals_select on public.apporteur_deals
  using ((auth.uid() = user_id) or (auth.uid() = transmis_a));

alter policy apporteur_deals_update on public.apporteur_deals
  using ((auth.uid() = user_id) or (auth.uid() = transmis_a))
  with check ((auth.uid() = user_id) or (auth.uid() = transmis_a));

-- -----------------------------------------------------------------------------
-- 4. project_unlocks : plus d'insertion directe (unlock_project, SECURITY DEFINER, continue d'insérer).
-- -----------------------------------------------------------------------------
drop policy own_unlocks_insert on public.project_unlocks;

commit;
