-- [À DÉCIDER — NON APPLIQUÉE] SECURITE-DEFINER-1 — RETOUR ARRIÈRE (12/12/2026).
-- =============================================================================
-- Annule supabase/migrations_a_decider/20261212200000_securite_definer_1.sql :
--   1. rend EXECUTE aux rôles qui l'avaient le 12/12/2026 (authenticated ; anon pour _revue_est_proprietaire) ;
--   2. remet À L'IDENTIQUE les définitions du 12/12/2026 de spend_credits, apply_token_ledger_entry et
--      moteur_job_avancer (texte recopié de pg_get_functiondef, md5 de prosrc vérifié en fin de script).
-- À appliquer par l'éditeur SQL. Sans effet de bord sur les soldes ni sur les données.
-- =============================================================================

begin;

-- ── 1. Droits rendus ────────────────────────────────────────────────────────────────────────────
grant execute on function public.get_dvf_market_stats_commune(text,integer,text)                 to authenticated;
grant execute on function public.get_population_trend(character varying,integer)                 to authenticated;
grant execute on function public.get_smartscore_percentile(character varying,character varying,character varying,smallint,integer) to authenticated;
grant execute on function public.get_parcelle_by_id(text)                                        to authenticated;
grant execute on function public.plu_get_for_parcelle_any(text)                                  to authenticated;
grant execute on function public.plu_get_for_parcelle_manual(text)                               to authenticated;
grant execute on function public.get_plu_rules_for_geom_v1(text,json)                            to authenticated;
grant execute on function public.get_plu_rules_for_geom_v1(text,jsonb)                           to authenticated;
grant execute on function public.get_commune_centroid(text)                                      to authenticated;
grant execute on function public.get_loyer_estime(character varying,character varying,character varying) to authenticated;
grant execute on function public.get_projections_omphale(character varying,character varying)    to authenticated;
grant execute on function public.get_reculs_for_parcel_geom_v1(text,jsonb)                       to authenticated;
grant execute on function public.get_reculs_for_parcel_geom_v2(text,jsonb)                       to authenticated;
grant execute on function public.get_reculs_for_parcel_geom_v2(text,jsonb,integer)               to authenticated;
grant execute on function public.get_sitadel_proches(double precision,double precision,character varying,integer,integer) to authenticated;
grant execute on function public.count_unread_alerts(uuid)                                       to authenticated;
grant execute on function public.dismiss_alert(uuid,uuid)                                        to authenticated;
grant execute on function public.get_unread_alerts(uuid,integer)                                 to authenticated;
grant execute on function public.get_user_weights(uuid,character varying,character varying)      to authenticated;
grant execute on function public.mark_alerts_read(uuid,uuid[])                                   to authenticated;
grant execute on function public.save_user_weights(uuid,character varying,character varying,character varying,jsonb,boolean) to authenticated;
grant execute on function public.copilot_get_balance()                                           to authenticated;
grant execute on function public._revue_est_proprietaire(uuid)                                   to anon;

-- ── 2. Définitions du 12/12/2026 remises à l'identique ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.spend_credits(p_amount integer, p_description text DEFAULT NULL::text, p_type text DEFAULT 'analysis'::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_balance int;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  select current_credits into v_balance
  from credit_accounts
  where user_id = v_user
  for update;
  if v_balance is null then
    raise exception 'NO_ACCOUNT';
  end if;
  if exists (select 1 from admin_users where user_id = v_user and is_active = true) then
    return v_balance;
  end if;
  if v_balance < p_amount then
    raise exception 'NO_TOKENS';
  end if;
  update credit_accounts set current_credits = current_credits - p_amount where user_id = v_user;
  insert into credit_transactions (user_id, type, amount, description)
  values (v_user, p_type, -p_amount, p_description);
  return v_balance - p_amount;
end;
$function$;

CREATE OR REPLACE FUNCTION public.apply_token_ledger_entry(p_user_id uuid, p_direction text, p_amount integer, p_reason text, p_feature_code text DEFAULT NULL::text, p_source_ref text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb, p_is_admin_action boolean DEFAULT false)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_avant      integer;
  v_apres      integer;
  v_entry_id   uuid;
  v_caller     uuid    := auth.uid();
  v_privilegie boolean := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role';
  v_cible      uuid;
  v_admin      boolean;
  v_type       text;
  v_motif      text;
