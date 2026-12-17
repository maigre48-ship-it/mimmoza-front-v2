-- =============================================================================
-- SECU-AUDIT-2 (17/12/2026) — migration 3/4 : fonctions DVF de marché fermées aux visiteurs non connectés.
-- Gravité : À SURVEILLER (docs/mon-petit-promoteur/SECU-AUDIT-2.md, point S1) — correction sûre, faible enjeu.
--
-- Constat (production relue le 17/12/2026, lecture seule) :
--   · dvf_date_max() est SECURITY DEFINER et exécutable par anon (alerte anon_security_definer_function_executable) ;
--     elle ne renvoie que la date de la dernière vente DVF chargée (lecture de dvf_fraicheur, table fermée).
--   · Elle est appelée par 3 fonctions SECURITY INVOKER ouvertes à anon ET à PUBLIC (=X/postgres) :
--     dvf_market_kpis_depcom_v1, dvf_market_trend_depcom_v1, dvf_market_trend_commune_v1. Pour anon, ces 3
--     fonctions ne lisent rien d'utile (les tables DVF ne sont lisibles que par authenticated) : l'ouverture à anon
--     ne sert à personne.
--   · Appelants réels (git grep sur mep-54) : banque-market-v1, market-study-promoteur-v1, market-study-investisseur-v1,
--     smartscore-enriched-v3 → TOUS avec la clé de service ; get_dvf_comps_v1 / get_dvf_estimate_v3 /
--     get_dvf_market_stats_commune (SECURITY DEFINER, propriétaire postgres) → s'exécutent en postgres. Le site
--     (src/) n'appelle aucune des 4.
-- Correction : retirer EXECUTE à anon et à PUBLIC sur ces 4 fonctions. authenticated et service_role gardent EXECUTE
--   (fermer authenticated sur dvf_date_max casserait les 3 fonctions INVOKER pour un compte connecté).
-- Pourquoi pas l'inverse (rendre les 3 fonctions SECURITY DEFINER) : cela ajouterait 3 fonctions à droits élevés
--   (règle SECURITY-DEFINER-1 : « definer = service_role seul ») pour rien ; le retrait d'anon suffit.
-- Forme : UN SEUL bloc DO, gardes (ACL relues le 17/12), contrôle final, sonde. Vérification / retour arrière à côté.
-- =============================================================================

do $do$
declare
  v_f      text;
  v_fns    text[] := array[
    'public.dvf_date_max()',
    'public.dvf_market_kpis_depcom_v1(text, text, integer, text, text)',
    'public.dvf_market_trend_depcom_v1(text, text, integer, text, text)',
    'public.dvf_market_trend_commune_v1(text, integer, text, text)'];
  v_err    text := '';
  v_d      date;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── 0. Gardes ─────────────────────────────────────────────────────────────────────────────────────
  foreach v_f in array v_fns loop
    if to_regprocedure(v_f) is null then
      raise exception 'SECU-AUDIT-2/3 : fonction % absente. Rien n''est fait.', v_f;
    end if;
    if not has_function_privilege('anon', v_f, 'EXECUTE') then
      raise exception 'SECU-AUDIT-2/3 : anon n''a déjà plus EXECUTE sur % (déjà appliquée ?). Rien n''est fait.', v_f;
    end if;
  end loop;
  if not (select prosecdef from pg_proc where oid = 'public.dvf_date_max()'::regprocedure) then
    raise exception 'SECU-AUDIT-2/3 : dvf_date_max n''est plus SECURITY DEFINER (modifiée ?). Rien n''est fait.';
  end if;
  if exists (select 1 from pg_proc where oid = any (array[
               'public.dvf_market_kpis_depcom_v1(text, text, integer, text, text)'::regprocedure,
               'public.dvf_market_trend_depcom_v1(text, text, integer, text, text)'::regprocedure,
               'public.dvf_market_trend_commune_v1(text, integer, text, text)'::regprocedure]) and prosecdef) then
    raise exception 'SECU-AUDIT-2/3 : une des 3 fonctions de marché est devenue SECURITY DEFINER (modifiée ?). Rien n''est fait.';
  end if;

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  revoke execute on function public.dvf_date_max() from anon, public;
  revoke execute on function public.dvf_market_kpis_depcom_v1(text, text, integer, text, text) from anon, public;
  revoke execute on function public.dvf_market_trend_depcom_v1(text, text, integer, text, text) from anon, public;
  revoke execute on function public.dvf_market_trend_commune_v1(text, integer, text, text) from anon, public;
  -- authenticated et service_role : droits EXPLICITES relus le 17/12 (authenticated=X, service_role=X) → conservés.

  -- ── 2. Contrôle final ───────────────────────────────────────────────────────────────────────────
  foreach v_f in array v_fns loop
    if has_function_privilege('anon', v_f, 'EXECUTE') then
      v_err := v_err || format('anon exécute encore %s ; ', v_f);
    end if;
    if not has_function_privilege('authenticated', v_f, 'EXECUTE') or not has_function_privilege('service_role', v_f, 'EXECUTE') then
      v_err := v_err || format('authenticated / service_role ont perdu %s ; ', v_f);
    end if;
  end loop;
  -- Sonde : un compte connecté lit toujours la date ; anon est refusé.
  if v_err = '' and pg_has_role(current_user, 'anon', 'MEMBER') and pg_has_role(current_user, 'authenticated', 'MEMBER') then
    perform set_config('role', 'authenticated', true);
    begin
      v_d := public.dvf_date_max();
      if v_d is null then v_err := v_err || 'dvf_date_max() renvoie NULL pour authenticated ; '; end if;
    exception when others then
      v_err := v_err || 'authenticated ne peut plus appeler dvf_date_max() (' || sqlerrm || ') ; ';
    end;
    perform set_config('role', 'anon', true);
    begin
      v_d := public.dvf_date_max();
      v_err := v_err || 'anon appelle encore dvf_date_max() ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
  end if;
  if v_err <> '' then
    raise exception 'SECU-AUDIT-2/3 : %. Tout est annulé.', v_err;
  end if;

  raise notice 'SECU-AUDIT-2/3 : dvf_date_max + 3 fonctions de marché DVF fermées à anon / PUBLIC (authenticated et service_role inchangés). Alertes anon_security_definer : 8 → 7.';
end;
$do$;
