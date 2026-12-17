-- =============================================================================
-- SECU-AUDIT-2 (17/12/2026) — migration 2/4 : plus aucune écriture anonyme dans sourcing_items et analyses.
-- Gravité : IMPORTANT (docs/mon-petit-promoteur/SECU-AUDIT-2.md, point I1).
--
-- Constat (production relue le 17/12/2026, lecture seule) :
--   · sourcing_items : politique « Anonymous can insert items » (INSERT, rôle anon, WITH CHECK user_id IS NULL) →
--     n'importe qui, sans compte, peut ajouter des lignes (jsonb sans limite de taille) par l'API REST ;
--     « Users can insert their own items » accepte aussi user_id NULL pour un compte connecté (lignes orphelines,
--     invisibles de tous). Or le site n'écrit JAMAIS dans cette table : seules les fonctions serveur
--     sourcing-analyze-v1 / sourcing-score-v1 y écrivent, avec la clé de service (qui ignore la RLS).
--   · analyses : 3 politiques pour le rôle PUBLIC (donc aussi anon) ; insert / select acceptent `user_id IS NULL` →
--     un anonyme peut ajouter des lignes et lire toutes les lignes sans propriétaire. Table vide (0 ligne), utilisée
--     par aucun code (seul delete-account-v1 la purge, en service_role).
--   · anon a INSERT, SELECT, UPDATE, DELETE sur les deux tables.
-- Correction : supprimer la politique anonyme ; retirer tous les droits de table d'anon sur les 2 tables ; politiques
--   restantes réservées à authenticated et à SA ligne (`user_id = auth.uid()`, plus de NULL).
-- Aucun effet sur le site (il ne touche pas ces tables) ni sur les fonctions serveur (clé de service).
-- Forme : UN SEUL bloc DO, gardes (texte exact des politiques + droits d'anon relus le 17/12), contrôle final, sonde.
-- Vérification : …_anon_ecritures.verification.sql ; retour arrière : …_anon_ecritures_rollback.sql.
-- =============================================================================

do $do$
declare
  v_avant jsonb;
  v_apres jsonb;
  v_reel  jsonb;
  v_ecart text;
  v_err   text := '';
  v_r     uuid := gen_random_uuid();
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'r', r, 'c', c, 'q', q, 'w', w)) into v_avant
    from (values
      ($t$analyses$t$, $t$analyses_insert_own$t$, $t${public}$t$, $t$INSERT$t$, null, $t$((( SELECT auth.uid() AS uid) = user_id) OR (user_id IS NULL))$t$),
      ($t$analyses$t$, $t$analyses_select_own$t$, $t${public}$t$, $t$SELECT$t$, $t$((( SELECT auth.uid() AS uid) = user_id) OR (user_id IS NULL))$t$, null),
      ($t$analyses$t$, $t$analyses_update_own$t$, $t${public}$t$, $t$UPDATE$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$sourcing_items$t$, $t$Anonymous can insert items$t$, $t${anon}$t$, $t$INSERT$t$, null, $t$(user_id IS NULL)$t$),
      ($t$sourcing_items$t$, $t$Service role has full access$t$, $t${service_role}$t$, $t$ALL$t$, $t$true$t$, $t$true$t$),
      ($t$sourcing_items$t$, $t$Users can delete their own items$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, null),
      ($t$sourcing_items$t$, $t$Users can insert their own items$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$((user_id = ( SELECT auth.uid() AS uid)) OR (user_id IS NULL))$t$),
      ($t$sourcing_items$t$, $t$Users can update their own items$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$),
      ($t$sourcing_items$t$, $t$Users can view their own items$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, null)
    ) x(t, p, r, c, q, w);
  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'r', r, 'c', c, 'q', q, 'w', w)) into v_apres
    from (values
      ($t$analyses$t$, $t$analyses_insert_own$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$analyses$t$, $t$analyses_select_own$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$analyses$t$, $t$analyses_update_own$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$sourcing_items$t$, $t$Service role has full access$t$, $t${service_role}$t$, $t$ALL$t$, $t$true$t$, $t$true$t$),
      ($t$sourcing_items$t$, $t$Users can delete their own items$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, null),
      ($t$sourcing_items$t$, $t$Users can insert their own items$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$(user_id = ( SELECT auth.uid() AS uid))$t$),
      ($t$sourcing_items$t$, $t$Users can update their own items$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$),
      ($t$sourcing_items$t$, $t$Users can view their own items$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, null)
    ) x(t, p, r, c, q, w);

  -- ── 0. Gardes ─────────────────────────────────────────────────────────────────────────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'r', roles::text,
                            'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb) into v_reel
    from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items') and permissive = 'PERMISSIVE';
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_avant) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_avant) e)) d;
  if v_ecart is not null then
    raise exception 'SECU-AUDIT-2/2 : politiques différentes du relevé du 17/12/2026 (déjà appliquée ou modifiée ?) : %. Rien n''est fait.', v_ecart;
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items') and permissive <> 'PERMISSIVE') then
    raise exception 'SECU-AUDIT-2/2 : politique RESTRICTIVE inattendue. Rien n''est fait.';
  end if;
  if not (has_table_privilege('anon', 'public.sourcing_items', 'INSERT') and has_table_privilege('anon', 'public.analyses', 'INSERT')) then
    raise exception 'SECU-AUDIT-2/2 : anon n''a déjà plus INSERT (déjà appliquée ?). Rien n''est fait.';
  end if;

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  drop policy "Anonymous can insert items" on public.sourcing_items;
  alter policy "Users can insert their own items" on public.sourcing_items
    with check (user_id = (select auth.uid()));
  alter policy analyses_insert_own on public.analyses to authenticated
    with check ((select auth.uid()) = user_id);
  alter policy analyses_select_own on public.analyses to authenticated
    using ((select auth.uid()) = user_id);
  alter policy analyses_update_own on public.analyses to authenticated;
  revoke all on table public.sourcing_items from anon;
  revoke all on table public.analyses from anon;

  -- ── 2. Contrôle final ───────────────────────────────────────────────────────────────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'r', roles::text,
                            'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb) into v_reel
    from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items');
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_apres) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_apres) e)) d;
  if v_ecart is not null then
    raise exception 'SECU-AUDIT-2/2 : politiques après migration différentes de l''attendu : %. Tout est annulé.', v_ecart;
  end if;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name in ('analyses', 'sourcing_items') and grantee = 'anon') then
    raise exception 'SECU-AUDIT-2/2 : anon garde un droit de table. Tout est annulé.';
  end if;
  if not (has_table_privilege('authenticated', 'public.sourcing_items', 'SELECT')
          and has_table_privilege('service_role', 'public.sourcing_items', 'INSERT')
          and has_table_privilege('service_role', 'public.analyses', 'DELETE')) then
    raise exception 'SECU-AUDIT-2/2 : droits d''authenticated / service_role touchés. Tout est annulé.';
  end if;

  -- Sonde (rôles simulés comme PostgREST) : uniquement des écritures qui DOIVENT échouer ; si l'une passait,
  -- l'exception finale annulerait tout, y compris la ligne écrite. Valeurs conformes aux contraintes NOT NULL / CHECK
  -- de production : seul le droit (ou la RLS, vérifiée AVANT les contraintes) peut les refuser.
  if pg_has_role(current_user, 'anon', 'MEMBER') and pg_has_role(current_user, 'authenticated', 'MEMBER') then
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      insert into public.sourcing_items (user_id, profile_target, status, input_json, code_postal)
        values (null, 'particulier', 'draft', '{"sonde": "secu-audit-2"}'::jsonb, '00000');
      v_err := v_err || 'anonyme peut AJOUTER dans sourcing_items ; ';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.analyses (user_id, source_site) values (null, 'sonde-secu-audit-2');
      v_err := v_err || 'anonyme peut AJOUTER dans analyses ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      insert into public.sourcing_items (user_id, profile_target, status, input_json, code_postal)
        values (null, 'particulier', 'draft', '{"sonde": "secu-audit-2"}'::jsonb, '00000');
      v_err := v_err || 'un compte peut AJOUTER une ligne sans propriétaire dans sourcing_items ; ';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.analyses (user_id, source_site) values (null, 'sonde-secu-audit-2');
      v_err := v_err || 'un compte peut AJOUTER une ligne sans propriétaire dans analyses ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
  else
    raise notice 'SECU-AUDIT-2/2 : sonde sautée (le rôle courant ne peut pas prendre anon / authenticated).';
  end if;
  if v_err <> '' then
    raise exception 'SECU-AUDIT-2/2 : droits effectifs inattendus : %. Tout est annulé.', v_err;
  end if;

  raise notice 'SECU-AUDIT-2/2 : sourcing_items et analyses fermées à anon (politique anonyme supprimée, droits retirés), plus de ligne sans propriétaire.';
end;
$do$;