begin
  -- Autorisation (inchangée)
  if v_privilegie then
    v_cible := p_user_id;
    v_admin := coalesce(p_is_admin_action, false);
  else
    if v_caller is null then raise exception 'NON_AUTHENTIFIE'; end if;
    if p_user_id is not null and p_user_id <> v_caller then
      raise exception 'INTERDIT: mouvement sur le compte d''un tiers';
    end if;
    if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'; end if;
    v_cible := v_caller;
    v_admin := false;
  end if;
  if v_cible is null then raise exception 'INVALID_USER'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'montant invalide: %', p_amount; end if;
  if p_direction not in ('credit', 'debit') then raise exception 'direction invalide: %', p_direction; end if;

  if p_direction = 'credit' then
    insert into public.credit_accounts (user_id, current_credits) values (v_cible, 0)
    on conflict (user_id) do nothing;
  end if;
  select current_credits into v_avant from public.credit_accounts where user_id = v_cible for update;
  if v_avant is null then raise exception 'NO_ACCOUNT'; end if;

  if p_direction = 'credit' then
    v_apres := v_avant + p_amount;
  else
    if v_avant < p_amount then raise exception 'solde insuffisant: % < %', v_avant, p_amount; end if;
    v_apres := v_avant - p_amount;
  end if;

  if v_admin then
    v_type  := case when p_direction = 'credit' then 'admin_grant' else 'admin_retrait' end;
    v_motif := left(coalesce(nullif(btrim(p_metadata ->> 'note'), ''), p_reason), 500);
  else
    v_type  := coalesce(nullif(btrim(p_reason), ''), p_direction);
  end if;

  update public.credit_accounts set current_credits = v_apres, updated_at = now() where user_id = v_cible;

  insert into public.credit_transactions
    (user_id, type, amount, feature_key, description, motif, solde_avant, solde_apres)
  values
    (v_cible, v_type, case when p_direction = 'credit' then p_amount else -p_amount end, p_feature_code,
     left(coalesce(p_reason, '') || coalesce(' · ' || p_source_ref, ''), 600), v_motif,
     case when v_admin then v_avant end, case when v_admin then v_apres end)
  returning id into v_entry_id;

  return json_build_object('id', v_entry_id, 'user_id', v_cible, 'direction', p_direction,
                           'amount', p_amount, 'balance_after', v_apres, 'reason', p_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION public.moteur_job_avancer(p_id uuid, p_worker text, p_progression integer, p_etape text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v public.moteur_jobs;
begin
  select * into v from public.moteur_jobs where id = p_id for update;
  if not found then return 'perdu'; end if;
  if v.statut = 'annule' then return 'annule'; end if;
  if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker or v.bail_jusqu_a < now() then return 'perdu'; end if;
  if p_etape is distinct from v.etape then
    insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
    values ('moteur', v.id, v.user_id, v.projet_id, 'en_cours', 'en_cours', left(p_etape || ' (' || greatest(0, least(99, p_progression)) || ' %)', 2000));
  end if;
  update public.moteur_jobs set progression = greatest(0, least(99, p_progression)), etape = left(p_etape, 200),
         bail_jusqu_a = now() + interval '120 seconds', maj_le = now() where id = p_id;
  return 'continuer';
end;
$function$;

-- ── 3. Contrôle : les trois définitions ont retrouvé leur empreinte du 12/12/2026 (fins de ligne ignorées : l'éditeur SQL convertit CRLF en LF) ────────────────
do $$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.spend_credits(integer,text,text)'::regprocedure) <> '673e8a9fd972f7012a7bfdd8d2ded683'
     or (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)'::regprocedure) <> '3c426b4d4a73b0fbf467792e77649d9d'
     or (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.moteur_job_avancer(uuid,text,integer,text)'::regprocedure) <> 'd604be20a454ed98eabc9d2cd5c557c8' then
    raise exception 'Retour arrière SECURITE-DEFINER-1 : empreinte inattendue après restauration. Rien n''est validé.';
  end if;
end $$;

commit;
