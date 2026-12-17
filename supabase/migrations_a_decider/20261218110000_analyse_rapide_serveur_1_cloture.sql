-- =============================================================================
-- ANALYSE-RAPIDE-SERVEUR-1 (18/12/2026) — migration 1/2 : clôture d'un ticket d'analyse rapide PAR LE SERVEUR.
-- Constat (SECU-AUDIT-2, point I3) : le remboursement de l'analyse rapide est décidé par le NAVIGATEUR
--   (src/lib/billing/analyseRapideQuota.ts appelle refund_quick_analysis) → un compte peut se faire rembourser une
--   analyse réussie (jusqu'à 10 par 24 h).
-- Cette migration AJOUTE seulement une fonction, réservée à la clé de service :
--   public.cloturer_analyse_rapide_serveur(p_ticket uuid, p_user uuid, p_reussi boolean) → jsonb
--     · p_reussi = true  : ticket « en_cours » → « termine » (plus de remboursement possible) ;
--     · p_reussi = false : remboursement, MÊMES règles que refund_quick_analysis (15 minutes, 10 remboursements / 24 h,
--       quota gratuit rendu ou jetons recrédités + ligne credit_transactions « quick_analysis_refund ») ;
--     · renvoie { statut, rembourse, raison } ; jamais d'exception pour un ticket inconnu / déjà clos.
--   Appelée par la fonction Edge valuation-engine (clé de service) qui, ELLE, constate la réussite ou l'échec.
-- Rien d'autre ne change : refund_quick_analysis reste ouverte (fermée par la migration 2/2, APRÈS le site).
-- Ordre de bascule : CETTE migration → déploiement valuation-engine + interrupteur → site → migration 2/2.
-- Forme : UN SEUL bloc DO, gardes, contrôle final, sonde. Vérification / retour arrière à côté.
-- =============================================================================

do $do$
declare
  v_sig text := 'public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean)';
  v_err text := '';
  v_r   jsonb;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── 0. Gardes ─────────────────────────────────────────────────────────────────────────────────────
  if to_regclass('public.quick_analysis_tickets') is null
     or to_regclass('public.free_quick_analysis_usage') is null
     or to_regclass('public.credit_accounts') is null
     or to_regclass('public.credit_transactions') is null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 : tables de l''analyse rapide absentes. Rien n''est fait.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'quick_analysis_tickets'
         and column_name in ('id','user_id','source','montant','statut','created_at','closed_at')) <> 7 then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 : quick_analysis_tickets n''a pas les colonnes attendues. Rien n''est fait.';
  end if;
  if to_regprocedure('public.refund_quick_analysis(uuid)') is null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 : refund_quick_analysis(uuid) absente (état inattendu). Rien n''est fait.';
  end if;
  if to_regprocedure(v_sig) is not null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 : cloturer_analyse_rapide_serveur existe déjà (déjà appliquée ?). Rien n''est fait.';
  end if;

  -- ── 1. Fonction ─────────────────────────────────────────────────────────────────────────────────
  create function public.cloturer_analyse_rapide_serveur(p_ticket uuid, p_user uuid, p_reussi boolean)
  returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
  as $f$
  declare
    t        quick_analysis_tickets%rowtype;
    v_nb_24h integer;
  begin
    if p_ticket is null or p_user is null or p_reussi is null then
      return jsonb_build_object('statut', null, 'rembourse', false, 'raison', 'PARAMETRES');
    end if;
    select * into t from quick_analysis_tickets where id = p_ticket and user_id = p_user for update;
    if not found then
      return jsonb_build_object('statut', null, 'rembourse', false, 'raison', 'TICKET_INCONNU');
    end if;
    if t.statut <> 'en_cours' then
      return jsonb_build_object('statut', t.statut, 'rembourse', false, 'raison', 'DEJA_CLOS');
    end if;
    if p_reussi then
      update quick_analysis_tickets set statut = 'termine', closed_at = now() where id = t.id;
      return jsonb_build_object('statut', 'termine', 'rembourse', false, 'raison', null);
    end if;
    -- Échec constaté par le serveur : mêmes règles que refund_quick_analysis.
    if t.created_at < now() - interval '15 minutes' then
      return jsonb_build_object('statut', 'en_cours', 'rembourse', false, 'raison', 'DELAI_DEPASSE');
    end if;
    select count(*) into v_nb_24h from quick_analysis_tickets
     where user_id = p_user and statut = 'rembourse' and closed_at > now() - interval '24 hours';
    if v_nb_24h >= 10 then
      return jsonb_build_object('statut', 'en_cours', 'rembourse', false, 'raison', 'TROP_DE_REMBOURSEMENTS');
    end if;
    if t.source = 'gratuit' then
      update free_quick_analysis_usage set nb = greatest(nb - 1, 0), updated_at = now()
       where user_id = p_user and mois = date_trunc('month', t.created_at at time zone 'utc')::date;
    elsif t.source = 'jetons' and t.montant > 0 then
      update credit_accounts set current_credits = current_credits + t.montant where user_id = p_user;
      insert into credit_transactions (user_id, type, amount, description)
      values (p_user, 'quick_analysis_refund', t.montant, 'Remboursement : analyse rapide échouée');
    end if;
    update quick_analysis_tickets set statut = 'rembourse', closed_at = now() where id = t.id;
    return jsonb_build_object('statut', 'rembourse', 'rembourse', true, 'raison', null);
  end;
  $f$;

  comment on function public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean) is
    'ANALYSE-RAPIDE-SERVEUR-1 : clôture (réussite) ou remboursement (échec constaté par le serveur) d''un ticket d''analyse rapide. Clé de service seule (valuation-engine).';

  -- SECURITY-DEFINER-1 : service_role seul (les privilèges par défaut donnent EXECUTE à anon / authenticated).
  revoke all on function public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean) from public, anon, authenticated;
  grant execute on function public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean) to service_role;

  -- ── 2. Contrôle final ───────────────────────────────────────────────────────────────────────────
  if not (select prosecdef from pg_proc where oid = v_sig::regprocedure) then
    v_err := v_err || 'fonction non SECURITY DEFINER ; ';
  end if;
  if has_function_privilege('anon', v_sig, 'EXECUTE') or has_function_privilege('authenticated', v_sig, 'EXECUTE') then
    v_err := v_err || 'anon ou authenticated peut exécuter la fonction ; ';
  end if;
  if not has_function_privilege('service_role', v_sig, 'EXECUTE') then
    v_err := v_err || 'service_role ne peut pas exécuter la fonction ; ';
  end if;
  if exists (select 1 from pg_proc p, aclexplode(p.proacl) a
              where p.oid = v_sig::regprocedure and a.grantee = 0) then
    v_err := v_err || 'PUBLIC a encore un droit ; ';
  end if;
  -- Sonde : authenticated refusé ; service_role répond « TICKET_INCONNU » pour un ticket qui n'existe pas (rien écrit).
  if v_err = '' and pg_has_role(current_user, 'authenticated', 'MEMBER') and pg_has_role(current_user, 'service_role', 'MEMBER') then
    perform set_config('role', 'authenticated', true);
    begin
      v_r := public.cloturer_analyse_rapide_serveur(gen_random_uuid(), gen_random_uuid(), false);
      v_err := v_err || 'authenticated appelle la fonction ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'service_role', true);
    begin
      v_r := public.cloturer_analyse_rapide_serveur(gen_random_uuid(), gen_random_uuid(), false);
      if v_r ->> 'raison' is distinct from 'TICKET_INCONNU' then
        v_err := v_err || 'réponse inattendue pour service_role : ' || coalesce(v_r::text, 'NULL') || ' ; ';
      end if;
    exception when others then
      v_err := v_err || 'service_role ne peut pas appeler la fonction (' || sqlerrm || ') ; ';
    end;
    perform set_config('role', 'none', true);
  end if;
  if v_err <> '' then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 : %. Tout est annulé.', v_err;
  end if;

  raise notice 'ANALYSE-RAPIDE-SERVEUR-1/1 : cloturer_analyse_rapide_serveur créée (service_role seul). refund_quick_analysis inchangée.';
end;
$do$;
