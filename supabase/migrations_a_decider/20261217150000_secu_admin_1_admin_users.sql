-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 vers 15 h 30 (SECU-ADMIN-1, lot SECU-ADMIN-1, par l'éditeur SQL ; vérifiée à 15 h 33 : admin_users : 1 politique, authenticated sans UPDATE). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (SECU-ADMIN-1, 17/12/2026). Jamais de db push. Retour arrière : _rollback.sql.
-- =============================================================================
-- SECU-ADMIN-1 (17/12/2026) — texte de la migration telle que relue et appliquée par Albé.
-- Décision d'Albé (17/12/2026, 15 h 07) : un administrateur NE DOIT PAS pouvoir ajouter, modifier ni supprimer un
-- autre administrateur depuis le site ; seul le serveur (service_role : fonctions serveur, éditeur SQL) le fait.
-- Aujourd'hui (relevé du 17/12/2026) : 13 politiques sur public.admin_users, dont admin_users_insert/update/delete_admin_only
-- (= is_current_user_admin()) qui permettent à un administrateur actif d'écrire n'importe quelle ligne, et 6 politiques
-- « false » (…_service_only, …_no_…) qui, PERMISSIVES, n'interdisent rien.
-- Après : 1 seule politique, en lecture : admin_users_select_self_or_admin = « sa propre ligne OU administrateur actif »
-- (même lecture qu'avant pour tous) ; plus aucune politique d'écriture ; droits INSERT / UPDATE / DELETE retirés à anon
-- et authenticated (service_role inchangé).
-- Effet sur le site : le bouton « Bloquer / Débloquer » d'un administrateur (Administration › Utilisateurs,
-- toggleUserBlock) recevra « permission denied for table admin_users » : c'est voulu (voir SECU-ADMIN-1.md).
-- Vérification : 20261217150000_secu_admin_1_admin_users.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261217150000_secu_admin_1_admin_users_rollback.sql.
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
      ($t$admin_users$t$, $t$admin_users_delete_admin_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$is_current_user_admin()$t$, null),
      ($t$admin_users$t$, $t$admin_users_delete_service_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$false$t$, null),
      ($t$admin_users$t$, $t$admin_users_insert_admin_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$is_current_user_admin()$t$),
      ($t$admin_users$t$, $t$admin_users_insert_service_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$false$t$),
      ($t$admin_users$t$, $t$admin_users_no_delete$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$false$t$, null),
      ($t$admin_users$t$, $t$admin_users_no_insert$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$false$t$),
      ($t$admin_users$t$, $t$admin_users_no_update$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$false$t$, $t$false$t$),
      ($t$admin_users$t$, $t$admin_users_select_own_row$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$admin_users$t$, $t$admin_users_select_self_or_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$is_current_user_admin()$t$, null),
      ($t$admin_users$t$, $t$admin_users_update_admin_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$admin_users$t$, $t$admin_users_update_service_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$false$t$, $t$false$t$),
      ($t$admin_users$t$, $t$user can read own admin row$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$admin_users$t$, $t$users can read own admin row$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null)
    ) as x(t, p, perm, r, c, q, w);

  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'perm', perm, 'r', r, 'c', c,
                            'q', replace(q, chr(13), ''), 'w', replace(w, chr(13), '')))
    into v_apres
    from (values
      ($t$admin_users$t$, $t$admin_users_select_self_or_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$((( SELECT auth.uid() AS uid) = user_id) OR is_current_user_admin())$t$, null)
    ) as x(t, p, perm, r, c, q, w);

  -- ── 0. Gardes : l'état en base doit être EXACTEMENT celui relu, sinon rien n'est fait ────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'perm', permissive,
                            'r', roles::text, 'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb)
    into v_reel
    from pg_policies where schemaname = 'public' and tablename = any (array['admin_users']);
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_avant) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_avant) e)) d;
  if v_ecart is not null then
    raise exception 'SECU-ADMIN-1 : politiques différentes du relevé du 17/12/2026 (déjà appliquée ou modifiée ?) : %. Rien n''est fait.', v_ecart;
  end if;
  if not (has_table_privilege('authenticated', 'public.admin_users', 'INSERT') and has_table_privilege('authenticated', 'public.admin_users', 'UPDATE')
          and has_table_privilege('authenticated', 'public.admin_users', 'DELETE') and has_table_privilege('anon', 'public.admin_users', 'INSERT')
          and has_table_privilege('anon', 'public.admin_users', 'UPDATE') and has_table_privilege('anon', 'public.admin_users', 'DELETE')) then
    raise exception 'SECU-ADMIN-1 : droits INSERT / UPDATE / DELETE de anon / authenticated sur admin_users différents du relevé : rien n''est fait.';
  end if;
  -- alerte « multiple_permissive_policies » (rôles anon et authenticated) : combinaisons table × rôle × action
  -- couvertes par plus d'une politique permissive.
  select count(*) into v_alertes_avant from (
    select pp.tablename, ro.r, ac.a
      from pg_policies pp
      cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
     where pp.schemaname = 'public' and pp.tablename = any (array['admin_users']) and pp.permissive = 'PERMISSIVE'
       and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
     group by 1, 2, 3 having count(*) > 1) x;
  select count(*) into v_total_public from pg_policies where schemaname = 'public';

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  -- a) Écriture : plus AUCUNE politique d'écriture. Les 3 « …_admin_only » laissaient un administrateur actif ajouter,
  --    modifier ou supprimer N'IMPORTE QUELLE ligne (donc un autre administrateur) ; les 6 « …_service_only » / « …_no_… »
  --    valent « false » et, étant PERMISSIVES (OU), n'interdisaient rien : elles sont supprimées.
  drop policy "admin_users_insert_admin_only" on public.admin_users;
  drop policy "admin_users_update_admin_only" on public.admin_users;
  drop policy "admin_users_delete_admin_only" on public.admin_users;
  drop policy "admin_users_insert_service_only" on public.admin_users;
  drop policy "admin_users_update_service_only" on public.admin_users;
  drop policy "admin_users_delete_service_only" on public.admin_users;
  drop policy "admin_users_no_insert" on public.admin_users;
  drop policy "admin_users_no_update" on public.admin_users;
  drop policy "admin_users_no_delete" on public.admin_users;
  --    Et, en deuxième barrière, plus aucun DROIT d'écriture pour les clés du site (anon, authenticated) : une politique
  --    ajoutée par erreur plus tard ne rouvrirait rien, et le site reçoit un refus explicite (42501) au lieu d'un
  --    « 0 ligne modifiée » silencieux. service_role (fonctions serveur, éditeur) garde tous ses droits.
  revoke insert, update, delete on public.admin_users from anon, authenticated;

  -- b) Lecture : les 3 politiques « sa ligne » identiques + « administrateur » fusionnées en UNE politique (même effet :
  --    chacun lit sa propre ligne, un administrateur ACTIF lit toutes les lignes ; anonyme : rien, comme avant).
  drop policy "admin_users_select_own_row" on public.admin_users;
  drop policy "user can read own admin row" on public.admin_users;
  drop policy "users can read own admin row" on public.admin_users;
  alter policy "admin_users_select_self_or_admin" on public.admin_users
    using (((select auth.uid()) = user_id) or is_current_user_admin());

  -- ── 2. Contrôle final : sinon TOUT est annulé ─────────────────────────────────────────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'perm', permissive,
                            'r', roles::text, 'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb)
    into v_reel
    from pg_policies where schemaname = 'public' and tablename = any (array['admin_users']);
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_apres) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_apres) e)) d;
  if v_ecart is not null then
    raise exception 'SECU-ADMIN-1 : état final différent de l''attendu : %. Tout est annulé.', v_ecart;
  end if;
  if (select count(*) from pg_policies where schemaname = 'public') <> v_total_public - 12 then
    raise exception 'SECU-ADMIN-1 : le nombre de politiques du schéma public n''a pas baissé de 12 exactement : tout est annulé.';
  end if;
  -- alerte « multiple_permissive_policies » (rôles anon et authenticated) : combinaisons table × rôle × action
  -- couvertes par plus d'une politique permissive.
  select count(*) into v_alertes_apres from (
    select pp.tablename, ro.r, ac.a
      from pg_policies pp
      cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
     where pp.schemaname = 'public' and pp.tablename = any (array['admin_users']) and pp.permissive = 'PERMISSIVE'
       and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
     group by 1, 2, 3 having count(*) > 1) x;
  if v_alertes_apres <> 0 or v_alertes_apres >= v_alertes_avant then
    raise exception 'SECU-ADMIN-1 : alerte multiple_permissive_policies : % avant, % après (attendu 5 → 0) : tout est annulé.', v_alertes_avant, v_alertes_apres;
  end if;
  if has_table_privilege('authenticated', 'public.admin_users', 'INSERT') or has_table_privilege('authenticated', 'public.admin_users', 'UPDATE')
     or has_table_privilege('authenticated', 'public.admin_users', 'DELETE') or has_table_privilege('anon', 'public.admin_users', 'INSERT')
     or has_table_privilege('anon', 'public.admin_users', 'UPDATE') or has_table_privilege('anon', 'public.admin_users', 'DELETE')
     or not has_table_privilege('authenticated', 'public.admin_users', 'SELECT')
     or not has_table_privilege('service_role', 'public.admin_users', 'INSERT') or not has_table_privilege('service_role', 'public.admin_users', 'UPDATE')
     or not has_table_privilege('service_role', 'public.admin_users', 'DELETE') then
    raise exception 'SECU-ADMIN-1 : droits de table inattendus après retrait (écriture encore possible, lecture perdue ou service_role touché) : tout est annulé.';
  end if;

  -- Sonde des droits effectifs (rôle authenticated / anon simulé comme PostgREST), si l'éditeur le permet.
  v_sonde := pg_has_role(current_user, 'authenticated', 'MEMBER') and pg_has_role(current_user, 'anon', 'MEMBER');
  if not v_sonde then
    raise notice 'SECU-ADMIN-1 : sonde des droits sautée (le rôle courant ne peut pas prendre authenticated / anon).';
  else
    select user_id into v_admin from public.admin_users where is_active = true order by created_at limit 1;
    select count(*) into v_e from public.admin_users;
    if v_admin is null then
      raise notice 'SECU-ADMIN-1 : aucun administrateur actif : sonde « administrateur » sautée.';
    else
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.admin_users;
      if v_n <> v_e then v_err := v_err || format('admin lit %s lignes sur %s ; ', v_n, v_e); end if;
      begin
        insert into public.admin_users (user_id, email) values (gen_random_uuid(), 'sonde-secu-admin-1@invalid');
        v_err := v_err || 'admin peut AJOUTER ; ';
      exception when insufficient_privilege then null;
      end;
      begin
        update public.admin_users set email = email where user_id = v_admin;
        v_err := v_err || 'admin peut MODIFIER ; ';
      exception when insufficient_privilege then null;
      end;
      begin
        delete from public.admin_users where user_id <> v_admin;
        v_err := v_err || 'admin peut SUPPRIMER ; ';
      exception when insufficient_privilege then null;
      end;
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.admin_users;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes ; ', v_n); end if;
    begin
      update public.admin_users set email = email;
      v_err := v_err || 'un utilisateur peut MODIFIER ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    select count(*) into v_n from public.admin_users;
    if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes ; ', v_n); end if;
    begin
      insert into public.admin_users (user_id, email) values (gen_random_uuid(), 'sonde-secu-admin-1@invalid');
      v_err := v_err || 'anonyme peut AJOUTER ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
  end if;
  if v_err <> '' then
    raise exception 'SECU-ADMIN-1 : droits effectifs inattendus : %. Tout est annulé.', v_err;
  end if;

  raise notice 'SECU-ADMIN-1 : admin_users : 13 politiques → 1 (lecture seule), écriture réservée au serveur. Alertes multiple_permissive_policies (anon + authenticated) sur ces tables : % → %.', v_alertes_avant, v_alertes_apres;
end;
$do$;
