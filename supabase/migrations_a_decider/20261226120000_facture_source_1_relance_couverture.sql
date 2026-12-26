-- =============================================================================
-- FACTURE-SOURCE-1 (26/12/2026) — À DÉCIDER PAR ALBÉ, NON APPLIQUÉE.
-- Relance GRATUITE d'un module de mission réglé DÉGRADÉ par la panne d'une source externe (ex. M04 « Risques » livré
-- avec 1 critère mesuré sur 9 pendant la panne Géorisques du 26/12).
--   · table public.mission_relances_couverture : une relance ouverte par (compte, module, clé du livrable), 7 jours,
--     consommée une seule fois ; RLS activée SANS politique (lecture / écriture : service_role seul) ;
--   · public.mission_relance_couverture_ouvrir(module, clé, motif) : ouvre (ou prolonge) la relance d'un module RÉGLÉ
--     remboursé ou livré ;
--   · public.mission_module_terminer_relance(module, clé, artefacts, raison) : si une relance est ouverte pour ce compte,
--     ce module et cette clé, livre le module SANS DÉBIT (jetons_debites = 0, jetons_rembourses = 0 : le forfait reste
--     dans la réservation et est RENDU à la clôture par agent_mission_regler) et consomme la relance ; sinon NE FAIT
--     RIEN et rend {eligible:false} (le code livre alors par mission_module_terminer, inchangé).
-- Aucune table, aucune fonction existante n'est modifiée : la règle MC-0 (agent_mission_modules_regle_visible :
-- « visible ⇒ jamais remboursé ») reste intacte. Le remboursement < 50 % de couverture n'a PAS besoin de cette migration
-- (le module n'est jamais marqué visible ; mission_module_terminer 'echec' le rembourse).
-- Code : interrupteur COPILOT_RELANCE_COUVERTURE (à n'allumer qu'APRÈS cette migration) avec COPILOT_REMBOURSEMENT_COUVERTURE.
-- Forme : UN SEUL bloc DO, gardes (sinon rien n'est fait), contrôle final. Vérification / retour arrière à côté.
-- =============================================================================

do $do$
declare
  v_err text := '';
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── 0. Gardes ─────────────────────────────────────────────────────────────────────────────────────
  if to_regclass('public.agent_mission_modules') is null or to_regclass('public.agent_missions') is null then
    raise exception 'FACTURE-SOURCE-1 : agent_mission_modules / agent_missions absentes (MC-0 non appliquée). Rien n''est fait.';
  end if;
  if to_regprocedure('public.est_appel_service_role()') is null then
    raise exception 'FACTURE-SOURCE-1 : est_appel_service_role() absente. Rien n''est fait.';
  end if;
  if to_regclass('public.mission_relances_couverture') is not null
     or to_regprocedure('public.mission_relance_couverture_ouvrir(uuid, text, text)') is not null
     or to_regprocedure('public.mission_module_terminer_relance(uuid, text, uuid[], text)') is not null then
    raise exception 'FACTURE-SOURCE-1 : déjà appliquée (table ou fonctions présentes). Rien n''est fait.';
  end if;

  -- ── 1. Table ──────────────────────────────────────────────────────────────────────────────────────
  create table public.mission_relances_couverture (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null references auth.users (id) on delete cascade,
    module_code       text not null check (module_code ~ '^M[0-9]{2}[ab]?$'),
    cle               text not null check (char_length(cle) between 1 and 500),
    origine_module_id uuid not null references public.agent_mission_modules (id) on delete cascade,
    motif             text not null check (char_length(motif) between 1 and 1000),
    ouverte_le        timestamptz not null default now(),
    expire_le         timestamptz not null,
    utilisee_le       timestamptz,
    utilisee_par      uuid references public.agent_mission_modules (id) on delete set null,
    constraint mission_relances_couverture_duree check (expire_le > ouverte_le and expire_le <= ouverte_le + interval '7 days')
  );
  create unique index mission_relances_couverture_ouverte_uidx
    on public.mission_relances_couverture (user_id, module_code, cle) where utilisee_le is null;
  alter table public.mission_relances_couverture enable row level security;
  revoke all on table public.mission_relances_couverture from public, anon, authenticated;
  grant select, insert, update on table public.mission_relances_couverture to service_role;

  -- ── 2. Ouvrir (ou prolonger) une relance ──────────────────────────────────────────────────────────
  create function public.mission_relance_couverture_ouvrir(p_module_id uuid, p_cle text, p_motif text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public, pg_temp
  as $f$
  declare
    r   public.agent_mission_modules;
    v_id uuid;
  begin
    if not public.est_appel_service_role() then
      raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
    end if;
    if p_cle is null or char_length(p_cle) not between 1 and 500 then
      raise exception 'CLE_INVALIDE' using errcode = '22023';
    end if;
    select * into r from public.agent_mission_modules where id = p_module_id;
    if not found then
      raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
    end if;
    if r.regle_le is null or r.statut not in ('rembourse', 'livre') then
      raise exception 'MODULE_NON_REGLE %', r.module_code using errcode = '22023';
    end if;
    update public.mission_relances_couverture
       set origine_module_id = r.id, motif = left(coalesce(nullif(p_motif, ''), 'Panne de source'), 1000),
           ouverte_le = now(), expire_le = now() + interval '7 days'
     where user_id = r.user_id and module_code = r.module_code and cle = p_cle and utilisee_le is null
    returning id into v_id;
    if v_id is null then
      insert into public.mission_relances_couverture (user_id, module_code, cle, origine_module_id, motif, expire_le)
      values (r.user_id, r.module_code, p_cle, r.id, left(coalesce(nullif(p_motif, ''), 'Panne de source'), 1000), now() + interval '7 days')
      returning id into v_id;
    end if;
    return jsonb_build_object('ok', true, 'relance_id', v_id, 'module', r.module_code);
  end;
  $f$;

  -- ── 3. Livrer sans débit sur une relance ouverte (sinon : rien) ─────────────────────────────────────
  create function public.mission_module_terminer_relance(p_module_id uuid, p_cle text, p_artefact_ids uuid[], p_raison text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public, pg_temp
  as $f$
  declare
    r   public.agent_mission_modules;
    m   public.agent_missions;
    rl  public.mission_relances_couverture;
  begin
    if not public.est_appel_service_role() then
      raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
    end if;
    select * into r from public.agent_mission_modules where id = p_module_id for update;
    if not found then
      raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
    end if;
    if r.regle_le is not null then
      return jsonb_build_object('ok', true, 'deja_regle', true, 'eligible', false, 'module', r.module_code, 'statut', r.statut,
                                'jetons_debites', r.jetons_debites, 'jetons_rembourses', r.jetons_rembourses);
    end if;
    select * into rl from public.mission_relances_couverture
     where user_id = r.user_id and module_code = r.module_code and cle = p_cle
       and utilisee_le is null and expire_le > now() and origine_module_id <> r.id
     for update;
    if not found then
      return jsonb_build_object('ok', true, 'deja_regle', false, 'eligible', false, 'module', r.module_code);
    end if;
    if cardinality(coalesce(p_artefact_ids, '{}')) = 0 then
      raise exception 'LIVRE_SANS_ARTEFACT %', r.module_code using errcode = '22023';
    end if;
    if r.statut not in ('en_cours', 'attente_utilisateur') then
      raise exception 'MODULE_NON_DEMARRE %', r.module_code using errcode = '22023';
    end if;
    select * into m from public.agent_missions where id = r.mission_id for update;
    if m.reservation_id is null then
      raise exception 'MISSION_NON_RESERVEE' using errcode = '22023';
    end if;

    update public.agent_mission_modules
       set statut = 'livre',
           artefact_ids = p_artefact_ids,
           verifie_le = now(),
           resultat_visible_le = coalesce(resultat_visible_le, now()),
           jetons_debites = 0,
           jetons_rembourses = 0,
           raison = left(coalesce(nullif(p_raison, ''), 'Relance gratuite après une panne de source : non débité.'), 2000),
           termine_le = now(),
           regle_le = now()
     where id = p_module_id
    returning * into r;
    update public.mission_relances_couverture set utilisee_le = now(), utilisee_par = r.id where id = rl.id;

    return jsonb_build_object('ok', true, 'deja_regle', false, 'eligible', true, 'module', r.module_code, 'statut', r.statut,
                              'jetons_debites', 0, 'jetons_rembourses', 0, 'relance_id', rl.id, 'raison', r.raison);
  end;
  $f$;

  revoke all on function public.mission_relance_couverture_ouvrir(uuid, text, text) from public, anon, authenticated;
  revoke all on function public.mission_module_terminer_relance(uuid, text, uuid[], text) from public, anon, authenticated;
  grant execute on function public.mission_relance_couverture_ouvrir(uuid, text, text) to service_role;
  grant execute on function public.mission_module_terminer_relance(uuid, text, uuid[], text) to service_role;

  -- ── 4. Contrôle final ───────────────────────────────────────────────────────────────────────────
  if to_regclass('public.mission_relances_couverture') is null then v_err := v_err || 'table absente ; '; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.mission_relances_couverture'::regclass) then v_err := v_err || 'RLS non activée ; '; end if;
  if has_table_privilege('authenticated', 'public.mission_relances_couverture', 'SELECT')
     or has_table_privilege('anon', 'public.mission_relances_couverture', 'SELECT') then
    v_err := v_err || 'table lisible par anon / authenticated ; ';
  end if;
  if has_function_privilege('authenticated', 'public.mission_relance_couverture_ouvrir(uuid, text, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.mission_module_terminer_relance(uuid, text, uuid[], text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.mission_module_terminer_relance(uuid, text, uuid[], text)', 'EXECUTE') then
    v_err := v_err || 'fonctions exécutables hors service_role ; ';
  end if;
  if not has_function_privilege('service_role', 'public.mission_module_terminer_relance(uuid, text, uuid[], text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.mission_relance_couverture_ouvrir(uuid, text, text)', 'EXECUTE') then
    v_err := v_err || 'service_role sans EXECUTE ; ';
  end if;
  if v_err <> '' then
    raise exception 'FACTURE-SOURCE-1 : %. Tout est annulé.', v_err;
  end if;
  raise notice 'FACTURE-SOURCE-1 : relances gratuites posées (table + 2 fonctions, service_role seul). Allumez ensuite COPILOT_RELANCE_COUVERTURE.';
end;
$do$;
