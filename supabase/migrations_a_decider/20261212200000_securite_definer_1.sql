-- [APPLIQUÉE EN PRODUCTION] le 14/12/2026 vers 16 h 10 (SECURITE-DEFINER-1, mise en production n° 30, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (mise en production n° 30). Jamais de db push.
-- SECURITE-DEFINER-1 (préparée le 12/12/2026 ; appliquée le 14/12/2026, marquage MENAGE-3 ci-dessus).
-- =============================================================================
-- SECURITE-DEFINER-1 — fonctions SECURITY DEFINER exécutables depuis le navigateur (alertes Supabase « advisors »)
-- -----------------------------------------------------------------------------
-- ⚠️ À APPLIQUER PAR L'ÉDITEUR SQL, PAS PAR « supabase db push » (fichier volontairement hors de supabase/migrations).
-- Rapport complet : docs/mon-petit-promoteur/SECURITE-DEFINER-1.md
--
-- 1. Retire EXECUTE à anon / authenticated (et PUBLIC) sur 22 fonctions que le navigateur n'appelle pas
--    (origin/main 1333ad25 : aucun appel dans src/ ; appelées seulement par des Edge Functions en service_role,
--    ou par personne). service_role et postgres gardent EXECUTE : les Edge Functions continuent de marcher.
--    + retire EXECUTE à anon (seulement) sur _revue_est_proprietaire (ses politiques RLS sont « authenticated »).
-- 2. Gardes minimales (même signature, même résultat pour un appelant légitime) :
--    a. spend_credits            : p_type ne peut plus imiter un crédit / remboursement / mouvement admin.
--    b. apply_token_ledger_entry : idem pour p_reason quand l'appel ne vient PAS du service_role.
--    c. moteur_job_avancer       : un compte exécutant désactivé ne peut plus prolonger son bail.
-- Ne touche NI aux extensions (postgis, pg_net, pg_trgm, unaccent), NI à spatial_ref_sys, NI aux fonctions
-- utilisées par des politiques RLS (is_current_user_admin, is_org_*, moteur_bail_*, revue_lien_courant,
-- _revue_job_courant), NI à report_client_error / revue_lien_info (anon voulu : page d'erreur, lien de revue).
-- Garde-fou : si une fonction n'a plus la définition relevée le 12/12/2026 (md5 de prosrc), RIEN n'est fait.
-- Retour arrière : supabase/migrations_a_decider/20261212200000_securite_definer_1_rollback.sql
-- Vérification   : supabase/migrations_a_decider/20261212200000_securite_definer_1.verification.sql
-- =============================================================================

begin;

-- ── 0. Garde-fou : définitions attendues (md5 de pg_proc.prosrc relevé le 12/12/2026) ────────────
do $$
declare
  r record;
  v_md5 text;
  v_ecarts text := '';
begin
  for r in
    select * from (values
      ('public._revue_est_proprietaire(uuid)',                                                   'c1a4eb4c848fdd46d137d004cbd6bb36'),
      ('public.get_dvf_market_stats_commune(text,integer,text)',                                 '4b454c153101c12ee28a85954ae8fbd3'),
      ('public.get_population_trend(character varying,integer)',                                 'f95be2fe23805b336eddb659a8a88a00'),
      ('public.get_smartscore_percentile(character varying,character varying,character varying,smallint,integer)', 'cd499b00f85bc05358e80baa88f52254'),
      ('public.get_parcelle_by_id(text)',                                                        '5ca8cb434ed5fdf890fc83c6643c38b4'),
      ('public.plu_get_for_parcelle_any(text)',                                                  'd9e320ed5e32792fea7460270acfa093'),
      ('public.plu_get_for_parcelle_manual(text)',                                               '1e5868198853749a4e61b5046a86a6cb'),
      ('public.get_commune_centroid(text)',                                                      '4a94a955d9fa51093b0f571d4a552ba2'),
      ('public.get_loyer_estime(character varying,character varying,character varying)',         '25bceae289245fe2f0189941fcc34326'),
      ('public.get_plu_rules_for_geom_v1(text,json)',                                            '805e4709b8cd08651d44012b4f98822b'),
      ('public.get_plu_rules_for_geom_v1(text,jsonb)',                                           '888685e10844066f55b3b04e9fcaeafe'),
      ('public.get_projections_omphale(character varying,character varying)',                    '03468150658868770bd6b6691dc6b811'),
      ('public.get_reculs_for_parcel_geom_v1(text,jsonb)',                                       'a46c96b0c03ba68fd29aa625227d3851'),
      ('public.get_reculs_for_parcel_geom_v2(text,jsonb)',                                       'bdb84d1972df563e803f4c9012891f87'),
      ('public.get_reculs_for_parcel_geom_v2(text,jsonb,integer)',                               '60408a065df6c45cbbbcd487c19772bc'),
      ('public.get_sitadel_proches(double precision,double precision,character varying,integer,integer)', '8a5154d47695a7d6ca4edb84461408bf'),
      ('public.count_unread_alerts(uuid)',                                                       '5a2dbdcc9b2a0180ff7a89696978136e'),
      ('public.dismiss_alert(uuid,uuid)',                                                        'd8861966a749210a96e178cfffe42b11'),
      ('public.get_unread_alerts(uuid,integer)',                                                 '35dac5653e527e2f6678ddb2a6abce7c'),
      ('public.get_user_weights(uuid,character varying,character varying)',                      'c303c0d67ea154abe7b55b5ba584fa0c'),
      ('public.mark_alerts_read(uuid,uuid[])',                                                   '06add2901bd74439a889168ff278e2dc'),
      ('public.save_user_weights(uuid,character varying,character varying,character varying,jsonb,boolean)', 'fa53d939e132bcaf6348b24949b734fb'),
      ('public.copilot_get_balance()',                                                           '31c4965f6b5af04aad2f0176b31d3eaa'),
      ('public.spend_credits(integer,text,text)',                                                '673e8a9fd972f7012a7bfdd8d2ded683'),
      ('public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)',       'f0596bbf0901868e31c9de0529abd852'),
      ('public.moteur_job_avancer(uuid,text,integer,text)',                                      '1b064ba29cc79320af8c89a335f69dcc')
    ) as t(sig, md5_attendu)
  loop
    if to_regprocedure(r.sig) is null then
      v_ecarts := v_ecarts || E'\n  absente : ' || r.sig;
      continue;
    end if;
    select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = to_regprocedure(r.sig);
    if v_md5 is distinct from r.md5_attendu then
      v_ecarts := v_ecarts || E'\n  modifiée depuis le 12/12/2026 : ' || r.sig || ' (md5 ' || v_md5 || ')';
    end if;
  end loop;
  if v_ecarts <> '' then
    raise exception 'SECURITE-DEFINER-1 : définitions inattendues, rien n''est fait :%', v_ecarts
      using hint = 'Relire les fonctions concernées et mettre à jour le rapport avant d''appliquer.';
  end if;
end $$;

-- ── 1. EXECUTE retiré au navigateur (classe D du rapport) ───────────────────────────────────────
-- 1a. Données publiques lues UNIQUEMENT par des Edge Functions en service_role.
revoke execute on function public.get_dvf_market_stats_commune(text,integer,text)                 from public, anon, authenticated; -- banque-market-v1
revoke execute on function public.get_population_trend(character varying,integer)                 from public, anon, authenticated; -- smartscore-enriched-v3
revoke execute on function public.get_smartscore_percentile(character varying,character varying,character varying,smallint,integer) from public, anon, authenticated; -- smartscore-enriched-v3
revoke execute on function public.get_parcelle_by_id(text)                                        from public, anon, authenticated; -- plu-from-parcelle
revoke execute on function public.plu_get_for_parcelle_any(text)                                  from public, anon, authenticated; -- plu-from-parcelle, promoteur-from-parcelle
revoke execute on function public.plu_get_for_parcelle_manual(text)                               from public, anon, authenticated; -- plu-from-parcelle
revoke execute on function public.get_plu_rules_for_geom_v1(text,json)                            from public, anon, authenticated; -- via get_plu_rules_for_geom (plu-from-parcelle-v2)
revoke execute on function public.get_plu_rules_for_geom_v1(text,jsonb)                           from public, anon, authenticated; -- idem
-- 1b. Appelées par personne (ni src/, ni Edge Function, ni mimmozia-studio) : surface d'attaque inutile
--     (calculs PostGIS sur une géométrie fournie par l'appelant = déni de service possible).
revoke execute on function public.get_commune_centroid(text)                                      from public, anon, authenticated;
revoke execute on function public.get_loyer_estime(character varying,character varying,character varying) from public, anon, authenticated;
revoke execute on function public.get_projections_omphale(character varying,character varying)    from public, anon, authenticated;
revoke execute on function public.get_reculs_for_parcel_geom_v1(text,jsonb)                       from public, anon, authenticated;
revoke execute on function public.get_reculs_for_parcel_geom_v2(text,jsonb)                       from public, anon, authenticated;
revoke execute on function public.get_reculs_for_parcel_geom_v2(text,jsonb,integer)               from public, anon, authenticated;
revoke execute on function public.get_sitadel_proches(double precision,double precision,character varying,integer,integer) from public, anon, authenticated;
-- 1c. Gardées (_garde_utilisateur_courant / auth.uid()) mais appelées par personne (alertes pipeline, pondérations
--     SmartScore, ancien solde copilot) : on ferme, service_role garde l'accès.
revoke execute on function public.count_unread_alerts(uuid)                                       from public, anon, authenticated;
revoke execute on function public.dismiss_alert(uuid,uuid)                                        from public, anon, authenticated;
revoke execute on function public.get_unread_alerts(uuid,integer)                                 from public, anon, authenticated;
revoke execute on function public.get_user_weights(uuid,character varying,character varying)      from public, anon, authenticated;
revoke execute on function public.mark_alerts_read(uuid,uuid[])                                   from public, anon, authenticated;
revoke execute on function public.save_user_weights(uuid,character varying,character varying,character varying,jsonb,boolean) from public, anon, authenticated;
revoke execute on function public.copilot_get_balance()                                           from public, anon, authenticated;
-- 1d. anon seulement : les politiques qui l'utilisent sont réservées à « authenticated ».
revoke execute on function public._revue_est_proprietaire(uuid)                                   from public, anon;

-- service_role garde explicitement EXECUTE (déjà présent : on le réaffirme, sans effet si déjà accordé).
grant execute on function public.get_dvf_market_stats_commune(text,integer,text)                  to service_role;
grant execute on function public.get_population_trend(character varying,integer)                  to service_role;
grant execute on function public.get_smartscore_percentile(character varying,character varying,character varying,smallint,integer) to service_role;
grant execute on function public.get_parcelle_by_id(text)                                         to service_role;
grant execute on function public.plu_get_for_parcelle_any(text)                                   to service_role;
grant execute on function public.plu_get_for_parcelle_manual(text)                                to service_role;
grant execute on function public.get_plu_rules_for_geom_v1(text,json)                             to service_role;
grant execute on function public.get_plu_rules_for_geom_v1(text,jsonb)                            to service_role;

-- ── 2a. spend_credits : p_type ne peut plus imiter un crédit ─────────────────────────────────────
-- AVANT : insert into credit_transactions (user_id, type, amount, description) values (v_user, p_type, -p_amount, p_description);
--         → un utilisateur pouvait écrire des lignes « signup_bonus », « copilot_settle_refund », « stripe_… »
--           (montant négatif) qui faussent les tableaux de bord et le rapprochement du journal.
-- APRÈS : même chose, mais p_type contenant refund / rembours / bonus / grant / admin / achat / purchase /
--         subscription / abonnement / settle / stripe / correction / retrait / signup → INVALID_TYPE.
--         Types légitimes inchangés : analysis, quick_analysis, opportunity_scan, deal_unlock, project_unlock, rendu_ia.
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
  -- SECURITE-DEFINER-1 (12/12/2026) : un débit ne se fait pas passer pour un crédit ou un mouvement admin.
  if coalesce(p_type, '') ~* '(refund|rembours|bonus|grant|admin|achat|purchase|subscription|abonnement|settle|stripe|correction|retrait|signup)' then
    raise exception 'INVALID_TYPE';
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

-- ── 2b. apply_token_ledger_entry : même garde sur p_reason, hors service_role ───────────────────
-- AVANT (branche non privilégiée) : v_type := coalesce(nullif(btrim(p_reason), ''), p_direction);
-- APRÈS : identique, mais refus si p_reason imite un crédit / mouvement admin (le service_role — stripe-webhook,
--         appliquer_mouvement_stripe_unique — n'est PAS concerné). Seul appelant navigateur : debitTokensForFeature
--         (reason = 'feature_usage'), aujourd'hui sans appelant dans src/.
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
    -- SECURITE-DEFINER-1 (12/12/2026) : un débit client ne se fait pas passer pour un crédit ou un mouvement admin.
    if coalesce(p_reason, '') ~* '(refund|rembours|bonus|grant|admin|achat|purchase|subscription|abonnement|settle|stripe|correction|retrait|signup)' then
      raise exception 'INTERDIT: motif reserve au serveur';
    end if;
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

-- ── 2c. moteur_job_avancer : un exécutant désactivé perd son bail ─────────────────────────────
-- AVANT : if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker
--            or v.bail_jusqu_a < now() then return 'perdu'; end if;
-- APRÈS : même test + « or not public.moteur_est_executant() » (comme moteur_job_terminer / _echouer / _inserer_version).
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
  if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker or v.bail_jusqu_a < now()
     or not public.moteur_est_executant() then return 'perdu'; end if;
  if p_etape is distinct from v.etape then
    insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
    values ('moteur', v.id, v.user_id, v.projet_id, 'en_cours', 'en_cours', left(p_etape || ' (' || greatest(0, least(99, p_progression)) || ' %)', 2000));
  end if;
  update public.moteur_jobs set progression = greatest(0, least(99, p_progression)), etape = left(p_etape, 200),
         bail_jusqu_a = now() + interval '120 seconds', maj_le = now() where id = p_id;
  return 'continuer';
end;
$function$;

-- CREATE OR REPLACE conserve les droits existants (authenticated + service_role) : rien à réaccorder.

commit;
