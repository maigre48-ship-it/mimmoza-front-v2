-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 vers 15 h 30 (RLS-PERF-2, lot SECU-ADMIN-1, par l'éditeur SQL ; vérifiée à 15 h 33 : 0 doublon, 303 politiques dans public). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (SECU-ADMIN-1, 17/12/2026). Jamais de db push. Retour arrière : _rollback.sql.
-- =============================================================================
-- RLS-PERF-2 (17/12/2026) — texte de la migration telle que relue et appliquée par Albé.
-- Conseiller Supabase « multiple_permissive_policies » : suppression des politiques en DOUBLON EXACT (décision d'Albé du
-- 17/12/2026 : « nettoyer les doublons exacts ») sur credit_accounts, credit_transactions, promoteur_studies,
-- logements_sociaux_sne, logements_sociaux_sru et sources_donnees_reference (SELECT inclus dans ALL). 6 politiques
-- supprimées, AUCUN droit ne change. admin_users est traitée par SECU-ADMIN-1. Non touchées (droits différents,
-- voulus) : projects, projet_versions, revue_commentaires, usage_couts.
-- Vérification : 20261217150200_rls_perf_2_doublons.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261217150200_rls_perf_2_doublons_rollback.sql.
-- Application : éditeur SQL de Supabase uniquement, UNE fois (jamais `supabase db push`).
-- Forme : UN SEUL bloc DO (aucune table temporaire : dans l'éditeur SQL de Supabase, une table temporaire « on commit
--   drop » créée par une instruction n'est plus visible dans la suivante — incident RLS-PERF-1 du 17/12/2026). Le bloc
--   est atomique : gardes, changements et contrôle final dans la même transaction ; la moindre exception annule TOUT.
-- Verrou : DROP / ALTER POLICY prennent un verrou exclusif bref sur chaque table ; lock_timeout = 5 s : si une table est
--   occupée, la migration échoue proprement (rien n'est fait) ; relancer.
-- =============================================================================

do $do$
declare
  v_avant  jsonb;
  v_apres  jsonb;
  v_reel   jsonb;
  v_ecart  text;
  v_alertes_avant int;
  v_alertes_apres int;
  v_total_public  bigint;
  v_sonde  boolean;
  v_admin  uuid;
  v_u      uuid;
  v_n      bigint;
  v_e      bigint;
  v_err    text := '';
  v_r      uuid := gen_random_uuid();  -- utilisateur quelconque (aucune ligne)
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── Politiques relues en base (pg_policies) le 17/12/2026, AVANT puis APRÈS ──────────────────────────
  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'perm', perm, 'r', r, 'c', c,
                            'q', replace(q, chr(13), ''), 'w', replace(w, chr(13), '')))
    into v_avant
    from (values
      ($t$credit_accounts$t$, $t$User can read own credit account$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$credit_accounts$t$, $t$credit_accounts_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
      ($t$credit_accounts$t$, $t$credit_accounts_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$credit_transactions$t$, $t$User can read own credit transactions$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$credit_transactions$t$, $t$credit_transactions_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
      ($t$credit_transactions$t$, $t$credit_transactions_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$logements_sociaux_sne$t$, $t$read_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sne$t$, $t$sne_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sne$t$, $t$sne_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sru$t$, $t$read logements sociaux sru$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sru$t$, $t$sru_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sru$t$, $t$sru_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$promoteur_studies$t$, $t$promoteur_studies_owner$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$ALL$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$promoteur_studies$t$, $t$users_own_studies$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$ALL$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$sources_donnees_reference$t$, $t$sources_donnees_ecriture_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$sources_donnees_reference$t$, $t$sources_donnees_lecture_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$is_current_user_admin()$t$, null)
    ) as x(t, p, perm, r, c, q, w);

  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'perm', perm, 'r', r, 'c', c,
                            'q', replace(q, chr(13), ''), 'w', replace(w, chr(13), '')))
    into v_apres
    from (values
      ($t$credit_accounts$t$, $t$credit_accounts_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
      ($t$credit_accounts$t$, $t$credit_accounts_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$credit_transactions$t$, $t$credit_transactions_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
      ($t$credit_transactions$t$, $t$credit_transactions_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$logements_sociaux_sne$t$, $t$sne_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sne$t$, $t$sne_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sru$t$, $t$sru_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$logements_sociaux_sru$t$, $t$sru_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
      ($t$promoteur_studies$t$, $t$promoteur_studies_owner$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$ALL$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$sources_donnees_reference$t$, $t$sources_donnees_ecriture_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$)
    ) as x(t, p, perm, r, c, q, w);

  -- ── 0. Gardes : l'état en base doit être EXACTEMENT celui relu, sinon rien n'est fait ────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'perm', permissive,
                            'r', roles::text, 'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb)
    into v_reel
    from pg_policies where schemaname = 'public' and tablename = any (array['credit_accounts', 'credit_transactions', 'logements_sociaux_sne', 'logements_sociaux_sru', 'promoteur_studies', 'sources_donnees_reference']);
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_avant) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_avant) e)) d;
  if v_ecart is not null then
    raise exception 'RLS-PERF-2 : politiques différentes du relevé du 17/12/2026 (déjà appliquée ou modifiée ?) : %. Rien n''est fait.', v_ecart;
  end if;
  -- alerte « multiple_permissive_policies » (rôles anon et authenticated) : combinaisons table × rôle × action
  -- couvertes par plus d'une politique permissive.
  select count(*) into v_alertes_avant from (
    select pp.tablename, ro.r, ac.a
      from pg_policies pp
      cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
     where pp.schemaname = 'public' and pp.tablename = any (array['credit_accounts', 'credit_transactions', 'logements_sociaux_sne', 'logements_sociaux_sru', 'promoteur_studies', 'sources_donnees_reference']) and pp.permissive = 'PERMISSIVE'
       and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
     group by 1, 2, 3 having count(*) > 1) x;
  select count(*) into v_total_public from pg_policies where schemaname = 'public';

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  -- Doublons EXACTS (même commande, mêmes rôles, même condition) : on garde le nom le plus parlant / cohérent
  -- avec les autres politiques de la table. Aucun droit ne change (OU de deux conditions identiques).
  drop policy "User can read own credit account" on public.credit_accounts;          -- garde credit_accounts_select_own
  drop policy "User can read own credit transactions" on public.credit_transactions; -- garde credit_transactions_select_own
  drop policy "users_own_studies" on public.promoteur_studies;                       -- garde promoteur_studies_owner
  drop policy "read_authenticated" on public.logements_sociaux_sne;                  -- garde sne_select_authenticated
  drop policy "read logements sociaux sru" on public.logements_sociaux_sru;          -- garde sru_select_authenticated
  -- sources_donnees_reference : la lecture admin est déjà donnée par sources_donnees_ecriture_admin (ALL, même condition).
  drop policy "sources_donnees_lecture_admin" on public.sources_donnees_reference;

  -- ── 2. Contrôle final : sinon TOUT est annulé ─────────────────────────────────────────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'perm', permissive,
                            'r', roles::text, 'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb)
    into v_reel
    from pg_policies where schemaname = 'public' and tablename = any (array['credit_accounts', 'credit_transactions', 'logements_sociaux_sne', 'logements_sociaux_sru', 'promoteur_studies', 'sources_donnees_reference']);
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_apres) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_apres) e)) d;
  if v_ecart is not null then
    raise exception 'RLS-PERF-2 : état final différent de l''attendu : %. Tout est annulé.', v_ecart;
  end if;
  if (select count(*) from pg_policies where schemaname = 'public') <> v_total_public - 6 then
    raise exception 'RLS-PERF-2 : le nombre de politiques du schéma public n''a pas baissé de 6 exactement : tout est annulé.';
  end if;
  -- alerte « multiple_permissive_policies » (rôles anon et authenticated) : combinaisons table × rôle × action
  -- couvertes par plus d'une politique permissive.
  select count(*) into v_alertes_apres from (
    select pp.tablename, ro.r, ac.a
      from pg_policies pp
      cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
     where pp.schemaname = 'public' and pp.tablename = any (array['credit_accounts', 'credit_transactions', 'logements_sociaux_sne', 'logements_sociaux_sru', 'promoteur_studies', 'sources_donnees_reference']) and pp.permissive = 'PERMISSIVE'
       and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
     group by 1, 2, 3 having count(*) > 1) x;
  if v_alertes_apres <> 4 or v_alertes_apres >= v_alertes_avant then
    raise exception 'RLS-PERF-2 : alerte multiple_permissive_policies : % avant, % après (attendu 15 → 4) : tout est annulé.', v_alertes_avant, v_alertes_apres;
  end if;

  -- Sonde des droits effectifs (rôle authenticated / anon simulé comme PostgREST), si l'éditeur le permet.
  v_sonde := pg_has_role(current_user, 'authenticated', 'MEMBER') and pg_has_role(current_user, 'anon', 'MEMBER');
  if not v_sonde then
    raise notice 'RLS-PERF-2 : sonde des droits sautée (le rôle courant ne peut pas prendre authenticated / anon).';
  else
    select user_id into v_admin from public.admin_users where is_active = true order by created_at limit 1;
    select count(*) into v_e from public.logements_sociaux_sne;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.logements_sociaux_sne;
    if v_n <> v_e then v_err := v_err || format('un utilisateur lit %s / %s lignes de logements_sociaux_sne ; ', v_n, v_e); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    select count(*) into v_n from public.logements_sociaux_sne;
    if v_n <> v_e then v_err := v_err || format('anonyme lit %s / %s lignes de logements_sociaux_sne ; ', v_n, v_e); end if;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select count(*) into v_e from public.logements_sociaux_sru;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.logements_sociaux_sru;
    if v_n <> v_e then v_err := v_err || format('un utilisateur lit %s / %s lignes de logements_sociaux_sru ; ', v_n, v_e); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    select count(*) into v_n from public.logements_sociaux_sru;
    if v_n <> v_e then v_err := v_err || format('anonyme lit %s / %s lignes de logements_sociaux_sru ; ', v_n, v_e); end if;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select x.user_id into v_u from public.credit_accounts x
     where x.user_id is not null and not exists (select 1 from public.admin_users a where a.user_id = x.user_id and a.is_active) limit 1;
    if v_u is not null then
      select count(*) into v_e from public.credit_accounts where user_id = v_u;
      perform set_config('request.jwt.claim.sub', (v_u)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_u)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.credit_accounts;
      if v_n <> v_e then v_err := v_err || format('un propriétaire lit %s / %s de ses lignes de credit_accounts ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    if v_admin is not null then
      select count(*) into v_e from public.credit_accounts;
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.credit_accounts;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de credit_accounts ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.credit_accounts;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de credit_accounts ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.credit_accounts;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de credit_accounts ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select x.user_id into v_u from public.credit_transactions x
     where x.user_id is not null and not exists (select 1 from public.admin_users a where a.user_id = x.user_id and a.is_active) limit 1;
    if v_u is not null then
      select count(*) into v_e from public.credit_transactions where user_id = v_u;
      perform set_config('request.jwt.claim.sub', (v_u)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_u)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.credit_transactions;
      if v_n <> v_e then v_err := v_err || format('un propriétaire lit %s / %s de ses lignes de credit_transactions ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    if v_admin is not null then
      select count(*) into v_e from public.credit_transactions;
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.credit_transactions;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de credit_transactions ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.credit_transactions;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de credit_transactions ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.credit_transactions;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de credit_transactions ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select x.user_id into v_u from public.promoteur_studies x
     where x.user_id is not null and not exists (select 1 from public.admin_users a where a.user_id = x.user_id and a.is_active) limit 1;
    if v_u is not null then
      select count(*) into v_e from public.promoteur_studies where user_id = v_u;
      perform set_config('request.jwt.claim.sub', (v_u)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_u)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.promoteur_studies;
      if v_n <> v_e then v_err := v_err || format('un propriétaire lit %s / %s de ses lignes de promoteur_studies ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.promoteur_studies;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de promoteur_studies ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.promoteur_studies;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de promoteur_studies ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    if v_admin is not null then
      select count(*) into v_e from public.sources_donnees_reference;
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.sources_donnees_reference;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de sources_donnees_reference ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.sources_donnees_reference;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de sources_donnees_reference ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.sources_donnees_reference;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de sources_donnees_reference ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
  end if;
  if v_err <> '' then
    raise exception 'RLS-PERF-2 : droits effectifs inattendus : %. Tout est annulé.', v_err;
  end if;

  raise notice 'RLS-PERF-2 : 6 politiques en double supprimées, droits inchangés. Alertes multiple_permissive_policies (anon + authenticated) sur ces tables : % → %.', v_alertes_avant, v_alertes_apres;
end;
$do$;
