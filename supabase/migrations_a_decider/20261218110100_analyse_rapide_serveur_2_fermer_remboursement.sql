-- =============================================================================
-- ANALYSE-RAPIDE-SERVEUR-1 (18/12/2026) — migration 2/2 : le navigateur ne peut plus se rembourser une analyse rapide.
-- Retire EXECUTE à authenticated (et, par sécurité, à anon / PUBLIC) sur public.refund_quick_analysis(uuid).
-- ACL relue en production le 17/12/2026 : {postgres=X, authenticated=X, service_role=X}. service_role la garde
-- (règle SECURITY-DEFINER-1 ; elle ne sert plus : auth.uid() est vide pour la clé de service).
-- Le remboursement passe désormais par public.cloturer_analyse_rapide_serveur (migration 1/2), appelée par la fonction
-- Edge valuation-engine quand ELLE constate l'échec.
--
-- À APPLIQUER EN DERNIER, dans cet ordre :
--   1. migration 1/2 (20261218110000_analyse_rapide_serveur_1_cloture.sql) ;
--   2. déploiement valuation-engine + interrupteur ANALYSE_RAPIDE_CLOTURE_SERVEUR = actif ;
--   3. déploiement du site avec VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR = actif (le navigateur envoie le ticket au
--      serveur et n'appelle plus refund_quick_analysis) ;
--   4. CETTE migration.
-- Appliquée avant l'étape 3, elle bloquerait les remboursements légitimes de l'ancien site (le garde ne peut pas voir
-- le site : c'est à vous de respecter l'ordre).
-- Forme : UN SEUL bloc DO, gardes, contrôle final, sonde. Vérification / retour arrière à côté.
-- =============================================================================

do $do$
declare
  v_ref text := 'public.refund_quick_analysis(uuid)';
  v_clo text := 'public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean)';
  v_err text := '';
  v_r   jsonb;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── 0. Gardes ─────────────────────────────────────────────────────────────────────────────────────
  if to_regprocedure(v_clo) is null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 : cloturer_analyse_rapide_serveur absente : appliquez d''abord la migration 1/2. Rien n''est fait.';
  end if;
  if not has_function_privilege('service_role', v_clo, 'EXECUTE')
     or has_function_privilege('authenticated', v_clo, 'EXECUTE') then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 : droits de cloturer_analyse_rapide_serveur inattendus (service_role seul attendu). Rien n''est fait.';
  end if;
  if to_regprocedure(v_ref) is null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 : refund_quick_analysis(uuid) absente. Rien n''est fait.';
  end if;
  if not has_function_privilege('authenticated', v_ref, 'EXECUTE') then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 : authenticated n''a déjà plus EXECUTE sur refund_quick_analysis (déjà appliquée ?). Rien n''est fait.';
  end if;

  -- ── 1. Changement ───────────────────────────────────────────────────────────────────────────────
  revoke execute on function public.refund_quick_analysis(uuid) from authenticated, anon, public;
  grant execute on function public.refund_quick_analysis(uuid) to service_role;

  -- ── 2. Contrôle final ───────────────────────────────────────────────────────────────────────────
  if has_function_privilege('authenticated', v_ref, 'EXECUTE') or has_function_privilege('anon', v_ref, 'EXECUTE') then
    v_err := v_err || 'authenticated ou anon exécute encore refund_quick_analysis ; ';
  end if;
  if not has_function_privilege('service_role', v_ref, 'EXECUTE') or not has_function_privilege('service_role', v_clo, 'EXECUTE') then
    v_err := v_err || 'service_role a perdu un droit ; ';
  end if;
  -- Les RPC de consommation restent ouvertes aux comptes connectés (le navigateur réserve toujours l'analyse).
  if not has_function_privilege('authenticated', 'public.consume_free_quick_analysis()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.debit_quick_analysis(text)', 'EXECUTE') then
    v_err := v_err || 'consume_free_quick_analysis / debit_quick_analysis ne sont plus exécutables par authenticated ; ';
  end if;
  -- Sonde : un appel « navigateur » (rôle authenticated) au remboursement est refusé.
  if v_err = '' and pg_has_role(current_user, 'authenticated', 'MEMBER') then
    perform set_config('role', 'authenticated', true);
    begin
      v_r := public.refund_quick_analysis(gen_random_uuid());
      v_err := v_err || 'authenticated appelle encore refund_quick_analysis ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
  end if;
  if v_err <> '' then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 : %. Tout est annulé.', v_err;
  end if;

  raise notice 'ANALYSE-RAPIDE-SERVEUR-1/2 : refund_quick_analysis fermée au navigateur (service_role seul). Remboursement : serveur seul (valuation-engine).';
end;
$do$;
