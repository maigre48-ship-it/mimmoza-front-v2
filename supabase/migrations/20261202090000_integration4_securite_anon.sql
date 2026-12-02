-- =============================================================================
-- INTEGRATION-4 — sécurité : fermer aux appels NON CONNECTÉS ce qui n'a pas à leur être ouvert
-- (décision d'Albé du 02/12/2026 07:16 ; SQL proposé par QUALITE-1, journal § 6.4, points 1 et 2).
-- NE PAS APPLIQUER sans sauvegarde : étape 3 bis du PLAN-MISE-EN-PRODUCTION-4 (contrôle AVANT en lecture seule).
--
-- 1. public.spatial_ref_sys (avis ERROR rls_disabled_in_public) : RETIRER l'écriture à anon / authenticated, GARDER
--    la lecture (ST_Transform, reprojections). La RLS n'est PAS activée : la table appartient à PostGIS
--    (propriétaire supabase_admin), l'activer peut échouer et casse les mises à jour de l'extension.
--    Déjà tenté par 20261130230200_securite_p0_avis_supabase (appliquée) ; rejoué ici, sans échec possible, avec un
--    constat explicite : si le rôle qui applique n'a pas le droit, un AVERTISSEMENT le dit (ticket au support Supabase).
-- 2. Fonctions SECURITY DEFINER inutiles sans connexion (avis anon_security_definer_function_executable) :
--    public.is_current_user_admin() et public.st_estimatedextent(...) ×3 → EXECUTE retiré à anon ET à PUBLIC (le droit
--    par défaut de PostgreSQL passe par PUBLIC : retirer anon seul ne fermerait rien), rendu explicitement à
--    authenticated et service_role. Les liens de revue (revue_*, _revue_*) et report_client_error restent ouverts
--    (voulus).
-- 3. Les deux politiques de public.sources_donnees_reference visaient le rôle PUBLIC (donc anon les évaluait, et
--    appelait is_current_user_admin) : elles sont restreintes à authenticated. Même effet pour un visiteur (aucune
--    ligne visible, aucune écriture), mais sans erreur « permission denied for function » une fois le point 2 appliqué.
--
-- Dépendances vérifiées (lecture seule, 02/12/2026, branche mpp-integration-4) :
--   · site : is_current_user_admin n'est appelé en rpc() que par src/spaces/admin/services/adminAccess.ts et
--     src/components/billing/RequirePlan.tsx, TOUS DEUX après avoir vérifié la session (getUser / getSession) : un
--     visiteur non connecté ne l'appelle jamais. st_estimatedextent et spatial_ref_sys : aucun appel.
--   · fonctions Edge : 6 appelants (admin-society-agents, agent-communication-campaign, agent-commercial-generate,
--     -health, -integration-status, -oauth-start), tous avec le client UTILISATEUR et APRÈS auth.getUser() réussi
--     (401 sinon) : rôle authenticated, qui garde EXECUTE. Aucun appel à st_estimatedextent ni à spatial_ref_sys.
--   · SQL : is_current_user_admin est utilisée par des politiques RLS et la vue my_account_context ; une politique qui
--     vise PUBLIC ou anon et l'appelle ferait ÉCHOUER (au lieu de filtrer) une requête anonyme sur sa table. Le bloc
--     final liste ces politiques en AVERTISSEMENT ; le contrôle AVANT du plan (étape 3 bis) les montre aussi.
-- Idempotente et rejouable. Retour arrière : migrations_rollback/20261202090000_integration4_securite_anon_rollback.sql
-- =============================================================================

do $migration$
declare
  v_fn regprocedure;
  v_sig text;
  v_pol record;
begin
  -- 1. spatial_ref_sys : écriture retirée, lecture gardée.
  if to_regclass('public.spatial_ref_sys') is not null then
    begin
      revoke insert, update, delete, truncate, references, trigger on table public.spatial_ref_sys from anon, authenticated;
    exception when insufficient_privilege then
      raise warning 'spatial_ref_sys : privilèges non modifiables par ce rôle (propriétaire supabase_admin) — ticket au support Supabase.';
    end;
    if has_table_privilege('anon', 'public.spatial_ref_sys', 'insert')
       or has_table_privilege('anon', 'public.spatial_ref_sys', 'update')
       or has_table_privilege('anon', 'public.spatial_ref_sys', 'delete')
       or has_table_privilege('authenticated', 'public.spatial_ref_sys', 'delete') then
      raise warning 'spatial_ref_sys : l''écriture reste ouverte à anon / authenticated (REVOKE sans effet pour ce rôle) — ticket au support Supabase.';
    else
      raise notice 'spatial_ref_sys : écriture fermée à anon / authenticated ; lecture conservée.';
    end if;
  end if;

  -- 2. Fonctions SECURITY DEFINER fermées aux appels non connectés.
  foreach v_sig in array array[
    'public.is_current_user_admin()',
    'public.st_estimatedextent(text, text)',
    'public.st_estimatedextent(text, text, text)',
    'public.st_estimatedextent(text, text, text, boolean)'
  ] loop
    v_fn := to_regprocedure(v_sig);
    if v_fn is null then
      raise notice '% absente : ignorée.', v_sig;
      continue;
    end if;
    begin
      execute format('revoke execute on function %s from public, anon', v_fn);
      execute format('grant execute on function %s to authenticated, service_role', v_fn);
    exception when insufficient_privilege then
      raise warning '% : droits non modifiables par ce rôle (propriétaire de l''extension) — à signaler au support Supabase.', v_sig;
    end;
    if has_function_privilege('anon', v_fn, 'execute') then
      raise warning '% reste exécutable par anon.', v_sig;
    end if;
  end loop;

  -- 3. Politiques de sources_donnees_reference : rôle PUBLIC → authenticated.
  if to_regclass('public.sources_donnees_reference') is not null then
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sources_donnees_reference'
               and policyname = 'sources_donnees_lecture_admin') then
      alter policy sources_donnees_lecture_admin on public.sources_donnees_reference to authenticated;
    end if;
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sources_donnees_reference'
               and policyname = 'sources_donnees_ecriture_admin') then
      alter policy sources_donnees_ecriture_admin on public.sources_donnees_reference to authenticated;
    end if;
  end if;

  -- Constat : politiques restantes qui visent PUBLIC ou anon et appellent is_current_user_admin (rien n'est modifié).
  for v_pol in
    select schemaname, tablename, policyname, roles
    from pg_policies
    where (roles && array['public', 'anon']::name[])
      and (coalesce(qual, '') ilike '%is_current_user_admin%' or coalesce(with_check, '') ilike '%is_current_user_admin%')
  loop
    raise warning 'Politique %.%.% (rôles %) appelle is_current_user_admin : une requête ANONYME sur cette table échouera désormais au lieu de ne rien rendre. La restreindre à authenticated si un visiteur doit pouvoir lire la table.',
      v_pol.schemaname, v_pol.tablename, v_pol.policyname, v_pol.roles;
  end loop;
end
$migration$;

-- =============================================================================
-- VÉRIFICATION (après application, éditeur SQL, lecture seule)
-- =============================================================================
-- select has_table_privilege('anon', 'public.spatial_ref_sys', 'select')          as anon_lit,      -- attendu : true
--        has_table_privilege('anon', 'public.spatial_ref_sys', 'insert')          as anon_ecrit,    -- attendu : false
--        has_table_privilege('authenticated', 'public.spatial_ref_sys', 'delete') as auth_efface,   -- attendu : false
--        has_function_privilege('anon', 'public.is_current_user_admin()', 'execute')          as anon_admin,  -- false
--        has_function_privilege('authenticated', 'public.is_current_user_admin()', 'execute') as auth_admin,  -- true
--        has_function_privilege('anon', 'public.st_estimatedextent(text,text)', 'execute')     as anon_extent; -- false
